import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const webModules = path.resolve(__dirname, '../../apps/web/node_modules');

export default defineConfig({
  resolve: {
    alias: {
      react: path.resolve(webModules, 'react'),
      'react-dom': path.resolve(webModules, 'react-dom'),
      'lucide-react': path.resolve(webModules, 'lucide-react'),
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
