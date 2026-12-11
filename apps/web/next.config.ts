import type { NextConfig } from 'next';

const apiPort = process.env.API_PORT ?? '4000';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Compression buffers responses, which would hold back Server-Sent Events.
  compress: false,
  poweredByHeader: false,
  // The shared contract is an ESM workspace package.
  transpilePackages: ['@docchat/shared'],
  experimental: {
    // Long answers stream for a while; the default 30s rewrite proxy timeout would cut them off.
    proxyTimeout: 300_000,
    // Uploads go through the rewrite; allow the API's 25 MB limit plus multipart overhead.
    proxyClientMaxBodySize: '30mb',
  },
  async rewrites() {
    // Same origin for the browser, so the API's httpOnly session cookie just works.
    return [{ source: '/api/:path*', destination: `http://localhost:${apiPort}/api/:path*` }];
  },
};

export default nextConfig;
