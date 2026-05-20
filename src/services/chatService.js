// src/services/chatService.js
// UPDATED: calls /api/chat/message on your Spring Boot backend instead of
// calling Anthropic directly from the browser (fixes CORS preflight 400 error).
// The Anthropic API key stays on the server — never exposed to the browser.

import { executeToolCall } from './toolRouter';

const API_BASE = process.env.REACT_APP_API_URL
  || 'https://previuagenticplatform-production.up.railway.app/api';

/**
 * Main entry point — sends messages to the Spring Boot chat proxy.
 * The proxy handles Anthropic streaming and tool_use detection server-side,
 * forwarding SSE text deltas back to the browser.
 * Tool calls (Previu API calls) are still executed client-side via toolRouter.js.
 *
 * @param {object[]} messages  Anthropic-format conversation history
 * @param {object}   patient   Patient identity from localStorage
 * @param {function} onChunk   Called with each streamed text delta string
 * @param {function} onToolUse Called when a tool call starts { toolName, input }
 * @returns {Promise<string>}  Final full assistant text
 */
export async function sendChatMessage({ messages, patient, onChunk, onToolUse }) {
  const jwt = localStorage.getItem('previu_token');

  let conversationMessages = [...messages];
  let fullText = '';

  // Agentic loop — keep going until no more tool calls
  while (true) {
    const response = await fetch(`${API_BASE}/chat/message`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(jwt ? { Authorization: `Bearer ${jwt}` } : {}),
      },
      body: JSON.stringify({
        messages: conversationMessages,
        patient,
      }),
    });

    if (!response.ok) {
      const err = await response.json().catch(() => ({}));
      throw new Error(err?.message ?? `Chat API error ${response.status}`);
    }

    // Parse the SSE stream from the backend
    const { text, toolUseBlocks, stopReason } = await parseStream(response.body, onChunk);
    fullText += text;

    // Build assistant message for next turn
    const assistantContent = [];
    if (text) assistantContent.push({ type: 'text', text });
    for (const tb of toolUseBlocks) assistantContent.push(tb);
    conversationMessages.push({ role: 'assistant', content: assistantContent });

    // No tool calls — done
    if (stopReason !== 'tool_use' || toolUseBlocks.length === 0) break;

    // Execute tool calls against Previu APIs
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
        type:        'tool_result',
        tool_use_id: toolBlock.id,
        content:     JSON.stringify(result),
      });
    }

    conversationMessages.push({ role: 'user', content: toolResults });
  }

  return fullText;
}

/**
 * Parses the SSE stream from the Spring Boot proxy.
 * The proxy forwards Anthropic SSE events with the same shape:
 *   data: {"type":"text_delta","text":"..."}
 *   data: {"type":"tool_use_start","name":"..."}
 *   data: [DONE]
 */
async function parseStream(body, onChunk) {
  const reader  = body.getReader();
  const decoder = new TextDecoder();
  let buffer    = '';
  let text      = '';
  const toolUseBlocks   = [];
  let currentToolBlock  = null;
  let stopReason        = 'end_turn';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop(); // keep incomplete line

    for (const line of lines) {
      if (!line.startsWith('data: ')) continue;
      const raw = line.slice(6).trim();
      if (raw === '[DONE]') continue;

      let event;
      try { event = JSON.parse(raw); } catch { continue; }

      switch (event.type) {
        case 'text_delta':
          text += event.text;
          if (onChunk) onChunk(event.text);
          break;

        case 'tool_use_start':
          // Backend signals a tool call is starting
          currentToolBlock = {
            type:  'tool_use',
            id:    event.id    ?? `tool_${Date.now()}`,
            name:  event.name  ?? '',
            input: event.input ?? {},
          };
          toolUseBlocks.push(currentToolBlock);
          stopReason = 'tool_use';
          break;

        case 'error':
          throw new Error(event.message ?? 'Stream error');

        default:
          break;
      }
    }
  }

  return { text, toolUseBlocks, stopReason };
}
