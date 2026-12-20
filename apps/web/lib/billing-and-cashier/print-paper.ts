/**
 * Paper size of a stored billing copy shown in the preview frame. The stored copy is never changed on the server: the chosen paper is a print
 * setting put into the frame's own page before the browser prints it.
 */
export type CopyPaper = "A4" | "A4 landscape" | "A5" | "80mm";
const SIZE: Record<CopyPaper, string> = {
  A4: "size:A4;margin:12mm",
  "A4 landscape": "size:A4 landscape;margin:12mm",
  A5: "size:A5;margin:8mm",
  "80mm": "size:80mm 297mm;margin:4mm",
};
const STYLE_ID = "copy-paper-size";

/** The paper the service chose for this copy, or the fallback when an older service names none. */
export function copyPaper(value: unknown, fallback: CopyPaper = "A4"): CopyPaper {
  return typeof value === "string" && Object.hasOwn(SIZE, value) ? (value as CopyPaper) : fallback;
}

/** Sets the page size of the copy in the frame; nothing happens while the frame has no readable page. */
export function applyPaper(frame: HTMLIFrameElement | null, paper: CopyPaper): void {
  const doc = frame?.contentDocument;
  if (!doc?.head || !doc.body) return;
  let style = doc.getElementById(STYLE_ID);
  if (!style) {
    style = doc.createElement("style");
    style.id = STYLE_ID;
    doc.head.appendChild(style);
  }
  style.textContent = "@page{" + SIZE[paper] + "}";
  doc.body.dataset.paper = paper;
}

/** Prints the copy in the frame: on the chosen paper, or on the copy's own paper when none was chosen. */
export function printCopy(frame: HTMLIFrameElement | null, paper: CopyPaper | null): void {
  if (paper) applyPaper(frame, paper);
  frame?.contentWindow?.print();
}
