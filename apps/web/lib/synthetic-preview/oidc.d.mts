// The sign-in service of the preview with invented data. Never on a hospital installation.
// Types only: the code and the reasons are in oidc.mjs; a change there is made here too.
export const SYNTHETIC_CELL_ID: string;
export const SYNTHETIC_TENANT_ID: string;
export const SYNTHETIC_FACILITY_ID: string;
export function syntheticInProcessEnabled(env?: NodeJS.ProcessEnv): boolean;
export function getSyntheticDiscovery(): {
  issuer: string;
  authorization_endpoint: string;
  token_endpoint: string;
  jwks_uri: string;
};
export function getSyntheticJwks(): {keys: Record<string, unknown>[]};
export function issueSyntheticAuthCode(args: {
  roleId?: string;
  persona?: string;
  clientId: string;
  redirectUri: string;
  codeChallenge: string;
}): string;
export function decodeSyntheticToken(token: string): Record<string, unknown> | null;
export function handleSyntheticTokenPost(
  bodyText: string,
  env?: NodeJS.ProcessEnv,
): {status: number; body: Record<string, unknown>};
