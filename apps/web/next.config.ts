import type { NextConfig } from 'next';
const nextConfig: NextConfig = { transpilePackages: ['@medicuria/ux-core'], reactStrictMode: true, serverExternalPackages: ['pg'] };
export default nextConfig;
