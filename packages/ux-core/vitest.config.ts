/** Test settings of the shared interface parts. One copy of React is used for everything. */
import path from 'node:path';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// npm workspaces hoist packages to the root node_modules; the web app may also keep its own pinned copy in apps/web/node_modules.
// Tests take the root copy first: @testing-library/react is loaded from the root and renders with the root react-dom, and a second
// React copy for the components would break every hook ("Invalid hook call").
const webModules = path.resolve(__dirname, '../../apps/web/node_modules');
const rootModules = path.resolve(__dirname, '../../node_modules');
const pkg = (name: string) => [rootModules, webModules].map((dir) => path.resolve(dir, name)).find((dir) => existsSync(dir)) ?? path.resolve(rootModules, name);

export default defineConfig({
  // React 19 automatic JSX for the .tsx tests (the package tsconfig covers src/*.ts only, so it does not set jsx for them).
  oxc: { jsx: { runtime: 'automatic' } },
  resolve: {
    alias: {
      react: pkg('react'),
      'react-dom': pkg('react-dom'),
      'lucide-react': pkg('lucide-react'),
      'next/link': path.resolve(__dirname, 'tests/mocks/next-link.tsx'),
      'next/navigation': path.resolve(__dirname, 'tests/mocks/next-navigation.ts'),
    },
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.{ts,tsx}'],
    clearMocks: true,
    restoreMocks: true,
  },
});
