import { createSign } from 'node:crypto';
import { z } from '@ayc/content';
import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';

const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const SCOPE = 'https://www.googleapis.com/auth/cloud-platform';
const JWT_GRANT = 'urn:ietf:params:oauth:grant-type:jwt-bearer';

export type AuthorizedUserCredentials = {
  type: 'authorized_user';
  client_id: string;
  client_secret: string;
  refresh_token: string;
  quota_project_id?: string;
};
export type ServiceAccountCredentials = {
  type: 'service_account';
  client_email: string;
  private_key: string;
  token_uri?: string;
  quota_project_id?: string;
};
export type AdcCredentials =
  AuthorizedUserCredentials | ServiceAccountCredentials;

export function defaultCredentialsPath(
  env: Record<string, string | undefined> = process.env,
): string {
  return (
    env.GOOGLE_APPLICATION_CREDENTIALS?.trim() ||
    join(homedir(), '.config/gcloud/application_default_credentials.json')
  );
}

export async function readAdcCredentials(
  path = defaultCredentialsPath(),
): Promise<AdcCredentials> {
  let raw: string;
  try {
    raw = await readFile(path, 'utf8');
  } catch {
    throw new Error('Gemini is not set up. See docs/tutor.md.');
  }
  try {
    const value = JSON.parse(raw) as Record<string, unknown>;
    if (
      value.type === 'authorized_user' &&
      typeof value.client_id === 'string' &&
      typeof value.client_secret === 'string' &&
      typeof value.refresh_token === 'string'
    ) {
      return value as AuthorizedUserCredentials;
    }
    if (
      value.type === 'service_account' &&
      typeof value.client_email === 'string' &&
      typeof value.private_key === 'string'
    )
      return value as ServiceAccountCredentials;
  } catch {
    // Use a fixed configuration error so parse errors can never expose file contents.
  }
  throw new Error('Gemini credentials are invalid. See docs/tutor.md.');
}

function base64url(value: string | Buffer): string {
  return Buffer.from(value).toString('base64url');
}

function serviceAccountAssertion(
  credentials: ServiceAccountCredentials,
  now = Date.now(),
): string {
  const issuedAt = Math.floor(now / 1000);
  const header = base64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claims = base64url(
    JSON.stringify({
      iss: credentials.client_email,
      scope: SCOPE,
      aud: TOKEN_URL,
      iat: issuedAt,
      exp: issuedAt + 3600,
    }),
  );
  const unsigned = `${header}.${claims}`;
  const signer = createSign('RSA-SHA256');
  signer.update(unsigned);
  signer.end();
  return `${unsigned}.${signer.sign(credentials.private_key).toString('base64url')}`;
}

const tokenResponseSchema = z.object({
  access_token: z.string().optional(),
  expires_in: z.number().optional(),
});
type TokenValue = { value: string; expiresAt: number };

export class GoogleAccessTokenProvider {
  private cached: TokenValue | undefined;
  private pending: Promise<TokenValue> | undefined;
  private readonly fetchImpl: typeof fetch;
  private readonly loadCredentials: () => Promise<AdcCredentials>;

  constructor(
    options: {
      fetchImpl?: typeof fetch;
      loadCredentials?: () => Promise<AdcCredentials>;
      now?: () => number;
    } = {},
  ) {
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.loadCredentials =
      options.loadCredentials ?? (() => readAdcCredentials());
    this.now = options.now ?? Date.now;
  }

  private readonly now: () => number;

  async getAccessToken(): Promise<string> {
    if (this.cached && this.cached.expiresAt - this.now() > 5 * 60_000)
      return this.cached.value;
    if (!this.pending) {
      this.pending = this.refresh().finally(() => {
        this.pending = undefined;
      });
    }
    const value = await this.pending;
    this.cached = value;
    return value.value;
  }

  private async refresh(): Promise<TokenValue> {
    try {
      const credentials = await this.loadCredentials();
      const form = new URLSearchParams();
      if (credentials.type === 'authorized_user') {
        form.set('client_id', credentials.client_id);
        form.set('client_secret', credentials.client_secret);
        form.set('refresh_token', credentials.refresh_token);
        form.set('grant_type', 'refresh_token');
      } else {
        form.set('assertion', serviceAccountAssertion(credentials, this.now()));
        form.set('grant_type', JWT_GRANT);
      }
      const response = await this.fetchImpl(TOKEN_URL, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: form.toString(),
      });
      if (!response.ok) throw new Error('token exchange failed');
      const result = tokenResponseSchema.parse(await response.json());
      if (
        typeof result.access_token !== 'string' ||
        typeof result.expires_in !== 'number'
      ) {
        throw new Error('invalid token response');
      }
      return {
        value: result.access_token,
        expiresAt: this.now() + result.expires_in * 1000,
      };
    } catch (error) {
      if (error instanceof Error && error.message.startsWith('Gemini '))
        throw error;
      // Drop the original cause because OAuth errors may contain credential material.
      /* eslint-disable preserve-caught-error */
      throw new Error('Gemini authentication failed.', {
        cause: new Error('Google authentication failure was redacted.'),
      });
      /* eslint-enable preserve-caught-error */
    }
  }
}

/** Shared Vertex ADC and token cache used by both the tutor and FRQ grader. */
const sharedVertexAuth = new Map<
  string,
  {
    credentials: () => Promise<AdcCredentials>;
    tokens: GoogleAccessTokenProvider;
  }
>();

export function vertexAuth(
  options: {
    credentialsPath?: string;
    fetchImpl?: typeof fetch;
    loadCredentials?: () => Promise<AdcCredentials>;
    now?: () => number;
  } = {},
) {
  const path = options.credentialsPath ?? defaultCredentialsPath();
  const loader = options.loadCredentials ?? (() => readAdcCredentials(path));
  const isolated = Boolean(
    options.fetchImpl || options.loadCredentials || options.now,
  );
  let entry = isolated ? undefined : sharedVertexAuth.get(path);
  if (!entry) {
    let credentialsPromise: Promise<AdcCredentials> | undefined;
    const credentials = () => {
      if (!credentialsPromise) {
        const pending = loader();
        const cached = pending.catch((error: unknown) => {
          if (credentialsPromise === cached) credentialsPromise = undefined;
          throw error;
        });
        credentialsPromise = cached;
      }
      return credentialsPromise;
    };
    const tokens = new GoogleAccessTokenProvider({
      fetchImpl: options.fetchImpl,
      loadCredentials: credentials,
      now: options.now,
    });
    entry = { credentials, tokens };
    if (!isolated) sharedVertexAuth.set(path, entry);
  }
  return {
    credentials: () => entry!.credentials(),
    accessToken: () => entry!.tokens.getAccessToken(),
  };
}

export function vertexGenerateContentUrl(
  project: string,
  location: string,
  model: string,
): string {
  const host =
    location === 'global'
      ? 'https://aiplatform.googleapis.com'
      : `https://${location}-aiplatform.googleapis.com`;
  return [
    `${host}/v1/projects/${encodeURIComponent(project)}`,
    `/locations/${encodeURIComponent(location)}`,
    `/publishers/google/models/${encodeURIComponent(model)}:generateContent`,
  ].join('');
}

export function vertexHeaders(
  token: string,
  project: string,
): Record<string, string> {
  return {
    authorization: `Bearer ${token}`,
    'content-type': 'application/json',
    'x-goog-user-project': project,
  };
}

export function quotaProject(credentials: AdcCredentials): string | undefined {
  return credentials.quota_project_id?.trim() || undefined;
}
