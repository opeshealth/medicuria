// One colour list for the platform: apps/web/app/globals.css. The drawings (docs/drawings) write each colour by hand; the generated sheets
// (styles/drawn) read the list instead. Used by tools/scope-drawing-css.mjs, so a rerun and its --check keep it so.
// The sheets read the --light-* names, not --danger and the rest: a drawn page is light on purpose, and those change in the dark theme.
// Not on the list, so left as drawn: greys, --selected-bg and link blue (selection), #14667F and #0A4A72 (sidebar, hover), chart series, --violet,
// --orange, --amber-ring, focus rings, the pale red "copy" watermark (rgba), and pictures (url()).

/** The list itself, as the drawings write it. */
const LISTED = {
  "#073656": "navy",
  "#B42318": "danger", "#FDECEC": "danger-bg", "#C47B7B": "danger-border", "#912018": "danger-hover",
  "#854D0E": "warning", "#FFF4D6": "warning-bg", "#B28A48": "warning-border",
  "#166534": "success", "#E8F5EC": "success-bg", "#72A483": "success-border",
  "#174EA6": "info", "#EAF2FF": "info-bg", "#759BC6": "info-border",
};
/** Other shades the drawings use for the same meaning: they become the listed colour. */
const NEAR = {
  "#C62828": "danger", "#9B1C1C": "danger", "#8A1C13": "danger", "#E3B4AF": "danger-border",
  "#92400E": "warning", "#8A4B00": "warning", "#8A5300": "warning", "#7A5200": "warning", "#FFF4E0": "warning-bg", "#E7B75F": "warning-border",
  "#146C43": "success", "#8FBF9F": "success-border",
};
/** Colours that have another use elsewhere, but carry a meaning on these labels (docs/drawings/COLOURS.md): routine and under way are blue, STAT is red. */
const BY_LABEL = [
  {label: /\.(rou|rou\.pill|ds-pill\.i|Normal|info|Routine|Verifying|w\.[bn])$/,
    ink: "info", ground: "info-bg", from: /#0B3A7E|#0B4AA2|#073656|#E8F0FE|var\(--(?:navy|selected-bg)\)/gi},
  {label: /\.STAT$/, ink: "danger", ground: "danger-bg", from: /#5B21B6|#F1E9FE/gi},
];
const token = (name) => `var(--light-${name})`;

export function readTheList(tree) {
  tree.walkDecls((d) => {
    if (/url\(/i.test(d.value)) return;
    const on = d.parent.selectors && BY_LABEL.find((l) => d.parent.selectors.every((s) => l.label.test(s)));
    if (on && /^(color|background)$/.test(d.prop)) d.value = d.value.replace(on.from, token(d.prop === "color" ? on.ink : on.ground));
    d.value = d.value.replace(/#[0-9a-f]{3,8}\b/gi, (hex) => {
      const name = LISTED[hex.toUpperCase()] ?? NEAR[hex.toUpperCase()];
      return name ? token(name) : hex;
    });
  });
}

/** Left as drawn: sheet 22 whole, and the sign-in gate and first button rules of sheet 2. The Java sign-in service carries exact copies of them
 *  (DrawnSheetTest, tools/build-signin-gate-css.mjs), and its pages do not load globals.css. */
export const SIGN_IN_SHEET = "22";
/** `plain` and `listed` are the same sheet, line for line. */
export function keepSignInLines(plain, listed) {
  const before = plain.split("\n"), after = listed.split("\n");
  if (before.length !== after.length) throw new Error("the colour list changed the number of lines");
  return before.map((line, i) => {
    if (line.includes("#gate")) return line;
    // The gate copies the line of the filled button; the platform's own buttons read the list from the line after it (same weight, so it wins).
    if (line.startsWith(".dw-2 .sm.p{") && line !== after[i]) {
      const [, p, rest] = /^(\.dw-2 \.sm\.p\{[^}]*\})(.*?)\r?$/.exec(after[i]);
      return `${line}\n${rest}${p}${line.endsWith("\r") ? "\r" : ""}`;
    }
    return after[i];
  }).join("\n");
}
