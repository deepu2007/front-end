// src/services/chatService.js
// UPDATED: reads previu_token / previu_patient to match api.js localStorage keys.
// Streams messages to Anthropic API and handles the full tool_use agentic loop.

import { executeToolCall } from './toolRouter';

const ANTHROPIC_API_URL = 'https://api.anthropic.com/v1/messages';
const MODEL = 'claude-sonnet-4-20250514';

const TOOLS = [
  {
    name: 'book_appointment',
    description:
      'Books or lists medical appointments for the patient. ' +
      'Flow: list_doctors → get available slots → confirm with patient → create_appointment. ' +
      'Never call create_appointment without confirmed=true.',
    input_schema: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: ['list_doctors', 'get_appointments', 'get_available_slots', 'create_appointment'],
        },
        patientId:       { type: 'string' },
        doctorId:        { type: 'string' },
        appointmentDate: { type: 'string', description: 'YYYY-MM-DD' },
        appointmentTime: { type: 'string', description: 'HH:mm' },
        appointmentType: { type: 'string', description: 'e.g. CONSULTATION, FOLLOW_UP' },
        confirmed: {
          type: 'boolean',
          description: 'Must be true before calling create_appointment.',
        },
      },
      required: ['action', 'patientId'],
    },
  },
  {
    name: 'order_lab_test',
    description:
      'Orders a lab test. Flow: list_catalog → search_slots → confirm → create_order. ' +
      'Never call create_order without confirmed=true.',
    input_schema: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: ['list_catalog', 'search_slots', 'create_order'],
        },
        patientId:        { type: 'string' },
        minPrice:         { type: 'number' },
        maxPrice:         { type: 'number' },
        gender:           { type: 'string', enum: ['MALE', 'FEMALE', 'OTHER'] },
        page:             { type: 'number' },
        pageSize:         { type: 'number' },
        slotSearchRequest: { type: 'object' },
        orderRequest:      { type: 'object' },
        confirmed: {
          type: 'boolean',
          description: 'Must be true before calling create_order.',
        },
      },
      required: ['action', 'patientId'],
    },
  },
  {
    name: 'update_profile',
    description:
      'Reads or updates the patient profile and contact details. ' +
      'Always call get_profile first. Never write without confirmed=true.',
    input_schema: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: ['get_profile', 'update_profile', 'update_address'],
        },
        patientId:      { type: 'string' },
        updates:        { type: 'object', description: 'Fields to update on the patient record' },
        addressUpdates: { type: 'object', description: 'Fields to update on the address record' },
        addressId:      { type: 'string' },
        confirmed: {
          type: 'boolean',
          description: 'Must be true before writing any changes.',
        },
      },
      required: ['action', 'patientId'],
    },
  },
];

function buildSystemPrompt(patient) {
  return `You are Previu Assistant, a warm and helpful health companion.

## Patient
- Name: ${patient.firstName} ${patient.lastName}
- Patient ID: ${patient.id}
- Phone: ${patient.phone ?? 'not on file'}
- Email: ${patient.email ?? 'not on file'}

## What you can do
1. Book a doctor appointment — list doctors, find a slot, confirm, book.
2. Order a lab test — browse catalog, find home-collection slot, confirm, order.
3. Update profile / contact details — fetch current data, propose changes, confirm, save.

## Rules
- Always address the patient by their first name (${patient.firstName}).
- Plain, warm language — no jargon unless the patient uses it first.
- Always tell the patient what you are about to do before any write action.
- NEVER call create_appointment, create_order, or update_profile/update_address unless confirmed=true.
- Never expose internal UUIDs or other patients' data.
- For anything outside these three capabilities, kindly direct them to their navigator.
- Keep replies concise — this is a chat, not a document.`;
}

/**
 * Main entry point — full agentic loop.
 * @param {object[]} messages  Anthropic-format conversation history
 * @param {object}   patient   Patient identity object
 * @param {function} onChunk   Called with each streamed text delta
 * @param {function} onToolUse Called when a tool call starts { toolName, input }
 * @returns {Promise<string>}  Final full assistant text
 */
export async function sendChatMessage({ messages, patient, onChunk, onToolUse }) {
  // Uses previu_token — same key as api.js interceptor
  const jwt = localStorage.getItem('previu_token');

  let conversationMessages = [...messages];
  let fullText = '';

  while (true) {
    const response = await fetch(ANTHROPIC_API_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': process.env.REACT_APP_ANTHROPIC_API_KEY,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: MODEL,
        max_tokens: 1024,
        system: buildSystemPrompt(patient),
        tools: TOOLS,
        messages: conversationMessages,
        stream: true,
      }),
    });

    if (!response.ok) {
      const err = await response.json().catch(() => ({}));
      throw new Error(err?.error?.message ?? `Anthropic API error ${response.status}`);
    }

    const { text, toolUseBlocks, stopReason } = await parseStream(response.body, onChunk);
    fullText += text;

    const assistantContent = [];
    if (text) assistantContent.push({ type: 'text', text });
    for (const tb of toolUseBlocks) assistantContent.push(tb);
    conversationMessages.push({ role: 'assistant', content: assistantContent });

    if (stopReason !== 'tool_use' || toolUseBlocks.length === 0) break;

    const toolResults = [];
    for (const toolBlock of toolUseBlocks) {
      if (onToolUse) onToolUse({ toolName: toolBlock.name, input: toolBlock.input });

      let result;
      try {
        result = await executeToolCall(toolBlock.name, toolBlock.input, jwt);
      } catch (err) {
        result = { error: err.message ?? 'Tool call failed' };
      }

      toolResults.push({
        type: 'tool_result',
        tool_use_id: toolBlock.id,
        content: JSON.stringify(result),
      });
    }

    conversationMessages.push({ role: 'user', content: toolResults });
  }

  return fullText;
}

async function parseStream(body, onChunk) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let text = '';
  const toolUseBlocks = [];
  let currentToolBlock = null;
  let stopReason = 'end_turn';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop();

    for (const line of lines) {
      if (!line.startsWith('data: ')) continue;
      const raw = line.slice(6).trim();
      if (raw === '[DONE]') continue;

      let event;
      try { event = JSON.parse(raw); } catch { continue; }

      switch (event.type) {
        case 'content_block_start':
          if (event.content_block?.type === 'tool_use') {
            currentToolBlock = {
              type: 'tool_use',
              id: event.content_block.id,
              name: event.content_block.name,
              input: '',
            };
          }
          break;

        case 'content_block_delta':
          if (event.delta?.type === 'text_delta') {
            text += event.delta.text;
            if (onChunk) onChunk(event.delta.text);
          } else if (event.delta?.type === 'input_json_delta' && currentToolBlock) {
            currentToolBlock.input += event.delta.partial_json;
          }
          break;

        case 'content_block_stop':
          if (currentToolBlock) {
            try { currentToolBlock.input = JSON.parse(currentToolBlock.input); }
            catch { currentToolBlock.input = {}; }
            toolUseBlocks.push(currentToolBlock);
            currentToolBlock = null;
          }
          break;

        case 'message_delta':
          if (event.delta?.stop_reason) stopReason = event.delta.stop_reason;
          break;

        default: break;
      }
    }
  }

  return { text, toolUseBlocks, stopReason };
}
