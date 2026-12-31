import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ALL_SYNC_STATES,
  Badge,
  DataTable,
  Select,
  ThemeSwitcher,
  Button,
  CopyableValue,
  Dialog,
  DialogContent,
  DialogTrigger,
  EmptyState,
  ErrorState,
  FieldError,
  FieldLabel,
  FormField,
  Icon,
  IconButton,
  Input,
  JsonPreview,
  StatusIndicator,
  ThemeProvider,
  ToastProvider,
  formatByteSize,
  formatDuration,
  safeJsonStringify,
  useTheme,
  useToast,
} from '../src/index.js';

function ThemeProbe() {
  const { mode, resolvedTheme, setMode } = useTheme();
  return (
    <div>
      <span data-testid="mode">{mode}</span>
      <span data-testid="resolved">{resolvedTheme}</span>
      <button type="button" onClick={() => setMode('light')}>
        Set Light
      </button>
      <button type="button" onClick={() => setMode('dark')}>
        Set Dark
      </button>
      <button type="button" onClick={() => setMode('system')}>
        Set System
      </button>
    </div>
  );
}

function ToastProbe() {
  const { notify } = useToast();
  return (
    <div>
      <button
        type="button"
        onClick={() =>
          notify({ id: 'dup', title: 'First message', variant: 'info', durationMs: 0 })
        }
      >
        Show First
      </button>
      <button
        type="button"
        onClick={() =>
          notify({ id: 'dup', title: 'Replaced message', variant: 'success', durationMs: 0 })
        }
      >
        Replace Toast
      </button>
    </div>
  );
}

describe('@synclab/ui component suite', () => {
  beforeEach(() => {
    window.localStorage.clear();
    document.documentElement.dataset['theme'] = '';
  });

  it('supports Button variants, loading state, and disabled semantics', async () => {
    const onClick = vi.fn();
    const user = userEvent.setup();
    render(
      <div>
        <Button variant="primary" onClick={onClick}>
          Run
        </Button>
        <Button variant="destructive" loading onClick={onClick}>
          Deleting
        </Button>
        <IconButton aria-label="Refresh" icon={<Icon name="refresh" />} />
      </div>,
    );

    const runBtn = screen.getByRole('button', { name: 'Run' });
    await user.click(runBtn);
    expect(onClick).toHaveBeenCalledTimes(1);

    const loadingBtn = screen.getByRole('button', { name: 'Deleting' });
    expect(loadingBtn).toBeDisabled();
    expect(loadingBtn).toHaveAttribute('aria-busy', 'true');
    expect(screen.getByRole('button', { name: 'Refresh' })).toBeInTheDocument();
  });

  it('wires accessible form labels and invalid error associations', () => {
    render(
      <FormField>
        <FieldLabel htmlFor="device-id" required>
          Device ID
        </FieldLabel>
        <Input id="device-id" invalid aria-describedby="device-err" defaultValue="bad" />
        <FieldError id="device-err">Invalid identifier.</FieldError>
      </FormField>,
    );

    const input = screen.getByLabelText(/Device ID/);
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveAttribute('aria-describedby', 'device-err');
    expect(screen.getByRole('alert')).toHaveTextContent('Invalid identifier.');
  });

  it('manages Dialog open, Escape dismissal, and focus restoration', async () => {
    const user = userEvent.setup();
    render(
      <Dialog>
        <DialogTrigger asChild>
          <Button>Open Modal</Button>
        </DialogTrigger>
        <DialogContent title="Inspect" description="Details">
          <Button>Inside Action</Button>
        </DialogContent>
      </Dialog>,
    );

    const trigger = screen.getByRole('button', { name: 'Open Modal' });
    await user.click(trigger);

    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText('Inspect')).toBeInTheDocument();

    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(trigger).toHaveFocus();
  });

  it('switches and persists dark, light, and system themes', async () => {
    const user = userEvent.setup();
    render(
      <ThemeProvider>
        <ThemeProbe />
      </ThemeProvider>,
    );

    expect(screen.getByTestId('mode')).toHaveTextContent('dark');
    expect(document.documentElement.dataset['theme']).toBe('dark');

    await user.click(screen.getByRole('button', { name: 'Set Light' }));
    expect(screen.getByTestId('resolved')).toHaveTextContent('light');
    expect(document.documentElement.dataset['theme']).toBe('light');
    expect(window.localStorage.getItem('synclab-theme')).toBe('light');

    await user.click(screen.getByRole('button', { name: 'Set System' }));
    expect(screen.getByTestId('mode')).toHaveTextContent('system');
  });

  it('deduplicates and dismisses Toast notifications', async () => {
    const user = userEvent.setup();
    render(
      <ToastProvider>
        <ToastProbe />
      </ToastProvider>,
    );

    await user.click(screen.getByRole('button', { name: 'Show First' }));
    expect(screen.getByText('First message')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Replace Toast' }));
    expect(screen.queryByText('First message')).not.toBeInTheDocument();
    expect(screen.getByText('Replaced message')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Dismiss notification' }));
    await waitFor(() => expect(screen.queryByText('Replaced message')).not.toBeInTheDocument());
  });

  it('handles CopyableValue clipboard success and rejection gracefully', async () => {
    const user = userEvent.setup();
    const writeText = vi
      .fn()
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error('Denied'));
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    });

    render(<CopyableValue value="op_8f2a91" />);

    await user.click(screen.getByRole('button', { name: 'Copy value' }));
    expect(writeText).toHaveBeenCalledWith('op_8f2a91');
    expect(await screen.findByRole('button', { name: 'Copied to clipboard' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Copied to clipboard' }));
    expect(await screen.findByRole('button', { name: 'Copy failed' })).toBeInTheDocument();
  });

  it('renders all 13 sync state indicators with text labels', () => {
    render(
      <div>
        {ALL_SYNC_STATES.map((state) => (
          <StatusIndicator key={state} state={state} />
        ))}
      </div>,
    );

    expect(screen.getByText('Connected')).toBeInTheDocument();
    expect(screen.getByText('Conflict')).toBeInTheDocument();
    expect(screen.getByText('Converged')).toBeInTheDocument();
    expect(screen.getByText('Diverged')).toBeInTheDocument();
  });

  it('renders EmptyState and ErrorState with retry action', async () => {
    const onRetry = vi.fn();
    const user = userEvent.setup();
    render(
      <div>
        <EmptyState title="Nothing here" description="No fixture items." />
        <ErrorState title="Failed" description="Safe error text." onRetry={onRetry} />
      </div>,
    );

    expect(screen.getByText('Nothing here')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('formats durations, bytes, and handles circular JSON safely', () => {
    expect(formatDuration(128)).toBe('128 ms');
    expect(formatDuration(2400)).toBe('2.40 s');
    expect(formatByteSize(2540)).toBe('2.48 KB');

    const circular: Record<string, unknown> = { opId: 'op_1' };
    circular['self'] = circular;
    expect(safeJsonStringify(circular)).toContain('[Circular]');

    render(<JsonPreview value={circular} />);
    expect(screen.getByText(/\[Circular\]/)).toBeInTheDocument();
  });

  it('shares fully rounded engineering badges across text and sync states', () => {
    render(
      <div>
        <Badge size="compact" tone="warning" icon="clock">
          Pending upload
        </Badge>
        <Badge>Default medium</Badge>
        <Badge size="lg">Large</Badge>
        <Badge pill tone="success">
          Announcement
        </Badge>
        <StatusIndicator state="failed" />
      </div>,
    );
    const badge = screen.getByText('Pending upload');
    expect(badge).toHaveAttribute('data-tone', 'warning');
    expect(badge).toHaveClass('rounded-[var(--radius-badge)]');
    expect(screen.getByText('Default medium')).toHaveClass('rounded-[var(--radius-badge)]');
    expect(screen.getByText('Large')).toHaveClass('rounded-[var(--radius-badge)]');
    expect(screen.getByText('Announcement')).toHaveClass('rounded-full');
    expect(screen.getByText('Failed').closest('[data-ui=badge]')).toHaveAttribute(
      'data-tone',
      'danger',
    );
  });

  it('keeps a select label and field help on its focusable trigger', () => {
    render(
      <div>
        <p id="desc">A local fixture</p>
        <Select
          aria-label="Storage mode"
          aria-describedby="desc"
          options={[{ value: 'local', label: 'Local' }]}
        />
      </div>,
    );
    expect(screen.getByRole('combobox', { name: 'Storage mode' })).toHaveAccessibleDescription(
      'A local fixture',
    );
  });

  it('updates a theme switcher by keyboard and handles changes from other tabs', async () => {
    const user = userEvent.setup();
    render(
      <ThemeProvider defaultMode="dark">
        <ThemeSwitcher />
      </ThemeProvider>,
    );
    const trigger = screen.getByRole('button', { name: 'Color theme: Dark' });
    trigger.focus();
    await user.keyboard('{Enter}');
    const lightItem = await screen.findByRole('menuitem', { name: 'Light' });
    await user.click(lightItem);
    expect(document.documentElement.dataset['theme']).toBe('light');
    expect(screen.getByRole('button', { name: 'Color theme: Light' })).toBeInTheDocument();
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: 'synclab-theme', newValue: 'dark' }));
    });
    expect(document.documentElement.dataset['theme']).toBe('dark');
    expect(screen.getByRole('button', { name: 'Color theme: Dark' })).toBeInTheDocument();
  });

  it('sorts and filters local data across pages', async () => {
    const user = userEvent.setup();
    render(
      <DataTable
        caption="Replicas"
        pageSize={1}
        rows={['beta', 'alpha']}
        columns={[{ label: 'Name', value: (item) => item }]}
        getKey={(item) => item}
      />,
    );
    await user.click(screen.getByRole('button', { name: 'Name' }));
    expect(screen.getByText('alpha')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByText('beta')).toBeVisible();
    await user.type(screen.getByRole('searchbox'), 'missing');
    expect(screen.getByText('No matches')).toBeVisible();
  });

  it('passes axe-core checks on representative controls and feedback', async () => {
    const { container } = render(
      <main>
        <h1>Design System Check</h1>
        <FormField>
          <FieldLabel htmlFor="a11y-device">Device</FieldLabel>
          <Input id="a11y-device" defaultValue="replica_01" />
        </FormField>
        <Button>Run</Button>
        <StatusIndicator state="connected" />
        <EmptyState title="Empty" titleAs="h2" description="No data yet." />
      </main>,
    );

    const results = await axe.run(container, {
      rules: {
        // jsdom does not compute visual CSS contrast reliably.
        'color-contrast': { enabled: false },
      },
    });
    expect(results.violations).toEqual([]);
  });
});
