// src/services/chatService.js
// FIXED: single-turn protocol — one Anthropic call per request.
// Tool calls are forwarded to frontend, executed via toolRouter,
// then result sent back as next message. Eliminates 429 rate limit loops.

import { executeToolCall } from './toolRouter';

const API_BASE = process.env.REACT_APP_API_URL
  || 'https://previuagenticplatform-production.up.railway.app/api';

/**
 * Sends one turn to the backend chat proxy and streams the response.
 * If Claude returns a tool_use, executes it client-side and loops once more.
 */
export async function sendChatMessage({ messages, patient, onChunk, onToolUse }) {
  const jwt = localStorage.getItem('previu_token');
  let conversationMessages = [...messages];
  let fullText = '';

  // Max 5 tool-call iterations to prevent infinite loops
  for (let i = 0; i < 5; i++) {
    const response = await fetch(`${API_BASE}/chat/message`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(jwt ? { Authorization: `Bearer ${jwt}` } : {}),
      },
      body: JSON.stringify({ messages: conversationMessages, patient }),
    });

    if (!response.ok) {
      const err = await response.json().catch(() => ({}));
      throw new Error(err?.message ?? `Chat API error ${response.status}`);
    }

    const { text, toolUseBlocks, stopReason } =
      await parseStream(response.body, onChunk);

    fullText += text;

    // Add assistant turn to history
    const assistantContent = [];
    if (text) assistantContent.push({ type: 'text', text });
    for (const tb of toolUseBlocks) assistantContent.push(tb);
    if (assistantContent.length > 0) {
      conversationMessages.push({ role: 'assistant', content: assistantContent });
    }

    // No tool calls → done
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

    // Add tool results and loop for Claude's follow-up response
    conversationMessages.push({ role: 'user', content: toolResults });
  }

  return fullText;
}

async function parseStream(body, onChunk) {
  const reader  = body.getReader();
  const decoder = new TextDecoder();
  let buffer    = '';
  let text      = '';
  const toolUseBlocks = [];
  let stopReason      = 'end_turn';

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
        case 'text_delta':
          text += event.text;
          if (onChunk) onChunk(event.text);
          break;

        case 'tool_use':
          // Complete tool_use block forwarded from backend
          toolUseBlocks.push({
            type:  'tool_use',
            id:    event.id,
            name:  event.name,
            input: event.input ?? {},
          });
          stopReason = 'tool_use';
          break;

        case 'stop':
          if (event.stop_reason) stopReason = event.stop_reason;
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
