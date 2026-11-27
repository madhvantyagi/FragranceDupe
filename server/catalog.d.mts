import type { IncomingMessage, ServerResponse } from 'node:http';

interface CatalogPool {
  end(): Promise<void>;
  query(sql: string, params: unknown[]): Promise<{ rows: Record<string, unknown>[] }>;
}
export function catalogPool(connectionString?: string): CatalogPool | null;
export function createCatalog(pool?: CatalogPool | null, options?: {
  verifySession?: ReturnType<typeof import('./session.mjs').createSessionVerifier>;
}): (req: IncomingMessage, res: ServerResponse, next: () => void) => Promise<void>;
