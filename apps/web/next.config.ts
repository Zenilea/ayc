import type { NextConfig } from 'next';
const nextConfig: NextConfig = {
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Content-Security-Policy', value: "frame-ancestors 'none'" },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'same-origin' },
        ],
      },
    ];
  },
  serverExternalPackages: ['@electric-sql/pglite'],
  transpilePackages: ['@ayc/content', '@ayc/db'],
  output: 'standalone',
  outputFileTracingIncludes: {
    '/*': [
      '../../packages/content/courses/**/*.yaml',
      '../../packages/db/migrations/**/*',
    ],
  },
};
export default nextConfig;
