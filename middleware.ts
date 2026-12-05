import { NextRequest, NextResponse } from 'next/server';

/**
 * API perimeter (runs on the edge, so it reads process.env directly):
 *  - CORS: only APP_URL + ALLOWED_ORIGINS may call the API from a browser with credentials.
 *  - CSRF: state-changing requests authenticated by cookies must come from an allowed origin (Origin header check).
 *    Requests authenticated with an Authorization: Bearer token are not CSRF-able (the browser never attaches it
 *    automatically), so they are exempt.
 *  - Security headers + no-store on every API response.
 */
function allowedOrigins(): Set<string> {
  const list = [process.env.APP_URL ?? 'http://localhost:3000', ...(process.env.ALLOWED_ORIGINS ?? '').split(',')]
    .map((s) => s.trim().replace(/\/$/, ''))
    .filter(Boolean);
  return new Set(list);
}

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

function deny(status: number, code: string, message: string) {
  return NextResponse.json({ error: { code, message } }, { status });
}

export function middleware(req: NextRequest) {
  const origin = req.headers.get('origin');
  const allowed = allowedOrigins();
  const originAllowed = !!origin && (allowed.has(origin) || origin === req.nextUrl.origin);

  if (req.method === 'OPTIONS') {
    if (!originAllowed) return deny(403, 'CORS_FORBIDDEN', 'Origin not allowed.');
    return new NextResponse(null, {
      status: 204,
      headers: corsHeaders(origin!, req.headers.get('access-control-request-headers')),
    });
  }

  if (!SAFE_METHODS.has(req.method) && !req.headers.get('authorization')?.toLowerCase().startsWith('bearer ')) {
    if (origin) {
      if (!originAllowed) return deny(403, 'CSRF_ORIGIN_MISMATCH', 'Cross-origin request blocked.');
    } else if (req.headers.get('sec-fetch-site') === 'cross-site') {
      return deny(403, 'CSRF_ORIGIN_MISMATCH', 'Cross-origin request blocked.');
    }
  }

  const res = NextResponse.next();
  if (originAllowed) for (const [k, v] of Object.entries(corsHeaders(origin!, null))) res.headers.set(k, v);
  res.headers.set('Cache-Control', 'no-store');
  res.headers.set('X-Content-Type-Options', 'nosniff');
  res.headers.set('Referrer-Policy', 'no-referrer');
  res.headers.set('X-Frame-Options', 'DENY');
  res.headers.set('Strict-Transport-Security', 'max-age=63072000; includeSubDomains');
  return res;
}

function corsHeaders(origin: string, requestedHeaders: string | null): Record<string, string> {
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Credentials': 'true',
    'Access-Control-Allow-Methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS',
    'Access-Control-Allow-Headers': requestedHeaders ?? 'Content-Type, Authorization',
    'Access-Control-Expose-Headers': 'Retry-After, X-RateLimit-Limit, X-RateLimit-Remaining, X-RateLimit-Reset',
    'Access-Control-Max-Age': '600',
    Vary: 'Origin',
  };
}

export const config = { matcher: '/api/:path*' };
