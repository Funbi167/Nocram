import * as Sentry from '@sentry/nextjs';

Sentry.init({
  dsn: process.env.SENTRY_DSN,
  enabled: Boolean(process.env.SENTRY_DSN),
  tracesSampleRate: 0.1,
  sendDefaultPii: false,
  // Defense in depth: never ship request bodies, cookies or auth headers (passwords, tokens, prompts) to Sentry.
  beforeSend(event) {
    if (event.request) {
      delete event.request.data;
      delete event.request.cookies;
      if (event.request.headers) {
        for (const h of Object.keys(event.request.headers)) {
          if (/^(authorization|cookie|x-api-key|apikey)$/i.test(h)) delete event.request.headers[h];
        }
      }
    }
    delete event.user;
    return event;
  },
});
