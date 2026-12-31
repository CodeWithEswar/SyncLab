import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { describe, expect, it } from 'vitest';
import { PERMISSION_REGISTRY } from '@synclab/permissions';
import { MotionProvider, ThemeProvider, TooltipProvider } from '@synclab/ui';
import { PermissionMatrix } from '../features/permissions/PermissionGate';

function renderMatrix(currentRole?: 'owner' | 'admin' | 'editor' | 'viewer') {
  return render(
    <ThemeProvider defaultMode="dark">
      <MotionProvider>
        <TooltipProvider>
          <main>
            <PermissionMatrix {...(currentRole ? { currentRole } : {})} />
          </main>
        </TooltipProvider>
      </MotionProvider>
    </ThemeProvider>,
  );
}

describe('Dynamic canonical PermissionMatrix', () => {
  it('renders every registered permission without repeated hardcoded Allowed text', async () => {
    const { container } = renderMatrix('owner');
    const table = screen.getByRole('table');
    const t = within(table);

    for (const entry of PERMISSION_REGISTRY) {
      expect(t.getByText(entry.label)).toBeInTheDocument();
    }

    // Replaced monospace "Allowed" text with accessible icons
    expect(t.queryAllByText('Allowed')).toHaveLength(0);
    expect(
      t.getByLabelText(/admin: Manage editor & viewer roles — Conditional/i),
    ).toBeInTheDocument();
    expect(t.getByLabelText(/owner: Leave workspace — Restricted/i)).toBeInTheDocument();

    const axeResults = await axe.run(container, {
      rules: { 'color-contrast': { enabled: false } },
    });
    expect(axeResults.violations).toEqual([]);
  });

  it('attaches the You indicator strictly to the active member role', () => {
    const { rerender } = renderMatrix('admin');
    expect(screen.getAllByText('You')).toHaveLength(1);
    const adminHeader = screen.getByRole('columnheader', { name: /admin/i });
    expect(within(adminHeader).getByText('You')).toBeInTheDocument();

    rerender(
      <ThemeProvider defaultMode="dark">
        <MotionProvider>
          <TooltipProvider>
            <main>
              <PermissionMatrix currentRole="viewer" />
            </main>
          </TooltipProvider>
        </MotionProvider>
      </ThemeProvider>,
    );
    expect(screen.getAllByText('You')).toHaveLength(1);
    const viewerHeader = screen.getByRole('columnheader', { name: /viewer/i });
    expect(within(viewerHeader).getByText('You')).toBeInTheDocument();
  });

  it('filters by category and opens an expanded matrix dialog with focus restoration', async () => {
    const user = userEvent.setup();
    renderMatrix('editor');

    await user.click(screen.getByRole('button', { name: 'Projects' }));
    const table = screen.getByRole('table');
    expect(within(table).getByText('Create projects')).toBeInTheDocument();
    expect(within(table).queryByText('Delete workspace')).toBeNull();

    const expandBtn = screen.getByRole('button', { name: 'Expand permission matrix' });
    await user.click(expandBtn);
    const dialog = await screen.findByRole('dialog', { name: 'Role permission matrix' });
    expect(within(dialog).getByRole('table')).toBeInTheDocument();

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: 'Role permission matrix' })).toBeNull();
    expect(expandBtn).toHaveFocus();
  });
});
