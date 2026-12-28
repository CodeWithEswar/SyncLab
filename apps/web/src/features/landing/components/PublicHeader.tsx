import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import {
  Badge,
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Icon,
  Sheet,
  SheetContent,
  SheetTrigger,
  SyncLabLogo,
  useTheme,
} from '@synclab/ui';

const PRODUCT_ITEMS = [
  { label: 'Sync & Recovery', desc: 'Push, pull, receipts & checkpoints', to: '/sync' },
  { label: 'Conflict Studio', desc: '3-way diffs & merge strategies', to: '/conflicts' },
  { label: 'CRDT Studio', desc: 'G/PN-Counter, OR-Set & Maps', to: '/crdt' },
  { label: 'Chaos Engineering', desc: 'Fault timelines & assertions', to: '/chaos' },
  { label: 'Time Machine', desc: 'Virtual clock & replay forks', to: '/time-machine' },
] as const;

const DEVELOPER_ITEMS = [
  { label: 'SDK Explorer', desc: '@synclab/sdk adapters & plugins', to: '/sdk' },
  { label: 'React SDK', desc: 'Reactive hooks & SyncProvider', to: '/react' },
  { label: 'Developer CLI', desc: 'Typed terminal & CI commands', to: '/cli' },
  { label: 'Documentation', desc: 'API reference & Algorithm Academy', to: '/docs' },
  { label: 'Quality & Releases', desc: 'Readiness gates & prerelease status', to: '/quality' },
] as const;

const GITHUB_URL = 'https://github.com/CodeWithEswar/SyncLab';

/**
 * Compact sticky public navigation header for SyncLab's landing page.
 * Uses non-modal DropdownMenu (modal={false}) to prevent viewport shift (SCROLL-003, LANDING-008).
 */
export function PublicHeader() {
  const navigate = useNavigate();
  const { resolvedTheme, setMode } = useTheme();
  const [mobileOpen, setMobileOpen] = useState(false);

  const toggleTheme = () => setMode(resolvedTheme === 'dark' ? 'light' : 'dark');

  return (
    <header className="sticky top-0 z-40 border-b border-[var(--border)] bg-[var(--background)]/88 backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <div className="flex items-center gap-6">
          <Link
            to="/"
            className="inline-flex items-center gap-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
            aria-label="SyncLab landing home"
          >
            <SyncLabLogo size={20} />
          </Link>

          <nav aria-label="Primary" className="hidden items-center gap-1 lg:flex">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  className="inline-flex items-center gap-1 rounded-[var(--radius-sm)] px-2.5 py-1.5 text-xs font-medium text-[var(--foreground-secondary)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)]"
                >
                  Product
                  <Icon name="chevronDown" size={13} />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="w-64 p-1.5">
                {PRODUCT_ITEMS.map((item) => (
                  <DropdownMenuItem
                    key={item.to}
                    onSelect={() => void navigate(item.to)}
                    className="flex-col items-start gap-0.5 py-2"
                  >
                    <span className="text-xs font-medium text-[var(--foreground)]">
                      {item.label}
                    </span>
                    <span className="text-[0.6875rem] text-[var(--foreground-muted)]">
                      {item.desc}
                    </span>
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>

            <a
              href="#solutions"
              className="rounded-[var(--radius-sm)] px-2.5 py-1.5 text-xs font-medium text-[var(--foreground-secondary)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)]"
            >
              Solutions
            </a>
            <Link
              to="/playground"
              className="rounded-[var(--radius-sm)] px-2.5 py-1.5 text-xs font-medium text-[var(--foreground-secondary)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)]"
            >
              Playground
            </Link>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  className="inline-flex items-center gap-1 rounded-[var(--radius-sm)] px-2.5 py-1.5 text-xs font-medium text-[var(--foreground-secondary)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)]"
                >
                  Developers
                  <Icon name="chevronDown" size={13} />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="w-64 p-1.5">
                {DEVELOPER_ITEMS.map((item) => (
                  <DropdownMenuItem
                    key={item.to}
                    onSelect={() => void navigate(item.to)}
                    className="flex-col items-start gap-0.5 py-2"
                  >
                    <span className="text-xs font-medium text-[var(--foreground)]">
                      {item.label}
                    </span>
                    <span className="text-[0.6875rem] text-[var(--foreground-muted)]">
                      {item.desc}
                    </span>
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>

            <Link
              to="/docs"
              className="rounded-[var(--radius-sm)] px-2.5 py-1.5 text-xs font-medium text-[var(--foreground-secondary)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)]"
            >
              Docs
            </Link>
          </nav>
        </div>

        <div className="flex items-center gap-2">
          <a
            href={GITHUB_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="hidden items-center gap-1.5 rounded-[var(--radius-sm)] px-2.5 py-1.5 text-xs font-medium text-[var(--foreground-secondary)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)] md:inline-flex"
          >
            <Icon name="code" size={14} />
            GitHub
          </a>

          <button
            type="button"
            onClick={toggleTheme}
            aria-label={resolvedTheme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            className="inline-flex h-8 w-8 items-center justify-center rounded-[var(--radius-sm)] border border-[var(--border)] text-[var(--foreground-secondary)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)]"
          >
            <Icon name={resolvedTheme === 'dark' ? 'sun' : 'moon'} size={14} />
          </button>

          <Link
            to="/auth/sign-in"
            className="hidden rounded-[var(--radius-sm)] px-2.5 py-1.5 text-xs font-medium text-[var(--foreground-secondary)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)] sm:inline-flex"
          >
            Sign in
          </Link>

          <Button
            variant="primary"
            size="sm"
            onClick={() => void navigate('/overview')}
            className="hidden sm:inline-flex"
          >
            Launch SyncLab
          </Button>

          <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
            <SheetTrigger asChild>
              <button
                type="button"
                aria-label="Open navigation menu"
                className="inline-flex h-8 w-8 items-center justify-center rounded-[var(--radius-sm)] border border-[var(--border)] text-[var(--foreground)] hover:bg-[var(--surface-hover)] lg:hidden"
              >
                <Icon name="menu" size={16} />
              </button>
            </SheetTrigger>
            <SheetContent
              side="right"
              title="SyncLab Navigation"
              description="Explore studios, documentation, and local playgrounds."
            >
              <nav aria-label="Mobile navigation" className="space-y-5">
                <div className="flex items-center gap-2">
                  <Badge tone="neutral">0.1.0-alpha.1</Badge>
                  <Badge tone="info">Prerelease</Badge>
                </div>
                <div className="space-y-1">
                  <p className="px-2 pb-1 font-mono text-[0.6875rem] tracking-[0.06em] text-[var(--foreground-subtle)] uppercase">
                    Product
                  </p>
                  {PRODUCT_ITEMS.map((item) => (
                    <Link
                      key={item.to}
                      to={item.to}
                      onClick={() => setMobileOpen(false)}
                      className="block rounded-[var(--radius-sm)] px-2 py-2 text-sm text-[var(--foreground-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)]"
                    >
                      {item.label}
                    </Link>
                  ))}
                </div>
                <div className="space-y-1">
                  <p className="px-2 pb-1 font-mono text-[0.6875rem] tracking-[0.06em] text-[var(--foreground-subtle)] uppercase">
                    Developers
                  </p>
                  {DEVELOPER_ITEMS.map((item) => (
                    <Link
                      key={item.to}
                      to={item.to}
                      onClick={() => setMobileOpen(false)}
                      className="block rounded-[var(--radius-sm)] px-2 py-2 text-sm text-[var(--foreground-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)]"
                    >
                      {item.label}
                    </Link>
                  ))}
                </div>
                <div className="flex flex-col gap-2 border-t border-[var(--border)] pt-4">
                  <Button
                    variant="primary"
                    onClick={() => {
                      setMobileOpen(false);
                      void navigate('/overview');
                    }}
                  >
                    Launch SyncLab
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() => {
                      setMobileOpen(false);
                      void navigate('/auth/sign-in');
                    }}
                  >
                    Sign in
                  </Button>
                  <a
                    href={GITHUB_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-1.5 rounded-[var(--radius-sm)] border border-[var(--border)] px-3 py-2 text-xs font-medium text-[var(--foreground-secondary)] hover:bg-[var(--surface-hover)]"
                  >
                    <Icon name="code" size={14} />
                    View on GitHub
                  </a>
                </div>
              </nav>
            </SheetContent>
          </Sheet>
        </div>
      </div>
    </header>
  );
}
