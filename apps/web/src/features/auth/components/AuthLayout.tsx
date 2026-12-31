import { useEffect, type ReactNode } from 'react';
import { Link } from 'react-router';
import { Button, Card, Icon, ThemeSwitcher, Tooltip } from '@synclab/ui';
import { AuthBackground } from './AuthBackground';
import './auth.css';

export function AuthLayout({
  children,
  title,
}: {
  readonly children: ReactNode;
  readonly title: string;
}) {
  useEffect(() => {
    document.title = title + ' — SyncLab';
  }, [title]);
  return (
    <div className="auth-layout">
      <AuthBackground />
      <header className="flex min-w-0 flex-wrap items-center justify-between gap-2">
        <Tooltip content="Return to the SyncLab homepage">
          <Button variant="ghost" size="sm" asChild className="min-h-11 gap-2 px-1 text-sm">
            <Link to="/">
              <Icon name="arrowLeft" size={17} />
              Back to website
            </Link>
          </Button>
        </Tooltip>
        <ThemeSwitcher />
      </header>
      <main className="flex min-w-0 items-center justify-center py-3 sm:py-5">
        <Card className="auth-card w-full max-w-[27rem] rounded-[var(--radius-xxl)] p-5 text-center sm:p-8">
          {children}
        </Card>
      </main>
      <footer className="flex flex-wrap items-center justify-center gap-x-4 text-[0.8125rem] text-[var(--foreground-muted)]">
        <Link to="/docs">Documentation</Link>
        <span aria-hidden="true">·</span>
        <Link to="/help">Help &amp; support</Link>
      </footer>
    </div>
  );
}
