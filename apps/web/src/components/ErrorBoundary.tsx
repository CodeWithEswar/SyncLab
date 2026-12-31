import { Component, type ReactNode } from 'react';

export interface ErrorBoundaryProps {
  readonly children: ReactNode;
}

interface ErrorBoundaryState {
  readonly hasError: boolean;
  readonly message: string;
}

/**
 * Root emergency error boundary with ZERO dependency on @synclab/ui so it
 * continues to render cleanly even if shared UI modules fail to load (STATE-014).
 * Never exposes stack traces or internal module paths.
 */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  public override state: ErrorBoundaryState = {
    hasError: false,
    message: '',
  };

  public static getDerivedStateFromError(): ErrorBoundaryState {
    const safe =
      'An unexpected application error interrupted rendering. Try again or reload the page.';
    return {
      hasError: true,
      message: safe,
    };
  }

  private readonly handleReset = (): void => {
    this.setState({ hasError: false, message: '' });
  };

  private readonly handleReload = (): void => {
    window.location.reload();
  };

  public override render(): ReactNode {
    if (this.state.hasError) {
      return (
        <main
          role="alert"
          aria-live="assertive"
          style={{
            minHeight: '100vh',
            width: '100%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '24px',
            boxSizing: 'border-box',
            backgroundColor: 'var(--background, #111113)',
            color: 'var(--foreground, #fafafa)',
            fontFamily:
              "var(--font-sans, -apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif)",
          }}
        >
          <div style={{ width: '100%', maxWidth: '440px', textAlign: 'center' }}>
            <svg
              width="72"
              height="72"
              viewBox="0 0 64 64"
              fill="none"
              aria-hidden="true"
              style={{ margin: '0 auto 16px', display: 'block' }}
            >
              <rect
                x="8"
                y="18"
                width="22"
                height="22"
                rx="4"
                stroke="currentColor"
                strokeOpacity="0.35"
                strokeWidth="1.5"
              />
              <rect
                x="34"
                y="24"
                width="22"
                height="22"
                rx="4"
                stroke="#ef4444"
                strokeOpacity="0.8"
                strokeWidth="1.5"
              />
              <line
                x1="28"
                y1="30"
                x2="36"
                y2="34"
                stroke="#ef4444"
                strokeWidth="1.5"
                strokeDasharray="3 3"
              />
            </svg>
            <p
              style={{
                margin: '0 0 10px',
                fontSize: '11px',
                fontWeight: 600,
                letterSpacing: '0.08em',
                textTransform: 'uppercase',
                color: 'var(--danger-foreground, #ff9999)',
                fontFamily: 'var(--font-mono, ui-monospace, monospace)',
              }}
            >
              APPLICATION_ERROR
            </p>
            <h1
              style={{
                margin: 0,
                fontSize: '24px',
                fontWeight: 600,
                letterSpacing: '-0.025em',
                lineHeight: 1.2,
              }}
            >
              Something went wrong
            </h1>
            <p
              style={{
                margin: '10px 0 24px',
                fontSize: '14px',
                lineHeight: 1.55,
                color: 'var(--foreground-muted, #a1a1aa)',
              }}
            >
              {this.state.message}
            </p>
            <div
              style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', justifyContent: 'center' }}
            >
              <button
                type="button"
                onClick={this.handleReset}
                style={{
                  height: '36px',
                  padding: '0 16px',
                  borderRadius: '8px',
                  border: 'none',
                  backgroundColor: 'var(--primary, #fafafa)',
                  color: 'var(--primary-foreground, #171717)',
                  fontSize: '14px',
                  fontWeight: 500,
                  cursor: 'pointer',
                }}
              >
                Try again
              </button>
              <button
                type="button"
                onClick={this.handleReload}
                style={{
                  height: '36px',
                  padding: '0 16px',
                  borderRadius: '8px',
                  border: '1px solid var(--border-strong, #3f3f46)',
                  backgroundColor: 'transparent',
                  color: 'var(--foreground, #fafafa)',
                  fontSize: '14px',
                  fontWeight: 500,
                  cursor: 'pointer',
                }}
              >
                Reload page
              </button>
            </div>
          </div>
        </main>
      );
    }

    return this.props.children;
  }
}

export const RootErrorBoundary = ErrorBoundary;
