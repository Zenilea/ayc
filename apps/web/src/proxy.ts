import { NextResponse, type NextRequest } from 'next/server';
import { isAuthorized } from './lib/auth';
import { apiRequestFailure, isAllowedHostHeader } from './lib/request-guard';
export function proxy(request: NextRequest) {
  const host = request.headers.get('host');
  if (!isAllowedHostHeader(host))
    return new NextResponse('Misdirected Request', {
      status: 421,
      headers: { 'content-type': 'text/plain; charset=utf-8' },
    });
  const apiFailure = apiRequestFailure(
    request.method,
    request.nextUrl.pathname,
    request.headers,
    host,
  );
  if (apiFailure === 403) return new NextResponse('Forbidden', { status: 403 });
  if (apiFailure === 415)
    return new NextResponse('Unsupported Media Type', { status: 415 });
  if (request.nextUrl.pathname === '/api/health') return NextResponse.next();
  if (!isAuthorized(request))
    return new NextResponse('Forbidden', { status: 403 });
  return NextResponse.next();
}
export const config = { matcher: '/:path*' };
