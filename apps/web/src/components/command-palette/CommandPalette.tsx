import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Dialog,
  DialogDescription,
  DialogOverlay,
  DialogPortal,
  DialogRawContent,
  DialogTitle,
  Icon,
  Kbd,
  cn,
  useToast,
} from '@synclab/ui';
import {
  COMMAND_CATEGORY_ORDER,
  filterCommands,
  type AppCommand,
  type CommandCategory,
} from '../../app/registry/commands';

export interface CommandPaletteProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly commands: readonly AppCommand[];
}

/**
 * Global keyboard-first command palette (`Ctrl+K` / `Cmd+K`).
 * Executes only explicitly registered trusted application commands and guards
 * against duplicate concurrent execution.
 */
export function CommandPalette({ open, onOpenChange, commands }: CommandPaletteProps) {
  const { notify } = useToast();
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const executingRef = useRef(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const filtered = useMemo(() => filterCommands(commands, query), [commands, query]);

  const grouped = useMemo(() => {
    const groups = new Map<CommandCategory, AppCommand[]>();
    for (const category of COMMAND_CATEGORY_ORDER) {
      groups.set(category, []);
    }
    for (const command of filtered) {
      groups.get(command.category)?.push(command);
    }
    return COMMAND_CATEGORY_ORDER.map((category) => ({
      category,
      items: groups.get(category) ?? [],
    })).filter((group) => group.items.length > 0);
  }, [filtered]);

  const flatItems = useMemo(() => grouped.flatMap((group) => group.items), [grouped]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query, open]);

  useEffect(() => {
    if (!open) {
      setQuery('');
      executingRef.current = false;
    }
  }, [open]);

  const runCommand = async (command: AppCommand) => {
    if (executingRef.current) return;
    executingRef.current = true;
    try {
      await command.execute();
      onOpenChange(false);
    } catch {
      notify({
        id: 'command-palette-error',
        title: 'Command could not be completed',
        description: 'Please try again or check application status.',
        variant: 'error',
      });
    } finally {
      executingRef.current = false;
    }
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (flatItems.length === 0) return;

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex((prev) => (prev + 1) % flatItems.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((prev) => (prev - 1 + flatItems.length) % flatItems.length);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const target = flatItems[activeIndex];
      if (target) void runCommand(target);
    }
  };

  let runningIndex = -1;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPortal>
        <DialogOverlay className="fixed inset-0 z-[var(--z-modal)] bg-[var(--overlay-scrim)] backdrop-blur-[1px]" />
        <DialogRawContent
          onKeyDown={handleKeyDown}
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            inputRef.current?.focus();
          }}
          className="fixed top-[15vh] left-1/2 z-[var(--z-modal)] w-[min(36rem,calc(100vw-1.5rem))] -translate-x-1/2 overflow-hidden rounded-[var(--radius-xl)] border border-[var(--border-strong)] bg-[var(--surface)] shadow-[var(--shadow-popover)] focus:outline-none"
        >
          <DialogTitle className="sr-only">Command palette</DialogTitle>
          <DialogDescription className="sr-only">
            Search and execute available SyncLab navigation and workspace commands.
          </DialogDescription>

          <div className="flex items-center gap-2.5 border-b border-[var(--border)] px-3.5">
            <Icon name="search" size={16} className="text-[var(--foreground-subtle)]" />
            <input
              ref={inputRef}
              type="search"
              role="combobox"
              aria-expanded={open}
              aria-controls="synclab-command-list"
              aria-activedescendant={
                flatItems[activeIndex] ? `cmd-${flatItems[activeIndex].id}` : undefined
              }
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search commands, routes, or preferences…"
              className="h-12 w-full bg-transparent text-sm text-[var(--foreground)] placeholder:text-[var(--foreground-subtle)] focus:outline-none"
            />
            <Kbd>Esc</Kbd>
          </div>

          <div
            id="synclab-command-list"
            role="listbox"
            aria-label="Available commands"
            className="max-h-[min(22rem,55vh)] overflow-y-auto p-2"
          >
            <p className="sr-only" aria-live="polite">
              {flatItems.length} {flatItems.length === 1 ? 'command' : 'commands'} available.
            </p>
            {grouped.length === 0 ? (
              <div className="px-4 py-10 text-center">
                <p className="text-sm font-medium text-[var(--foreground)]">No matching commands</p>
                <p className="mt-1 text-xs text-[var(--foreground-muted)]">
                  Try searching for Overview, Settings, theme, or sidebar.
                </p>
              </div>
            ) : (
              grouped.map((group) => (
                <div key={group.category} className="mb-2 last:mb-0">
                  <p className="px-2.5 py-1.5 font-mono text-[0.6875rem] font-medium tracking-[0.06em] text-[var(--foreground-subtle)] uppercase">
                    {group.category}
                  </p>
                  {group.items.map((item) => {
                    runningIndex += 1;
                    const itemIndex = runningIndex;
                    const selected = itemIndex === activeIndex;
                    return (
                      <button
                        key={item.id}
                        id={`cmd-${item.id}`}
                        type="button"
                        role="option"
                        aria-selected={selected}
                        onMouseEnter={() => setActiveIndex(itemIndex)}
                        onClick={() => void runCommand(item)}
                        className={cn(
                          'flex w-full items-center gap-3 rounded-[var(--radius-sm)] px-2.5 py-2 text-left transition-colors focus:outline-none',
                          selected
                            ? 'bg-[var(--surface-elevated)] text-[var(--foreground)]'
                            : 'text-[var(--foreground-secondary)] hover:bg-[var(--surface-hover)]',
                        )}
                      >
                        <Icon
                          name={item.icon}
                          size={15}
                          className="text-[var(--foreground-muted)]"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[0.8125rem] font-medium">{item.title}</p>
                          {item.description ? (
                            <p className="truncate text-xs text-[var(--foreground-muted)]">
                              {item.description}
                            </p>
                          ) : null}
                        </div>
                        {item.shortcutKeys ? (
                          <span className="hidden shrink-0 items-center gap-1 sm:inline-flex">
                            {item.shortcutKeys.map((key) => (
                              <Kbd key={key}>{key}</Kbd>
                            ))}
                          </span>
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              ))
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] bg-[var(--sidebar)] px-3.5 py-2 text-[0.6875rem] text-[var(--foreground-muted)]">
            <div className="flex items-center gap-3">
              <span className="inline-flex items-center gap-1">
                <Kbd>↑</Kbd>
                <Kbd>↓</Kbd>
                Navigate
              </span>
              <span className="inline-flex items-center gap-1">
                <Kbd>Enter</Kbd>
                Select
              </span>
            </div>
            <span className="font-mono">SyncLab</span>
          </div>
        </DialogRawContent>
      </DialogPortal>
    </Dialog>
  );
}
