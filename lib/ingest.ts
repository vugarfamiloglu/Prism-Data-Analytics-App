import { db, datasetTable, uuid } from './db';
import { coerce, inferColumnType, parseCSV, safeColName } from './csv';
import { profileDataset } from './profile';
import type { ColumnType, Dataset } from './types';
import { slugify } from './format';

/**
 * Take a parsed CSV body, create the metadata row + dynamic ds_<id> table,
 * insert all rows, then run a quick profile pass.
 */
export interface IngestArgs {
  workspaceId: string;
  ownerId: string;
  name: string;
  source: 'csv' | 'json' | 'seeded';
  csvText?: string;
  jsonRows?: Array<Record<string, any>>;
  description?: string | null;
  /** Pre-set table_name (used by seeded data so we don't clobber a real ds_<id>). */
  fixedTable?: string;
}

export interface IngestResult { dataset: Dataset; columns: { name: string; type: ColumnType }[]; }

export function ingest(args: IngestArgs): IngestResult {
  const d = db();
  const datasetId = uuid();
  const table = args.fixedTable ?? datasetTable(datasetId);

  // ── Resolve header + rows ──
  let header: string[] = [];
  let rows: any[][] = [];
  if (args.csvText != null) {
    const parsed = parseCSV(args.csvText);
    header = parsed.header;
    rows = parsed.rows;
  } else if (args.jsonRows != null && args.jsonRows.length > 0) {
    header = Object.keys(args.jsonRows[0]);
    rows = args.jsonRows.map((r) => header.map((h) => r[h] ?? ''));
  } else {
    throw new Error('ingest: csvText or jsonRows required');
  }
  if (header.length === 0) throw new Error('no header detected');

  const safeHeaders = header.map((h, i) => safeColName(h, i));
  // Disambiguate duplicates.
  const seen = new Map<string, number>();
  for (let i = 0; i < safeHeaders.length; i++) {
    const base = safeHeaders[i];
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    if (n > 1) safeHeaders[i] = `${base}_${n}`;
  }

  // ── Infer types ──
  const types: ColumnType[] = safeHeaders.map((_, i) => {
    const colValues = rows.map((r) => (r[i] ?? '').toString());
    return inferColumnType(colValues);
  });

  // ── Create the ds_<id> table ──
  const colDefs = safeHeaders.map((h, i) => `"${h}" ${sqliteType(types[i])}`).join(', ');
  d.prepare(`DROP TABLE IF EXISTS ${table}`).run();
  d.prepare(`CREATE TABLE ${table} (${colDefs})`).run();

  // ── Insert ──
  if (rows.length > 0) {
    const placeholders = safeHeaders.map(() => '?').join(', ');
    const insert = d.prepare(`INSERT INTO ${table} VALUES (${placeholders})`);
    const insertMany = d.transaction((batch: any[][]) => {
      for (const r of batch) insert.run(...r);
    });
    const coerced = rows.map((r) =>
      safeHeaders.map((_, i) => coerce(String(r[i] ?? ''), types[i])),
    );
    insertMany(coerced);
  }

  // ── Metadata row ──
  const slugBase = slugify(args.name);
  const slug = uniqueSlug(d, args.workspaceId, slugBase);
  d.prepare(`
    INSERT INTO datasets(id, workspace_id, name, slug, source_kind, table_name, row_count, col_count, size_bytes, owner_id, description)
    VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    datasetId, args.workspaceId, args.name, slug, args.source, table,
    rows.length, safeHeaders.length, Buffer.byteLength(args.csvText ?? JSON.stringify(args.jsonRows ?? []), 'utf8'),
    args.ownerId, args.description ?? null,
  );

  // ── Per-column metadata ──
  const colStmt = d.prepare(`
    INSERT INTO dataset_columns(id, dataset_id, name, position, type)
    VALUES(?, ?, ?, ?, ?)
  `);
  for (let i = 0; i < safeHeaders.length; i++) {
    colStmt.run(uuid(), datasetId, safeHeaders[i], i, types[i]);
  }

  // ── Profile ──
  profileDataset(datasetId);

  const dataset = d.prepare<[string], Dataset>(`SELECT * FROM datasets WHERE id = ?`).get(datasetId)!;
  return {
    dataset,
    columns: safeHeaders.map((name, i) => ({ name, type: types[i] })),
  };
}

function sqliteType(t: ColumnType): string {
  switch (t) {
    case 'integer': return 'INTEGER';
    case 'real':    return 'REAL';
    case 'boolean': return 'INTEGER';
    case 'date':    return 'TEXT';        // SQLite has no DATE; we store ISO strings
    case 'text':
    default:        return 'TEXT';
  }
}

function uniqueSlug(d: ReturnType<typeof db>, workspaceId: string, base: string): string {
  let candidate = base;
  let n = 1;
  while (d.prepare(`SELECT 1 FROM datasets WHERE workspace_id = ? AND slug = ?`).get(workspaceId, candidate)) {
    n++;
    candidate = `${base}-${n}`;
  }
  return candidate;
}
