import type { PGlite, Transaction } from '@electric-sql/pglite';
export const PLATFORM: string;
export function migrationFiles(): string[];
export function migration(file: string): string;
export interface Stub {
  db: PGlite;
  as<T>(claims: Record<string, unknown> | null, fn: (tx: Transaction) => Promise<T>): Promise<T>;
  emails: { to: string; type: string; path: string }[];
  files: Map<string, { bytes: Buffer; mime: string }>;
  config: { delay: number; emailsLeft: number };
  refresh: Map<string, unknown>;
  listen(port?: number): Promise<number>;
  close(): Promise<void>;
}
export function createStub(opts?: { migrations?: string[] }): Promise<Stub>;
