/** One picture of the icon in every shape and size, on light and dark: node apps/workforce-mobile/tools/icon-sheet.mjs <out.png> */
import sharp from 'sharp';
import { BLUE, mark } from './make-icons.mjs';

const W = 1440, H = 1580, sizes = [48, 72, 96, 192];
const parts = [], words = [];
const text = (x, y, s, fill, size = 20, w = 500) => words.push(`<text x="${x}" y="${y}" font-family="Inter, Segoe UI, Arial" font-size="${size}" font-weight="${w}" fill="${fill}">${s}</text>`);
const shape = { Round: 0.5, Rounded: 0.225, Square: 0 };
/** Android shows the middle 72 of 108 of the adaptive layers. */
const visible = async (n, share, ink, bg) => sharp(await sharp(await (await mark(share, { bg, ink })).toBuffer()).extract({ left: 171, top: 171, width: 682, height: 682 }).toBuffer()).resize(n, n).png().toBuffer();
async function cut(buf, n, r) {
  const m = Buffer.from(`<svg width="${n}" height="${n}"><rect width="${n}" height="${n}" rx="${n * r}"/></svg>`);
  return sharp(buf).ensureAlpha().composite([{ input: m, blend: 'dest-in' }]).png().toBuffer();
}
for (const [col, dark] of [[0, false], [720, true]]) {
  const fg = dark ? '#F3F7F9' : '#051F33';
  text(col + 40, 56, dark ? 'On dark' : 'On light', fg, 28, 700);
  let y = 90;
  for (const [name, r] of Object.entries(shape)) {
    text(col + 40, y + 24, name, fg);
    let x = col + 150;
    for (const n of sizes) { parts.push({ input: await cut(await visible(n, 0.5, '#FFFFFF', BLUE), n, r), left: x, top: y + 192 - n }); text(x, y + 214, String(n), fg, 15); x += n + 28; }
    y += 240;
  }
  text(col + 40, y + 24, 'One colour', fg);
  parts.push({ input: await cut(await visible(96, 0.5, dark ? '#C3D2E0' : '#073656', dark ? '#0E3A5A' : '#E8F0FE'), 96, 0.5), left: col + 190, top: y });
  text(col + 320, y + 24, 'Notification', fg);
  parts.push({ input: await sharp(await (await mark(0.86, { size: 96, ink: dark ? '#FFFFFF' : '#0B5FA5' })).toBuffer()).resize(48, 48).png().toBuffer(), left: col + 450, top: y });
}
text(40, 960, '512 (iPhone, iPad, store)', '#051F33');
parts.push({ input: await cut(await sharp(await (await mark(0.66, { bg: BLUE })).toBuffer()).resize(512, 512).toBuffer(), 512, 0.225), left: 40, top: 985 });
text(760, 960, 'Opening screen', '#F3F7F9');
const splash = await sharp({ create: { width: 270, height: 512, channels: 4, background: BLUE } }).composite([{ input: await sharp(await (await mark(0.72)).toBuffer()).resize(130, 130).toBuffer(), gravity: 'centre' }]).png().toBuffer();
parts.push({ input: splash, left: 760, top: 985 });
const base = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><rect width="${W}" height="${H}" fill="#FFFFFF"/><rect x="720" width="720" height="${H}" fill="#101418"/>${words.join('')}</svg>`;
await sharp(Buffer.from(base)).composite(parts).png().toFile(process.argv[2]);
