'use client';
import clsx from 'clsx';

export interface TooltipRow {
  label: string;
  value: string;
  color?: string;
  bold?: boolean;
}

interface Props {
  visible: boolean;
  x: number;
  y: number;
  title?: string;
  rows: TooltipRow[];
  /** Container width so we can flip the tooltip to the left when near the right edge. */
  containerWidth?: number;
}

/**
 * Floating tooltip shared by every chart. Positions itself relative to the
 * chart's container; when there's no room on the right, flips to the left
 * of the cursor.
 */
export default function ChartTooltip({ visible, x, y, title, rows, containerWidth = 800 }: Props) {
  if (!visible) return null;
  const flipLeft = x > containerWidth - 200;
  return (
    <div
      className={clsx(
        'pointer-events-none absolute z-30 min-w-[160px] max-w-[280px] rounded-lg border border-rule bg-ink-950/95 backdrop-blur px-3 py-2 shadow-card animate-fade-in',
      )}
      style={{
        left: flipLeft ? x - 12 : x + 12,
        top:  y + 12,
        transform: flipLeft ? 'translateX(-100%)' : undefined,
      }}
    >
      {title && (
        <div className="text-[11px] font-medium text-chalk-100 mb-1.5 truncate">{title}</div>
      )}
      <ul className="space-y-1">
        {rows.map((r, i) => (
          <li key={i} className="flex items-center justify-between gap-3 text-[11.5px]">
            <span className="flex items-center gap-1.5 truncate text-chalk-300">
              {r.color && <span className="h-2 w-2 rounded-sm shrink-0" style={{ background: r.color }} />}
              <span className="truncate">{r.label}</span>
            </span>
            <span className={clsx('num shrink-0', r.bold ? 'text-chalk-50 font-semibold' : 'text-chalk-100')}>
              {r.value}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
