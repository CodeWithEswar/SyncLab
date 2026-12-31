import { useState } from 'react';
import { Collapsible, CollapsibleContent, CollapsibleTrigger, Icon } from '@synclab/ui';
import type { FaqItem } from '../data/landing-content';

export function FaqAccordion({ items }: { readonly items: readonly FaqItem[] }) {
  const [openId, setOpenId] = useState<string | null>(items[0]?.id ?? null);

  return (
    <div className="divide-y divide-[var(--border)] border-b border-[var(--border)]">
      {items.map((item) => {
        const isOpen = openId === item.id;
        return (
          <Collapsible
            key={item.id}
            open={isOpen}
            onOpenChange={(next) => setOpenId(next ? item.id : null)}
          >
            <CollapsibleTrigger asChild>
              <button
                type="button"
                className="flex w-full items-center justify-between gap-4 px-1 py-5 text-left transition-colors group focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--focus-ring)]"
              >
                <span className="text-lg font-medium tracking-tight group-hover:text-[var(--foreground-secondary)]">
                  {item.question}
                </span>
                <Icon
                  name="add"
                  size={20}
                  className={`text-[var(--foreground-muted)] motion-safe:transition-transform ${isOpen ? 'rotate-45' : ''}`}
                />
              </button>
            </CollapsibleTrigger>
            <CollapsibleContent className="px-1 pb-6">
              <p className="max-w-2xl text-[0.9375rem] leading-relaxed text-[var(--foreground-muted)]">
                {item.answer}
              </p>
            </CollapsibleContent>
          </Collapsible>
        );
      })}
    </div>
  );
}
