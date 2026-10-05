/** Longest id (course, topic, question or video) a report may carry. */
export const MAX_ID_LENGTH = 200;
/** Longest reason text a report may carry. */
export const MAX_REASON_LENGTH = 2_000;

export type JsonObject = Record<string, unknown>;

/** Parse a request body as a JSON object, or null for malformed JSON, arrays and scalars. */
export async function readJsonObject(
  request: Request,
): Promise<JsonObject | null> {
  const body: unknown = await request.json().catch(() => null);
  return typeof body === 'object' && body !== null && !Array.isArray(body)
    ? (body as JsonObject)
    : null;
}

/** A non-empty string no longer than the id cap. */
export function isId(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length > 0 &&
    value.length <= MAX_ID_LENGTH
  );
}
