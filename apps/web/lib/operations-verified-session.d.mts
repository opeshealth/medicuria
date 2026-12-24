// Checks an operations session and returns who it is, never the token.
// Types only: the code and the reasons are in operations-verified-session.mjs; a change there is made here too.
export declare function verifiedOperationsSession(
  token: string,
  options?: {
    issuer?: string;
    audience?: string;
    fetchImpl?: typeof fetch;
    now?: number;
    requiredPermission?: string | null;
  },
): Promise<{ userId: string; scope: string; expiresAt: number }>;
