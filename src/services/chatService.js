// src/services/chatService.js
// UPDATED: handles date_validation_error SSE event from backend

import { executeToolCall } from './toolRouter';

const API_BASE = process.env.REACT_APP_API_URL
  || 'https://previuagenticplatform-production.up.railway.app/api';

export async function sendChatMessage({ messages, patient, onChunk, onToolUse }) {
  const jwt = localStorage.getItem('previu_token');
  let conversationMessages = [...messages];
  let fullText = '';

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

    const { text, toolUseBlocks, stopReason, dateValidationError } =
      await parseStream(response.body, onChunk);

    fullText += text;

    // Date validation blocked the tool call — surface error to user
    if (dateValidationError) {
      onChunk('\n' + dateValidationError);
      fullText += '\n' + dateValidationError;
      break;
    }

    const assistantContent = [];
    if (text) assistantContent.push({ type: 'text', text });
    for (const tb of toolUseBlocks) assistantContent.push(tb);
    if (assistantContent.length > 0) {
      conversationMessages.push({ role: 'assistant', content: assistantContent });
    }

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
        type:        'tool_result',
        tool_use_id: toolBlock.id,
        content:     JSON.stringify(result),
      });
    }

    conversationMessages.push({ role: 'user', content: toolResults });
  }

  return fullText;
}

async function parseStream(body, onChunk) {
  const reader  = body.getReader();
  const decoder = new TextDecoder();
  let buffer    = '';
  let text      = '';
  const toolUseBlocks    = [];
  let stopReason         = 'end_turn';
  let dateValidationError = null;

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
          // Strip markdown bold/italic before passing to UI
          const cleaned = stripMarkdown(event.text);
          text += cleaned;
          if (onChunk) onChunk(cleaned);
          break;

        case 'tool_use':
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

        case 'date_validation_error':
          dateValidationError = event.message;
          break;

        case 'error':
          throw new Error(event.message ?? 'Stream error');

        default:
          break;
      }
    }
  }

  return { text, toolUseBlocks, stopReason, dateValidationError };
}

/**
 * Strip common markdown syntax from Claude's text output.
 * Converts **bold** → bold, *italic* → italic, removes # headers.
 */
function stripMarkdown(text) {
  return text
    .replace(/\*\*(.*?)\*\*/g, '$1')   // **bold** → bold
    .replace(/\*(.*?)\*/g,     '$1')   // *italic* → italic
    .replace(/^#{1,6}\s+/gm,   '')     // # Heading → Heading
    .replace(/`(.*?)`/g,       '$1');  // `code` → code
}
