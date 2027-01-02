import { render, screen, within, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { expect, it, vi } from 'vitest';
import axe from 'axe-core';
import { ThemeProvider, TooltipProvider } from '@synclab/ui';
import DesignSystemLab from '../dev/DesignSystemLab';
import { articles, base, byId } from '../dev/design-system/registry';
import { contrast } from '../dev/design-system/contrast';
import { findRouteByPath } from '../app/registry/routes';
import catalog from 'virtual:design-system';

function portal(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <ThemeProvider defaultMode="light">
        <TooltipProvider>
          <DesignSystemLab />
        </TooltipProvider>
      </ThemeProvider>
    </MemoryRouter>,
  );
}

it('compiles every article and resolves the catalog, nested dev routes and anchors', async () => {
  const mdx = import.meta.glob('../dev/design-system/articles/*/*.mdx');
  expect(articles.length).toBe(Object.keys(mdx).length);
  expect(articles.length).toBe(catalog.entries.length);
  for (const page of articles) {
    expect(page.headings.every((h) => /^[a-z0-9-]+$/.test(h.id))).toBe(true);
    expect(new Set(page.headings.map((h) => h.id)).size).toBe(page.headings.length);
    expect(findRouteByPath(page.path, true)?.id).toBe('design-system');
    expect(findRouteByPath(page.path, false)).toBeUndefined();
  }
  for (const load of Object.values(mdx)) expect(await load()).toHaveProperty('default');
}, 120000);

it('reads control choices, defaults, native attributes and usages from the sources', () => {
  const button = byId.get('button')?.entry.parts[0];
  expect(button?.props.find((p) => p.name === 'variant')).toMatchObject({
    initial: "'primary'",
    choices: expect.arrayContaining(['outline', 'destructive']),
  });
  expect(button?.props.map((p) => p.name)).toEqual(
    expect.arrayContaining(['disabled', 'loadingText', 'onClick']),
  );
  expect(
    byId.get('stack')?.entry.controls.find((control) => control.name === 'gap')?.choices,
  ).toContain('4');
  expect(button?.usage.length).toBeGreaterThan(0);
  expect(catalog.tokens).toEqual(
    expect.arrayContaining(['--primary', '--chart-1', '--overlay-scrim']),
  );
  expect(contrast('#000000', '#ffffff', '#ffffff')).toBe(21);
  expect(contrast('#ffffff', 'rgb(0 0 0 / 0.5)', '#ffffff')).toBeCloseTo(3.98, 1);
});

it('navigates by prop, resets pending state and exposes matching source without writes', async () => {
  const user = userEvent.setup();
  const network = vi.spyOn(globalThis, 'fetch');
  try {
    const { container } = portal(base);
    await screen.findByRole('heading', { name: 'Design System', level: 1 });
    await user.keyboard('{Control>}k{/Control}');
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByRole('combobox'), 'loadingText');
    const result = within(dialog)
      .getAllByRole('option')
      .findIndex((option) => option.textContent?.startsWith('Button'));
    expect(result).toBeGreaterThanOrEqual(0);
    for (let i = 0; i < result; i++) await user.keyboard('{ArrowDown}');
    await user.keyboard('{Enter}');
    await screen.findByRole('heading', { name: 'Button', level: 1 });
    const button = await screen.findByRole('button', { name: 'Save draft' });
    await user.click(screen.getByRole('switch', { name: 'Loading' }));
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute('aria-busy', 'true');
    await user.click(screen.getByRole('tab', { name: 'Code' }));
    await waitFor(() => expect(container.textContent).toContain('loading={true}'));
    expect(container.textContent).toContain('leadingIcon={false}');
    await user.click(screen.getByRole('button', { name: 'Reset' }));
    await user.click(screen.getByRole('tab', { name: 'Preview' }));
    expect(await screen.findByRole('button', { name: 'Save draft' })).toBeEnabled();
    expect(network).not.toHaveBeenCalled();
  } finally {
    network.mockRestore();
  }
}, 30000);
it('has accessible article structure and navigation', async () => {
  const { container } = portal(base);
  await screen.findByRole('heading', { name: 'Design System', level: 1 });
  const result = await axe.run(container, { rules: { 'color-contrast': { enabled: false } } });
  expect(result.violations.map((v) => [v.id, v.nodes.map((n) => n.target)])).toEqual([]);
}, 30000);
