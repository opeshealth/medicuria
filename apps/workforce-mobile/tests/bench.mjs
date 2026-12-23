/**
 * Runs the app's own page wiring in node: the TypeScript is compiled on the fly, the phone's native parts are blank stand-ins, and
 * `hospital()` answers in place of the network and records what the app asked for and sent. Only for tests.
 */
import { registerHooks, createRequire } from 'node:module';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ts = createRequire(import.meta.url)('typescript');
const NATIVE = /^(react-native($|[-/])|expo($|[-/])|@expo[/-]|@sentry\/|@react-native)/;
const stub = `
const make = () => new Proxy(function(){}, { get: (t, k) => k === '__esModule' ? true : k === 'then' ? undefined : k === 'default' ? proxy : k === Symbol.toPrimitive ? () => '' : k === 'prototype' ? t.prototype : proxy, apply: () => proxy, construct: () => proxy });
const proxy = make();
const store = new Map();
module.exports = new Proxy({}, { has: () => true, ownKeys: () => [], getOwnPropertyDescriptor: () => ({ configurable: true, enumerable: true }), get: (_, k) => ({
  __esModule: true, randomUUID: () => globalThis.crypto.randomUUID(), getRandomBytes: (n) => globalThis.crypto.getRandomValues(new Uint8Array(n)),
  Platform: { OS: 'android', select: (o) => o.android ?? o.native ?? o.default }, StyleSheet: { create: (o) => o, flatten: (o) => o, absoluteFill: {} },
  getItemAsync: async (x) => store.get(x) ?? null, setItemAsync: async (x, v) => { store.set(x, v); }, deleteItemAsync: async (x) => { store.delete(x); },
  getLocales: () => [{ languageCode: 'en' }], AppState: { addEventListener: () => ({ remove() {} }), currentState: 'active' },
}[k] ?? proxy) });`;
const TRY = ['.ts', '.tsx', '.js', '.json', '/index.ts', '/index.tsx'];
registerHooks({
  resolve(spec, ctx, next) {
    if (NATIVE.test(spec)) return { url: 'stub:native', shortCircuit: true, format: 'commonjs' };
    if (/\.(png|jpg|ttf)$/.test(spec)) return { url: 'stub:native', shortCircuit: true, format: 'commonjs' };
    if (/^\.{1,2}\//.test(spec) && ctx.parentURL?.startsWith('file:')) {
      const base = fileURLToPath(new URL(spec, ctx.parentURL));
      if (!/\.(ts|tsx|js|mjs|cjs|json)$/.test(spec) || !existsSync(base)) for (const e of TRY) if (existsSync(base + e)) return { url: pathToFileURL(base + e).href, shortCircuit: true, format: 'commonjs' };
    }
    return next(spec, ctx);
  },
  load(url, ctx, next) {
    if (url === 'stub:native') return { format: 'commonjs', source: stub, shortCircuit: true };
    if (url.startsWith('file:') && /\.tsx?$/.test(url) && !url.includes('/node_modules/')) {
      const out = ts.transpileModule(readFileSync(fileURLToPath(url), 'utf8'), { fileName: url, compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } });
      return { format: 'commonjs', source: out.outputText, shortCircuit: true };
    }
    return next(url, ctx);
  },
});
globalThis.__DEV__ = false;
process.env.EXPO_PUBLIC_MEDICURIA_SERVER = 'https://hospital.test';
process.env.EXPO_PUBLIC_MEDICURIA_CLIENT_ID = 'c';
process.env.EXPO_PUBLIC_MEDICURIA_GATEWAY_AUDIENCE = 'g';

/** Loads one of the app's own files: await app('src/drawn/wire/reception.ts'). */
export const app = (path) => import(new URL(`../${path}`, import.meta.url).href).then((m) => m.default && m.default.__esModule ? m.default : m.default && typeof m.default === 'object' && !m.SCREENS ? { ...m.default, ...m } : m);

/**
 * Answers for the gateway. `routes` maps "GET clinical/clinical/patients" (method, then the part after /api/mobile/v1/, without the
 * query) to a body, to [status, body], or to a function of the request. Anything else answers 404.
 */
export function hospital(routes) {
  const calls = [];
  globalThis.fetch = async (url, init = {}) => {
    const u = new URL(url), method = init.method ?? 'GET', path = u.pathname.replace(/^\/api\/mobile\/v1\//, '');
    const call = { method, path, query: Object.fromEntries(u.searchParams), body: init.body ? JSON.parse(init.body) : undefined, key: init.headers?.['Idempotency-Key'] };
    calls.push(call);
    let r = routes[`${method} ${path}`];
    if (typeof r === 'function') r = r(call);
    if (r === 'no answer') throw new TypeError('Network request failed');
    const [status, body] = Array.isArray(r) && typeof r[0] === 'number' && r.length === 2 ? r : r === undefined ? [404, { message: 'not found' }] : [200, r];
    return { ok: status < 400, status, text: async () => (body === undefined ? '' : JSON.stringify(body)) };
  };
  return calls;
}
export const ctx = (desk, lang = 'en') => ({ desk, lang, userId: 'staff-1' });
export const KEY = '3b241101-e2bb-4255-8caf-4136c566a0f0';
