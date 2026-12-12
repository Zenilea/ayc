// Unit tests must never reach a paid model API, whatever the shell exports
// (scripts/ayc.env.example sets AYC_TUTOR_PROVIDER=anthropic). Providers are
// forced to the mock in vitest.config.ts; this is the backstop for any code
// path that still calls the real endpoints through the global fetch.
const PAID_HOSTS = [
  /(^|\.)anthropic\.com$/,
  /(^|\.)googleapis\.com$/,
  /(^|\.)openai\.com$/,
];
const realFetch = globalThis.fetch;
globalThis.fetch = (async (
  input: string | URL | Request,
  init?: RequestInit,
) => {
  const url = new URL(input instanceof Request ? input.url : String(input));
  if (PAID_HOSTS.some((host) => host.test(url.hostname)))
    throw new Error(`Unit tests may not call ${url.hostname}.`);
  return realFetch(input, init);
}) as typeof fetch;
