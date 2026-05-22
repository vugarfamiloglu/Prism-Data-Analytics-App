import { db, datasetTable } from '../db';
import { complete, type ProviderName } from './provider';
import type { ColumnMeta, Dataset } from '../types';

/**
 * Natural-language → SQL.
 *
 * We pack the dataset's column metadata (names, types, sample values, null
 * counts) into the system prompt so the model emits SQL that's actually
 * runnable against the dataset's ds_<id> table.
 *
 * Output contract: a JSON object with `sql` and `explanation` fields.
 */
export interface NL2SQLResult {
  sql: string;
  explanation: string;
  model: string;
  provider: ProviderName | 'dry-run';
  source: 'user' | 'env' | 'dry-run';
  reason: string;
  costUsd: number;
}

export async function nl2sql(args: {
  userId: string;
  datasetId: string;
  question: string;
  prefer?: ProviderName;
}): Promise<NL2SQLResult> {
  const d = db();
  const dataset = d.prepare<[string], Dataset>(`SELECT * FROM datasets WHERE id = ?`).get(args.datasetId);
  if (!dataset) throw new Error('dataset not found');

  const cols = d.prepare<[string], ColumnMeta>(
    `SELECT * FROM dataset_columns WHERE dataset_id = ? ORDER BY position`,
  ).all(args.datasetId);

  const schemaLines = cols.map((c) => {
    const samples = (c.sample_json ? JSON.parse(c.sample_json) : []).slice(0, 3);
    return `  - ${c.name} (${c.type})${samples.length ? ` — e.g. ${samples.map((s: any) => JSON.stringify(s)).join(', ')}` : ''}`;
  }).join('\n');

  const system =
`You convert a question in plain English into a single SQLite SELECT.

Rules:
  - Return ONLY valid SQLite SQL targeting the table ${datasetTable(dataset.id)}.
  - Quote identifiers with double quotes.
  - NEVER write INSERT / UPDATE / DELETE / DROP / ATTACH / PRAGMA.
  - Always include LIMIT 200 unless the user asks for more or it's an aggregate.
  - If the question is ambiguous, pick the most defensible interpretation. Don't ask follow-ups.

Output format: JSON with two keys exactly:
  { "sql": "<the query>", "explanation": "<one short sentence about what you did>" }

The dataset is named "${dataset.name}" with schema:
${schemaLines}

Total rows: ${dataset.row_count}.`;

  const reply = await complete({
    userId: args.userId,
    prefer: args.prefer,
    system,
    prompt: args.question.trim(),
    maxTokens: 600,
  });

  const parsed = parseLooseJson(reply.text);
  if (!parsed?.sql) {
    return {
      sql: '',
      explanation: 'AI could not produce SQL — try rephrasing.',
      model: reply.model,
      provider: reply.provider,
      source: reply.source,
      reason: reply.reason,
      costUsd: reply.costUsd,
    };
  }
  return {
    sql: cleanSql(String(parsed.sql)),
    explanation: String(parsed.explanation ?? ''),
    model: reply.model,
    provider: reply.provider,
    source: reply.source,
    reason: reply.reason,
    costUsd: reply.costUsd,
  };
}

function parseLooseJson(s: string): any | null {
  let t = s.trim();
  if (t.startsWith('```')) t = t.replace(/^```(?:json)?\s*/i, '').replace(/```$/, '').trim();
  try { return JSON.parse(t); } catch { /* fallthrough */ }
  const m = t.match(/\{[\s\S]*\}/);
  if (!m) return null;
  try { return JSON.parse(m[0]); } catch { return null; }
}

function cleanSql(s: string): string {
  return s.trim().replace(/;+\s*$/, '');
}
