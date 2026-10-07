import { apiErrorResponseSchema } from './api-schemas';

export async function mockExamLaunchError(
  response: Response,
  fallback: string,
): Promise<string> {
  const body = await response.json().catch(() => null);
  const parsed = apiErrorResponseSchema.safeParse(body);
  return parsed.success ? parsed.data.error : fallback;
}
