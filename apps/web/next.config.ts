import type { NextConfig } from 'next';
const nextConfig: NextConfig = {
  serverExternalPackages: ['@electric-sql/pglite'],
  transpilePackages: ['@ayc/content', '@ayc/db'],
  output: 'standalone',
  outputFileTracingIncludes: {
    '/*': ['../../packages/content/courses/**/*.yaml', '../../packages/db/migrations/**/*'],
  },
};
export default nextConfig;
