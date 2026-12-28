import { Component, type ErrorInfo, type ReactNode } from 'react';

export interface ErrorBoundaryProps {
  readonly children: ReactNode;
}

interface ErrorBoundaryState {
  readonly hasError: boolean;
  readonly message: string;
}

/**
 * Application-level error boundary providing a safe recovery surface without
 * exposing internal stack traces to end users.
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
    // Structured client telemetry will replace console error reporting in a later phase.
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
        <main className="sl-shell" role="alert" aria-live="assertive">
          <section className="sl-panel">
            <p className="sl-eyebrow">Application error</p>
            <h1 className="sl-title">Something went wrong</h1>
            <p className="sl-description">{this.state.message}</p>
            <div className="sl-actions">
              <button
                type="button"
                className="sl-button sl-button-primary"
                onClick={this.handleReset}
              >
                Try again
              </button>
              <button type="button" className="sl-button" onClick={this.handleReload}>
                Reload page
              </button>
            </div>
          </section>
        </main>
      );
    }

    return this.props.children;
  }
}
