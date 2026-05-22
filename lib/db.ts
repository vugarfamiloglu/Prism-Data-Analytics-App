import Database from 'better-sqlite3';
import path from 'node:path';
import crypto from 'node:crypto';

declare global {
  // eslint-disable-next-line no-var
  var __prism_db__: Database.Database | undefined;
}

const DB_PATH = process.env.PRISM_DB || path.join(process.cwd(), 'data', 'prism.db');

export function db(): Database.Database {
  if (global.__prism_db__) return global.__prism_db__;
  const handle = new Database(DB_PATH);
  handle.pragma('journal_mode = WAL');
  handle.pragma('foreign_keys = ON');
  migrate(handle);
  global.__prism_db__ = handle;
  return handle;
}

export function uuid(): string {
  return crypto.randomBytes(12).toString('base64url');
}

// SQLite table name for a dataset. We never let user-controlled strings near
// the SQL parser — table names are derived from the (server-generated) id.
export function datasetTable(id: string): string {
  const safe = id.replace(/[^A-Za-z0-9_]/g, '_');
  return `ds_${safe}`;
}

// ---------------------------------------------------------------- migrations

function migrate(d: Database.Database) {
  d.exec(`CREATE TABLE IF NOT EXISTS schema_version (v INTEGER PRIMARY KEY);`);
  const row = d.prepare<[], { v: number }>(`SELECT v FROM schema_version`).get();
  const current = row?.v ?? 0;
  const tx = d.transaction(() => {
    if (current < 1) v1(d);
    if (current < 2) v2(d);
    d.prepare(`DELETE FROM schema_version`).run();
    d.prepare(`INSERT INTO schema_version(v) VALUES (?)`).run(2);
  });
  tx();
}

function v1(d: Database.Database) {
  d.exec(`
    -- Users & auth
    CREATE TABLE users (
      id            TEXT PRIMARY KEY,
      email         TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      name          TEXT NOT NULL,
      role          TEXT NOT NULL CHECK (role IN ('admin','analyst','viewer')),
      created_at    TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- Workspaces — top-level org unit. Single-workspace deployments work
    -- with just the seeded row; multi-workspace is wired but no UI yet.
    CREATE TABLE workspaces (
      id          TEXT PRIMARY KEY,
      name        TEXT NOT NULL,
      slug        TEXT NOT NULL UNIQUE,
      owner_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at  TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE workspace_members (
      workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
      user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      role         TEXT NOT NULL CHECK (role IN ('admin','analyst','viewer')),
      created_at   TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (workspace_id, user_id)
    );

    -- Datasets — metadata. Actual data lives in dynamically-created
    -- ds_<id> tables (see datasetTable() helper).
    CREATE TABLE datasets (
      id           TEXT PRIMARY KEY,
      workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
      name         TEXT NOT NULL,
      slug         TEXT NOT NULL,
      source_kind  TEXT NOT NULL CHECK (source_kind IN ('csv','json','seeded')),
      table_name   TEXT NOT NULL,
      row_count    INTEGER NOT NULL DEFAULT 0,
      col_count    INTEGER NOT NULL DEFAULT 0,
      size_bytes   INTEGER NOT NULL DEFAULT 0,
      owner_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      description  TEXT,
      created_at   TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at   TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE UNIQUE INDEX idx_dataset_slug ON datasets(workspace_id, slug);
    CREATE INDEX idx_dataset_owner ON datasets(owner_id);

    -- Per-column metadata: type, nulls, distincts, samples.
    CREATE TABLE dataset_columns (
      id              TEXT PRIMARY KEY,
      dataset_id      TEXT NOT NULL REFERENCES datasets(id) ON DELETE CASCADE,
      name            TEXT NOT NULL,
      position        INTEGER NOT NULL,
      type            TEXT NOT NULL CHECK (type IN ('integer','real','text','date','boolean')),
      nulls           INTEGER NOT NULL DEFAULT 0,
      distinct_count  INTEGER,
      min_val         TEXT,
      max_val         TEXT,
      sample_json     TEXT,
      description     TEXT
    );
    CREATE UNIQUE INDEX idx_col_dataset_pos ON dataset_columns(dataset_id, position);

    -- Queries (saved SQL or Python-like snippets)
    CREATE TABLE queries (
      id           TEXT PRIMARY KEY,
      workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
      dataset_id   TEXT REFERENCES datasets(id) ON DELETE SET NULL,
      name         TEXT NOT NULL,
      language     TEXT NOT NULL CHECK (language IN ('sql','python')),
      body         TEXT NOT NULL,
      owner_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at   TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at   TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX idx_query_dataset ON queries(dataset_id);
    CREATE INDEX idx_query_owner   ON queries(owner_id);

    -- Query runs: append-only execution history.
    CREATE TABLE query_runs (
      id           TEXT PRIMARY KEY,
      query_id     TEXT NOT NULL REFERENCES queries(id) ON DELETE CASCADE,
      status       TEXT NOT NULL CHECK (status IN ('ok','error')),
      rows         INTEGER,
      duration_ms  INTEGER,
      error        TEXT,
      started_at   TEXT NOT NULL DEFAULT (datetime('now')),
      ended_at     TEXT
    );
    CREATE INDEX idx_run_query   ON query_runs(query_id, started_at);

    -- Charts — visual config bound to a query.
    CREATE TABLE charts (
      id           TEXT PRIMARY KEY,
      workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
      name         TEXT NOT NULL,
      query_id     TEXT REFERENCES queries(id) ON DELETE SET NULL,
      kind         TEXT NOT NULL CHECK (kind IN ('bar','line','pie','scatter','heatmap','kpi','stacked_bar','grouped_bar','area','donut','combo')),
      config       TEXT NOT NULL,
      owner_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at   TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at   TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX idx_chart_query ON charts(query_id);

    -- Dashboards — a layout of charts.
    CREATE TABLE dashboards (
      id           TEXT PRIMARY KEY,
      workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
      name         TEXT NOT NULL,
      description  TEXT,
      layout       TEXT NOT NULL DEFAULT '[]',
      owner_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at   TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at   TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- Notebooks — Jupyter-style cell sequences.
    CREATE TABLE notebooks (
      id           TEXT PRIMARY KEY,
      workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
      name         TEXT NOT NULL,
      dataset_id   TEXT REFERENCES datasets(id) ON DELETE SET NULL,
      owner_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at   TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at   TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE notebook_cells (
      id           TEXT PRIMARY KEY,
      notebook_id  TEXT NOT NULL REFERENCES notebooks(id) ON DELETE CASCADE,
      position     INTEGER NOT NULL,
      kind         TEXT NOT NULL CHECK (kind IN ('sql','python','markdown','chart')),
      body         TEXT NOT NULL,
      output       TEXT
    );
    CREATE INDEX idx_cell_notebook ON notebook_cells(notebook_id, position);

    -- Schedules — cron-style automation for queries.
    CREATE TABLE schedules (
      id              TEXT PRIMARY KEY,
      workspace_id    TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
      query_id        TEXT NOT NULL REFERENCES queries(id) ON DELETE CASCADE,
      cron            TEXT NOT NULL,
      enabled         INTEGER NOT NULL DEFAULT 1,
      last_run_at     TEXT,
      last_run_status TEXT CHECK (last_run_status IN ('ok','error')),
      owner_id        TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at      TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- AI auto-insights. Append-only; the UI groups by dataset.
    CREATE TABLE insights (
      id           TEXT PRIMARY KEY,
      dataset_id   TEXT NOT NULL REFERENCES datasets(id) ON DELETE CASCADE,
      kind         TEXT NOT NULL CHECK (kind IN ('top_category','anomaly','time_trend','data_quality','summary')),
      title        TEXT NOT NULL,
      body         TEXT NOT NULL,
      payload      TEXT,
      score        REAL NOT NULL DEFAULT 0.5,
      created_at   TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX idx_insight_dataset ON insights(dataset_id, created_at);

    -- API keys (for the dataset/query export endpoints).
    CREATE TABLE api_keys (
      id           TEXT PRIMARY KEY,
      user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      label        TEXT NOT NULL,
      prefix       TEXT NOT NULL,
      key_hash     TEXT NOT NULL UNIQUE,
      last_used_at TEXT,
      created_at   TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- Audit log — every mutation routes through audit().
    CREATE TABLE audit_log (
      id           TEXT PRIMARY KEY,
      user_id      TEXT REFERENCES users(id) ON DELETE SET NULL,
      action       TEXT NOT NULL,
      entity_kind  TEXT NOT NULL,
      entity_id    TEXT,
      payload      TEXT,
      created_at   TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX idx_audit_created ON audit_log(created_at);
    CREATE INDEX idx_audit_entity  ON audit_log(entity_kind, entity_id);
  `);
}

// v2 — Bring-your-own-AI-key.
//
// Each user gets at most one row per provider. Keys are stored encrypted
// at rest (AES-256-GCM, key derived from JWT_SECRET). The first 7 chars
// of the raw key are kept as a `prefix` for display ("sk-proj-…").
// Lifecycle: user adds it from Settings → Test → Save / Remove.
function v2(d: Database.Database) {
  d.exec(`
    CREATE TABLE ai_provider_keys (
      id              TEXT PRIMARY KEY,
      user_id         TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      provider        TEXT NOT NULL CHECK (provider IN ('openai','anthropic')),
      label           TEXT,
      encrypted       TEXT NOT NULL,
      prefix          TEXT NOT NULL,
      last_tested_at  TEXT,
      last_test_ok    INTEGER,
      created_at      TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at      TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE UNIQUE INDEX idx_ai_key_user_provider ON ai_provider_keys(user_id, provider);
  `);
}

/** Quick audit-log append. Called from API routes; never throws. */
export function audit(args: {
  userId?: string | null;
  action: string;
  entityKind: string;
  entityId?: string | null;
  payload?: unknown;
}): void {
  try {
    db().prepare(`
      INSERT INTO audit_log(id, user_id, action, entity_kind, entity_id, payload)
      VALUES(?, ?, ?, ?, ?, ?)
    `).run(
      uuid(),
      args.userId ?? null,
      args.action,
      args.entityKind,
      args.entityId ?? null,
      args.payload != null ? JSON.stringify(args.payload) : null,
    );
  } catch { /* audit must not break the request */ }
}
