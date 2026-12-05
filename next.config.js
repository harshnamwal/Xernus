/** @type {import('next').NextConfig} */
const cspHeader = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' https://va.vercel-scripts.com",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self' https://vitals.vercel-insights.com",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

const cdnCacheHeader = 'public, s-maxage=86400, stale-while-revalidate=604800';

const nextConfig = {
  output: 'standalone',
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: '/(results|colleges/.*)',
        headers: [
          {
            key: 'Cache-Control',
            value: cdnCacheHeader,
          },
          {
            key: 'CDN-Cache-Control',
            value: cdnCacheHeader,
          },
          {
            key: 'Vercel-CDN-Cache-Control',
            value: cdnCacheHeader,
          },
        ],
      },
      {
        source: '/api/(eligible|institutes|meta)',
        headers: [
          {
            key: 'Cache-Control',
            value: cdnCacheHeader,
          },
          {
            key: 'CDN-Cache-Control',
            value: cdnCacheHeader,
          },
          {
            key: 'Vercel-CDN-Cache-Control',
            value: cdnCacheHeader,
          },
        ],
      },
      {
        source: '/(.*)',
        headers: [
          {
            key: 'Content-Security-Policy',
            value: cspHeader,
          },
          {
            key: 'X-Content-Type-Options',
            value: 'nosniff',
          },
          {
            key: 'Referrer-Policy',
            value: 'strict-origin-when-cross-origin',
          },
          {
            key: 'Permissions-Policy',
            value: 'camera=(), microphone=(), geolocation=()',
          },
          {
            key: 'X-Frame-Options',
            value: 'DENY',
          },
        ],
      },
    ];
  },
};

module.exports = nextConfig;
