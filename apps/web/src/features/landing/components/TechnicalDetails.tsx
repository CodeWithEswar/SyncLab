import { Link } from 'react-router';
import {
  Badge,
  CodeBlock,
  DiffBlock,
  Icon,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  TerminalBlock,
} from '@synclab/ui';
import {
  ARCHITECTURE_LAYERS,
  CLI_SNIPPET,
  DIFF_MODIFIED_CONFIG,
  DIFF_ORIGINAL_CONFIG,
  ENGINEERING_PRINCIPLES,
  FAILURE_MODES,
  REACT_SNIPPET,
  SDK_SNIPPET,
  SYNC_PIPELINE_STAGES,
  TECH_STACK,
} from '../data/landing-content';

export function TechnicalDetails() {
  return (
    <div className="sl-container">
      <section id="developers" className="sl-panel px-3 py-10 sm:p-10 lg:p-14">
        <Tabs
          defaultValue="sdk"
          className="sl-code grid items-center gap-8 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:gap-14"
        >
          <div className="mx-auto min-w-0 max-w-md text-center lg:text-left">
            <h2 className="sl-title">Start with a collection</h2>
            <p className="sl-description">
              Define a task in TypeScript, connect it to React and check your setup from the
              terminal.
            </p>
            <TabsList
              aria-label="Code examples"
              className="mt-7 grid grid-cols-2 border-0 bg-transparent"
            >
              <TabsTrigger value="sdk">
                <Icon name="cube" />
                @synclab/sdk
              </TabsTrigger>
              <TabsTrigger value="react">
                <Icon name="code" />
                @synclab/react
              </TabsTrigger>
              <TabsTrigger value="cli">
                <Icon name="terminal" />
                @synclab/cli
              </TabsTrigger>
              <TabsTrigger value="diff">
                <Icon name="conflict" />
                Retry Policy Diff
              </TabsTrigger>
            </TabsList>
            <p className="mt-6 text-sm text-[var(--foreground-muted)]">
              Local alpha packages. Unpublished on npm.
            </p>
            <Link to="/sdk" className="sl-link">
              Read the SDK guide <Icon name="arrowRight" size={15} />
            </Link>
          </div>
          <TabsContent value="sdk">
            <CodeBlock
              code={SDK_SNIPPET}
              language="typescript"
              filename="sync-client.ts"
              showLineNumbers
              highlightLines={[11, 12, 13, 14]}
              collapseAfterLines={16}
              allowExpand
              defaultWrap
              allowWrapToggle
            />
          </TabsContent>
          <TabsContent value="react">
            <CodeBlock
              code={REACT_SNIPPET}
              language="tsx"
              filename="task-board.tsx"
              showLineNumbers
              highlightLines={[4, 5]}
              collapseAfterLines={16}
              allowExpand
              defaultWrap
              allowWrapToggle
            />
          </TabsContent>
          <TabsContent value="cli">
            <TerminalBlock
              title="synclab — terminal"
              command="synclab doctor --non-interactive --format json"
              output={CLI_SNIPPET}
              illustrative
            />
          </TabsContent>
          <TabsContent value="diff">
            <DiffBlock
              filename="sync-config.ts"
              original={DIFF_ORIGINAL_CONFIG}
              modified={DIFF_MODIFIED_CONFIG}
            />
          </TabsContent>
        </Tabs>
      </section>

      <section id="architecture" className="sl-band sl-architecture mx-auto max-w-5xl">
        <h2 className="sl-title text-center">How a write reaches every device</h2>
        <Tabs defaultValue="client" className="mt-8 space-y-5">
          <TabsList
            aria-label="Architecture layers"
            className="mx-auto grid w-full grid-cols-2 gap-3 border-0 bg-transparent sm:grid-cols-4"
          >
            {ARCHITECTURE_LAYERS.map((layer) => (
              <TabsTrigger key={layer.id} value={layer.id}>
                <Icon name={layer.icon} size={24} />
                {layer.label}
              </TabsTrigger>
            ))}
          </TabsList>

          {ARCHITECTURE_LAYERS.map((layer) => (
            <TabsContent key={layer.id} value={layer.id}>
              <div className="sl-panel grid gap-8 p-6 sm:p-10 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
                <div className="space-y-3">
                  <h3 className="sl-subtitle">{layer.title}</h3>
                  <p className="text-base leading-relaxed text-[var(--foreground-muted)]">
                    {layer.summary}
                  </p>
                  <div className="flex flex-wrap gap-1.5 pt-2">
                    {layer.packages.map((pkg) => (
                      <Badge key={pkg} tone="neutral">
                        <span className="font-mono">{pkg}</span>
                      </Badge>
                    ))}
                  </div>
                </div>
                <div className="space-y-4">
                  <div>
                    <p className="font-mono text-xs text-[var(--foreground-muted)]">
                      Responsibilities
                    </p>
                    <ul className="mt-2 space-y-1.5 text-sm text-[var(--foreground-secondary)]">
                      {layer.responsibilities.map((item) => (
                        <li key={item} className="flex items-start gap-2">
                          <Icon
                            name="check"
                            size={13}
                            className="mt-0.5 text-[var(--success-foreground)]"
                          />
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div className="border-t border-[var(--border)] pt-3">
                    <p className="font-mono text-xs text-[var(--foreground-muted)]">Boundaries</p>
                    <ul className="mt-2 space-y-1.5 text-sm text-[var(--foreground-muted)]">
                      {layer.boundaries.map((item) => (
                        <li key={item} className="flex items-start gap-2">
                          <Icon name="shield" size={13} className="mt-0.5" />
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>
            </TabsContent>
          ))}
        </Tabs>
        <div className="mt-8 divide-y divide-[var(--border)] border-y border-[var(--border)]">
          <details>
            <summary className="flex cursor-pointer items-center justify-between gap-4 py-5 text-lg font-medium">
              Follow the nine stages of sync <Icon name="add" size={20} />
            </summary>
            <ol className="grid gap-5 pb-8 sm:grid-cols-3">
              {SYNC_PIPELINE_STAGES.map((stage) => (
                <li key={stage.index}>
                  <span className="mr-2 font-mono text-sm text-[var(--foreground-muted)]">
                    {stage.index}
                  </span>
                  {stage.title}
                  <p className="mt-1 text-sm text-[var(--foreground-muted)]">{stage.detail}</p>
                </li>
              ))}
            </ol>
          </details>
          <details>
            <summary className="flex cursor-pointer items-center justify-between gap-4 py-5 text-lg font-medium">
              What happens when the network fails? <Icon name="add" size={20} />
            </summary>
            <div className="grid gap-6 pb-8 sm:grid-cols-2">
              {FAILURE_MODES.map((mode) => (
                <div key={mode.id}>
                  <h3 className="font-semibold">{mode.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-[var(--foreground-muted)]">
                    {mode.problem} {mode.response}
                  </p>
                </div>
              ))}
            </div>
          </details>
          <details>
            <summary className="flex cursor-pointer items-center justify-between gap-4 py-5 text-lg font-medium">
              Engineering principles and technology stack <Icon name="add" size={20} />
            </summary>
            <div className="grid gap-6 pb-8 sm:grid-cols-3">
              {ENGINEERING_PRINCIPLES.map((item) => (
                <div key={item.code}>
                  <h3 className="font-semibold">{item.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-[var(--foreground-muted)]">
                    {item.body}
                  </p>
                </div>
              ))}
            </div>
            <div className="grid gap-6 pb-8 sm:grid-cols-4">
              {TECH_STACK.map((group) => (
                <div key={group.category}>
                  <h3 className="font-semibold">{group.category}</h3>
                  <ul className="mt-2 space-y-1 font-mono text-sm text-[var(--foreground-muted)]">
                    {group.items.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </details>
        </div>
      </section>
    </div>
  );
}
