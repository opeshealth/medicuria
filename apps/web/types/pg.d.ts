// Minimal ambient declaration: the workspace does not install @types/pg. Only the pool surface used by the M33 grant-admin route is declared.
declare module "pg" {
  export class Pool {
    constructor(config?: Record<string, unknown>);
    query(text: string, values?: unknown[]): Promise<{ rows: unknown[]; rowCount: number | null }>;
    connect(): Promise<unknown>;
    end(): Promise<void>;
  }
  const pg: { Pool: typeof Pool };
  export default pg;
}
