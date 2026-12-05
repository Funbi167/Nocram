export class AppError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
    public readonly headers?: Record<string, string>,
  ) {
    super(message);
    this.name = 'AppError';
  }
}

export const Errors = {
  unauthorized: (msg = 'Authentication required.') => new AppError(401, 'UNAUTHORIZED', msg),
  forbidden: (msg = 'You do not have access to this resource.') => new AppError(403, 'FORBIDDEN', msg),
  // Used for both "missing" and "not yours" so resource existence is not leaked (IDOR hardening).
  notFound: (what = 'Resource') => new AppError(404, 'NOT_FOUND', `${what} not found.`),
  conflict: (msg: string, code = 'CONFLICT') => new AppError(409, code, msg),
  badRequest: (msg: string, code = 'BAD_REQUEST', details?: unknown) => new AppError(400, code, msg, details),
  tooLarge: () => new AppError(413, 'PAYLOAD_TOO_LARGE', 'Request body is too large.'),
  rateLimited: (msg: string, details: { limit: number; resetsAt: string; retryAfterSeconds: number }) =>
    new AppError(429, 'RATE_LIMITED', msg, details, {
      'Retry-After': String(details.retryAfterSeconds),
      'X-RateLimit-Limit': String(details.limit),
      'X-RateLimit-Remaining': '0',
      'X-RateLimit-Reset': details.resetsAt,
    }),
};
