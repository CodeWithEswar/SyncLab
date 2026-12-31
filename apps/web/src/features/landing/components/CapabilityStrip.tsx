import { Icon } from '@synclab/ui';
import { CAPABILITY_ITEMS } from '../data/navigation-config';

/**
 * Restrained monochrome engineering capability strip replacing invented social proof (NAV-006).
 */
export function CapabilityStrip() {
  return (
    <section
      aria-label="Core engineering capabilities"
      className="border-y border-[var(--border)] bg-[var(--sidebar)]"
    >
      <div className="sl-container grid grid-cols-2 gap-x-4 gap-y-6 py-10 sm:grid-cols-3 lg:grid-cols-5">
        {CAPABILITY_ITEMS.map((item) => (
          <div
            key={item.label}
            className="flex flex-col items-start gap-2 md:items-center md:flex-row md:gap-3"
          >
            <Icon name={item.icon} size={21} className="text-[var(--foreground-secondary)]" />
            <div className="min-w-0">
              <p className="text-[0.8125rem] font-medium text-[var(--foreground)]">{item.label}</p>
              <p className="mt-1 text-xs text-[var(--foreground-muted)]">{item.detail}</p>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
