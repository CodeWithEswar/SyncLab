import { useId, useState } from 'react';
import { Link } from 'react-router';
import { Badge, Icon, IconButton, SyncLabLogo, ThemeSwitcher } from '@synclab/ui';
import { GITHUB_REPO_URL } from '../data/navigation-config';

const FOOTER_COLUMNS = [
  {
    heading: 'Product',
    links: [
      { label: 'Overview', to: '/overview' },
      { label: 'Playground', to: '/playground' },
      { label: 'Chaos Studio', to: '/chaos' },
      { label: 'Network Conditions', to: '/network' },
      { label: 'Time Machine', to: '/time-machine' },
      { label: 'Recruiter Tour', to: '/recruiter' },
    ],
  },
  {
    heading: 'Engines',
    links: [
      { label: 'Sync Engine', to: '/sync' },
      { label: 'Local Storage', to: '/storage' },
      { label: 'Conflict Studio', to: '/conflicts' },
      { label: 'CRDT Studio', to: '/crdt' },
      { label: 'Recovery', to: '/recovery' },
      { label: 'Convergence', to: '/convergence' },
    ],
  },
  {
    heading: 'Developers',
    links: [
      { label: 'Documentation', to: '/docs' },
      { label: 'Developer SDK', to: '/sdk' },
      { label: 'React SDK', to: '/react' },
      { label: 'Developer CLI', to: '/cli' },
      { label: 'Protocol', to: '/protocol' },
      { label: 'Examples', to: '/examples' },
    ],
  },
  {
    heading: 'Project',
    links: [
      { label: 'Security Center', to: '/security' },
      { label: 'Performance', to: '/performance' },
      { label: 'Benchmarks', to: '/benchmarks' },
      { label: 'Quality Gates', to: '/quality' },
      { label: 'Releases', to: '/release' },
      { label: 'Help & Roadmap', to: '/help' },
    ],
  },
] as const;

function LinkColumn({ column }: { readonly column: (typeof FOOTER_COLUMNS)[number] }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <div className="border-b border-[var(--border)] sm:border-none">
      <h3 className="font-semibold tracking-tight">
        <span className="hidden sm:inline">{column.heading}</span>
        <button
          type="button"
          aria-label={`${column.heading} links`}
          aria-expanded={open}
          aria-controls={id}
          className="flex w-full items-center justify-between py-4 sm:hidden"
          onClick={() => setOpen(!open)}
        >
          {column.heading}
          <Icon
            name="add"
            size={18}
            className={
              open
                ? 'rotate-45 motion-safe:transition-transform'
                : 'motion-safe:transition-transform'
            }
          />
        </button>
      </h3>
      <ul id={id} className={`pb-4 sm:mt-4 sm:block sm:pb-0 ${open ? 'block' : 'hidden'}`}>
        {column.links.map((link) => (
          <li key={link.to}>
            <Link
              to={link.to}
              className="inline-flex min-h-10 items-center text-sm text-[var(--foreground-muted)] underline-offset-4 hover:text-[var(--foreground)] hover:underline sm:min-h-9"
            >
              {link.label}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
function scrollToTop() {
  const reduced =
    document.documentElement.dataset['motion'] === 'reduce' ||
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  document.getElementById('public-home')?.focus({ preventScroll: true });
  window.scrollTo({ top: 0, behavior: reduced ? 'instant' : 'smooth' });
}
export function PublicFooter() {
  return (
    <footer className="bg-[var(--background)]">
      <div className="sl-container pb-8 pt-12 sm:pt-16">
        <div className="grid gap-8 lg:grid-cols-[1fr_3fr]">
          <div className="space-y-4">
            <SyncLabLogo size={26} variant="monochrome" />
            <p className="max-w-52 text-base leading-snug tracking-tight text-[var(--foreground-muted)]">
              Break the network.
              <br />
              Trust the data.
            </p>
            <a
              href={GITHUB_REPO_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-9 items-center gap-2 rounded-[var(--radius-md)] border border-[var(--border)] px-3 text-sm font-medium hover:bg-[var(--surface-hover)]"
            >
              <Icon name="github" size={17} />
              GitHub <Icon name="externalLink" size={13} />
            </a>
          </div>
          <nav
            aria-label="Footer"
            className="grid border-t border-[var(--border)] sm:grid-cols-4 sm:gap-x-4 sm:border-none"
          >
            {FOOTER_COLUMNS.map((column) => (
              <LinkColumn key={column.heading} column={column} />
            ))}
          </nav>
        </div>
        <div className="mt-7 flex flex-wrap items-start justify-between gap-6 sm:mt-12 sm:border-t sm:border-[var(--border)] sm:pt-7">
          <details className="group">
            <summary className="flex min-h-9 w-fit flex-wrap items-center gap-2 text-xs text-[var(--foreground-muted)] hover:text-[var(--foreground)]">
              <Badge tone="neutral" size="compact" dot>
                Local prerelease
              </Badge>
              <span className="font-mono">v0.1.0-alpha.1</span>
              <Icon
                name="chevronDown"
                size={14}
                className="motion-safe:transition-transform group-open:rotate-180"
              />
            </summary>
            <p className="mt-2 max-w-md text-sm leading-relaxed text-[var(--foreground-muted)]">
              SyncLab is not publicly deployed or published to npm. No fabricated users, stars,
              testimonials, or uptime claims appear on this page.
            </p>
          </details>
          <div className="flex w-full items-center justify-between gap-5 sm:w-auto">
            <ThemeSwitcher />
            <IconButton
              size="default"
              aria-label="Back to top"
              className="rounded-full border-[var(--border)]"
              icon={<Icon name="arrowRight" className="-rotate-90" size={17} />}
              onClick={scrollToTop}
            />
          </div>
        </div>
      </div>
    </footer>
  );
}
