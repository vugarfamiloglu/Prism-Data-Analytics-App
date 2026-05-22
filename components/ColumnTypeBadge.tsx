import clsx from 'clsx';
import type { ColumnType } from '@/lib/types';

const CLS: Record<ColumnType, string> = {
  integer: 'col-type-int',
  real:    'col-type-real',
  text:    'col-type-text',
  date:    'col-type-date',
  boolean: 'col-type-bool',
};

export default function ColumnTypeBadge({ type }: { type: ColumnType }) {
  return <span className={clsx(CLS[type] || 'col-type-null')}>{type}</span>;
}
