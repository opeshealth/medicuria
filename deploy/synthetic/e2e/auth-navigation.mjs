/** Gives the browser a readable page instead of a raw error during sign-in on the synthetic stack. The cookies that end a session are kept. */
import {authNavigationError} from "../../../apps/web/lib/auth-navigation-error.mjs";

export const WEB_HOST = (process.env.MEDICURIA_SYNTHETIC_WEB_HOST || "web-synthetic.test").toLowerCase();

export function writeAuthNavigationError(request, response, status, upstream = {}) {
  if (request.headers.host?.split(":")[0].toLowerCase() !== WEB_HOST) return false;
  const page = authNavigationError(request.url?.split("?")[0], new Headers(request.headers), status);
  if (!page) return false;
  const {body, headers} = page;
  // Preserve upstream session cleanup and retry guidance on error responses.
  for (const name of ["set-cookie", "retry-after", "www-authenticate", "strict-transport-security"]) {
    if (upstream[name] !== undefined) headers[name] = upstream[name];
  }
  response.writeHead(status, headers);
  response.end(body);
  return true;
}
