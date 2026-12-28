import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Button, Icon, Panel, PanelBody, PanelHeader } from '@synclab/ui';

export interface ErrorBoundaryProps {
  readonly children: ReactNode;
}

interface ErrorBoundaryState {
  readonly hasError: boolean;
  readonly message: string;
}

/**
 * Application-level error boundary rendered with SyncLab Graphite primitives.
 * Does not expose internal stack traces to end users.
 */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  public override state: ErrorBoundaryState = {
    hasError: false,
    message: '',
  };

  public static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error.message || 'An unexpected rendering error occurred.',
    };
  }

  public override componentDidCatch(error: Error, info: ErrorInfo): void {
    // Structured client telemetry will replace this hook in a later phase.
    void error;
    void info;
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
          className="flex min-h-screen items-center justify-center bg-[var(--background)] p-6"
        >
          <Panel className="w-full max-w-lg">
            <PanelHeader>
              <span className="inline-flex items-center gap-2 text-xs font-medium tracking-[0.06em] text-[var(--danger-foreground)] uppercase">
                <Icon name="error" size={14} />
                Application Error
              </span>
            </PanelHeader>
            <PanelBody className="space-y-4 p-6">
              <div>
                <h1 className="text-xl font-semibold tracking-[-0.02em] text-[var(--foreground)]">
                  Something went wrong
                </h1>
                <p className="mt-2 text-sm leading-relaxed text-[var(--foreground-muted)]">
                  {this.state.message}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button variant="primary" size="sm" onClick={this.handleReset}>
                  Try again
                </Button>
                <Button variant="outline" size="sm" onClick={this.handleReload}>
                  Reload page
                </Button>
              </div>
            </PanelBody>
          </Panel>
        </main>
      );
    }

    return this.props.children;
  }
}
