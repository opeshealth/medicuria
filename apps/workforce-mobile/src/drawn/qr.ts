/** A QR code as an SVG picture for a printed page. The squares come from the library behind react-native-qrcode-svg, which the app already carries. */
type Code = { modules: { size: number; data: ArrayLike<number | boolean> } };
// Its inner file has no types and nothing of a browser or a server in it.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { create } = require('qrcode/lib/core/qrcode') as { create(text: string, o: { errorCorrectionLevel: 'L' | 'M' | 'Q' | 'H' }): Code };

/** Four empty squares are kept around the code: readers need them. */
export function qrSvg(text: string): string {
  const { size, data } = create(text, { errorCorrectionLevel: 'M' }).modules, all = size + 8;
  let d = '';
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (data[y * size + x]) d += `M${x + 4} ${y + 4}h1v1h-1z`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${all} ${all}" shape-rendering="crispEdges" role="img" aria-label="QR"><rect width="${all}" height="${all}" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
}
