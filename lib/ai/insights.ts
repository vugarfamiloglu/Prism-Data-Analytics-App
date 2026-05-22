import { db, datasetTable, uuid } from '../db';
import { complete, type ProviderName } from './provider';
import { dataQualityFindings } from '../profile';
import type { ColumnMeta, Dataset, InsightKind } from '../types';

/**
 * Auto-insights for a dataset.
 *
 * We mix programmatic findings (no LLM, deterministic) with LLM-authored
 * summary lines. The programmatic ones run first and don't cost a token —
 * if the AI is in dry-run mode you still get those.
 *
 * Output: an array of insight rows already persisted in the `insights` table.
 */
export interface BuiltInsight {
  id: string;
  kind: InsightKind;
  title: string;
  body: string;
  payload: any;
  score: number;
}

export async function buildInsights(args: {
  datasetId: string;
  userId: string;
  prefer?: ProviderName;
}): Promise<BuiltInsight[]> {
  const datasetId = args.datasetId;
  const d = db();
  const dataset = d.prepare<[string], Dataset>(`SELECT * FROM datasets WHERE id = ?`).get(datasetId);
  if (!dataset) throw new Error('dataset not found');

  const cols = d.prepare<[string], ColumnMeta>(
    `SELECT * FROM dataset_columns WHERE dataset_id = ? ORDER BY position`,
  ).all(datasetId);

  const all: BuiltInsight[] = [];

  // ── 1. data-quality findings (deterministic, free) ─────────────────
  for (const f of dataQualityFindings(datasetId)) {
    all.push({ id: uuid(), ...f });
  }

  // ── 2. top categories for text columns with low cardinality ────────
  for (const c of cols) {
    if (c.type !== 'text' || (c.distinct_count ?? 0) < 2 || (c.distinct_count ?? 0) > 20) continue;
    const top = d.prepare<[], any>(`
      SELECT "${c.name}" AS v, COUNT(*) AS n
        FROM ${datasetTable(datasetId)}
       WHERE "${c.name}" IS NOT NULL AND "${c.name}" <> ''
       GROUP BY "${c.name}"
       ORDER BY n DESC
       LIMIT 3
    `).all() as Array<{ v: string; n: number }>;
    if (top.length === 0) continue;
    all.push({
      id: uuid(),
      kind: 'top_category',
      title: `Top ${top.length} values for "${c.name}"`,
      body: top.map((r) => `${r.v}: ${r.n.toLocaleString()}`).join(' · '),
      payload: { column: c.name, top },
      score: 0.6,
    });
  }

  // ── 3. numeric anomaly: a value > 3σ from the mean? ─────────────────
  for (const c of cols) {
    if (c.type !== 'integer' && c.type !== 'real') continue;
    const stats = d.prepare<[], any>(`
      SELECT AVG("${c.name}") AS mean, AVG("${c.name}" * "${c.name}") AS sqmean,
             MIN("${c.name}") AS minv, MAX("${c.name}") AS maxv,
             COUNT("${c.name}") AS n
        FROM ${datasetTable(datasetId)}
       WHERE "${c.name}" IS NOT NULL
    `).get() ?? {};
    if (!stats.n || stats.n < 5) continue;
    const variance = Math.max(0, Number(stats.sqmean) - Number(stats.mean) ** 2);
    const sigma = Math.sqrt(variance);
    if (sigma === 0) continue;
    const maxDev = Math.max(Math.abs(stats.maxv - stats.mean), Math.abs(stats.minv - stats.mean));
    const sigmas = maxDev / sigma;
    if (sigmas > 3) {
      all.push({
        id: uuid(),
        kind: 'anomaly',
        title: `Possible outlier in "${c.name}"`,
        body: `Most extreme value is ~${sigmas.toFixed(1)}σ from the mean (mean ${num(stats.mean)}, range ${num(stats.minv)}…${num(stats.maxv)}).`,
        payload: { column: c.name, sigma: sigmas, mean: stats.mean, min: stats.minv, max: stats.maxv },
        score: Math.min(1, sigmas / 10),
      });
    }
  }

  // ── 4. AI-authored summary line (1 call, provider-agnostic) ────────
  const schemaTxt = cols.map((c) => `  - ${c.name} (${c.type})`).join('\n');
  const reply = await complete({
    userId: args.userId,
    prefer: args.prefer,
    system:
`You write 1-paragraph summaries (under 60 words) of tabular datasets.
Be concrete. Mention number of rows + a few interesting columns + likely use.
No preamble. No follow-up questions.`,
    prompt:
`Dataset name: ${dataset.name}
Rows:         ${dataset.row_count}
Columns:
${schemaTxt}

Write the summary.`,
    maxTokens: 200,
  });
  if (reply.text.trim()) {
    all.push({
      id: uuid(),
      kind: 'summary',
      title: 'Dataset overview',
      body: reply.text.trim(),
      payload: { model: reply.model, provider: reply.provider, source: reply.source, costUsd: reply.costUsd },
      score: 0.5,
    });
  }

  // ── persist ────────────────────────────────────────────────────────
  const stmt = d.prepare(`
    INSERT INTO insights(id, dataset_id, kind, title, body, payload, score)
    VALUES(?, ?, ?, ?, ?, ?, ?)
  `);
  d.transaction(() => {
    // Clear previous run so we don't infinitely grow the list.
    d.prepare(`DELETE FROM insights WHERE dataset_id = ?`).run(datasetId);
    for (const i of all) {
      stmt.run(i.id, datasetId, i.kind, i.title, i.body, JSON.stringify(i.payload), i.score);
    }
  })();

  return all;
}

function num(n: any): string {
  if (n == null) return '?';
  const v = Number(n);
  if (!Number.isFinite(v)) return String(n);
  if (Number.isInteger(v)) return v.toLocaleString();
  return v.toFixed(2);
}
