/**
 * How large the staff pages are shown on a desktop (setting m29.display.pageSize): "drawn", the size of the owner's drawings, which fit their
 * 1672 px page to the window; or "large", the sizes before that. Read on the server for each page (read-public-identity.ts), so the first picture
 * is already right; a change on the settings page is seen within a minute or two. MEDICURIA_DISPLAY_SIZE is the value until somebody chooses. Phones, tablets and bedside screens are never made smaller (globals.css).
 */
export type DisplaySize="drawn"|"large";
export function displaySize(env:Record<string,string|undefined>=process.env):DisplaySize{
 return env.MEDICURIA_DISPLAY_SIZE?.trim().toLowerCase()==="large"?"large":"drawn";
}
