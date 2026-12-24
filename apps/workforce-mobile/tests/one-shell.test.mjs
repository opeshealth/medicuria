/** The app has one shell only. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const root = new URL('../app/(staff)/', import.meta.url);
const pages = readdirSync(root, { recursive: true }).map(String).filter((f) => f.endsWith('.tsx') && f !== '_layout.tsx');

test('the app has one shell: no page draws its own menu, bottom bar or top bar colours', () => {
  assert.ok(pages.length > 80);
  for (const f of pages) assert.doesNotMatch(readFileSync(new URL(f.replaceAll('\\', '/'), root), 'utf8'), /StaffTabBar|ConsoleRail|headerStyle|headerTintColor|<Tabs\b|<Drawer\b|<DeskNav\b/, f);
});

test('a wrong address leads home, not to the router’s own English page', () => {
  assert.match(readFileSync(new URL('../app/+not-found.tsx', import.meta.url), 'utf8'), /<Redirect href="\/" \/>/);
});
