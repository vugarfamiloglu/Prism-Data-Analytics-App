'use client';
import { useMemo, useRef, useState } from 'react';
import clsx from 'clsx';
import type { ChartKind } from '@/lib/types';
import ChartTooltip, { type TooltipRow } from './ChartTooltip';
import { PALETTE, fullNum, isNumericCol, num, shortNum, ticks } from './chartUtils';

/**
 * Interactive chart system — PowerBI-class.
 *
 *   - Hover tooltip with exact values (every chart)
 *   - Click events on bars/slices/points → onPointClick(filter) so the
 *     dashboard can cross-filter the rest of the page
 *   - Clickable legend → toggles series visibility
 *   - Data labels (optional)
 *   - Enter animation via CSS
 *
 * Chart kinds: bar · stacked_bar · grouped_bar · line · area · pie · donut
 *              · scatter · heatmap · combo · kpi
 */

export interface ChartClickEvent {
  /** The categorical x (or row label) the user clicked. Null for non-categorical clicks. */
  xColumn: string | null;
  xValue: any;
  /** The series the user clicked (column name for bar/line/area; null for pie/scatter). */
  series: string | null;
  /** The numeric value at that point. */
  value: number;
}

export interface PrismChartConfig {
  x?: string;
  /** For multi-series, pass an array. For single-series, pass a string. Omit for auto-pick. */
  y?: string | string[];
  group_by?: string;
  title?: string;
  /** Show value labels on bars / points. Default false. */
  data_labels?: boolean;
  /** 'asc' | 'desc' | null. Sort categorical x by aggregated y. */
  sort?: 'asc' | 'desc' | null;
  /** Override palette starting at this index (0..PALETTE.length-1). */
  color_offset?: number;
}

export interface PrismChartProps {
  kind: ChartKind;
  columns: string[];
  rows: any[][];
  config: PrismChartConfig;
  width?: number;
  height?: number;
  /** Cross-filter callback. */
  onPointClick?: (e: ChartClickEvent) => void;
  /** Filter pill shown above the chart (for dashboard cross-filter state). */
  activeFilter?: { column: string; value: any } | null;
}

export default function PrismChart(props: PrismChartProps) {
  const { kind, columns, rows, config, width = 720, height = 320 } = props;

  // Resolve y keys (one or many) and a default x. Memoized so we can sort.
  const xKey = config.x ?? columns[0];
  const yKeys = useMemo<string[]>(() => {
    if (Array.isArray(config.y)) return config.y;
    if (typeof config.y === 'string') return [config.y];
    return columns.slice(1).filter((c) => isNumericCol(rows, columns.indexOf(c)));
  }, [config.y, columns, rows]);

  // Toggleable series visibility (clickable legend).
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const visibleYs = yKeys.filter((k) => !hidden.has(k));

  // Sort rows by aggregated total of visibleYs if config.sort is set.
  const sortedRows = useMemo(() => {
    if (!config.sort) return rows;
    return [...rows].sort((a, b) => {
      const ta = visibleYs.reduce((s, k) => s + (num(a[columns.indexOf(k)]) || 0), 0);
      const tb = visibleYs.reduce((s, k) => s + (num(b[columns.indexOf(k)]) || 0), 0);
      return config.sort === 'asc' ? ta - tb : tb - ta;
    });
  }, [rows, config.sort, columns, visibleYs]);

  // KPI doesn't need legend or layout primitives.
  if (kind === 'kpi') return <KPIView columns={columns} rows={sortedRows} config={config} />;

  // Pie + donut share machinery.
  if (kind === 'pie' || kind === 'donut') {
    return (
      <PieView
        columns={columns} rows={sortedRows} config={config}
        width={width} height={height} donut={kind === 'donut'}
        onPointClick={props.onPointClick}
      />
    );
  }

  if (kind === 'scatter') {
    return <ScatterView columns={columns} rows={sortedRows} config={config} width={width} height={height} onPointClick={props.onPointClick} />;
  }
  if (kind === 'heatmap') {
    return <HeatmapView columns={columns} rows={sortedRows} config={config} width={width} height={height} onPointClick={props.onPointClick} />;
  }

  // Bar / line / area / stacked_bar / grouped_bar / combo all use one view.
  return (
    <CartesianView
      kind={kind === 'combo' ? 'combo' : kind}
      columns={columns}
      rows={sortedRows}
      xKey={xKey}
      yKeys={yKeys}
      visibleYs={visibleYs}
      hidden={hidden}
      onToggle={(k) => setHidden((s) => { const n = new Set(s); n.has(k) ? n.delete(k) : n.add(k); return n; })}
      config={config}
      width={width}
      height={height}
      onPointClick={props.onPointClick}
    />
  );
}

// ─────────────────────────────────────────────── Cartesian (bar/line/area/combo)

function CartesianView(p: {
  kind: 'bar' | 'stacked_bar' | 'grouped_bar' | 'line' | 'area' | 'combo';
  columns: string[]; rows: any[][];
  xKey: string; yKeys: string[]; visibleYs: string[];
  hidden: Set<string>; onToggle: (k: string) => void;
  config: PrismChartConfig;
  width: number; height: number;
  onPointClick?: (e: ChartClickEvent) => void;
}) {
  const { kind, columns, rows, xKey, yKeys, visibleYs, hidden, onToggle, config, width, height, onPointClick } = p;
  const PAD = { l: 56, r: 18, t: 16, b: 38 };
  const innerW = width - PAD.l - PAD.r;
  const innerH = height - PAD.t - PAD.b;

  const xIdx = columns.indexOf(xKey);
  const yIdxs = visibleYs.map((k) => columns.indexOf(k));
  const xs = rows.map((r) => r[xIdx]);

  // Compute y range. Stacked uses per-row sums; everything else uses raw.
  const stacked = kind === 'stacked_bar';
  const yRange = useMemo(() => {
    let mn = 0, mx = 0;
    for (const r of rows) {
      if (stacked) {
        let pos = 0, neg = 0;
        for (const yi of yIdxs) { const v = num(r[yi]); if (!isNaN(v)) { if (v >= 0) pos += v; else neg += v; } }
        mx = Math.max(mx, pos); mn = Math.min(mn, neg);
      } else {
        for (const yi of yIdxs) {
          const v = num(r[yi]); if (!isNaN(v)) { mx = Math.max(mx, v); mn = Math.min(mn, v); }
        }
      }
    }
    return { min: mn, max: mx };
  }, [rows, yIdxs, stacked]);

  const yTicks = ticks(yRange.min, yRange.max, 4);
  const yScale = (v: number) => PAD.t + innerH - ((v - yRange.min) / (yRange.max - yRange.min || 1)) * innerH;
  const xBand  = innerW / Math.max(1, rows.length);

  const offset = config.color_offset ?? 0;
  const colorFor = (i: number) => PALETTE[(offset + i) % PALETTE.length];

  const containerRef = useRef<HTMLDivElement | null>(null);
  const [tip, setTip] = useState<{ x: number; y: number; title: string; rows: TooltipRow[] } | null>(null);

  const tipFor = (i: number, highlightIdx: number, r: any[]) => ({
    title: String(r[xIdx]),
    rows: yIdxs.map((j, sj) => ({
      label: visibleYs[sj], value: fullNum(num(r[j])), color: colorFor(sj), bold: sj === highlightIdx,
    })),
  });

  return (
    <div ref={containerRef} className="relative animate-fade-in" style={{ width, height }}>
      <svg width={width} height={height} className="block">
        {/* horizontal gridlines */}
        {yTicks.map((t, i) => (
          <g key={i}>
            <line x1={PAD.l} x2={PAD.l + innerW} y1={yScale(t)} y2={yScale(t)} stroke="#1a1f2e" strokeDasharray={t === 0 ? '' : '3 3'} />
            <text x={PAD.l - 8} y={yScale(t) + 3} textAnchor="end" className="num" fontSize="10" fill="#6b7280">{shortNum(t)}</text>
          </g>
        ))}

        {/* x-axis labels — auto-thinned */}
        {xs.map((x, i) => {
          if (xs.length > 14 && i % Math.ceil(xs.length / 12) !== 0) return null;
          return (
            <text key={i} x={PAD.l + xBand * (i + 0.5)} y={height - 10}
                  textAnchor="middle" className="num" fontSize="10" fill="#9ca3af">
              {String(x).slice(0, 12)}
            </text>
          );
        })}

        {/* bar */}
        {kind === 'bar' && yIdxs.map((yi, si) => rows.map((r, i) => {
          const v = num(r[yi]); if (isNaN(v)) return null;
          const w = (xBand * 0.78) / yIdxs.length;
          const x = PAD.l + xBand * i + (xBand * 0.11) + si * w;
          const y = yScale(Math.max(0, v));
          const h = Math.abs(yScale(0) - yScale(v));
          return <ChartBar key={`${si}-${i}`} x={x} y={y} w={Math.max(1, w - 1)} h={h} color={colorFor(si)}
                           value={v} xValue={r[xIdx]} xColumn={xKey} series={visibleYs[si]} config={config}
                           onHover={(ev) => setTip({ x: ev.clientX - rectLeft(containerRef.current), y: ev.clientY - rectTop(containerRef.current), ...tipFor(i, si, r) })}
                           onLeave={() => setTip(null)} onPointClick={onPointClick} />;
        }))}

        {/* grouped_bar */}
        {kind === 'grouped_bar' && yIdxs.map((yi, si) => rows.map((r, i) => {
          const v = num(r[yi]); if (isNaN(v)) return null;
          const groupW = xBand * 0.78;
          const innerW2 = groupW / Math.max(1, yIdxs.length);
          const x = PAD.l + xBand * i + (xBand * 0.11) + si * innerW2;
          const y = yScale(Math.max(0, v));
          const h = Math.abs(yScale(0) - yScale(v));
          return <ChartBar key={`${si}-${i}`} x={x} y={y} w={Math.max(1, innerW2 - 2)} h={h} color={colorFor(si)}
                           value={v} xValue={r[xIdx]} xColumn={xKey} series={visibleYs[si]} config={config}
                           onHover={(ev) => setTip({ x: ev.clientX - rectLeft(containerRef.current), y: ev.clientY - rectTop(containerRef.current), ...tipFor(i, si, r) })}
                           onLeave={() => setTip(null)} onPointClick={onPointClick} />;
        }))}

        {/* stacked_bar */}
        {kind === 'stacked_bar' && rows.map((r, i) => {
          let posAcc = 0, negAcc = 0;
          return yIdxs.map((yi, si) => {
            const v = num(r[yi]); if (isNaN(v)) return null;
            const start = v >= 0 ? posAcc : negAcc + v;
            if (v >= 0) posAcc += v; else negAcc += v;
            const x = PAD.l + xBand * i + (xBand * 0.15);
            const w = xBand * 0.7;
            const y = yScale(start + Math.max(0, v));
            const h = Math.abs(yScale(start) - yScale(start + v));
            return <ChartBar key={`${si}-${i}`} x={x} y={y} w={w} h={h} color={colorFor(si)}
                             value={v} xValue={r[xIdx]} xColumn={xKey} series={visibleYs[si]} config={config}
                             onHover={(ev) => setTip({ x: ev.clientX - rectLeft(containerRef.current), y: ev.clientY - rectTop(containerRef.current), ...tipFor(i, si, r) })}
                             onLeave={() => setTip(null)} onPointClick={onPointClick} />;
          });
        })}

        {/* line / area */}
        {(kind === 'line' || kind === 'area') && yIdxs.map((yi, si) => {
          const pts = rows.map((r, i) => {
            const v = num(r[yi]); if (isNaN(v)) return null;
            return { x: PAD.l + xBand * (i + 0.5), y: yScale(v), v, r, i };
          }).filter(Boolean) as Array<{ x: number; y: number; v: number; r: any[]; i: number }>;
          const color = colorFor(si);
          const pathD = pts.map((pt, j) => `${j === 0 ? 'M' : 'L'} ${pt.x} ${pt.y}`).join(' ');
          return (
            <g key={si}>
              {kind === 'area' && pts.length > 0 && (
                <path
                  d={`${pathD} L ${pts[pts.length - 1].x} ${yScale(0)} L ${pts[0].x} ${yScale(0)} Z`}
                  fill={color}
                  fillOpacity="0.18"
                />
              )}
              <path d={pathD} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
              {pts.map((pt) => (
                <circle key={pt.i} cx={pt.x} cy={pt.y} r="3.5" fill={color}
                  className="cursor-pointer"
                  onMouseEnter={(ev) => setTip({ x: ev.clientX - rectLeft(containerRef.current), y: ev.clientY - rectTop(containerRef.current), ...tipFor(pt.i, si, pt.r) })}
                  onMouseLeave={() => setTip(null)}
                  onClick={() => onPointClick?.({ xColumn: xKey, xValue: pt.r[xIdx], series: visibleYs[si], value: pt.v })} />
              ))}
            </g>
          );
        })}

        {/* combo: first series = bars, rest = lines */}
        {kind === 'combo' && yIdxs.map((yi, si) => {
          const color = colorFor(si);
          if (si === 0) {
            return rows.map((r, i) => {
              const v = num(r[yi]); if (isNaN(v)) return null;
              const x = PAD.l + xBand * i + (xBand * 0.15);
              const w = xBand * 0.7;
              const y = yScale(Math.max(0, v));
              const h = Math.abs(yScale(0) - yScale(v));
              return <ChartBar key={`${si}-${i}`} x={x} y={y} w={w} h={h} color={color}
                               value={v} xValue={r[xIdx]} xColumn={xKey} series={visibleYs[si]} config={config}
                               onHover={(ev) => setTip({ x: ev.clientX - rectLeft(containerRef.current), y: ev.clientY - rectTop(containerRef.current), ...tipFor(i, si, r) })}
                               onLeave={() => setTip(null)} onPointClick={onPointClick} />;
            });
          }
          const pts = rows.map((r, i) => {
            const v = num(r[yi]); if (isNaN(v)) return null;
            return { x: PAD.l + xBand * (i + 0.5), y: yScale(v), v, r, i };
          }).filter(Boolean) as Array<{ x: number; y: number; v: number; r: any[]; i: number }>;
          const pathD = pts.map((pt, j) => `${j === 0 ? 'M' : 'L'} ${pt.x} ${pt.y}`).join(' ');
          return (
            <g key={si}>
              <path d={pathD} fill="none" stroke={color} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
              {pts.map((pt) => (
                <circle key={pt.i} cx={pt.x} cy={pt.y} r="3.5" fill={color}
                        className="cursor-pointer"
                        onMouseEnter={(ev) => setTip({ x: ev.clientX - rectLeft(containerRef.current), y: ev.clientY - rectTop(containerRef.current), ...tipFor(pt.i, si, pt.r) })}
                        onMouseLeave={() => setTip(null)}
                        onClick={() => onPointClick?.({ xColumn: xKey, xValue: pt.r[xIdx], series: visibleYs[si], value: pt.v })} />
              ))}
            </g>
          );
        })}
      </svg>

      <ChartTooltip visible={!!tip} x={tip?.x ?? 0} y={tip?.y ?? 0} title={tip?.title} rows={tip?.rows ?? []} containerWidth={width} />

      {/* Legend */}
      {yKeys.length > 0 && (
        <div className="absolute -bottom-2 left-12 right-4 flex flex-wrap gap-2.5 items-center justify-center text-[11px] mt-3">
          {yKeys.map((k, i) => (
            <button key={k}
              onClick={() => onToggle(k)}
              className={clsx(
                'inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md transition-colors',
                hidden.has(k) ? 'text-chalk-500 line-through' : 'text-chalk-200 hover:bg-ink-700'
              )}>
              <span className="h-2 w-2 rounded-sm shrink-0" style={{ background: colorFor(i), opacity: hidden.has(k) ? 0.4 : 1 }} />
              {k}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────── Bar primitive

function ChartBar({
  x, y, w, h, color, value, xValue, xColumn, series, config,
  onHover, onLeave, onPointClick,
}: {
  x: number; y: number; w: number; h: number; color: string;
  value: number; xValue: any; xColumn: string; series: string;
  config: PrismChartConfig;
  onHover: (ev: React.MouseEvent) => void;
  onLeave: () => void;
  onPointClick?: (e: ChartClickEvent) => void;
}) {
  return (
    <g
      className="cursor-pointer"
      onMouseEnter={onHover}
      onMouseMove={onHover}
      onMouseLeave={onLeave}
      onClick={() => onPointClick?.({ xColumn, xValue, series, value })}
    >
      <rect x={x} y={y} width={w} height={Math.max(0.5, h)} fill={color} opacity={0.92} rx="2" className="transition-all hover:opacity-100" />
      {config.data_labels && h > 18 && w > 20 && (
        <text x={x + w / 2} y={y + 12} textAnchor="middle" fontSize="10" fill="#fafafa" className="num pointer-events-none">
          {shortNum(value)}
        </text>
      )}
    </g>
  );
}

// ─────────────────────────────────────────────── Pie / Donut

function PieView({ columns, rows, config, width, height, donut, onPointClick }: {
  columns: string[]; rows: any[][]; config: PrismChartConfig;
  width: number; height: number; donut: boolean;
  onPointClick?: (e: ChartClickEvent) => void;
}) {
  const labelKey = config.x ?? columns[0];
  const valueKey = config.y && typeof config.y === 'string'
    ? config.y
    : (columns.find((c) => isNumericCol(rows, columns.indexOf(c))) ?? columns[1]);
  const li = columns.indexOf(labelKey);
  const vi = columns.indexOf(valueKey as string);
  const data = rows.map((r) => ({ label: String(r[li] ?? ''), value: num(r[vi]) }))
                    .filter((d) => Number.isFinite(d.value) && d.value > 0);
  const total = data.reduce((a, d) => a + d.value, 0) || 1;

  const cx = width / 2;
  const cy = height / 2;
  const R = Math.min(width, height) / 2 - 28;
  const innerR = donut ? R * 0.55 : 0;

  const containerRef = useRef<HTMLDivElement | null>(null);
  const [hover, setHover] = useState<number | null>(null);
  const [tip, setTip] = useState<{ x: number; y: number; title: string; rows: TooltipRow[] } | null>(null);
  const offset = config.color_offset ?? 0;

  let acc = 0;
  const slices = data.map((d) => {
    const a0 = acc / total * Math.PI * 2 - Math.PI / 2;
    acc += d.value;
    const a1 = acc / total * Math.PI * 2 - Math.PI / 2;
    return { d, a0, a1 };
  });

  function path(a0: number, a1: number, r: number, ir: number): string {
    const large = a1 - a0 > Math.PI ? 1 : 0;
    const x0 = cx + r * Math.cos(a0);
    const y0 = cy + r * Math.sin(a0);
    const x1 = cx + r * Math.cos(a1);
    const y1 = cy + r * Math.sin(a1);
    if (ir === 0) return `M ${cx} ${cy} L ${x0} ${y0} A ${r} ${r} 0 ${large} 1 ${x1} ${y1} Z`;
    const ix0 = cx + ir * Math.cos(a0);
    const iy0 = cy + ir * Math.sin(a0);
    const ix1 = cx + ir * Math.cos(a1);
    const iy1 = cy + ir * Math.sin(a1);
    return `M ${ix0} ${iy0} L ${x0} ${y0} A ${r} ${r} 0 ${large} 1 ${x1} ${y1} L ${ix1} ${iy1} A ${ir} ${ir} 0 ${large} 0 ${ix0} ${iy0} Z`;
  }

  return (
    <div ref={containerRef} className="relative animate-fade-in" style={{ width, height }}>
      <svg width={width} height={height} className="block">
        {slices.map((s, i) => {
          const color = PALETTE[(offset + i) % PALETTE.length];
          const isHover = hover === i;
          const midA = (s.a0 + s.a1) / 2;
          const ox = isHover ? Math.cos(midA) * 6 : 0;
          const oy = isHover ? Math.sin(midA) * 6 : 0;
          return (
            <g key={i}
               className="cursor-pointer"
               style={{ transform: `translate(${ox}px, ${oy}px)`, transition: 'transform 120ms' }}
               onMouseEnter={(ev) => {
                 setHover(i);
                 setTip({
                   x: ev.clientX - rectLeft(containerRef.current),
                   y: ev.clientY - rectTop(containerRef.current),
                   title: s.d.label,
                   rows: [{ label: valueKey as string, value: fullNum(s.d.value), color, bold: true },
                          { label: 'share',           value: `${(s.d.value / total * 100).toFixed(1)}%`, color }],
                 });
               }}
               onMouseMove={(ev) => {
                 setTip((t) => t ? { ...t, x: ev.clientX - rectLeft(containerRef.current), y: ev.clientY - rectTop(containerRef.current) } : t);
               }}
               onMouseLeave={() => { setHover(null); setTip(null); }}
               onClick={() => onPointClick?.({ xColumn: labelKey, xValue: s.d.label, series: null, value: s.d.value })}>
              <path d={path(s.a0, s.a1, R, innerR)} fill={color} stroke="#0a0d18" strokeWidth="1.5" opacity={isHover ? 1 : 0.92} />
            </g>
          );
        })}

        {/* Donut center metric */}
        {donut && (
          <g>
            <text x={cx} y={cy - 6} textAnchor="middle" fontSize="11" fill="#9ca3af">{config.title || valueKey}</text>
            <text x={cx} y={cy + 14} textAnchor="middle" fontSize="20" fill="#fafafa" className="num" fontWeight={600}>{shortNum(total)}</text>
          </g>
        )}
      </svg>

      <ChartTooltip visible={!!tip} x={tip?.x ?? 0} y={tip?.y ?? 0} title={tip?.title} rows={tip?.rows ?? []} containerWidth={width} />

      <div className="absolute -bottom-2 left-3 right-3 flex flex-wrap gap-2 items-center justify-center text-[11px] mt-3">
        {data.slice(0, 8).map((d, i) => (
          <span key={i} className="inline-flex items-center gap-1.5 px-1.5 py-0.5">
            <span className="h-2 w-2 rounded-sm shrink-0" style={{ background: PALETTE[(offset + i) % PALETTE.length] }} />
            <span className="truncate max-w-[120px] text-chalk-300">{d.label}</span>
          </span>
        ))}
        {data.length > 8 && <span className="text-chalk-500">+{data.length - 8} more</span>}
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────── Scatter

function ScatterView({ columns, rows, config, width, height, onPointClick }: any) {
  const PAD = { l: 56, r: 18, t: 16, b: 38 };
  const innerW = width - PAD.l - PAD.r;
  const innerH = height - PAD.t - PAD.b;
  const xKey = config.x ?? columns[0];
  const yKey = (typeof config.y === 'string' ? config.y : Array.isArray(config.y) ? config.y[0] : null) ?? columns[1];
  const xIdx = columns.indexOf(xKey);
  const yIdx = columns.indexOf(yKey);

  const pts = rows.map((r: any[]) => ({ x: num(r[xIdx]), y: num(r[yIdx]), r }))
                  .filter((p: any) => !isNaN(p.x) && !isNaN(p.y));
  if (pts.length === 0) {
    return <div className="grid place-items-center text-[12.5px] text-chalk-500" style={{ height }}>no numeric pairs</div>;
  }

  const xs = pts.map((p: any) => p.x);
  const ys = pts.map((p: any) => p.y);
  const xMin = Math.min(...xs), xMax = Math.max(...xs);
  const yMin = Math.min(...ys), yMax = Math.max(...ys);
  const xS = (v: number) => PAD.l + (v - xMin) / (xMax - xMin || 1) * innerW;
  const yS = (v: number) => PAD.t + innerH - (v - yMin) / (yMax - yMin || 1) * innerH;

  const containerRef = useRef<HTMLDivElement | null>(null);
  const [tip, setTip] = useState<{ x: number; y: number; title: string; rows: TooltipRow[] } | null>(null);
  const color = PALETTE[(config.color_offset ?? 0) % PALETTE.length];

  return (
    <div ref={containerRef} className="relative animate-fade-in" style={{ width, height }}>
      <svg width={width} height={height} className="block">
        {ticks(yMin, yMax, 4).map((t, i) => (
          <g key={'y'+i}>
            <line x1={PAD.l} x2={PAD.l + innerW} y1={yS(t)} y2={yS(t)} stroke="#1a1f2e" />
            <text x={PAD.l - 8} y={yS(t) + 3} textAnchor="end" fontSize="10" fill="#6b7280" className="num">{shortNum(t)}</text>
          </g>
        ))}
        {ticks(xMin, xMax, 4).map((t, i) => (
          <text key={'x'+i} x={xS(t)} y={height - 10} textAnchor="middle" fontSize="10" fill="#9ca3af" className="num">{shortNum(t)}</text>
        ))}
        {pts.map((p: any, i: number) => (
          <circle key={i} cx={xS(p.x)} cy={yS(p.y)} r="3.5" fill={color} opacity="0.75"
            className="cursor-pointer transition-all hover:opacity-100"
            onMouseEnter={(ev) => setTip({
              x: ev.clientX - rectLeft(containerRef.current),
              y: ev.clientY - rectTop(containerRef.current),
              title: '',
              rows: [{ label: xKey, value: fullNum(p.x), color }, { label: yKey, value: fullNum(p.y), color, bold: true }],
            })}
            onMouseLeave={() => setTip(null)}
            onClick={() => onPointClick?.({ xColumn: xKey, xValue: p.x, series: yKey, value: p.y })} />
        ))}
        <text x={PAD.l + innerW / 2} y={height - 22} textAnchor="middle" fontSize="10" fill="#6b7280">{xKey}</text>
        <text x={14} y={PAD.t + innerH / 2} textAnchor="middle" fontSize="10" fill="#6b7280"
              transform={`rotate(-90 14 ${PAD.t + innerH / 2})`}>{yKey}</text>
      </svg>
      <ChartTooltip visible={!!tip} x={tip?.x ?? 0} y={tip?.y ?? 0} title={tip?.title} rows={tip?.rows ?? []} containerWidth={width} />
    </div>
  );
}

// ─────────────────────────────────────────────── Heatmap

function HeatmapView({ columns, rows, config, width, height, onPointClick }: any) {
  const PAD = { l: 104, r: 16, t: 28, b: 16 };
  const innerW = width - PAD.l - PAD.r;
  const innerH = height - PAD.t - PAD.b;
  const xKey = config.x ?? columns[0];
  const xIdx = columns.indexOf(xKey);
  const yIdxs = (Array.isArray(config.y) ? config.y : columns.filter((c: string) =>
    c !== xKey && isNumericCol(rows, columns.indexOf(c))
  )).map((k: string) => columns.indexOf(k));
  const cellW = innerW / Math.max(1, yIdxs.length);
  const cellH = innerH / Math.max(1, rows.length);
  let vMin = Infinity, vMax = -Infinity;
  for (const r of rows) for (const yi of yIdxs) {
    const n = num(r[yi]); if (Number.isFinite(n)) { if (n < vMin) vMin = n; if (n > vMax) vMax = n; }
  }
  const span = vMax - vMin || 1;
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [tip, setTip] = useState<{ x: number; y: number; title: string; rows: TooltipRow[] } | null>(null);

  return (
    <div ref={containerRef} className="relative animate-fade-in" style={{ width, height }}>
      <svg width={width} height={height} className="block">
        {yIdxs.map((yi: number, ci: number) => (
          <text key={'h'+ci} x={PAD.l + cellW * (ci + 0.5)} y={PAD.t - 10} textAnchor="middle" fontSize="10" fill="#9ca3af">
            {String(columns[yi]).slice(0, 14)}
          </text>
        ))}
        {rows.map((r: any[], ri: number) => (
          <g key={ri}>
            <text x={PAD.l - 8} y={PAD.t + cellH * (ri + 0.6)} textAnchor="end" fontSize="10" fill="#d1d5db">
              {String(r[xIdx] ?? '').slice(0, 14)}
            </text>
            {yIdxs.map((yi: number, ci: number) => {
              const v = num(r[yi]);
              const t = isNaN(v) ? 0 : (v - vMin) / span;
              const color = `hsl(${260 - t * 70}, 70%, ${28 + t * 50}%)`;
              return (
                <g key={ci}
                   className="cursor-pointer"
                   onMouseEnter={(ev) => setTip({
                     x: ev.clientX - rectLeft(containerRef.current),
                     y: ev.clientY - rectTop(containerRef.current),
                     title: String(r[xIdx]),
                     rows: [{ label: columns[yi], value: isNaN(v) ? '—' : fullNum(v), color, bold: true }],
                   })}
                   onMouseLeave={() => setTip(null)}
                   onClick={() => onPointClick?.({ xColumn: xKey, xValue: r[xIdx], series: columns[yi], value: isNaN(v) ? 0 : v })}>
                  <rect x={PAD.l + cellW * ci} y={PAD.t + cellH * ri} width={cellW - 1} height={cellH - 1} fill={color} rx="2" />
                  <text x={PAD.l + cellW * (ci + 0.5)} y={PAD.t + cellH * (ri + 0.6)} textAnchor="middle" fontSize="9.5" fill="#fafafa" className="num pointer-events-none">
                    {isNaN(v) ? '' : shortNum(v)}
                  </text>
                </g>
              );
            })}
          </g>
        ))}
      </svg>
      <ChartTooltip visible={!!tip} x={tip?.x ?? 0} y={tip?.y ?? 0} title={tip?.title} rows={tip?.rows ?? []} containerWidth={width} />
    </div>
  );
}

// ─────────────────────────────────────────────── KPI

function KPIView({ columns, rows, config }: any) {
  const idx = columns.indexOf(typeof config.y === 'string' ? config.y : columns[0]);
  const v = num(rows[0]?.[idx]);
  return (
    <div className="grid place-items-center py-8 animate-fade-in">
      <div className="text-center">
        <div className="kpi-label">{config.title || columns[idx] || 'metric'}</div>
        <div className="display num text-[44px] text-chalk-50 mt-1">{Number.isFinite(v) ? shortNum(v) : '—'}</div>
        {rows.length > 1 && (
          <div className="text-[11px] text-chalk-500 num mt-1">first of {rows.length} rows</div>
        )}
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────── DOM helpers

function rectLeft(el: HTMLDivElement | null) { return el?.getBoundingClientRect().left ?? 0; }
function rectTop(el: HTMLDivElement | null)  { return el?.getBoundingClientRect().top  ?? 0; }
