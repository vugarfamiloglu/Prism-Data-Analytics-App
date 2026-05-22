/**
 * Prism — seed.
 *
 * Idempotent. Run with `npm run seed`. Initializes:
 *
 *   - schema (via lib/db migrations)
 *   - admin user  (admin@prism.local · admin1234)
 *   - analyst user (analyst@prism.local · analyst1234)
 *   - viewer user (viewer@prism.local  · viewer1234)
 *   - 3 datasets: sales · web_traffic · support_tickets — synthetic but realistic
 *   - saved SQL + Python-ish queries against each
 *   - a saved chart per dataset
 *   - a "Quarter snapshot" dashboard wiring 3 charts
 *   - one notebook with a few cells
 *   - generated insights for every dataset
 */
import path from 'node:path';
import { db, uuid } from '../lib/db';
import { hashPassword } from '../lib/auth';
import { ingest } from '../lib/ingest';
import { buildInsights } from '../lib/ai/insights';
import { slugify } from '../lib/format';
import type { Dataset, User } from '../lib/types';

loadEnv(path.join(process.cwd(), '.env'));
function loadEnv(p: string) {
  try {
    const fs = require('node:fs') as typeof import('node:fs');
    if (!fs.existsSync(p)) return;
    for (const line of fs.readFileSync(p, 'utf8').split('\n')) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
      if (!m) continue;
      if (process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
    }
  } catch { /* noop */ }
}
if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 16) {
  process.env.JWT_SECRET = 'prism-dev-jwt-secret-replace-in-production-env-please-okay';
}

(async () => {
  const d = db();
  console.log('▸ migrating schema…');

  // ── users ─────────────────────────────────────────────────────────
  async function ensureUser(args: { email: string; name: string; role: 'admin' | 'analyst' | 'viewer'; password: string }): Promise<User> {
    const exists = d.prepare<[string], User>(`SELECT id, email, name, role, created_at FROM users WHERE email = ?`).get(args.email);
    if (exists) return exists;
    const id = uuid();
    const hash = await hashPassword(args.password);
    d.prepare(`INSERT INTO users(id, email, password_hash, name, role) VALUES(?, ?, ?, ?, ?)`)
      .run(id, args.email, hash, args.name, args.role);
    return { id, email: args.email, name: args.name, role: args.role, created_at: new Date().toISOString() };
  }

  const admin   = await ensureUser({ email: 'admin@prism.local',   name: 'Avery Pirim',     role: 'admin',   password: 'admin1234' });
  const analyst = await ensureUser({ email: 'analyst@prism.local', name: 'Noor Tahirova',   role: 'analyst', password: 'analyst1234' });
  await ensureUser({ email: 'viewer@prism.local',  name: 'Wren Lockwood',   role: 'viewer',  password: 'viewer1234' });
  console.log('▸ users ensured (admin · analyst · viewer)');

  // ── workspace ─────────────────────────────────────────────────────
  let ws = d.prepare<[], { id: string }>(`SELECT id FROM workspaces LIMIT 1`).get();
  if (!ws) {
    const id = uuid();
    d.prepare(`INSERT INTO workspaces(id, name, slug, owner_id) VALUES(?, ?, ?, ?)`).run(id, 'Prism Studio', 'studio', admin.id);
    ws = { id };
  }
  d.prepare(`INSERT OR IGNORE INTO workspace_members(workspace_id, user_id, role) VALUES(?, ?, ?)`).run(ws.id, admin.id, 'admin');
  d.prepare(`INSERT OR IGNORE INTO workspace_members(workspace_id, user_id, role) VALUES(?, ?, ?)`).run(ws.id, analyst.id, 'analyst');

  // ── datasets (synthetic — but the shapes are realistic) ───────────
  const COUNTRIES = ['AZ','TR','US','DE','UK','RU','UA','PL','FR','ES','BR','IN','JP'];
  const PRODUCTS  = ['Pro plan','Team plan','Enterprise','Starter','Add-on storage'];
  const REGIONS   = ['Europe','North America','Asia','LatAm','MEA'];

  function rand<T>(arr: T[]): T { return arr[Math.floor(Math.random() * arr.length)]; }
  function randInt(min: number, max: number): number { return Math.floor(min + Math.random() * (max - min + 1)); }

  function csv(header: string[], rows: any[][]): string {
    const esc = (v: any) => v == null ? '' :
      /[",\n]/.test(String(v)) ? '"' + String(v).replace(/"/g, '""') + '"' : String(v);
    return [header.join(','), ...rows.map((r) => r.map(esc).join(','))].join('\n');
  }

  function ensureSeededDataset(name: string, header: string[], rows: any[][], description: string): Dataset {
    const exists = d.prepare<[string, string], Dataset>(`SELECT * FROM datasets WHERE workspace_id = ? AND slug = ?`)
      .get(ws!.id, slugify(name));
    if (exists) return exists;
    const out = ingest({
      workspaceId: ws!.id,
      ownerId: admin.id,
      name,
      source: 'seeded',
      csvText: csv(header, rows),
      description,
    });
    return out.dataset;
  }

  // -- sales --
  const salesRows: any[][] = [];
  for (let i = 1; i <= 500; i++) {
    const date = randomDate('2026-01-01', '2026-05-20');
    salesRows.push([i, date, rand(COUNTRIES), rand(PRODUCTS), rand(REGIONS), randInt(20, 1200), Math.random() < 0.07 ? 'refunded' : 'paid']);
  }
  const sales = ensureSeededDataset(
    'sales',
    ['order_id','date','country','product','region','amount_usd','status'],
    salesRows,
    'Synthetic order log: 500 orders across 13 countries and 5 products, Jan-May 2026.',
  );

  // -- web_traffic --
  const wtRows: any[][] = [];
  for (let i = 0; i < 60; i++) {
    const day = isoDay(addDays('2026-03-22', -i));
    for (const region of REGIONS) {
      const base = { 'Europe': 1800, 'North America': 2200, 'Asia': 1200, 'LatAm': 500, 'MEA': 300 }[region] ?? 800;
      wtRows.push([day, region, base + randInt(-300, 400), +(Math.random() * 0.05 + 0.02).toFixed(3), randInt(20, 60)]);
    }
  }
  const traffic = ensureSeededDataset(
    'web_traffic',
    ['date','region','sessions','bounce_rate','avg_session_sec'],
    wtRows,
    'Daily web sessions per region for the past 60 days.',
  );

  // -- support_tickets --
  const TOPICS = ['billing','login','data','onboarding','outage','feature_request'];
  const PRIORITIES = ['low','low','medium','medium','high','urgent'];
  const tkRows: any[][] = [];
  for (let i = 1; i <= 240; i++) {
    const opened = randomDate('2026-03-01', '2026-05-15');
    const closed = Math.random() < 0.84 ? randomDate(opened, '2026-05-20') : null;
    tkRows.push([i, opened, closed, rand(TOPICS), rand(PRIORITIES), rand(COUNTRIES.slice(0, 6)), Math.random() < 0.7 ? 'resolved' : (closed ? 'won_back' : 'open'), randInt(1, 4)]);
  }
  const tickets = ensureSeededDataset(
    'support_tickets',
    ['ticket_id','opened_at','closed_at','topic','priority','country','outcome','satisfaction'],
    tkRows,
    '240 support tickets opened in the last 11 weeks, with topic, priority, and a CSAT score.',
  );

  console.log('▸ 3 datasets ensured (sales · web_traffic · support_tickets)');

  // ── saved queries ─────────────────────────────────────────────────
  function ensureQuery(args: { name: string; language: 'sql' | 'python'; dataset_id: string; body: string; owner_id: string }) {
    const exists = d.prepare<[string, string], { id: string }>(`SELECT id FROM queries WHERE workspace_id = ? AND name = ?`)
      .get(ws!.id, args.name);
    if (exists) return exists.id;
    const id = uuid();
    d.prepare(`INSERT INTO queries(id, workspace_id, dataset_id, name, language, body, owner_id) VALUES(?, ?, ?, ?, ?, ?, ?)`)
      .run(id, ws!.id, args.dataset_id, args.name, args.language, args.body, args.owner_id);
    return id;
  }

  const qRevByCountry = ensureQuery({
    name: 'Revenue by country', language: 'sql', dataset_id: sales.id, owner_id: admin.id,
    body: `SELECT country, ROUND(SUM(amount_usd), 2) AS revenue
  FROM ${sales.table_name}
 WHERE status = 'paid'
 GROUP BY country
 ORDER BY revenue DESC
 LIMIT 20;`,
  });

  const qSessionsByRegion = ensureQuery({
    name: 'Sessions by region · last 60d', language: 'sql', dataset_id: traffic.id, owner_id: analyst.id,
    body: `SELECT region, SUM(sessions) AS total_sessions, ROUND(AVG(bounce_rate), 3) AS avg_bounce
  FROM ${traffic.table_name}
 GROUP BY region
 ORDER BY total_sessions DESC;`,
  });

  ensureQuery({
    name: 'Tickets by topic + priority', language: 'sql', dataset_id: tickets.id, owner_id: analyst.id,
    body: `SELECT topic, priority, COUNT(*) AS n
  FROM ${tickets.table_name}
 GROUP BY topic, priority
 ORDER BY n DESC;`,
  });

  ensureQuery({
    name: 'Top topics — Python-ish', language: 'python', dataset_id: tickets.id, owner_id: analyst.id,
    body: `df.groupby("topic").count().sort("count", desc=true).head(10)`,
  });

  console.log('▸ saved queries ensured');

  // ── extra queries to showcase the new chart variants ──────────────
  const qTicketsByDay = ensureQuery({
    name: 'Tickets by day · stacked by priority', language: 'sql', dataset_id: tickets.id, owner_id: analyst.id,
    body: `SELECT opened_at AS day,
                SUM(CASE WHEN priority = 'low'     THEN 1 ELSE 0 END) AS low,
                SUM(CASE WHEN priority = 'medium'  THEN 1 ELSE 0 END) AS medium,
                SUM(CASE WHEN priority = 'high'    THEN 1 ELSE 0 END) AS high,
                SUM(CASE WHEN priority = 'urgent'  THEN 1 ELSE 0 END) AS urgent
           FROM ${tickets.table_name}
          GROUP BY opened_at
          ORDER BY day ASC
          LIMIT 60;`,
  });
  const qSalesPerDay = ensureQuery({
    name: 'Daily revenue + order count', language: 'sql', dataset_id: sales.id, owner_id: admin.id,
    body: `SELECT date,
                ROUND(SUM(amount_usd), 2) AS revenue,
                COUNT(*)                  AS orders
           FROM ${sales.table_name}
          WHERE status = 'paid'
          GROUP BY date
          ORDER BY date ASC
          LIMIT 90;`,
  });
  const qRevByRegionProduct = ensureQuery({
    name: 'Revenue by region × product', language: 'sql', dataset_id: sales.id, owner_id: admin.id,
    body: `SELECT region,
                ROUND(SUM(CASE WHEN product = 'Pro plan'      THEN amount_usd END), 2) AS pro,
                ROUND(SUM(CASE WHEN product = 'Team plan'     THEN amount_usd END), 2) AS team,
                ROUND(SUM(CASE WHEN product = 'Enterprise'    THEN amount_usd END), 2) AS enterprise,
                ROUND(SUM(CASE WHEN product = 'Starter'       THEN amount_usd END), 2) AS starter
           FROM ${sales.table_name}
          WHERE status = 'paid'
          GROUP BY region
          ORDER BY region;`,
  });

  // ── charts ─────────────────────────────────────────────────────────
  function ensureChart(args: {
    name: string; query_id: string;
    kind: 'bar' | 'line' | 'pie' | 'kpi' | 'donut' | 'stacked_bar' | 'grouped_bar' | 'area' | 'combo' | 'scatter' | 'heatmap';
    config: any; owner_id: string;
  }) {
    const exists = d.prepare<[string, string], { id: string }>(`SELECT id FROM charts WHERE workspace_id = ? AND name = ?`)
      .get(ws!.id, args.name);
    if (exists) return exists.id;
    const id = uuid();
    d.prepare(`INSERT INTO charts(id, workspace_id, name, query_id, kind, config, owner_id) VALUES(?, ?, ?, ?, ?, ?, ?)`)
      .run(id, ws!.id, args.name, args.query_id, args.kind, JSON.stringify(args.config), args.owner_id);
    return id;
  }

  const cRev = ensureChart({ name: 'Revenue by country (top 20)', query_id: qRevByCountry, kind: 'bar',
    config: { x: 'country', y: 'revenue', sort: 'desc', data_labels: false }, owner_id: admin.id });
  const cSes = ensureChart({ name: 'Sessions by region',          query_id: qSessionsByRegion, kind: 'donut',
    config: { x: 'region', y: 'total_sessions', title: 'Sessions' }, owner_id: analyst.id });
  const cPriorityStack = ensureChart({
    name: 'Tickets by day (stacked priority)', query_id: qTicketsByDay, kind: 'stacked_bar',
    config: { x: 'day', y: ['low','medium','high','urgent'] }, owner_id: analyst.id,
  });
  const cCombo = ensureChart({
    name: 'Daily revenue + orders (combo)', query_id: qSalesPerDay, kind: 'combo',
    config: { x: 'date', y: ['revenue','orders'] }, owner_id: admin.id,
  });
  const cGrouped = ensureChart({
    name: 'Revenue by region × product (grouped)', query_id: qRevByRegionProduct, kind: 'grouped_bar',
    config: { x: 'region', y: ['pro','team','enterprise','starter'], sort: 'desc' }, owner_id: admin.id,
  });

  // ── dashboard ──────────────────────────────────────────────────────
  const dExists = d.prepare<[string, string], { id: string }>(`SELECT id FROM dashboards WHERE workspace_id = ? AND name = ?`)
    .get(ws!.id, 'Quarter snapshot');
  if (!dExists) {
    const id = uuid();
    d.prepare(`INSERT INTO dashboards(id, workspace_id, name, description, layout, owner_id) VALUES(?, ?, ?, ?, ?, ?)`)
      .run(id, ws!.id, 'Quarter snapshot',
        'Click any bar or slice to cross-filter the other charts. Hover for exact values.',
        JSON.stringify([
          { chart_id: cRev,           w: 6, h: 4 },
          { chart_id: cSes,           w: 6, h: 4 },
          { chart_id: cPriorityStack, w: 6, h: 4 },
          { chart_id: cCombo,         w: 6, h: 4 },
          { chart_id: cGrouped,       w: 6, h: 4 },
        ]), admin.id);
  }

  // ── notebook ───────────────────────────────────────────────────────
  const nExists = d.prepare<[string, string], { id: string }>(`SELECT id FROM notebooks WHERE workspace_id = ? AND name = ?`)
    .get(ws!.id, 'Welcome to Prism');
  if (!nExists) {
    const id = uuid();
    d.prepare(`INSERT INTO notebooks(id, workspace_id, name, dataset_id, owner_id) VALUES(?, ?, ?, ?, ?)`)
      .run(id, ws!.id, 'Welcome to Prism', sales.id, admin.id);
    const cellInsert = d.prepare(`INSERT INTO notebook_cells(id, notebook_id, position, kind, body) VALUES(?, ?, ?, ?, ?)`);
    cellInsert.run(uuid(), id, 0, 'markdown',
`# Welcome to Prism

This notebook gives you a quick tour. Each cell is independent — change them as you like.

The cells below run against the **sales** dataset.`);
    cellInsert.run(uuid(), id, 1, 'sql',
`-- Peek at the first 10 sales rows
SELECT * FROM ${sales.table_name} LIMIT 10;`);
    cellInsert.run(uuid(), id, 2, 'sql',
`-- Revenue per product
SELECT product, ROUND(SUM(amount_usd), 2) AS revenue
  FROM ${sales.table_name}
 WHERE status = 'paid'
 GROUP BY product
 ORDER BY revenue DESC;`);
    cellInsert.run(uuid(), id, 3, 'python',
`# The same in Python-ish — translated to SQL behind the scenes.
df.filter(status == "paid").groupby("product").sum("amount_usd").sort("sum_amount_usd", desc=true)`);
  }

  console.log('▸ charts + dashboard + notebook ensured');

  // ── insights ───────────────────────────────────────────────────────
  // Pass admin.id as the user — the provider chain picks the best key
  // available. In a fresh seed there's no user key yet, so it'll fall
  // through to env vars (if set) or dry-run mode (still emits findings).
  for (const ds of [sales, traffic, tickets]) {
    const have = d.prepare(`SELECT COUNT(*) AS n FROM insights WHERE dataset_id = ?`).get(ds.id) as { n: number };
    if (have.n === 0) await buildInsights({ datasetId: ds.id, userId: admin.id });
  }
  console.log('▸ insights generated for each dataset');

  console.log('\n✓ seed complete.');
  console.log('  next: npm run dev   →   http://localhost:5151');
  console.log('  sign in:  admin@prism.local · admin1234');
})();

function isoDay(d: Date): string { return d.toISOString().slice(0, 10); }
function addDays(s: string, n: number): Date { const d = new Date(s); d.setDate(d.getDate() + n); return d; }
function randomDate(min: string, max: string): string {
  const t = new Date(min).getTime() + Math.random() * (new Date(max).getTime() - new Date(min).getTime());
  return new Date(t).toISOString().slice(0, 10);
}
