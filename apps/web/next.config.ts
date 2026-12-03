import type { NextConfig } from 'next';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import type catalogShape from './lib/app-shell/catalog.json';

const catalog: typeof catalogShape = JSON.parse(readFileSync(join(__dirname, 'lib/app-shell/catalog.json'), 'utf8'));

const workstationRedirects = catalog.groups.flatMap(group => group.modules.flatMap(module =>
  module.screens.flatMap(screen => 'legacyRoute' in screen && typeof screen.legacyRoute === 'string'
    ? [{source: screen.legacyRoute, destination: screen.route, permanent: false}] : [])
));
const nextConfig: NextConfig = { transpilePackages: ['@medicuria/ux-core'], reactStrictMode: true, serverExternalPackages: ['pg'], redirects: async () => workstationRedirects };
export default nextConfig;
