import { Link } from 'react-router';
import { Icon, SyncLabMark } from '@synclab/ui';
import { TECHNOLOGY_REGISTRY } from '../data/technology-registry';

const bindings = TECHNOLOGY_REGISTRY.filter(({ id }) => id === 'react' || id === 'typescript');
const stores = TECHNOLOGY_REGISTRY.filter(
  ({ id }) => id === 'sqlite' || id === 'postgresql' || id === 'supabase',
);

export function DeveloperTools() {
  return (
    <section
      aria-label="Developer tools"
      className="sl-container mt-4 grid gap-4 text-center sm:grid-cols-2 lg:grid-cols-[1.5fr_1fr_1fr]"
    >
      <Link
        to="/sdk"
        className="sl-panel sl-tool group gap-5 sm:col-span-2 lg:col-span-1 lg:row-span-2"
      >
        <div className="sl-sdk-mark">
          <SyncLabMark size={152} className="size-full" />
        </div>
        <h2 className="sl-title">The SyncLab SDK</h2>
        <p className="max-w-72 text-lg leading-snug text-pretty text-[var(--foreground-secondary)]">
          Add offline sync to your app with the TypeScript client.
        </p>
        <span className="sl-pill">
          Explore the SDK <Icon name="arrowRight" size={16} />
        </span>
      </Link>

      <Link
        to="/react"
        className="sl-panel sl-tool sl-bindings gap-8 sm:col-span-2 sm:flex-row sm:text-left"
      >
        <div aria-hidden="true" className="sl-react-tiles flex -space-x-2">
          {bindings.map((item) => (
            <span
              key={item.id}
              style={{ background: item.tileBg }}
              className="grid size-20 place-items-center rounded-[var(--radius-xl)] first:-rotate-12 last:rotate-12"
            >
              {item.logo}
            </span>
          ))}
        </div>
        <div>
          <h3 className="sl-subtitle">Sync in React</h3>
          <span className="mt-3 inline-flex items-center gap-1 text-sm font-medium text-[var(--foreground-secondary)]">
            Explore React hooks <Icon name="arrowRight" size={14} />
          </span>
        </div>
      </Link>

      <Link to="/cli" className="sl-panel sl-tool gap-8">
        <div
          className="w-full max-w-64 rounded-[var(--radius-lg)] border border-[var(--border-strong)] bg-[var(--background)] p-4 text-left"
          aria-hidden="true"
        >
          <div className="mb-6 flex gap-1.5 text-[var(--border-strong)]">
            <span className="size-2 rounded-full bg-current" />
            <span className="size-2 rounded-full bg-current" />
            <span className="size-2 rounded-full bg-current" />
          </div>
          <code className="sl-command inline-block font-mono text-sm">
            <span className="text-[var(--success-foreground)]">$</span> synclab doctor
          </code>
        </div>
        <h3 className="sl-subtitle">
          Run checks
          <br />
          from the CLI
        </h3>
      </Link>

      <Link to="/protocol" className="sl-panel sl-tool gap-8">
        <div className="sl-stores flex items-center justify-center gap-2 py-6" aria-hidden="true">
          {stores.map((item) => (
            <span
              key={item.id}
              style={{ background: item.tileBg }}
              className="grid size-14 place-items-center rounded-[var(--radius-xl)] first:translate-y-3 first:-rotate-12 last:translate-y-3 last:rotate-12"
            >
              {item.logo}
            </span>
          ))}
        </div>
        <h3 className="sl-subtitle">
          From SQLite
          <br />
          to PostgreSQL
        </h3>
      </Link>
    </section>
  );
}
