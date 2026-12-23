/**
 * Draws the app's icons from the approved Medicuria mark (docs/brand/medicuria-mark*.svg): the heartbeat M in white on clinical blue,
 * filling the whole square. No border, seal, shadow or gradient. Run from the repository root: node apps/workforce-mobile/tools/make-icons.mjs
 * Android masks the adaptive icon itself, so its mark stays inside the 66/108 safe circle.
 */
import sharp from 'sharp';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const out = (f) => fileURLToPath(new URL(`../assets/${f}`, import.meta.url));
const svg = readFileSync(new URL('../../../docs/brand/medicuria-mark.svg', import.meta.url), 'utf8');
/** The M line of the approved mark, exactly as drawn there. */
export const LINE = svg.match(/<path[^>]*stroke[^>]*\sd="([^"]+)"|<path[^>]*\sd="([^"]+)"[^>]*stroke[^>]*>/).slice(1).find(Boolean);
export const BLUE = '#0B5FA5';
const box = svg.match(/viewBox="([^"]+)"/)[1].split(/\s+/).map(Number);
const weight = Number(svg.match(/stroke-width="([\d.]+)"/)[1]);
/** `share`: how much of the canvas width the line takes. The line is centred by its own drawn bounds. */
export async function mark(share, { bg = null, ink = '#FFFFFF', size = 1024 } = {}) {
  const line = (extra) => `<path d="${LINE}" fill="none" stroke="${ink}" stroke-width="${weight}" stroke-linecap="round" stroke-linejoin="round" ${extra}/>`;
  const probe = sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="${box.join(' ')}">${line('')}</svg>`)).trim();
  const { info } = await probe.png().toBuffer({ resolveWithObject: true });
  const u = box[2] / 1024;
  const [w, h, x, y] = [info.width * u, info.height * u, box[0] - info.trimOffsetLeft * u, box[1] - info.trimOffsetTop * u];
  const s = (size * share) / w;
  const t = `translate(${size / 2 - (x + w / 2) * s} ${size / 2 - (y + h / 2) * s}) scale(${s})`;
  return sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}">${bg ? `<rect width="${size}" height="${size}" fill="${bg}"/>` : ''}<g transform="${t}">${line('')}</g></svg>`)).png();
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  // iOS, web and the store: a full square with no transparency (Apple refuses it).
  await (await mark(0.66, { bg: BLUE })).flatten({ background: BLUE }).toFile(out('app-icon.png'));
  await (await mark(0.5)).toFile(out('adaptive-icon.png'));
  await (await mark(0.5)).toFile(out('monochrome-icon.png'));
  await (await mark(0.72)).toFile(out('splash-icon.png'));
  await (await mark(0.86, { size: 96 })).toFile(out('notification-icon.png'));
  await (await mark(0.74, { bg: BLUE, size: 48 })).flatten({ background: BLUE }).toFile(out('favicon.png'));
}
