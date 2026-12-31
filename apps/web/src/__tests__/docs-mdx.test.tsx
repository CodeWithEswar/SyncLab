import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { ThemeProvider, ToastProvider, TooltipProvider } from '@synclab/ui';
import MdxPreviewPage from '../features/docs/dev/MdxPreviewPage';
import { DocsCallout } from '../features/docs/mdx/DocsCallout';
import { DocsContent } from '../features/docs/mdx/DocsContent';
import { DocsFile, DocsFileTree, DocsFolder } from '../features/docs/mdx/DocsFileTree';
import { DocsImage } from '../features/docs/mdx/DocsImage';
import { DocsLinkCard } from '../features/docs/mdx/DocsLinkCard';
import { DocsStep, DocsSteps } from '../features/docs/mdx/DocsSteps';
import {
  isExternalHref,
  isSafeHref,
  isSafeImageSrc,
  slugifyHeading,
} from '../features/docs/mdx/docs-utils';
import { docsMdxComponents } from '../features/docs/mdx/mdx-components';

function renderWithProviders(ui: React.ReactElement) {
  return render(
    <ThemeProvider defaultMode="dark">
      <TooltipProvider>
        <ToastProvider>
          <MemoryRouter>{ui}</MemoryRouter>
        </ToastProvider>
      </TooltipProvider>
    </ThemeProvider>,
  );
}

describe('docs-utils safety and slug helpers', () => {
  it('validates safe link hrefs and blocks dangerous schemes', () => {
    expect(isSafeHref('/docs/getting-started/quickstart')).toBe(true);
    expect(isSafeHref('#installation')).toBe(true);
    expect(isSafeHref('./sibling')).toBe(true);
    expect(isSafeHref('../parent')).toBe(true);
    expect(isSafeHref('https://github.com/CodeWithEswar/SyncLab')).toBe(true);
    expect(isSafeHref('mailto:dev@example.com')).toBe(true);

    expect(isSafeHref('')).toBe(false);
    expect(isSafeHref(undefined)).toBe(false);
    expect(isSafeHref('//evil.example/path')).toBe(false);
    expect(isSafeHref('javascript:alert(1)')).toBe(false);
    expect(isSafeHref('vbscript:msgbox(1)')).toBe(false);
    expect(isSafeHref('data:text/html,<script>alert(1)</script>')).toBe(false);

    expect(isExternalHref('https://example.com')).toBe(true);
    expect(isExternalHref('http://example.com')).toBe(true);
    expect(isExternalHref('/docs')).toBe(false);
    expect(isExternalHref('#section')).toBe(false);
  });

  it('validates safe image sources and blocks HTML data URIs', () => {
    expect(isSafeImageSrc('/assets/diagram.png')).toBe(true);
    expect(isSafeImageSrc('./local.webp')).toBe(true);
    expect(isSafeImageSrc('https://cdn.example.com/pic.png')).toBe(true);
    expect(isSafeImageSrc('data:image/png;base64,iVBORw0KGgo=')).toBe(true);
    expect(isSafeImageSrc('data:image/svg+xml;utf8,<svg></svg>')).toBe(true);

    expect(isSafeImageSrc('')).toBe(false);
    expect(isSafeImageSrc(undefined)).toBe(false);
    expect(isSafeImageSrc('//evil.example/img.png')).toBe(false);
    expect(isSafeImageSrc('javascript:alert(1)')).toBe(false);
    expect(isSafeImageSrc('data:text/html,<script>alert(1)</script>')).toBe(false);
  });

  it('produces deterministic URL-safe heading slugs', () => {
    expect(slugifyHeading('How Synchronization Works!')).toBe('how-synchronization-works');
    expect(slugifyHeading('  CRDTs & Convergence (v1)  ')).toBe('crdts-convergence-v1');
    expect(slugifyHeading('---a---b---')).toBe('a-b');
  });
});

describe('docsMdxComponents centralized mapping', () => {
  it('renders fenced pre/code through @synclab/ui CodeBlock without InlineCode bleed', async () => {
    const Pre = docsMdxComponents.pre;
    const { container } = renderWithProviders(
      <DocsContent>
        <Pre>
          <code className="language-typescript">{`const ok = true;\n`}</code>
        </Pre>
      </DocsContent>,
    );

    // CodeBlock renders inside a figure/region with copy button; never duplicate InlineCode pill classes.
    expect(await screen.findByText(/const ok = true;/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /copy to clipboard/i })).toBeInTheDocument();
    expect(container.querySelectorAll('pre').length).toBe(1);
    expect(container.querySelector('pre code')).not.toBeNull();
    expect(container.querySelector('pre code')?.className ?? '').not.toMatch(/px-1\.5|py-0\.5/);
  });

  it('handles internal, anchor, external, and unsafe links cleanly', () => {
    const Link = docsMdxComponents.a;
    renderWithProviders(
      <DocsContent>
        <Link href="/docs/concepts/synchronization">Internal</Link>
        <Link href="#overview">Anchor</Link>
        <Link href="https://github.com/CodeWithEswar/SyncLab">GitHub</Link>
        <Link href="javascript:alert(1)">Unsafe</Link>
      </DocsContent>,
    );

    const internal = screen.getByRole('link', { name: 'Internal' });
    expect(internal).toHaveAttribute('href', '/docs/concepts/synchronization');
    expect(internal).not.toHaveAttribute('target');

    const anchor = screen.getByRole('link', { name: 'Anchor' });
    expect(anchor).toHaveAttribute('href', '#overview');

    const external = screen.getByRole('link', { name: /GitHub/i });
    expect(external).toHaveAttribute('target', '_blank');
    expect(external).toHaveAttribute('rel', 'noopener noreferrer');

    expect(screen.queryByRole('link', { name: 'Unsafe' })).toBeNull();
    expect(screen.getByText('Unsafe')).toBeInTheDocument();
  });

  it('wraps tables inside a keyboard-focusable horizontal scroll region', () => {
    const Table = docsMdxComponents.table;
    const THead = docsMdxComponents.thead;
    const TBody = docsMdxComponents.tbody;
    const TR = docsMdxComponents.tr;
    const TH = docsMdxComponents.th;
    const TD = docsMdxComponents.td;

    renderWithProviders(
      <DocsContent>
        <Table>
          <THead>
            <TR>
              <TH>Key</TH>
              <TH>Value</TH>
            </TR>
          </THead>
          <TBody>
            <TR>
              <TD>mode</TD>
              <TD>offline-first</TD>
            </TR>
          </TBody>
        </Table>
      </DocsContent>,
    );

    const region = screen.getByRole('region', { name: 'Scrollable documentation table' });
    expect(region).toHaveAttribute('tabindex', '0');
    expect(within(region).getByRole('table')).toBeInTheDocument();
    expect(within(region).getByRole('columnheader', { name: 'Key' })).toBeInTheDocument();
  });

  it('generates stable heading IDs for H2–H6 without trailing # anchor links', () => {
    const H1 = docsMdxComponents.h1;
    const H2 = docsMdxComponents.h2;

    renderWithProviders(
      <DocsContent>
        <H1>Page Title</H1>
        <H2>Section Alpha</H2>
      </DocsContent>,
    );

    const h1 = screen.getByRole('heading', { level: 1, name: 'Page Title' });
    expect(within(h1).queryByRole('link')).toBeNull();

    const h2 = screen.getByRole('heading', { level: 2, name: 'Section Alpha' });
    expect(h2).toHaveAttribute('id', 'section-alpha');
    expect(within(h2).queryByRole('link')).toBeNull();
  });
});

describe('DocsImage and DocsImagePreview', () => {
  const SAFE_SVG =
    'data:image/svg+xml;utf8,' +
    encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="100" height="50"></svg>');

  it('renders fallback for unsafe image URLs', () => {
    renderWithProviders(<DocsImage src="javascript:alert(1)" alt="Bad image" />);
    expect(screen.getByText('Image unavailable')).toBeInTheDocument();
  });

  it('opens fullscreen preview, zooms via buttons & keyboard, resets, and restores focus on Escape', async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <DocsImage
        src={SAFE_SVG}
        alt="Architecture sample"
        caption="Figure 1. Test caption."
        zoomable
      />,
    );

    const trigger = screen.getByRole('button', { name: 'Preview image: Architecture sample' });
    await user.click(trigger);

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('100%')).toBeInTheDocument();
    expect(
      within(dialog).getByText('Figure 1. Test caption.', { selector: 'div' }),
    ).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Zoom in' }));
    expect(within(dialog).getByText('125%')).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Zoom out' }));
    expect(within(dialog).getByText('100%')).toBeInTheDocument();

    // Keyboard shortcuts inside dialog
    await user.keyboard('+');
    expect(within(dialog).getByText('125%')).toBeInTheDocument();
    await user.keyboard('-');
    expect(within(dialog).getByText('100%')).toBeInTheDocument();
    await user.keyboard('+');
    await user.keyboard('0');
    expect(within(dialog).getByText('100%')).toBeInTheDocument();

    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(trigger).toHaveFocus();
  });
});

describe('Custom MDX authoring primitives & MdxPreviewPage accessibility', () => {
  it('renders Callout without role=alert, Steps, collapsible FileTree, and safe LinkCard', async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <DocsContent>
        <DocsCallout type="warning">Be careful with local migrations.</DocsCallout>
        <DocsSteps>
          <DocsStep title="First">Step one body.</DocsStep>
          <DocsStep title="Second">Step two body.</DocsStep>
        </DocsSteps>
        <DocsFileTree>
          <DocsFolder name="packages">
            <DocsFile name="sdk.ts" highlight />
          </DocsFolder>
        </DocsFileTree>
        <DocsLinkCard title="Internal Doc" description="Jump in." href="/docs/sdk" />
        <DocsLinkCard title="Blocked Link" href="javascript:alert(1)" />
      </DocsContent>,
    );

    const callout = screen.getByText('Be careful with local migrations.').closest('aside');
    expect(callout).not.toBeNull();
    expect(callout).not.toHaveAttribute('role', 'alert');
    expect(callout).toHaveAttribute('data-callout', 'warning');

    expect(screen.getByText('First')).toBeInTheDocument();
    expect(screen.getByText('Second')).toBeInTheDocument();

    expect(screen.queryByText('sdk.ts')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'packages' }));
    expect(screen.getByText('sdk.ts')).toBeInTheDocument();

    expect(screen.getByRole('link', { name: /Internal Doc/i })).toHaveAttribute(
      'href',
      '/docs/sdk',
    );
    expect(screen.queryByRole('link', { name: /Blocked Link/i })).toBeNull();
  });

  it('renders MdxPreviewPage without axe-core violations', async () => {
    const { container } = renderWithProviders(<MdxPreviewPage />);
    expect(
      await screen.findByRole('heading', { level: 1, name: 'MDX Content Component Preview' }),
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getAllByText(/defineCollection/).length).toBeGreaterThan(0);
    });

    const results = await axe.run(container, {
      rules: { 'color-contrast': { enabled: false } },
    });
    expect(results.violations).toEqual([]);
  }, 15_000);
});

describe('DocsTable icon-only expanded view', () => {
  it('opens full table in accessible dialog, preserves ids, isolates multiple tables, restores focus & passes axe-core', async () => {
    const user = userEvent.setup();
    const Table = docsMdxComponents.table;
    const THead = docsMdxComponents.thead;
    const TBody = docsMdxComponents.tbody;
    const TR = docsMdxComponents.tr;
    const TH = docsMdxComponents.th;
    const TD = docsMdxComponents.td;
    const Code = docsMdxComponents.code;
    const A = docsMdxComponents.a;

    const { container } = renderWithProviders(
      <DocsContent>
        <Table id="sync-components-table" aria-label="SyncLab component matrix">
          <THead>
            <TR>
              <TH>Component</TH>
              <TH>Package</TH>
              <TH>Notes</TH>
            </TR>
          </THead>
          <TBody>
            <TR>
              <TD>Sync Engine</TD>
              <TD>
                <Code>@synclab/core</Code>
              </TD>
              <TD>
                <A href="/docs/concepts/synchronization">Read guide</A>
              </TD>
            </TR>
          </TBody>
        </Table>

        <Table aria-label="Secondary table">
          <THead>
            <TR>
              <TH>Key</TH>
              <TH>Value</TH>
            </TR>
          </THead>
          <TBody>
            <TR>
              <TD>Alpha</TD>
              <TD>Beta</TD>
            </TR>
          </TBody>
        </Table>
      </DocsContent>,
    );

    const expandButtons = screen.getAllByRole('button', { name: 'Expand table' });
    expect(expandButtons).toHaveLength(2);
    const [firstExpand, secondExpand] = expandButtons;
    if (!firstExpand || !secondExpand) throw new Error('Expected two expand table buttons');

    // Icon-only button: no visible text, proper type & closed state
    expect(firstExpand).toHaveAttribute('type', 'button');
    expect(firstExpand).toHaveTextContent('');
    expect(firstExpand).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('dialog')).toBeNull();

    // Default state passes axe-core
    const defaultAxe = await axe.run(container, {
      rules: { 'color-contrast': { enabled: false } },
    });
    expect(defaultAxe.violations).toEqual([]);

    // Hover reveals Tooltip text "Expand table"
    await user.hover(firstExpand);
    expect(await screen.findByRole('tooltip', { name: 'Expand table' })).toBeInTheDocument();

    // Open first table — second stays collapsed
    await user.click(firstExpand);
    const dialog = await screen.findByRole('dialog', { name: 'SyncLab component matrix' });
    expect(firstExpand).toHaveAttribute('aria-expanded', 'true');
    expect(secondExpand).toHaveAttribute('aria-expanded', 'false');

    // Complete content preserved inside expanded view (headers, inline code, link)
    expect(within(dialog).getByRole('columnheader', { name: 'Component' })).toBeInTheDocument();
    expect(within(dialog).getByRole('columnheader', { name: 'Package' })).toBeInTheDocument();
    expect(within(dialog).getByRole('columnheader', { name: 'Notes' })).toBeInTheDocument();
    expect(within(dialog).getByText('Sync Engine')).toBeInTheDocument();
    expect(within(dialog).getByText('@synclab/core')).toBeInTheDocument();
    expect(within(dialog).getByRole('link', { name: 'Read guide' })).toHaveAttribute(
      'href',
      '/docs/concepts/synchronization',
    );

    // No duplicate table id in document while expanded
    expect(document.querySelectorAll('#sync-components-table')).toHaveLength(1);

    // Expanded state passes axe-core
    const expandedAxe = await axe.run(dialog, {
      rules: { 'color-contrast': { enabled: false } },
    });
    expect(expandedAxe.violations).toEqual([]);

    // Close via icon-only close button & restore focus
    const closeButton = within(dialog).getByRole('button', { name: 'Close expanded table' });
    expect(closeButton).toHaveTextContent('');
    await user.click(closeButton);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(firstExpand).toHaveFocus();
    expect(firstExpand).toHaveAttribute('aria-expanded', 'false');

    // Open second table, dismiss via Escape & restore focus to second button
    await user.click(secondExpand);
    const secondDialog = await screen.findByRole('dialog', { name: 'Secondary table' });
    expect(within(secondDialog).getByText('Alpha')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(secondExpand).toHaveFocus();
  });
});
