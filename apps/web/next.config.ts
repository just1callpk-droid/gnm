import type { NextConfig } from 'next';

const config: NextConfig = {
  output: 'standalone',
  poweredByHeader: false,
  async headers() {
    return [{
      source: '/(.*)',
      headers: [
        { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
        { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
        { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
      ],
    }];
  },
  async rewrites() {
    return {
      beforeFiles: [],
      afterFiles: [],
      fallback: [
        {
          source: '/_next/static/:path*',
          destination: '/reference-assets/_next/static/:path*',
        },
      ],
    };
  },
  images: {
    remotePatterns: [
      // Product media in Cloudflare R2 (public development URL; swap for the custom media domain later).
      { protocol: 'https', hostname: '*.r2.dev' },
      { protocol: 'https', hostname: 'static-assets-prod.fnp.ae' },
      { protocol: 'https', hostname: 'www.fnp.ae' },
    ],
  },
};

export default config;
