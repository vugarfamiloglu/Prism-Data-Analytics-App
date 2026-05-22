// Shared type vocabulary.

export type UserRole = 'admin' | 'analyst' | 'viewer';

export interface User {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  created_at: string;
}

export interface Workspace {
  id: string;
  name: string;
  slug: string;
  owner_id: string;
  created_at: string;
}

export type ColumnType = 'integer' | 'real' | 'text' | 'date' | 'boolean';

export interface ColumnMeta {
  id: string;
  dataset_id: string;
  name: string;
  position: number;
  type: ColumnType;
  nulls: number;
  distinct_count: number | null;
  min_val: string | null;
  max_val: string | null;
  sample_json: string | null;     // JSON array of up to 5 sample values
  description: string | null;
}

export interface Dataset {
  id: string;
  workspace_id: string;
  name: string;
  slug: string;
  source_kind: 'csv' | 'json' | 'seeded';
  table_name: string;             // ds_<id> — actual SQLite table holding the data
  row_count: number;
  col_count: number;
  size_bytes: number;
  owner_id: string;
  description: string | null;
  created_at: string;
  updated_at: string;
}
export interface DatasetWithJoins extends Dataset {
  owner_name: string | null;
  query_count: number;
  chart_count: number;
}

export type QueryLanguage = 'sql' | 'python';

export interface Query {
  id: string;
  workspace_id: string;
  dataset_id: string | null;
  name: string;
  language: QueryLanguage;
  body: string;
  owner_id: string;
  created_at: string;
  updated_at: string;
}
export interface QueryWithJoins extends Query {
  dataset_name: string | null;
  owner_name: string | null;
  last_run_at: string | null;
  last_run_status: QueryRunStatus | null;
  last_run_ms: number | null;
  last_run_rows: number | null;
}

export type QueryRunStatus = 'ok' | 'error';

export interface QueryRun {
  id: string;
  query_id: string;
  status: QueryRunStatus;
  rows: number | null;
  duration_ms: number | null;
  error: string | null;
  started_at: string;
  ended_at: string | null;
}

export type ChartKind =
  | 'bar'        | 'stacked_bar' | 'grouped_bar'
  | 'line'       | 'area'
  | 'pie'        | 'donut'
  | 'scatter'    | 'heatmap'     | 'combo' | 'kpi';

/** Used by the UI to render selectors with friendly labels. */
export const CHART_KIND_LABEL: Record<ChartKind, string> = {
  bar:         'Bar',
  stacked_bar: 'Stacked bar',
  grouped_bar: 'Grouped bar',
  line:        'Line',
  area:        'Area',
  pie:         'Pie',
  donut:       'Donut',
  scatter:     'Scatter',
  heatmap:     'Heatmap',
  combo:       'Combo (bar + line)',
  kpi:         'KPI',
};

export interface Chart {
  id: string;
  workspace_id: string;
  name: string;
  query_id: string | null;
  kind: ChartKind;
  config: string;                 // JSON: { x, y, group_by, color, ... }
  owner_id: string;
  created_at: string;
  updated_at: string;
}
export interface ChartWithJoins extends Chart {
  query_name: string | null;
  dataset_name: string | null;
}

export interface Dashboard {
  id: string;
  workspace_id: string;
  name: string;
  description: string | null;
  layout: string;                 // JSON: [{ chart_id, x, y, w, h }, ...]
  owner_id: string;
  created_at: string;
  updated_at: string;
}

export type NotebookCellKind = 'sql' | 'python' | 'markdown' | 'chart';

export interface Notebook {
  id: string;
  workspace_id: string;
  name: string;
  dataset_id: string | null;
  owner_id: string;
  created_at: string;
  updated_at: string;
}
export interface NotebookCell {
  id: string;
  notebook_id: string;
  position: number;
  kind: NotebookCellKind;
  body: string;
  output: string | null;          // JSON of the last run output
}

export interface Schedule {
  id: string;
  workspace_id: string;
  query_id: string;
  cron: string;
  enabled: number;                // 0/1 from SQLite
  last_run_at: string | null;
  last_run_status: QueryRunStatus | null;
  owner_id: string;
  created_at: string;
}
export interface ScheduleWithJoins extends Schedule {
  query_name: string | null;
}

export type InsightKind = 'top_category' | 'anomaly' | 'time_trend' | 'data_quality' | 'summary';

export interface Insight {
  id: string;
  dataset_id: string;
  kind: InsightKind;
  title: string;
  body: string;
  payload: string | null;         // JSON
  score: number;                  // 0..1 — confidence
  created_at: string;
}

export interface ApiKey {
  id: string;
  user_id: string;
  label: string;
  prefix: string;                 // first 8 chars of the key (for display)
  key_hash: string;
  last_used_at: string | null;
  created_at: string;
}

export interface AuditRow {
  id: string;
  user_id: string | null;
  action: string;
  entity_kind: string;
  entity_id: string | null;
  payload: string | null;
  created_at: string;
}

// Query execution result — returned by /api/queries/:id/run.
export interface QueryResult {
  ok: boolean;
  columns: Array<{ name: string; type: ColumnType }>;
  rows: any[][];
  truncated: boolean;
  duration_ms: number;
  error?: string;
}

export const ROLE_LABEL: Record<UserRole, string> = {
  admin:   'Admin',
  analyst: 'Analyst',
  viewer:  'Viewer',
};
