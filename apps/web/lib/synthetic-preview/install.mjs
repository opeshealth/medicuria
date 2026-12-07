/**
 * Installs the in-process synthetic preview fetch interceptor ONLY when
 * MEDICURIA_DEMO_LOGIN=true, MEDICURIA_OPS_OIDC_ISSUER=https://oidc-synthetic.test,
 * no production OIDC issuer is set, and MEDICURIA_SYNTHETIC_IN_PROCESS=true.
 */
import {syntheticInProcessEnabled} from "./oidc.mjs";
import {handleSyntheticFetch} from "./backend.mjs";

export function installSyntheticPreviewFetch() {
  if (!syntheticInProcessEnabled(process.env)) return false;
  const g = globalThis;
  if (g.__medicuriaSyntheticFetchInstalled) return true;
  const originalFetch = g.fetch.bind(g);
  g.fetch = async function syntheticPreviewFetch(input, init) {
    if (syntheticInProcessEnabled(process.env)) {
      const handled = await handleSyntheticFetch(input, init);
      if (handled) return handled;
    }
    return originalFetch(input, init);
  };
  g.__medicuriaSyntheticFetchInstalled = true;
  return true;
}
