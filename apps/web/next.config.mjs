import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const dir = path.dirname(fileURLToPath(import.meta.url));
const catalog = JSON.parse(readFileSync(path.join(dir, 'lib/app-shell/catalog.json'), 'utf8'));
const publicRoutes = JSON.parse(readFileSync(path.join(dir, 'lib/app-shell/public-page-routes.json'), 'utf8'));

const modules = catalog.groups.flatMap((g) => g.modules);
const screens = [...catalog.shared.screens, ...modules.flatMap((m) => m.screens)];
const roleHomes = {
  ...Object.fromEntries(modules.map((m) => [m.id, m.home])),
  ...(catalog.extraHomes || {}),
};

/** @type {import('next').NextConfig} */
const nextConfig = {
  transpilePackages: ['@medicuria/ux-core'],
  serverExternalPackages: ['pg'],
  images: { unoptimized: true },
  typescript: {
    ignoreBuildErrors: true,
  },
  async rewrites() {
    const rules = [];

    // 1. Canonical human-readable role homes -> /workforce?area=<id>
    for (const [area, home] of Object.entries(roleHomes)) {
      if (typeof home === 'string' && home.startsWith('/workforce/') && home !== '/workforce') {
        rules.push({ source: home, destination: `/workforce?area=${encodeURIComponent(area)}` });
      }
    }

    // 2. Billing settings path
    rules.push({ source: '/workforce/billing/settings', destination: '/workforce/revenue/billing?screen=M19-setup' });

    // 3. All 261 canonical human-readable screen routes -> their implementing App Router route
    for (const s of screens) {
      if (!s.route || !s.id) continue;
      const useLegacy = typeof s.legacyRoute === 'string' && (
        s.legacyRoute.startsWith('/portal/patient?') ||
        s.legacyRoute.startsWith('/workforce/revenue/billing?')
      );
      const dest = useLegacy ? s.legacyRoute : `/workforce/clinical/${s.id}`;
      if (s.route !== dest) {
        rules.push({ source: s.route, destination: dest });
      }
    }

    // 4. Human-readable public catalog, printable & document routes
    const publicTarget = {
      catalog: (id) => `/ui/catalog/${id}`,
      printables: (id) => `/ui/printables/${id}`,
      documents: (id) => `/documents/${id}`,
      portalDocuments: (id) => `/portal/documents/${id}`,
      boundPrintables: (id) => `/workforce/printables/${id}`,
    };
    for (const [kind, buildDest] of Object.entries(publicTarget)) {
      const map = publicRoutes[kind] || {};
      for (const [id, routePath] of Object.entries(map)) {
        const dest = buildDest(id);
        if (typeof routePath === 'string' && routePath !== dest) {
          rules.push({ source: routePath, destination: dest });
        }
      }
    }

    return rules;
  },
};

export default nextConfig;
