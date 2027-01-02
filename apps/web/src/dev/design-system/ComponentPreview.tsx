import {
  Component,
  useEffect,
  lazy,
  Suspense,
  useState,
  type ComponentType,
  type ReactNode,
} from 'react';
import {
  Badge,
  Button,
  CodeBlock,
  Icon,
  NumberInput,
  SegmentedControl,
  Select,
  Switch,
  SystemLoadingState,
  Tabs,
  TabsList,
  TabsTrigger,
  TabsContent,
  cn,
} from '@synclab/ui';
import type { Entry } from 'virtual:design-system';

type Values = Record<string, string | number | boolean>;
const files = import.meta.glob<{ default: ComponentType<Values> }>('./examples/*.tsx');
const sources = import.meta.glob<string>('./examples/*.tsx', { query: '?raw', import: 'default' });
const previews = new Map(Object.entries(files).map(([path, loader]) => [path, lazy(loader)]));

export class PreviewBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override render() {
    return this.state.failed ? (
      <div role="alert" className="p-4 text-sm">
        Unable to load this example. Reset or reload to retry.
      </div>
    ) : (
      this.props.children
    );
  }
}

function Source({ path, values }: { path: string; values: Values }) {
  const [text, setText] = useState('');
  const [error, setError] = useState(false);
  useEffect(() => {
    let live = true;
    const read = sources[path];
    if (!read) {
      setError(true);
      return;
    }
    void read().then(
      (value) => {
        if (live) setText(value);
      },
      () => {
        if (live) setError(true);
      },
    );
    return () => {
      live = false;
    };
  }, [path]);
  if (error) return <p role="alert">Source unavailable. Reopen Code to retry.</p>;
  if (!text) return <SystemLoadingState compact label="Reading source…" className="py-10" />;
  const props = Object.entries(values)
    .map(([key, value]) => key + '={' + JSON.stringify(value) + '}')
    .join(' ');
  return (
    <CodeBlock
      language="tsx"
      code={
        text.trim() +
        '\n\nexport function CurrentExample() {\n  return <Example ' +
        props +
        ' />;\n}'
      }
      filename="Example.tsx"
      showLineNumbers={false}
      allowCopy
      allowWrapToggle
      allowDownload
      allowExpand
      maxHeight={420}
    />
  );
}

const widths = [
  { label: 'Full width', value: '100%' },
  { label: 'Mobile · 320', value: '320px' },
  { label: 'Tablet · 768', value: '768px' },
  { label: 'Desktop · 1024', value: '1024px' },
];

function formatPropLabel(name: string): string {
  return name.replace(/[A-Z]/g, (c) => ' ' + c.toLowerCase()).replace(/^./, (c) => c.toUpperCase());
}

export function ComponentPreview({ entry }: { entry: Entry }) {
  const [revision, reset] = useState(0);
  const defaults = () => Object.fromEntries(entry.controls.map(({ name, value }) => [name, value]));
  const [values, set] = useState<Values>(defaults);
  const [width, setWidth] = useState('100%');
  const [compareAll, setCompareAll] = useState(false);

  const path = './examples/' + entry.id + '.tsx';
  const Example = previews.get(path);
  if (!Example) return <div role="alert">Missing example.</div>;

  const change = (key: string, value: Values[string]) => set((prev) => ({ ...prev, [key]: value }));

  // Primary enumerable control suitable for side-by-side live variant comparison.
  const primaryChoiceControl =
    entry.controls.find(
      (c) =>
        c.choices.length >= 2 &&
        c.choices.length <= 8 &&
        (c.name === 'variant' || c.name === 'tone' || c.name === 'size'),
    ) ?? entry.controls.find((c) => c.choices.length >= 2 && c.choices.length <= 6);

  return (
    <div className="docs-example min-w-0 text-sm text-[var(--foreground)]">
      <Tabs defaultValue="preview">
        <div className="flex min-w-0 flex-nowrap items-center justify-between gap-2">
          <TabsList aria-label="Example view" className="w-auto shrink-0" variant="underline">
            <TabsTrigger value="preview">Preview</TabsTrigger>
            <TabsTrigger value="code">Code</TabsTrigger>
          </TabsList>
          <div className="flex shrink-0 items-center gap-1.5">
            {primaryChoiceControl ? (
              <Button
                size="compact"
                variant={compareAll ? 'secondary' : 'ghost'}
                aria-pressed={compareAll}
                aria-label={
                  compareAll
                    ? 'Single view'
                    : `All ${formatPropLabel(primaryChoiceControl.name).toLowerCase()}s`
                }
                title={
                  compareAll
                    ? 'Single view'
                    : `All ${formatPropLabel(primaryChoiceControl.name).toLowerCase()}s`
                }
                className="size-8 min-h-0 rounded-full p-0 whitespace-nowrap sm:h-8 sm:w-auto sm:px-2.5"
                onClick={() => setCompareAll((v) => !v)}
              >
                <Icon name="layers" size={14} />
                <span className="hidden sm:inline">
                  {compareAll
                    ? 'Single view'
                    : `All ${formatPropLabel(primaryChoiceControl.name).toLowerCase()}s`}
                </span>
              </Button>
            ) : null}
            <Button
              size="compact"
              variant="ghost"
              aria-label="Reset"
              title="Reset"
              className="size-8 min-h-0 rounded-full p-0 whitespace-nowrap sm:h-8 sm:w-auto sm:px-2.5"
              onClick={() => {
                reset((v) => v + 1);
                set(defaults());
                setWidth('100%');
                setCompareAll(false);
              }}
            >
              <Icon name="undo" size={14} />
              <span className="hidden sm:inline">Reset</span>
            </Button>
          </div>
        </div>

        <TabsContent value="preview">
          <div className="rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--card)]">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-t-[var(--radius-panel)] border-b border-[var(--border)] bg-[var(--sidebar)] p-3">
              <span className="text-xs text-[var(--foreground-muted)]">
                {compareAll && primaryChoiceControl
                  ? `Comparing all ${primaryChoiceControl.choices.length} ${formatPropLabel(primaryChoiceControl.name).toLowerCase()}s`
                  : 'Illustrative example'}
              </span>
              <div className="w-40 max-w-full">
                <Select
                  aria-label="Container width"
                  value={width}
                  onValueChange={setWidth}
                  options={widths}
                />
              </div>
            </div>
            <div className="scrollbar-premium max-h-[65dvh] overflow-auto">
              <div
                style={{ width }}
                className="mx-auto grid min-h-40 min-w-0 grid-cols-[minmax(0,1fr)] content-center gap-3 p-4"
              >
                <PreviewBoundary key={`${revision}-${compareAll ? 'all' : 'one'}`}>
                  <Suspense
                    fallback={
                      <SystemLoadingState
                        compact
                        label="Loading example…"
                        className="w-full py-6"
                      />
                    }
                  >
                    {compareAll && primaryChoiceControl ? (
                      <div className="grid min-w-0 gap-3">
                        {primaryChoiceControl.choices.map((choice) => {
                          const typedChoice =
                            typeof primaryChoiceControl.value === 'number'
                              ? Number(choice)
                              : choice;
                          const isSelected = String(values[primaryChoiceControl.name]) === choice;
                          return (
                            <div
                              key={choice}
                              className={cn(
                                'min-w-0 space-y-2.5 rounded-[var(--radius-panel)] border p-3.5 transition-colors',
                                isSelected
                                  ? 'border-[var(--interactive-outline)]/60 bg-[var(--selected-background)]/15'
                                  : 'border-[var(--border)] bg-[var(--surface)]/50',
                              )}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <Badge
                                  tone={isSelected ? 'info' : 'neutral'}
                                  size="compact"
                                  className="font-mono"
                                >
                                  {primaryChoiceControl.name}=&ldquo;{choice}&rdquo;
                                </Badge>
                                <button
                                  type="button"
                                  onClick={() => {
                                    change(primaryChoiceControl.name, typedChoice);
                                    setCompareAll(false);
                                  }}
                                  className="cursor-pointer text-xs font-medium text-[var(--foreground-muted)] transition-colors hover:text-[var(--foreground)]"
                                >
                                  Select
                                </button>
                              </div>
                              <div className="preview-content min-w-0">
                                <Example
                                  {...values}
                                  {...{ [primaryChoiceControl.name]: typedChoice }}
                                />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="preview-content min-w-0">
                        <Example {...values} />
                      </div>
                    )}
                  </Suspense>
                </PreviewBoundary>
              </div>
            </div>
            {width !== '100%' && (
              <div className="px-4 pb-3 text-xs text-[var(--foreground-muted)]">
                Container width only. Viewport media queries still follow your browser.
              </div>
            )}
          </div>
        </TabsContent>

        <TabsContent value="code">
          <Source path={path} values={values} />
        </TabsContent>
      </Tabs>

      {entry.controls.length > 0 && (
        <fieldset className="mt-4 min-w-0 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface-elevated)]/35 p-3.5 sm:p-4">
          <legend className="px-1.5 text-xs font-semibold tracking-wide text-[var(--foreground-muted)] uppercase">
            Properties
          </legend>
          <div className="grid min-w-0 gap-4 sm:grid-cols-[repeat(auto-fit,minmax(min(100%,14rem),1fr))]">
            {entry.controls.map(({ name, value, choices }) => {
              const current = values[name] ?? value;
              const label = formatPropLabel(name);
              const isShortSegmented =
                choices.length >= 2 &&
                choices.length <= 4 &&
                choices.every((c) => c.length <= 14);

              return (
                <div key={name} className="min-w-0 space-y-1.5">
                  {typeof current === 'boolean' ? (
                    <label className="flex min-h-9 cursor-pointer items-center gap-2.5 text-xs font-medium text-[var(--foreground)]">
                      <Switch
                        aria-label={label}
                        checked={current}
                        onCheckedChange={(v) => change(name, v)}
                      />
                      <span>{label}</span>
                    </label>
                  ) : (
                    <>
                      <span className="block text-xs font-medium text-[var(--foreground-muted)]">
                        {label}
                      </span>
                      {typeof current === 'number' && !choices.length ? (
                        <NumberInput
                          aria-label={label}
                          min={1}
                          max={100}
                          value={current}
                          onChange={(e) =>
                            change(name, Math.min(100, Math.max(1, Number(e.target.value))))
                          }
                        />
                      ) : isShortSegmented ? (
                        <SegmentedControl
                          aria-label={label}
                          value={String(current)}
                          onValueChange={(v) =>
                            change(name, typeof current === 'number' ? Number(v) : v)
                          }
                          options={choices.map((v) => ({ value: v, label: v }))}
                          className="w-fit max-w-full"
                        />
                      ) : choices.length > 0 && choices.length <= 12 ? (
                        <div
                          role="group"
                          aria-label={label}
                          className="flex min-w-0 flex-wrap gap-1.5"
                        >
                          {choices.map((choice) => {
                            const active = String(current) === choice;
                            return (
                              <button
                                key={choice}
                                type="button"
                                aria-pressed={active}
                                onClick={() =>
                                  change(name, typeof current === 'number' ? Number(choice) : choice)
                                }
                                className={cn(
                                  'inline-flex h-8 cursor-pointer items-center rounded-full border px-3 font-mono text-xs transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]',
                                  active
                                    ? 'border-[var(--interactive-outline)] bg-[var(--selected-background)]/55 font-medium text-[var(--interactive-foreground)]'
                                    : 'border-[var(--border)] bg-[var(--surface)] text-[var(--foreground-secondary)] hover:border-[var(--border-strong)] hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)]',
                                )}
                              >
                                {choice}
                              </button>
                            );
                          })}
                        </div>
                      ) : (
                        <Select
                          aria-label={label}
                          value={String(current)}
                          options={choices.map((v) => ({ value: v, label: v }))}
                          onValueChange={(v) =>
                            change(name, typeof current === 'number' ? Number(v) : v)
                          }
                        />
                      )}
                    </>
                  )}
                </div>
              );
            })}
          </div>
        </fieldset>
      )}
    </div>
  );
}
