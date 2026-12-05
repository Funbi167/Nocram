import * as Sentry from '@sentry/nextjs';
import { Prisma } from '@prisma/client';
import { NextRequest, NextResponse } from 'next/server';
import { ZodError, ZodType, z } from 'zod';
import { AppError, Errors } from './errors';

type Handler<P> = (req: NextRequest, ctx: { params: P }) => Promise<Response>;

/** Wraps a route handler with consistent JSON error handling. Success: { data }, error: { error: { code, message, details? } } */
export function route<P = Record<string, never>>(handler: Handler<P>) {
  return async (req: NextRequest, ctx: { params: P }): Promise<Response> => {
    try {
      return await handler(req, ctx);
    } catch (err) {
      return errorResponse(err);
    }
  };
}

export function ok<T>(data: T, status = 200, headers?: Record<string, string>) {
  return NextResponse.json({ data }, { status, headers });
}

export function errorResponse(err: unknown): NextResponse {
  if (err instanceof ZodError) {
    return NextResponse.json(
      {
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Request validation failed.',
          // Paths + messages only; never echo submitted values (could contain passwords).
          details: err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
        },
      },
      { status: 400 },
    );
  }
  if (err instanceof AppError) {
    if (err.status >= 500) Sentry.captureException(err, { tags: { code: err.code } });
    return NextResponse.json(
      { error: { code: err.code, message: err.message, ...(err.details !== undefined ? { details: err.details } : {}) } },
      { status: err.status, headers: err.headers },
    );
  }
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === 'P2002') return errorResponse(Errors.conflict('A record with these values already exists.'));
    if (err.code === 'P2025') return errorResponse(Errors.notFound());
    if (err.code === 'P2003') return errorResponse(Errors.badRequest('Referenced record does not exist.', 'INVALID_REFERENCE'));
  }
  // Unknown: report to Sentry (scrubbed), log only the error name, return a generic message.
  Sentry.captureException(err);
  console.error('[api] unhandled error:', err instanceof Error ? err.name : typeof err);
  return NextResponse.json(
    { error: { code: 'INTERNAL_ERROR', message: 'Something went wrong. Please try again.' } },
    { status: 500 },
  );
}

const MAX_BODY_BYTES = 32 * 1024;

export async function readJson<S extends ZodType>(req: NextRequest, schema: S): Promise<z.infer<S>> {
  const ct = req.headers.get('content-type') ?? '';
  if (!ct.toLowerCase().includes('application/json')) {
    throw new AppError(415, 'UNSUPPORTED_MEDIA_TYPE', 'Content-Type must be application/json.');
  }
  const declared = Number(req.headers.get('content-length') ?? 0);
  if (declared > MAX_BODY_BYTES) throw Errors.tooLarge();
  const text = await req.text();
  if (Buffer.byteLength(text, 'utf8') > MAX_BODY_BYTES) throw Errors.tooLarge();
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    throw Errors.badRequest('Request body must be valid JSON.', 'INVALID_JSON');
  }
  return schema.parse(body);
}

export function readQuery<S extends ZodType>(req: NextRequest, schema: S): z.infer<S> {
  return schema.parse(Object.fromEntries(req.nextUrl.searchParams.entries()));
}

export function readParams<S extends ZodType>(params: unknown, schema: S): z.infer<S> {
  return schema.parse(params);
}

export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export type Pagination = z.infer<typeof paginationSchema>;

export function pageArgs(p: Pagination) {
  return { skip: (p.page - 1) * p.limit, take: p.limit };
}

export function paginated<T>(items: T[], total: number, p: Pagination) {
  return { items, pagination: { page: p.page, limit: p.limit, total, totalPages: Math.max(1, Math.ceil(total / p.limit)) } };
}
