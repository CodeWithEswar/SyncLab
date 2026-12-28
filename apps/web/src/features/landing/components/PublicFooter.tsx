import { Link } from 'react-router';
import { Badge, SyncLabLogo } from '@synclab/ui';

const FOOTER_COLUMNS = [
  {
    heading: 'Product',
    links: [
      { label: 'Workspace Overview', to: '/overview' },
      { label: 'Recruiter Tour', to: '/recruiter' },
      { label: 'Network Playground', to: '/playground' },
      { label: 'Chaos Studio', to: '/chaos' },
      { label: 'Time Machine', to: '/time-machine' },
    ],
  },
  {
    heading: 'Engines',
    links: [
      { label: 'Local SQLite Storage', to: '/storage' },
      { label: 'Sync Protocol', to: '/protocol' },
      { label: 'Conflict Studio', to: '/conflicts' },
      { label: 'CRDT Studio', to: '/crdt' },
      { label: 'Convergence Engine', to: '/convergence' },
    ],
  },
  {
    heading: 'Developers',
    links: [
      { label: 'Documentation', to: '/docs' },
      { label: 'SDK Explorer', to: '/sdk' },
      { label: 'React SDK', to: '/react' },
      { label: 'Developer CLI', to: '/cli' },
      { label: 'Real-World Examples', to: '/examples' },
    ],
  },
  {
    heading: 'Governance',
    links: [
      { label: 'Security Center', to: '/security' },
      { label: 'Performance Baselines', to: '/performance' },
      { label: 'Quality & Traceability', to: '/quality' },
      { label: 'Release Readiness', to: '/release' },
      { label: 'Help & Roadmap', to: '/help' },
    ],
  },
] as const;

export function PublicFooter() {
  return (
    <footer className="border-t border-[var(--border)] bg-[var(--sidebar)]">
      <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-10 lg:grid-cols-[minmax(0,1.4fr)_repeat(4,minmax(0,1fr))]">
          <div className="space-y-4">
            <SyncLabLogo size={20} />
            <p className="max-w-xs text-xs leading-relaxed text-[var(--foreground-muted)]">
              Offline-first synchronization engine, distributed systems simulation lab, and
              developer SDK. Break the network. Trust the data.
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone="neutral">0.1.0-alpha.1</Badge>
              <Badge tone="info">Local prerelease</Badge>
            </div>
          </div>

          {FOOTER_COLUMNS.map((col) => (
            <div key={col.heading} className="space-y-3">
              <h3 className="font-mono text-[0.6875rem] font-medium tracking-[0.06em] text-[var(--foreground)] uppercase">
                {col.heading}
              </h3>
              <ul className="space-y-2">
                {col.links.map((link) => (
                  <li key={link.to}>
                    <Link
                      to={link.to}
                      className="text-xs text-[var(--foreground-muted)] transition-colors hover:text-[var(--foreground)]"
                    >
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        <div className="mt-12 flex flex-col gap-3 border-t border-[var(--border)] pt-6 text-xs text-[var(--foreground-subtle)] sm:flex-row sm:items-center sm:justify-between">
          <p>
            Honesty notice: No fabricated users, stars, testimonials, or uptime SLAs. Public cloud
            deployment and npm publishing are pending explicit release approval.
          </p>
          <a
            href="https://github.com/CodeWithEswar/SyncLab"
            target="_blank"
            rel="noopener noreferrer"
            className="shrink-0 font-mono hover:text-[var(--foreground)]"
          >
            github.com/CodeWithEswar/SyncLab
          </a>
        </div>
      </div>
    </footer>
  );
}
