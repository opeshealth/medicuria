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
