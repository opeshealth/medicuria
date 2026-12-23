// The files a copied part of the web app needs: the entries and everything they import by a relative path, followed to the end. A hand-kept
// list went out of date with every new import of the sign-in code, and the copied app then failed to build.
import {existsSync, readFileSync, readdirSync, statSync} from "node:fs";
import {dirname, extname, join, relative} from "node:path";

const IMPORT = /(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s*)["'](\.{1,2}\/[^"']+)["']/g;
const ENDINGS = ["", ".ts", ".tsx", ".mjs", ".js", ".json", "/index.ts", "/index.tsx", "/index.mjs"];
const isFile = f => existsSync(f) && statSync(f).isFile();

/** Paths relative to {@code web}, the entries first (a folder stands for every file in it). An import that names no file is left to the build, which says so itself. */
export function neededFiles(web, entries) {
 const seen = new Set(), queue = entries.map(f => join(web, f));
 while (queue.length) {
  const file = queue.shift();
  if (seen.has(file)) continue;
  if (statSync(file).isDirectory()) { queue.push(...readdirSync(file).map(f => join(file, f))); continue; }
  seen.add(file);
  if (![".ts", ".tsx", ".mjs", ".js"].includes(extname(file))) continue;
  for (const [, to] of readFileSync(file, "utf8").matchAll(IMPORT)) {
   const at = ENDINGS.map(e => join(dirname(file), to) + e).find(isFile);
   if (at && !relative(web, at).startsWith("..")) queue.push(at);
  }
 }
 return [...seen].map(f => relative(web, f));
}
