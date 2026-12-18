import {
  type LanguageModelV4CallOptions,
  type LanguageModelV4FilePart,
  type LanguageModelV4ToolResultOutput,
  UnsupportedFunctionalityError,
} from '@ai-sdk/provider';
import {
  convertToBase64,
  getTopLevelMediaType,
  resolveFullMediaType,
} from '@ai-sdk/provider-utils';

// --- API Types ---

interface WatsonxContentPart {
  type: 'text' | 'image_url';
  text?: string;
  image_url?: { url: string };
}

export interface WatsonxMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content?: string | WatsonxContentPart[];
  tool_calls?: Array<{
    id: string;
    type: 'function';
    function: { name: string; arguments: string };
  }>;
  tool_call_id?: string;
}

// --- Message Conversion ---

export function convertToWatsonxMessages(
  options: LanguageModelV4CallOptions
): WatsonxMessage[] {
  const messages: WatsonxMessage[] = [];

  for (const message of options.prompt) {
    switch (message.role) {
      case 'system':
        messages.push({ role: 'system', content: message.content });
        break;

      case 'user': {
        const parts: WatsonxContentPart[] = [];
        for (const part of message.content) {
          if (part.type === 'text') {
            parts.push({ type: 'text', text: part.text });
          } else if (part.type === 'file') {
            parts.push(convertFilePart(part));
          }
        }
        // Collapse to a plain string when there's only one text part — keeps
        // requests compatible with wx models that don't accept content arrays.
        if (parts.length === 1 && parts[0].type === 'text') {
          messages.push({ role: 'user', content: parts[0].text ?? '' });
        } else {
          messages.push({ role: 'user', content: parts });
        }
        break;
      }

      case 'assistant': {
        const toolCalls: WatsonxMessage['tool_calls'] = [];
        let textContent = '';
        for (const part of message.content) {
          if (part.type === 'text') {
            textContent += part.text;
          } else if (part.type === 'tool-call') {
            toolCalls.push({
              id: part.toolCallId,
              type: 'function',
              function: {
                name: part.toolName,
                arguments:
                  typeof part.input === 'string'
                    ? part.input
                    : JSON.stringify(part.input),
              },
            });
          }
        }
        const msg: WatsonxMessage = { role: 'assistant' };
        if (textContent) msg.content = textContent;
        if (toolCalls.length > 0) msg.tool_calls = toolCalls;
        messages.push(msg);
        break;
      }

      case 'tool':
        for (const part of message.content) {
          if (part.type === 'tool-result') {
            const resultContent = convertToolOutput(part.output);
            messages.push({
              role: 'tool',
              tool_call_id: part.toolCallId,
              content: resultContent,
            });
          }
        }
        break;
    }
  }

  return messages;
}

/**
 * wx.ai chat takes images (as `image_url`) and text. Inline text documents
 * become text parts; everything else is rejected.
 */
function convertFilePart(part: LanguageModelV4FilePart): WatsonxContentPart {
  const topLevel = getTopLevelMediaType(part.mediaType);

  switch (part.data.type) {
    case 'text':
      if (topLevel === 'text') {
        return { type: 'text', text: part.data.text };
      }
      break;
    case 'url':
      if (topLevel === 'image') {
        return { type: 'image_url', image_url: { url: part.data.url.toString() } };
      }
      break;
    case 'data':
      if (topLevel === 'image') {
        const mediaType = resolveFullMediaType({ part });
        const base64 = convertToBase64(part.data.data);
        return {
          type: 'image_url',
          image_url: { url: `data:${mediaType};base64,${base64}` },
        };
      }
      break;
    case 'reference':
      throw new UnsupportedFunctionalityError({
        functionality: 'file parts with provider references',
        message: 'watsonx.ai has no file store; send the file as data or a URL instead.',
      });
  }

  throw new UnsupportedFunctionalityError({
    functionality: `file parts with media type ${part.mediaType}`,
    message:
      'watsonx.ai chat only supports image file parts (and inline text documents); other media types are not supported.',
  });
}

/** wx.ai tool messages carry a single string. */
function convertToolOutput(output: LanguageModelV4ToolResultOutput): string {
  switch (output.type) {
    case 'text':
    case 'error-text':
      return output.value;
    case 'json':
    case 'error-json':
      return JSON.stringify(output.value);
    case 'execution-denied':
      return output.reason ?? 'Tool call execution denied.';
    case 'content':
      // Plain text content joins cleanly; anything with files falls back to
      // JSON so no data is dropped.
      return output.value.every((p) => p.type === 'text')
        ? output.value.map((p) => (p as { text: string }).text).join('\n')
        : JSON.stringify(output.value);
  }
}
