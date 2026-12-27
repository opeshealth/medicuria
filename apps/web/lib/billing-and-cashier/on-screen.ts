/**
 * The drawn "On screen" view of a stored document copy (owner's drawing 1-cashier-billing-finance.html, mc-inapp):
 * the same stored content, read in the app instead of as paper. The letterhead, rules, signature blocks, footer,
 * verification band, watermark marks and every image or script are dropped, exactly as the drawing drops them
 * (.cx-brand/.cx-foot/.cx-signs in the drawing; .lh-head/.lh-foot/.lh-signs/.lh-band/.lh-mark in the copies the
 * billing service stores). What remains is the document's own title and body, restyled by the .mcv classes.
 * Nothing here re-renders business data: the only source is the stored copy's own HTML.
 */
const DROP = [
  ".wm,.lh-mark,.pv-mark,.mark", // watermark / duplicate marks
  "header.head,.lh-head,header", // letterhead
  ".rule,.lh-rule", // letterhead rule
  ".signs,.lh-signs,.cx-signs", // signature blocks
  "footer,.foot,.lh-foot,.cx-foot", // footer (confidentiality, verification code, copy and page numbers stay on paper)
  ".cx-brand,.ph-lh,.lh-band,.band", // brand strip and bottom band
  ".mc-lh-top,.mc-lh-wm,.mc-lh-signs,.mc-lh-bottom", // the same parts of the universal letterhead (components/print/letterhead-model.ts)
  "svg,img,canvas,script,style,link,meta,iframe,object,embed,form,video,audio,source",
].join(",");

const STRIP_ATTRS = ["style", "id", "onclick", "href", "src", "action", "formaction", "xlink:href"];

/** Stored-copy HTML -> the inert fragment shown in the On screen view. Pure string work in the browser; scripts never run (DOMParser does not execute them and they are removed). */
export function onScreenHtml(storedHtml: string): string {
  if (typeof DOMParser === "undefined" || !storedHtml) return "";
  const doc = new DOMParser().parseFromString(storedHtml, "text/html");
  const root = (doc.querySelector("article[data-doc]") ?? doc.body) as HTMLElement | null;
  if (!root) return "";
  const clone = root.cloneNode(true) as HTMLElement;
  // A copy made without an approved template carries a "not official" line outside the article: it must stay visible.
  const notice = root === doc.body ? null : doc.querySelector("[data-not-official]");
  if (notice?.textContent?.trim()) {
    const strong = doc.createElement("p");
    const b = doc.createElement("strong");
    b.textContent = notice.textContent.trim();
    strong.appendChild(b);
    clone.insertBefore(strong, clone.firstChild);
  }
  clone.querySelectorAll(DROP).forEach((e) => e.remove());
  clone.querySelectorAll("*").forEach((e) => {
    for (const a of STRIP_ATTRS) e.removeAttribute(a);
    for (const name of [...e.getAttributeNames()]) if (name.toLowerCase().startsWith("on")) e.removeAttribute(name);
  });
  for (const a of STRIP_ATTRS) clone.removeAttribute(a);
  return clone.innerHTML;
}
