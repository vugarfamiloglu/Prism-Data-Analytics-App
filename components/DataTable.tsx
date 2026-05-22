'use client';
import clsx from 'clsx';
import { fmtCell } from '@/lib/format';
import ColumnTypeBadge from './ColumnTypeBadge';
import type { ColumnType } from '@/lib/types';

interface Col { name: string; type: ColumnType; }

/**
 * Lightweight read-only table. Pass `compact` for the result-panel variant.
 * Sticky header, zebra-on-hover, monospace numerics.
 */
export default function DataTable({
  columns, rows, compact = false, maxHeight,
}: {
  columns: Col[]; rows: any[][] | Array<Record<string, any>>; compact?: boolean; maxHeight?: number | string;
}) {
  const isObjectRows = rows.length > 0 && !Array.isArray(rows[0]);
  const get = (r: any, i: number, name: string) => isObjectRows ? r[name] : r[i];

  return (
    <div className="overflow-auto rounded-lg border border-rule" style={maxHeight ? { maxHeight } : undefined}>
      <table className={clsx('p-table', compact && 'compact')}>
        <thead className="sticky top-0 z-10">
          <tr>
            {columns.map((c) => (
              <th key={c.name} className="whitespace-nowrap">
                <div className="flex items-center gap-2">
                  <span className="text-chalk-200">{c.name}</span>
                  <ColumnTypeBadge type={c.type} />
                </div>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr><td colSpan={Math.max(1, columns.length)} className="px-3 py-8 text-center text-[12.5px] text-chalk-500">
              No rows
            </td></tr>
          ) : rows.map((r, ri) => (
            <tr key={ri}>
              {columns.map((c, ci) => {
                const v = get(r as any, ci, c.name);
                const numeric = c.type === 'integer' || c.type === 'real';
                return (
                  <td key={c.name}
                      className={clsx('whitespace-nowrap', numeric && 'num text-right')}>
                    {v == null
                      ? <span className="text-chalk-500 italic">null</span>
                      : fmtCell(v)}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
