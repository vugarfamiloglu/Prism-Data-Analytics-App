import clsx from 'clsx';

/**
 * Prism Data Analytics App wordmark.
 *
 *   The mark: a tilted square with a 4-stop chromatic gradient → "white
 *   light passing through a prism." Pairs with a heavyweight geometric
 *   sans for the word "Prism" + a stacked "Data Analytics App" tagline.
 */
export default function Brand({
  size = 'md',
  collapsed = false,
  tagline = true,
}: { size?: 'sm' | 'md' | 'lg'; collapsed?: boolean; tagline?: boolean }) {
  const dim = size === 'lg' ? 'h-10 w-10' : size === 'sm' ? 'h-6 w-6' : 'h-8 w-8';
  const title = size === 'lg' ? 'text-[22px]' : size === 'sm' ? 'text-[13px]' : 'text-[15.5px]';
  const sub   = size === 'lg' ? 'text-[10.5px]' : 'text-[9px]';

  return (
    <div className="flex items-center gap-2.5">
      <div className={clsx('relative shrink-0', dim)} aria-hidden>
        {/* tilted square — the prism */}
        <div className="absolute inset-0 rounded-md rotate-12 bg-prism-fan shadow-violet-glow" />
        {/* inner core to suggest depth */}
        <div className="absolute inset-[18%] rounded-[3px] -rotate-12 bg-ink-900" />
        <div className="absolute inset-[34%] rounded-[2px] rotate-12 bg-prism-fan opacity-90" />
      </div>
      {!collapsed && (
        <div className="leading-tight">
          <div className={clsx('display font-semibold tracking-tight text-chalk-50', title)}>
            Prism
          </div>
          {tagline && (
            <div className={clsx('uppercase tracking-[0.18em] text-chalk-500 mt-1', sub)}>
              Data Analytics App
            </div>
          )}
        </div>
      )}
    </div>
  );
}
