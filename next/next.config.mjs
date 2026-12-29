/** @type {import('next').NextConfig} */
const backendBase = (process.env.BACKEND_INTERNAL_URL || 'http://localhost:8080').replace(/\/$/, '');

const nextConfig = {
  reactStrictMode: true,
  async rewrites() {
    return [
      {
        source: '/api/v1/:path*',
        destination: `${backendBase}/api/v1/:path*`,
      },
      {
        source: '/healthz',
        destination: `${backendBase}/healthz`,
      },
    ];
  },
};

export default nextConfig;
