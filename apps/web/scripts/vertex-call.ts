import { vertexHeaders, type vertexAuth } from '../src/lib/tutor/google-auth';
import type { Usage } from './blind-solve-core';

const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

export type VertexCall = {
  model: string;
  prompt: string;
  project: string;
  auth: ReturnType<typeof vertexAuth>;
  /** Ask for a JSON reply instead of free text. */
  json?: boolean;
};

/** One generateContent call on the global endpoint, retried on 429 and 5xx. */
export async function callGemini(
  call: VertexCall,
): Promise<{ text: string; usage: Usage }> {
  const url =
    `https://aiplatform.googleapis.com/v1/projects/${encodeURIComponent(call.project)}` +
    `/locations/global/publishers/google/models/${encodeURIComponent(call.model)}:generateContent`;
  const body = JSON.stringify({
    contents: [{ role: 'user', parts: [{ text: call.prompt }] }],
    generationConfig: {
      maxOutputTokens: 16384,
      temperature: 0,
      ...(call.json ? { responseMimeType: 'application/json' } : {}),
    },
  });
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const response = await fetch(url, {
      method: 'POST',
      headers: vertexHeaders(await call.auth.accessToken(), call.project),
      body,
    });
    if (response.status === 429 || response.status >= 500) {
      await sleep(4000 * (attempt + 1));
      continue;
    }
    if (!response.ok)
      throw new Error(`Vertex ${response.status} for ${call.model}.`);
    const data = (await response.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      usageMetadata?: {
        promptTokenCount?: number;
        candidatesTokenCount?: number;
        thoughtsTokenCount?: number;
      };
    };
    const parts = data.candidates?.[0]?.content?.parts ?? [];
    return {
      text: parts[parts.length - 1]?.text ?? '',
      usage: {
        input: data.usageMetadata?.promptTokenCount ?? 0,
        output: data.usageMetadata?.candidatesTokenCount ?? 0,
        thinking: data.usageMetadata?.thoughtsTokenCount ?? 0,
      },
    };
  }
  throw new Error(`Vertex kept refusing ${call.model}.`);
}
