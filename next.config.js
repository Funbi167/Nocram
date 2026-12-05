const { withSentryConfig } = require('@sentry/nextjs');

/** @type {import('next').NextConfig} */
const nextConfig = {
  poweredByHeader: false,
  reactStrictMode: true,
  experimental: { instrumentationHook: true },
  // The existing static landing page (index.html + landing.css + script.js + tailwind-config.js) lives at the repo
  // root and is left untouched. `npm run sync:static` copies it into /public so Vercel serves it at "/".
  async rewrites() {
    return { beforeFiles: [{ source: '/', destination: '/index.html' }] };
  },
};

module.exports = withSentryConfig(nextConfig, {
  silent: true,
  org: process.env.SENTRY_ORG,
  project: process.env.SENTRY_PROJECT,
  authToken: process.env.SENTRY_AUTH_TOKEN, // source-map upload only happens when this is set
  disableLogger: true,
  widenClientFileUpload: false,
  sourcemaps: { deleteSourcemapsAfterUpload: true },
});
