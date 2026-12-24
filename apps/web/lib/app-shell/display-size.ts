/**
 * How large the staff pages are shown on a desktop (setting m29.display.pageSize): "drawn", the size of the owner's drawings, which fit their
 * 1672 px page to the window; or "large", the sizes before that. Read on the server for each page, so the first picture is already right and a
 * change needs a new value and a restart of the web server, not a release. Phones, tablets and bedside screens are never made smaller (globals.css).
 */
export type DisplaySize="drawn"|"large";
export function displaySize(env:Record<string,string|undefined>=process.env):DisplaySize{
 return env.MEDICURIA_DISPLAY_SIZE?.trim().toLowerCase()==="large"?"large":"drawn";
}
