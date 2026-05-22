import { db, datasetTable } from './db';
import type { ColumnMeta, ColumnType } from './types';

/**
 * Run a battery of cheap aggregates per column to produce data-profile
 * metadata: nulls, distinct count, min/max, sample values.
 *
 * Called once on upload + on demand from the dataset detail page.
 */
export function profileDataset(datasetId: string): void {
  const d = db();
  const table = datasetTable(datasetId);
  const cols = d.prepare<[string], ColumnMeta>(
    `SELECT * FROM dataset_columns WHERE dataset_id = ? ORDER BY position`,
  ).all(datasetId);

  for (const col of cols) {
    const name = col.name;
    const nameQ = `"${name.replace(/"/g, '""')}"`;
    const row = d.prepare<[], any>(`
      SELECT
        SUM(CASE WHEN ${nameQ} IS NULL OR ${nameQ} = '' THEN 1 ELSE 0 END) AS nulls,
        COUNT(DISTINCT ${nameQ})                                          AS distincts,
        MIN(${nameQ})                                                     AS minv,
        MAX(${nameQ})                                                     AS maxv
        FROM ${table}
    `).get() ?? {};
    const samples = d.prepare<[], any>(`
      SELECT ${nameQ} AS v FROM ${table}
       WHERE ${nameQ} IS NOT NULL AND ${nameQ} <> ''
       GROUP BY ${nameQ}
       ORDER BY COUNT(*) DESC
       LIMIT 5
    `).all().map((r: any) => r.v);

    d.prepare(`
      UPDATE dataset_columns
         SET nulls = ?, distinct_count = ?, min_val = ?, max_val = ?, sample_json = ?
       WHERE id = ?
    `).run(
      Number(row.nulls ?? 0),
      Number(row.distincts ?? 0),
      row.minv != null ? String(row.minv) : null,
      row.maxv != null ? String(row.maxv) : null,
      JSON.stringify(samples),
      col.id,
    );
  }
}

/**
 * Compute the obvious "is something off here?" signals on a dataset:
 *   - columns with > 30% nulls
 *   - columns where 99%+ of rows share one value (low entropy)
 *   - columns where distinct count == row count (likely a key, not a feature)
 *
 * Returns an array of structured findings; the caller (insights endpoint)
 * persists these as `insights` rows.
 */
export interface DataQualityFinding {
  kind: 'data_quality';
  title: string;
  body: string;
  payload: any;
  score: number;
}

export function dataQualityFindings(datasetId: string): DataQualityFinding[] {
  const d = db();
  const ds = d.prepare<[string], { row_count: number; col_count: number }>(
    `SELECT row_count, col_count FROM datasets WHERE id = ?`,
  ).get(datasetId);
  if (!ds || ds.row_count === 0) return [];

  const cols = d.prepare<[string], ColumnMeta>(
    `SELECT * FROM dataset_columns WHERE dataset_id = ? ORDER BY position`,
  ).all(datasetId);

  const findings: DataQualityFinding[] = [];
  for (const c of cols) {
    const pctNull = c.nulls / ds.row_count;
    if (pctNull >= 0.3) {
      findings.push({
        kind: 'data_quality',
        title: `Column "${c.name}" is ${Math.round(pctNull * 100)}% null`,
        body: `${c.nulls.toLocaleString()} of ${ds.row_count.toLocaleString()} rows are missing a value here.`,
        payload: { column: c.name, nulls: c.nulls, total: ds.row_count },
        score: Math.min(1, pctNull),
      });
    }
    if (c.distinct_count === 1 && ds.row_count > 1) {
      findings.push({
        kind: 'data_quality',
        title: `Column "${c.name}" has only one distinct value`,
        body: `Every row has the same value — probably worth dropping the column.`,
        payload: { column: c.name },
        score: 0.7,
      });
    }
    if (c.distinct_count === ds.row_count && ds.row_count > 5) {
      findings.push({
        kind: 'data_quality',
        title: `Column "${c.name}" is likely an identifier`,
        body: `Distinct count equals row count — this is probably a primary key, not a feature.`,
        payload: { column: c.name },
        score: 0.5,
      });
    }
  }
  return findings;
}
