import { NextResponse, type NextRequest } from 'next/server';
import { isAuthorized } from './src/lib/auth';
export function middleware(request: NextRequest) {
  if (request.nextUrl.pathname === '/api/health') return NextResponse.next();
  if (!isAuthorized(request)) return new NextResponse('Forbidden', { status: 403 });
  return NextResponse.next();
}
export const config = { matcher: '/:path*' };
