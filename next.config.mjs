/** @type {import('next').NextConfig} */
const firebaseProjectId = process.env.FIREBASE_PROJECT_ID?.trim();

const nextConfig = {
  output: process.env.DOCKER_BUILD === '1' ? 'standalone' : undefined,
  async rewrites() {
    if (!firebaseProjectId || !/^[a-z0-9-]+$/i.test(firebaseProjectId)) {
      return [];
    }
    return [
      {
        source: '/__/auth/:path*',
        destination: `https://${firebaseProjectId}.firebaseapp.com/__/auth/:path*`,
      },
    ];
  },
};

export default nextConfig;
