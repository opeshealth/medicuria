/** The printed page of a drawn document: letterhead from the hospital's settings, facts, table, totals, signatures. Every word is escaped. */
import { qrSvg } from './qr';

export type Paper = { /** What a scanner reads: a reference, never a name. */ qr?: string; title: string; paper: string; number?: string; facts: [string, string][]; head: string[]; lines: string[][]; totals: [string, string][]; text: string[]; signs: string[]; footer: string };
export type Letterhead = { name: string | null; address: string | null; city: string | null; phone: string | null; email: string | null; sealUri: string | null };

const x = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const SIZE: Record<string, string> = { A4: 'A4', A5: 'A5', '80 mm': '80mm 200mm', Label: '100mm 75mm' };
/** The drawing writes some papers in two languages ("Label|Étiquette"). */
export const paperOf = (paper: string) => paper.split('|')[0];

export function documentHtml(d: Paper, h: Letterhead, lang: 'en' | 'fr'): string {
  const paper = paperOf(d.paper), small = paper === '80 mm' || paper === 'Label';
  const contact = [h.address, h.city, h.phone, h.email].filter((v): v is string => !!v).map(x).join(' · ');
  return `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><title>${x(d.title)}</title><style>
@page{size:${SIZE[paper] ?? 'A4'};margin:${small ? '4mm' : '15mm'}}*{box-sizing:border-box}
body{font-family:Inter,Helvetica,Arial,sans-serif;font-size:${small ? 10 : 12}px;color:#051F33;margin:0}
header{text-align:center;border-bottom:1px solid #D9E0E7;padding-bottom:8px;margin-bottom:12px}header img{height:${small ? 40 : 64}px}header b{display:block;font-size:${small ? 13 : 17}px}
h1{font-size:${small ? 13 : 18}px;margin:0 0 4px}dl{margin:8px 0}dl div{display:flex;justify-content:space-between;gap:12px;padding:4px 0;border-bottom:1px solid #D9E0E7}dt{color:#526174}dd{margin:0;text-align:right}
table{width:100%;border-collapse:collapse;margin:10px 0}th,td{border:1px solid #D9E0E7;padding:5px;text-align:left;vertical-align:top}th{background:#F3F7F9}thead{display:table-header-group}tr{page-break-inside:avoid}
.signs{display:flex;gap:24px;margin-top:48px}.signs div{flex:1;border-top:1px solid #526174;padding-top:4px;color:#526174}footer{margin-top:16px;color:#526174;font-size:10px}
</style></head><body><header>${h.sealUri ? `<img src="${x(h.sealUri)}" alt="">` : ''}${h.name ? `<b>${x(h.name)}</b>` : ''}${contact ? `<small>${contact}</small>` : ''}</header>
<h1>${x(d.title)}</h1>${d.number ? `<p>${x(d.number)}</p>` : ''}
${d.facts.length ? `<dl>${d.facts.map(([k, v]) => `<div><dt>${x(k)}</dt><dd>${x(v)}</dd></div>`).join('')}</dl>` : ''}
${d.qr ? `<div style="width:${small ? 28 : 40}mm">${qrSvg(d.qr)}</div>` : ''}
${d.text.map((p) => `<p>${x(p)}</p>`).join('')}
${d.lines.length ? `<table>${d.head.length ? `<thead><tr>${d.head.map((c) => `<th>${x(c)}</th>`).join('')}</tr></thead>` : ''}<tbody>${d.lines.map((l) => `<tr>${l.map((c) => `<td>${x(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>` : ''}
${d.totals.length ? `<dl>${d.totals.map(([k, v]) => `<div><dt><b>${x(k)}</b></dt><dd><b>${x(v)}</b></dd></div>`).join('')}</dl>` : ''}
${d.signs.length ? `<div class="signs">${d.signs.map((s) => `<div>${x(s)}</div>`).join('')}</div>` : ''}<footer>${x(d.footer)}</footer></body></html>`;
}
