# Migration guide

## v2.x → v3.0.0

v3 implements the AI SDK 7 provider specification (`LanguageModelV4` / `EmbeddingModelV4`) natively instead of relying on ai@7's v3 compatibility adapter. Your `generateText` / `streamText` / `embed` calls don't change.

### Requirements

- **AI SDK 7.** Peer dependency is `ai@^7.0.0`. AI SDK 6 rejects v4 models with `UnsupportedModelVersionError`; stay on `watsonx-ai-provider@^2` for AI SDK 6.
- **Node.js 22.12+** (AI SDK 7 requires Node.js 22).
- **`zod@^4.1.8`** (AI SDK 7's minimum).
- **ESM-only.** The CommonJS build is gone, matching the AI SDK 7 packages. `require('watsonx-ai-provider')` still works on Node.js 22.12+ through `require(esm)`.

### Types

If you reference spec types, switch `LanguageModelV3` / `EmbeddingModelV3` / `ProviderV3` to their `V4` counterparts. `specificationVersion` is now `'v4'`.

### Behaviour changes

- **Interrupted streams.** A stream that ends without a `finish_reason` now finishes with reason `interrupted` (was `other`, or `tool-calls` when a tool call was open). AI SDK 7 doesn't run tools or continue a multi-step loop after an interrupted step, since tool-call arguments may be truncated.
- **Denied tool calls.** A tool result denied by the user (`execution-denied`) is sent as its reason (or `Tool call execution denied.`), not as JSON.
- **Content tool results.** Tool results made only of text parts are sent as their joined text; results that include files are sent as JSON.
- **Inline text documents.** A user `file` part with inline text and a `text/*` media type is sent as a text part. Provider file references are rejected with `UnsupportedFunctionalityError` (wx.ai has no file store). Images are unchanged: bytes and base64 become a data URI, URLs pass through.
- **Embedding `dimensions`.** `embed({ dimensions })` returns an `unsupported` warning; wx.ai embeddings always use the model's native size.

## v1.x → v2.0.0

v2.0.0 is a major rewrite. Most callers only need a couple of mechanical updates.

### Constructor / factory signature

```diff
- const model = watsonx('openai/gpt-oss-120b', { temperature: 0.7, maxTokens: 2048 });
+ const model = watsonx('openai/gpt-oss-120b');
+ // Pass temperature, maxOutputTokens, etc. on the generateText/streamText call:
+ await generateText({ model, temperature: 0.7, maxOutputTokens: 2048, prompt: '...' });
```

The second `settings` argument is removed. Standard generation parameters now flow through `LanguageModelV3CallOptions`. wx.ai-specific knobs (the only one that was unique was `timeLimit`) move to `providerOptions.watsonx`. See the [README's "watsonx-specific options" section](https://github.com/IBM/watsonx-ai-provider/blob/main/package/README.md#watsonx-specific-options) for the full set.

### Provider strings

If you check `model.provider` (e.g. for telemetry), note that chat models now report `'watsonx.chat'` and embedding models report `'watsonx.embedding'` (was `'watsonx'` for both).

### Auth simplification

`WATSONX_AI_AUTH_TYPE` is no longer used. v2 only supports IAM authentication.

### Direct REST API

The `@ibm-cloud/watsonx-ai` SDK is no longer a dependency. The provider hits `/ml/v1/text/chat` and `/ml/v1/text/chat_stream` directly via `postJsonToApi`.

### `WatsonxChatSettings` removed

If you imported the `WatsonxChatSettings` type, replace it with `WatsonxLanguageModelOptions`:

```diff
- import type { WatsonxChatSettings } from 'watsonx-ai-provider';
+ import type { WatsonxLanguageModelOptions } from 'watsonx-ai-provider';
```

The fields are different — see [README "watsonx-specific options"](https://github.com/IBM/watsonx-ai-provider/blob/main/package/README.md#watsonx-specific-options).

### `zod` v4 required

Peer dependency tightened from `^3.25.0 || ^4.0.0` to `^4.0.0`. The provider uses `.loose()` which is zod v4-only. If you're on zod v3, upgrade before installing v2.

### `createWatsonxProvider` alias

Still works as an alias for `createWatsonx`, but is now marked `@deprecated`. Update imports to silence editor warnings:

```diff
- import { createWatsonxProvider } from 'watsonx-ai-provider';
+ import { createWatsonx } from 'watsonx-ai-provider';
```

### Node.js requirement

Engines bumped from `>=18` to `>=20.3.0`. v2 uses `AbortSignal.any` (Node 20.3+) for the stall watchdog.
