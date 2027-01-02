import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ApiRequestBlock,
  BoundedHighlightCache,
  CodeBlock,
  CodeTabs,
  CodeWorkspace,
  DiffBlock,
  InlineCode,
  JsonViewer,
  PackageManagerTabs,
  REDACTED_MARKER,
  TerminalBlock,
  classifyInlineCode,
  clearHighlightCache,
  computeLineDiff,
  redactSensitiveValue,
  resolveLanguage,
  sanitizeDownloadFilename,
  stripAnsi,
  toJsonPointer,
  tokenizeCode,
} from '../src/index.js';
import { ThemeProvider } from '../src/providers/ThemeProvider.js';

describe('@synclab/ui Phase 40-R4 Code Presentation System', () => {
  beforeEach(() => {
    clearHighlightCache();
    window.localStorage.clear();
  });

  it('maps language aliases cleanly and falls back to plaintext for unknown languages', () => {
    expect(resolveLanguage('ts').id).toBe('typescript');
    expect(resolveLanguage('pgsql').id).toBe('postgresql');
    expect(resolveLanguage('ps1').id).toBe('powershell');
    expect(resolveLanguage('yml').id).toBe('yaml');
    expect(resolveLanguage('sh').id).toBe('shell');
    expect(resolveLanguage('nonexistent-lang').id).toBe('plaintext');
  });

  it('conservatively classifies semantic inline code and respects explicit kind overrides', () => {
    expect(classifyInlineCode('@synclab/sdk')).toBe('package');
    expect(classifyInlineCode('@synclab/sdk@0.1.0-alpha.1')).toBe('package');
    expect(classifyInlineCode('@synclab/react')).toBe('package');
    expect(classifyInlineCode('client.initialize()')).toBe('method');
    expect(classifyInlineCode('SyncClient')).toBe('type');
    expect(classifyInlineCode('OUTCOME_UNKNOWN')).toBe('warning');
    expect(classifyInlineCode('outcome_unknown')).toBe('warning');
    expect(classifyInlineCode('REVISION_CONFLICT')).toBe('error');
    expect(classifyInlineCode('STORAGE_CAPABILITY_MISSING')).toBe('error');
    expect(classifyInlineCode('SYNCLAB_ACCESS_TOKEN')).toBe('env');
    expect(classifyInlineCode('src/client.ts')).toBe('path');
    expect(classifyInlineCode('packages/sdk/src/index.ts')).toBe('path');
    expect(classifyInlineCode('pnpm install --frozen-lockfile')).toBe('command');
    // Conservative fallbacks — never color ordinary acronyms or words.
    expect(classifyInlineCode('JSON')).toBe('default');
    expect(classifyInlineCode('HTTP')).toBe('default');
    expect(classifyInlineCode('UUID')).toBe('default');
    expect(classifyInlineCode('manual')).toBe('default');

    render(
      <ThemeProvider defaultMode="dark">
        <p>
          <InlineCode>@synclab/sdk</InlineCode>
          <InlineCode>client.initialize()</InlineCode>
          <InlineCode kind="constant">DEFAULT_RETRY_POLICY</InlineCode>
        </p>
      </ThemeProvider>,
    );
    expect(screen.getByText('@synclab/sdk')).toHaveAttribute('data-inline-kind', 'package');
    expect(screen.getByText('client.initialize()')).toHaveAttribute('data-inline-kind', 'method');
    expect(screen.getByText('DEFAULT_RETRY_POLICY')).toHaveAttribute(
      'data-inline-kind',
      'constant',
    );
  });

  it('tokenizes TypeScript with Shiki JS regex engine, caches hits, and falls back safely on oversized code', async () => {
    const sample = `const count = 42;\nexport function add(a: number) { return a + count; }`;
    const first = await tokenizeCode(sample, 'typescript', 'dark');
    expect(first.fallback).toBe(false);
    expect(first.cached).toBe(false);
    expect(first.lines.length).toBe(2);
    // Verify Graphite Dark keyword color token was applied.
    expect(first.lines[0]?.some((tok) => tok.color?.toLowerCase() === '#c792ea')).toBe(true);

    const second = await tokenizeCode(sample, 'typescript', 'dark');
    expect(second.cached).toBe(true);

    const light = await tokenizeCode(sample, 'typescript', 'light');
    expect(light.fallback).toBe(false);
    expect(light.lines[0]?.some((tok) => tok.color?.toLowerCase() === '#7c3aed')).toBe(true);

    const huge = Array.from({ length: 1600 }, (_, i) => `const v${i} = ${i};`).join('\n');
    const fallbackResult = await tokenizeCode(huge, 'typescript', 'dark');
    expect(fallbackResult.fallback).toBe(true);
    expect(fallbackResult.lines.length).toBe(1600);
  });

  it('bounds the highlight LRU cache accurately', () => {
    const cache = new BoundedHighlightCache(2, 100);
    cache.set('k1', [[{ content: 'a' }]]);
    cache.set('k2', [[{ content: 'b' }]]);
    expect(cache.get('k1')).toBeDefined();
    cache.set('k3', [[{ content: 'c' }]]);
    expect(cache.size).toBe(2);
    expect(cache.get('k2')).toBeUndefined();
    expect(cache.get('k1')).toBeDefined();
    expect(cache.buildKey('dark', 'ts', 'x'.repeat(101))).toBeNull();
  });

  it('sanitizes ANSI sequences, download filenames, JSON Pointers, and sensitive values', () => {
    expect(stripAnsi('\u001b[31merror\u001b[0m')).toBe('error');
    expect(sanitizeDownloadFilename('../../etc/passwd.ts', 'ts')).toBe('passwd.ts');
    expect(sanitizeDownloadFilename('..', 'txt')).toBe('snippet.txt');
    expect(toJsonPointer(['a/b', 'c~d', 0])).toBe('/a~1b/c~0d/0');

    const redacted = redactSensitiveValue({
      authorization: 'Bearer eyJhbGciOiJIUzI1NiJ9',
      cookie: 'sid=123',
      nested: { password: 'secret', ok: 'visible' },
      note: 'Bearer inline-token',
    }) as Record<string, unknown>;
    expect(redacted.authorization).toBe(REDACTED_MARKER);
    expect(redacted.cookie).toBe(REDACTED_MARKER);
    expect((redacted.nested as Record<string, unknown>).password).toBe(REDACTED_MARKER);
    expect((redacted.nested as Record<string, unknown>).ok).toBe('visible');
    expect(redacted.note).toBe(REDACTED_MARKER);
  });

  it('renders malicious HTML source literally without script injection', async () => {
    const xss = `<img src=x onerror="window.__xss=1" /><script>window.__xss=2</script>`;
    const { container } = render(
      <ThemeProvider defaultMode="dark">
        <CodeBlock code={xss} language="html" filename="untrusted.html" showLineNumbers />
      </ThemeProvider>,
    );
    await waitFor(() => expect(container.querySelector('code')).toHaveTextContent('<script>'));
    expect(container.querySelector('script')).toBeNull();
    expect(container.querySelector('img')).toBeNull();
  });

  it('supports macOS terminal variant with prompt excluded from copy and line-number toggle', async () => {
    const user = userEvent.setup();
    const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue(undefined);

    render(
      <ThemeProvider defaultMode="dark">
        <div>
          <CodeBlock
            variant="terminal"
            language="bash"
            code="pnpm add @synclab/sdk"
            showLineNumbers
          />
          <CodeBlock
            code={'const a = 1;\nconst b = 2;'}
            language="typescript"
            filename="client.ts"
            showLineNumbers
            allowLineNumbersToggle
            status={{
              title: 'Example snippet',
              description: 'Verify options against @synclab/sdk exports.',
              tone: 'info',
            }}
          />
        </div>
      </ThemeProvider>,
    );

    // Terminal variant never renders line numbers and excludes `$` from clipboard.
    expect(document.querySelector('[data-code-variant="terminal"] .synclab-code-line-num')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Copy command' }));
    expect(writeText).toHaveBeenCalledWith('pnpm add @synclab/sdk');

    // Status popover opens on click and closes on Escape.
    await user.click(screen.getByRole('button', { name: 'Example snippet — details' }));
    expect(await screen.findByText('Verify options against @synclab/sdk exports.')).toBeInTheDocument();
    await user.keyboard('{Escape}');

    // Line numbers toggle hides/shows gutter & persists locally.
    const hideLines = screen.getByRole('button', { name: 'Hide line numbers' });
    expect(document.querySelectorAll('.synclab-code-line-num').length).toBe(2);
    await user.click(hideLines);
    expect(document.querySelectorAll('.synclab-code-line-num').length).toBe(0);
    expect(window.localStorage.getItem('synclab.code.lineNumbers')).toBe('false');
    await user.click(screen.getByRole('button', { name: 'Show line numbers' }));
    expect(document.querySelectorAll('.synclab-code-line-num').length).toBe(2);
    expect(window.localStorage.getItem('synclab.code.lineNumbers')).toBe('true');

    // Mobile overflow menu contains Copy code, Word wrap, and Line numbers.
    const actionButtons = screen.getAllByRole('button', { name: 'Code block actions' });
    const snippetMenu = actionButtons[1];
    expect(snippetMenu).toBeDefined();
    if (snippetMenu) await user.click(snippetMenu);
    expect(await screen.findByRole('menuitem', { name: 'Copy code' })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: /Word wrap/i })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: /Line numbers/i })).toBeInTheDocument();
    await user.keyboard('{Escape}');
  });

  it('supports copy original source, wrap toggle, collapse/expand, and expanded dialog', async () => {
    const user = userEvent.setup();
    const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue(undefined);
    const code = Array.from({ length: 8 }, (_, i) => `const line${i + 1} = ${i + 1};`).join('\n');

    render(
      <ThemeProvider defaultMode="dark">
        <CodeBlock
          code={code}
          language="typescript"
          filename="sample.ts"
          showLineNumbers
          highlightLines={[2]}
          collapseAfterLines={3}
          allowWrapToggle
          allowExpand
        />
      </ThemeProvider>,
    );

    expect(screen.getByText('5 hidden lines')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Expand code' }));
    expect(screen.getByText('Showing all 8 lines')).toBeInTheDocument();

    const wrapBtn = screen.getByRole('button', { name: 'Enable word wrap' });
    await user.click(wrapBtn);
    expect(wrapBtn).toHaveAttribute('aria-pressed', 'true');

    await user.click(screen.getByRole('button', { name: 'Copy to clipboard' }));
    expect(writeText).toHaveBeenCalledWith(code);

    await user.click(screen.getByRole('button', { name: 'Expand code viewer' }));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('renders TerminalBlock with stripped ANSI and separate Copy command / Copy output', () => {
    render(
      <TerminalBlock
        command={'\u001b[32msynclab doctor\u001b[0m'}
        output={'\u001b[33mok\u001b[0m'}
        exitCode={0}
        durationMs={12.3}
        illustrative
      />,
    );
    expect(
      screen.getByText((_, el) => el?.tagName === 'CODE' && el.textContent === 'synclab doctor'),
    ).toBeInTheDocument();
    expect(screen.getByText('synclab')).toHaveStyle({ color: 'var(--code-function)' });
    expect(screen.getByText('doctor')).toHaveStyle({ color: 'var(--code-keyword)' });
    expect(screen.getByText('exit 0')).toBeInTheDocument();
    expect(screen.getByText('Illustrative')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Copy command' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Copy output' })).toBeInTheDocument();
  });

  it('computes and switches unified/split DiffBlock with non-color +/- markers', async () => {
    const user = userEvent.setup();
    const diff = computeLineDiff('a\nb\nc', 'a\nd\nc');
    expect(diff.added).toBe(1);
    expect(diff.removed).toBe(1);

    render(<DiffBlock filename="cfg.ts" original={'a\nb\nc'} modified={'a\nd\nc'} />);
    expect(screen.getByText('+1')).toBeInTheDocument();
    expect(screen.getByText('−1')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Split' }));
    expect(screen.getByText('Original')).toBeInTheDocument();
    expect(screen.getByText('Modified')).toBeInTheDocument();
  });

  it('supports JsonViewer redaction, big-int string preservation, search, and raw/compact toggle', async () => {
    const user = userEvent.setup();
    render(
      <JsonViewer
        title="Op"
        value={{
          opId: 'op_1',
          authorization: 'Bearer top-secret',
          bigIntStr: '9007199254740993123',
          empty: null,
        }}
      />,
    );
    expect(screen.getByText(REDACTED_MARKER)).toBeInTheDocument();
    expect(screen.getByText('"9007199254740993123"')).toBeInTheDocument();
    expect(screen.queryByText(/top-secret/)).not.toBeInTheDocument();

    await user.type(screen.getByRole('searchbox', { name: 'Filter JSON keys or values' }), 'op_1');
    expect(screen.getByText('"op_1"')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Raw' }));
    await user.click(screen.getByRole('button', { name: 'Compact' }));
    expect(screen.getByText('Format')).toBeInTheDocument();
  });

  it('renders CodeTabs, PackageManagerTabs, ApiRequestBlock, CodeWorkspace & passes axe-core', async () => {
    const user = userEvent.setup();
    const { container } = render(
      <ThemeProvider defaultMode="dark">
        <div>
          <CodeTabs
            items={[
              { id: 'ts', label: 'TS', language: 'typescript', code: 'const x = 1;' },
              { id: 'sql', label: 'SQL', language: 'sql', code: 'SELECT 1;' },
            ]}
          />
          <PackageManagerTabs commands={{ pnpm: 'pnpm add x', npm: 'npm i x' }} illustrative />
          <ApiRequestBlock
            method="POST"
            endpoint="/v1/sync/push"
            status={200}
            headers={{ authorization: 'Bearer hide-me' }}
            responseBody={{ ok: true }}
          />
          <CodeWorkspace
            files={[
              { path: 'a.ts', language: 'typescript', code: 'export const a = 1;' },
              { path: 'b.sql', language: 'sql', code: 'SELECT 2;' },
            ]}
          />
        </div>
      </ThemeProvider>,
    );

    await user.click(screen.getByRole('tab', { name: 'npm' }));
    expect(window.localStorage.getItem('synclab:pkg-manager')).toBe('npm');
    expect(screen.queryByText(/hide-me/)).not.toBeInTheDocument();

    const results = await axe.run(container, {
      rules: { 'color-contrast': { enabled: false } },
    });
    expect(results.violations).toEqual([]);
  });
});
