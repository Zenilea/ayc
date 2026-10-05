import { getDb } from '@ayc/db';
import rootPackage from '../../../../../../package.json';
export const dynamic = 'force-dynamic';
const startedAt = Date.now();
export async function GET() {
  let db: 'ok' | 'error' = 'ok';
  try {
    await getDb();
  } catch {
    db = 'error';
  }
  return Response.json({
    ok: true,
    version: rootPackage.version,
    commit: process.env.AYC_COMMIT ?? 'dev',
    uptime_s: Math.floor((Date.now() - startedAt) / 1000),
    db,
  });
}
