// Re-exports for client code that doesn't want to import from lib/db (server only).
import type { ColumnType } from './types';

export function datasetTable(id: string): string {
  const safe = id.replace(/[^A-Za-z0-9_]/g, '_');
  return `ds_${safe}`;
}

export function colTypeIsNumeric(t: ColumnType): boolean {
  return t === 'integer' || t === 'real';
}
