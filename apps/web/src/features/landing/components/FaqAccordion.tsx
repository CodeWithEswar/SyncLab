import { useState } from 'react';
import { Collapsible, CollapsibleContent, CollapsibleTrigger, Icon } from '@synclab/ui';
import type { FaqItem } from '../data/landing-content';

export function FaqAccordion({ items }: { readonly items: readonly FaqItem[] }) {
  const [openId, setOpenId] = useState<string | null>(items[0]?.id ?? null);

  return (
    <div className="divide-y divide-[var(--border)] overflow-hidden rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)]">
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
                className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left transition-colors hover:bg-[var(--surface-hover)] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--focus-ring)]"
              >
                <span className="text-sm font-medium text-[var(--foreground)]">
                  {item.question}
                </span>
                <Icon
                  name={isOpen ? 'chevronUp' : 'chevronDown'}
                  size={16}
                  className="text-[var(--foreground-muted)]"
                />
              </button>
            </CollapsibleTrigger>
            <CollapsibleContent className="px-5 pb-4">
              <p className="max-w-3xl text-sm leading-relaxed text-[var(--foreground-secondary)]">
                {item.answer}
              </p>
            </CollapsibleContent>
          </Collapsible>
        );
      })}
    </div>
  );
}
