/**
 * How a list prints, on top of the styles of the engine (owner, 2 January 2027: "remove the glowing effect from any list that has to be printed"): black and
 * strong colours on white paper, nothing pale behind the words. A value with a meaning is bold text in the colour of its meaning (print-colours.ts, every
 * shade at least 4.5 to 1 on white); its word, or its sign, says the same on a black and white printer. Patient documents, receipts and letters keep
 * their own look: every rule here stands under .mp-list, which only a paper of kind "list" has.
 */
const L=".mp-root.mp-list",B=L+"[data-colour=BLACK]";
export const LIST_CSS=[
 L+":not([data-colour=BLACK]){--border:#8A97A5}",
 // No seal and no pale word behind the text.
 L+" :is(.mc-lh-wm,.mp-mark){display:none}",
 L+" .mp-tone{display:inline;padding:0;border:0;border-radius:0;background:none;font-weight:700}",
 L+" .mp-is-critical{color:var(--c-critical);background:none}"+L+" .mp-is-critical::before{content:\"! \";display:inline;min-width:0;margin:0;border-radius:0;background:none;color:inherit}",
 // The black and white choice draws a box round each meaning; a list keeps its words alone there too.
 B+" .mp-tone,"+B+" .mp-tone.mp-is-critical{border:0;background:none;color:#000;font-weight:700}"+B+" .mp-is-critical::before{background:none;color:#000}",
 L+" .mp-warn{padding:6px 10px;border:1.5px solid currentColor;background:none}",
 L+" .mp-t tr.g td{background:none;color:var(--navy);font-weight:700;font-size:calc(var(--fs) + 1px);padding-top:9px;border-top:0;border-bottom:2px solid var(--navy)}",
 L+" .mp-legend{gap:4px 18px}",
 L+" .mp-status{color:var(--navy);font-weight:700}",
 // A list to verify by hand.
 L+" .mp-t.check{border-top:1px solid var(--border);border-left:1px solid var(--border)}"+L+" .mp-t.check :is(th,td){padding:4px 6px;border-right:1px solid var(--border);vertical-align:middle}"+L+" .mp-t.check tbody tr:not(.g) td{height:32px}",
 L+" .mp-square{display:inline-block;width:15px;height:15px;border:1.5px solid var(--print-ink);background:none;vertical-align:middle}",
 L+" .mp-lines{display:block;width:100%}"+L+" .mp-lines p{display:flex;align-items:flex-end;gap:8px;height:26px}"+L+" .mp-lines i{flex:none;font-style:normal;color:var(--print-ink)}"+L+" .mp-lines u{flex:1;border-bottom:1px solid var(--print-ink);text-decoration:none}",
].join("\n");
