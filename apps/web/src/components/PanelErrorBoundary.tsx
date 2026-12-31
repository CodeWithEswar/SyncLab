import { Component, type ReactNode } from 'react';
import { SystemErrorState } from '@synclab/ui';

export interface PanelErrorBoundaryProps {
  readonly title?: string;
  readonly children: ReactNode;
}

interface PanelErrorBoundaryState {
  readonly hasError: boolean;
  readonly message: string;
}

/**
 * Panel-scoped error boundary isolating individual widgets without taking down the shell.
 */
export class PanelErrorBoundary extends Component<
  PanelErrorBoundaryProps,
  PanelErrorBoundaryState
> {
  public override state: PanelErrorBoundaryState = {
    hasError: false,
    message: '',
  };

  public static getDerivedStateFromError(): PanelErrorBoundaryState {
    return {
      hasError: true,
      message: 'This panel encountered an unexpected error.',
    };
  }

  public override render(): ReactNode {
    if (this.state.hasError) {
      return (
        <SystemErrorState
          scope="panel"
          titleAs="h3"
          code="PANEL_ERROR"
          title={this.props.title ?? 'Panel unavailable'}
          description="This panel failed to render. Other workspace sections remain usable."
          onRetry={() => this.setState({ hasError: false, message: '' })}
          diagnostic={{
            category: 'PANEL_ERROR',
            message: this.state.message,
          }}
        />
      );
    }

    return this.props.children;
  }
}
