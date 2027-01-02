import { useMemo, useState } from 'react';
import { Badge, Card, EmptyState, Kbd, SearchInput, SegmentedControl } from '@synclab/ui';
import {
  KEYBOARD_SHORTCUTS,
  SHORTCUT_CATEGORIES,
  formatShortcutKeys,
  isMacPlatform,
  type ShortcutCategory,
} from '../../app/registry/shortcuts';

type PlatformMode = 'other' | 'mac';

export function HelpShortcutsSection() {
  const [platform, setPlatform] = useState<PlatformMode>(() => (isMacPlatform() ? 'mac' : 'other'));
  const [query, setQuery] = useState('');

  const grouped = useMemo(() => {
    const q = query.trim().toLowerCase();
    const map = new Map<ShortcutCategory, typeof KEYBOARD_SHORTCUTS>();
    for (const cat of SHORTCUT_CATEGORIES) {
      const items = KEYBOARD_SHORTCUTS.filter((s) => {
        if (s.category !== cat) return false;
        if (!q) return true;
        return (
          s.label.toLowerCase().includes(q) ||
          s.description.toLowerCase().includes(q) ||
          s.context.toLowerCase().includes(q) ||
          s.category.toLowerCase().includes(q) ||
          s.macKeys.some((k) => k.toLowerCase().includes(q)) ||
          s.otherKeys.some((k) => k.toLowerCase().includes(q))
        );
      });
      if (items.length > 0) map.set(cat, items);
    }
    return map;
  }, [query]);

  return (
    <div className="min-w-0 space-y-4">
      <div className="flex min-w-0 flex-col gap-3 @xl/help:flex-row @xl/help:items-center @xl/help:justify-between">
        <div className="min-w-0 flex-1 sm:max-w-sm">
          <SearchInput
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onClear={() => setQuery('')}
            placeholder="Search shortcuts or contexts…"
            aria-label="Search keyboard shortcuts"
          />
        </div>
        <SegmentedControl<PlatformMode>
          aria-label="Keyboard platform"
          value={platform}
          onValueChange={setPlatform}
          options={[
            { value: 'other', label: 'Windows / Linux' },
            { value: 'mac', label: 'macOS' },
          ]}
        />
      </div>

      <p className="text-sm leading-relaxed text-[var(--foreground-muted)]">
        Choose your keyboard platform, then search by action or key. Check the screen listed beside
        each shortcut. If a key types text, leave the input and try again. Touch devices need a
        connected keyboard.
      </p>

      {grouped.size === 0 ? (
        <Card className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-6">
          <EmptyState
            icon="command"
            title="No matching shortcuts"
            description="Try searching for command, sidebar, zoom, video, or Escape."
          />
        </Card>
      ) : (
        <div className="space-y-4">
          {Array.from(grouped.entries()).map(([category, items]) => (
            <Card
              key={category}
              className="overflow-hidden rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)]"
            >
              <div className="flex items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--surface-elevated)]/40 px-4 py-3 sm:px-5">
                <h3 className="text-base font-bold text-[var(--foreground)]">{category}</h3>
                <Badge tone="outline" size="compact">
                  {items.length}
                </Badge>
              </div>
              <div className="divide-y divide-[var(--border)]">
                {items.map((shortcut) => (
                  <div
                    key={shortcut.id}
                    className="flex flex-col gap-2 px-4 py-3 @xl/help:flex-row @xl/help:items-center @xl/help:justify-between sm:gap-4 sm:px-5"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-[var(--foreground)]">{shortcut.label}</p>
                      <p className="mt-1 text-sm leading-relaxed text-[var(--foreground-muted)]">
                        {shortcut.description}
                      </p>
                    </div>
                    <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                      <span className="mr-1 text-xs text-[var(--foreground-muted)]">
                        {shortcut.context}
                      </span>
                      {formatShortcutKeys(shortcut, platform === 'mac').map((key, idx) => (
                        <Kbd key={`${shortcut.id}-${key}-${idx}`}>{key}</Kbd>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
