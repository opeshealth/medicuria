/**
 * What the browser's own print puts on the paper, for every workforce page (PageLetterhead loads it). Three cases:
 *  1. a print preview is open: its paper alone;
 *  2. a receipt or statement sheet (.rsheet) is open: that sheet alone;
 *  3. otherwise: the page as it is read, under the hospital letterhead, without its search boxes and action buttons.
 * Before 22 December 2026 the drawings' print rules hid the whole page in case 3, and Ctrl+P gave a blank sheet (training note T42).
 * A print that builds its own root on the body (price list, pharmacy, laboratory, imaging) marks the body and is left alone.
 * Everything else is taken out of the page (display:none), not only made invisible: invisible content still prints empty pages.
 */
const OWN_ROOT=":not([data-billing-print]):not([data-pharmacy-print]):not([data-lab-print]):not([data-imaging-print])";
/** Takes everything but the paper out of the page, and opens up the boxes around it (columns, padding, scrolling) so it starts at the top left. */
const only=(paper:string,when:string)=>when+" *:not(:has("+paper+")):not("+paper+"):not("+paper+" *){display:none!important}"
 +when+" :has("+paper+"){display:block!important;position:static!important;transform:none!important;inline-size:auto!important;max-inline-size:none!important;block-size:auto!important;max-block-size:none!important;margin:0!important;padding:0!important;border:0!important;background:none!important;overflow:visible!important}";
const PREVIEW="body"+OWN_ROOT+":has(#cx-preview .pv-paper)",SHEET="body"+OWN_ROOT+":not(:has(#cx-preview)):has(.rsheet)";
export const PAGE_PRINT_CSS="@media print{"
 // 1. The open preview: its paper, without the bar, the shading or the on-screen copy.
 +only("#cx-preview .pv-paper",PREVIEW)
 +PREVIEW+" #cx-preview .pv-paper{position:static!important;inline-size:auto!important;block-size:auto!important;max-inline-size:none!important;max-width:none!important;min-height:0!important;margin:0!important;padding:0!important;border:0!important;opacity:1!important;overflow:visible!important}"
 // 2. The open receipt or statement, from the top of the paper and over as many pages as it needs.
 +only(".rsheet",SHEET)
 +SHEET+" .rsheet{position:static!important}"
 // 3. The page as read. Column headings that sort and figures that open a list are buttons, but their words belong on the paper.
 +"[class*=\"dw-\"] :is(.cx-search,.cx-acts,.rc-row-acts,.cx-tabs,.toast,.rc-note-act),[class*=\"dw-\"] :is(a.button-primary,a.button-secondary){display:none!important}"
 +"[class*=\"dw-\"] th button[type=\"button\"]{display:inline!important;padding:0!important;border:0!important;background:none!important;color:inherit!important;font:inherit!important}[class*=\"dw-\"] th button svg{display:none!important}"
 +"[class*=\"dw-\"] button.cx-kpi[type=\"button\"]{display:flex!important}[class*=\"dw-\"] button.cx-line[type=\"button\"]{display:flex!important}"
 +"[class*=\"dw-\"] .cx-tb tr{break-inside:avoid}[class*=\"dw-\"] .cx-tb thead{display:table-header-group}[class*=\"dw-\"] table.cx-tb{break-inside:auto}"
 +"[class*=\"dw-\"] :is(.cx-cols,.cx-donut,.cx-bar2) *{-webkit-print-color-adjust:exact;print-color-adjust:exact}"
 +"}";
