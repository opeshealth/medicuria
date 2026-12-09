// Audit PM-04: Android FLAG_SECURE on the patient app's window. Screenshots, screen recording, casting to an insecure
// display and the recents (overview) thumbnail show a blank window instead of the patient's record.
// iOS has no window flag for this: the recents snapshot is already covered because Root.tsx hides the portal as soon as
// the app is not 'active'; blocking iOS screenshots and recordings needs the expo-screen-capture package, which is not
// a dependency of this app (owner decision; no package is added here).
// Uses only the config-plugin helpers that ship inside the `expo` package, like app.config.js.
const FLAG = 'android.view.WindowManager.LayoutParams.FLAG_SECURE';
const MARK = '// medicuria: FLAG_SECURE (audit PM-04)';

/** Adds FLAG_SECURE right after super.onCreate(...) in MainActivity (Kotlin or Java). Idempotent. Throws when the
 * template has no onCreate to extend, so a prebuild fails loudly instead of shipping without the protection. */
function addFlagSecure(src, language) {
  if (src.includes(MARK)) return src;
  const kotlin = language !== 'java';
  const line = kotlin ? `window.setFlags(${FLAG}, ${FLAG})` : `getWindow().setFlags(${FLAG}, ${FLAG});`;
  const call = /super\.onCreate\([^)]*\)\s*;?/;
  if (!call.test(src)) throw new Error('withSecureWindow: MainActivity has no super.onCreate(...) call; FLAG_SECURE could not be added');
  return src.replace(call, m => `${m}\n    ${MARK}\n    ${line}`);
}

function withSecureWindow(config) {
  const { withMainActivity } = require('expo/config-plugins');
  return withMainActivity(config, mod => {
    mod.modResults.contents = addFlagSecure(mod.modResults.contents, mod.modResults.language);
    return mod;
  });
}

module.exports = withSecureWindow;
module.exports.addFlagSecure = addFlagSecure;
