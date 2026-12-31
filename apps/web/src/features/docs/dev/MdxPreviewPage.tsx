import {
  Accordion,
  Badge,
  CodeBlock,
  Kbd,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '@synclab/ui';
import { DocsCallout } from '../mdx/DocsCallout';
import { DocsContent } from '../mdx/DocsContent';
import { DocsFile, DocsFileTree, DocsFolder } from '../mdx/DocsFileTree';
import { DocsImage } from '../mdx/DocsImage';
import { DocsLinkCard } from '../mdx/DocsLinkCard';
import { DocsStep, DocsSteps } from '../mdx/DocsSteps';
import { docsMdxComponents } from '../mdx/mdx-components';

const SAMPLE_TS_CODE = `import { z } from 'zod';
import { defineCollection } from '@synclab/sdk';

export const tasks = defineCollection({
  name: 'tasks',
  schema: z.object({ id: z.string(), title: z.string() }),
  schemaVersion: 1,
  conflictPolicy: 'three-way-merge',
});`;

// Safe inline fixture (data:image/svg+xml) strictly for previewing DocsImage zoom/pan behavior.
const PREVIEW_IMAGE_DATA_URI =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="960" height="420" viewBox="0 0 960 420">
      <rect width="960" height="420" fill="#18181b"/>
      <rect x="24" y="24" width="912" height="372" rx="16" fill="#09090b" stroke="#27272a"/>
      <rect x="48" y="56" width="180" height="308" rx="12" fill="#0c0c0e" stroke="#27272a"/>
      <rect x="252" y="56" width="660" height="44" rx="10" fill="#18181b" stroke="#27272a"/>
      <rect x="252" y="120" width="208" height="104" rx="12" fill="#18181b" stroke="#27272a"/>
      <rect x="478" y="120" width="208" height="104" rx="12" fill="#18181b" stroke="#27272a"/>
      <rect x="704" y="120" width="208" height="104" rx="12" fill="#18181b" stroke="#27272a"/>
      <rect x="252" y="244" width="660" height="120" rx="12" fill="#18181b" stroke="#27272a"/>
      <text x="480" y="310" fill="#a1a1aa" font-family="ui-monospace,monospace" font-size="18" text-anchor="middle">Sample Screenshot Fixture (Zoom &amp; Pan Test)</text>
    </svg>`,
  );

const {
  h2: H2,
  h3: H3,
  h4: H4,
  h5: H5,
  h6: H6,
  a: DocsLink,
  code: Code,
  table: Table,
  thead: THead,
  tbody: TBody,
  tr: TR,
  th: TH,
  td: TD,
} = docsMdxComponents;

/**
 * Internal development-only MDX component system showcase (/docs/dev/mdx-preview).
 * Statically excluded from production builds via import.meta.env.DEV.
 */
export default function MdxPreviewPage() {
  return (
    <article className="space-y-6">
      <header className="space-y-2 border-b border-[var(--border)] pb-4">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="warning" size="sm">
            Dev only
          </Badge>
          <Badge tone="neutral" size="sm">
            Phase 00.01
          </Badge>
        </div>
        <h1 className="text-[clamp(2rem,4vw,2.5rem)] leading-[1.12] font-bold tracking-[-0.03em] text-[var(--foreground)]">
          MDX Content Component Preview
        </h1>
        <p className="text-sm text-[var(--foreground-muted)]">
          Internal verification page exercising all centralized SyncLab documentation primitives.
          Excluded from public sidebar, search, and production builds.
        </p>
      </header>

      <DocsContent>
        <H2 id="typography">Typography &amp; inline formatting</H2>
        <p>
          Standard paragraph with <strong>bold emphasis</strong>, <em>italic text</em>,{' '}
          <del>strikethrough content</del>, inline code like{' '}
          <Code>createSyncClient_with_a_very_long_identifier_name</Code>, an{' '}
          <DocsLink href="/docs/concepts/synchronization">internal docs link</DocsLink>, and an{' '}
          <DocsLink href="https://github.com/CodeWithEswar/SyncLab">external link</DocsLink>.
          Keyboard shortcut: <Kbd>Ctrl</Kbd> + <Kbd>K</Kbd>.
          <sup>
            <a href="#fn-1">1</a>
          </sup>
        </p>

        <H3 id="heading-h3">Heading level 3</H3>
        <H4 id="heading-h4">Heading level 4</H4>
        <H5 id="heading-h5">Heading level 5</H5>
        <H6 id="heading-h6">Heading level 6</H6>

        <blockquote>
          <p>
            Restrained blockquote supporting <strong>bold text</strong> and <Code>inline code</Code>{' '}
            without turning ordinary quotes into alert banners.
          </p>
        </blockquote>

        <hr />

        <H2 id="callouts">Callouts</H2>
        <DocsCallout type="note">Default note callout with neutral border and tint.</DocsCallout>
        <DocsCallout type="tip">Tip callout highlighting practical workflow guidance.</DocsCallout>
        <DocsCallout type="info">Info callout explaining contextual behavior.</DocsCallout>
        <DocsCallout type="important">Important callout for key design invariants.</DocsCallout>
        <DocsCallout type="warning">Warning callout for potential pitfalls or limits.</DocsCallout>
        <DocsCallout type="danger">
          Danger callout for destructive or unsafe operations.
        </DocsCallout>

        <H2 id="code-blocks">Existing Shiki CodeBlock</H2>
        <CodeBlock
          code={SAMPLE_TS_CODE}
          language="typescript"
          filename="collections.ts"
          showLineNumbers
          allowWrapToggle
          allowExpand
        />

        <H2 id="lists">Lists &amp; task lists</H2>
        <ul>
          <li>
            Unordered item with nested list:
            <ul>
              <li>Nested child item one</li>
              <li>Nested child item two</li>
            </ul>
          </li>
          <li>
            <label className="inline-flex items-center gap-2">
              <input type="checkbox" readOnly checked /> Completed documentation item
            </label>
          </li>
          <li>
            <label className="inline-flex items-center gap-2">
              <input type="checkbox" readOnly /> Pending documentation item
            </label>
          </li>
        </ul>
        <ol start={1}>
          <li>Ordered first item</li>
          <li>Ordered second item</li>
        </ol>

        <H2 id="tables">Responsive table</H2>
        <Table>
          <THead>
            <TR>
              <TH>Property</TH>
              <TH>Type</TH>
              <TH>Default</TH>
              <TH>Description</TH>
            </TR>
          </THead>
          <TBody>
            <TR>
              <TD>
                <Code>operationId</Code>
              </TD>
              <TD>
                <Code>string</Code>
              </TD>
              <TD>Generated</TD>
              <TD>
                Immutable identifier paired with SHA-256 request fingerprint for deduplication.
              </TD>
            </TR>
            <TR>
              <TD>
                <Code>conflictPolicy</Code>
              </TD>
              <TD>
                <Code>ConflictPolicyName</Code>
              </TD>
              <TD>Required</TD>
              <TD>Controls automatic three-way merge vs explicit conflict recording.</TD>
            </TR>
          </TBody>
        </Table>

        <H2 id="images">Responsive image &amp; fullscreen preview</H2>
        <DocsImage
          src={PREVIEW_IMAGE_DATA_URI}
          alt="Illustrative workspace screenshot fixture"
          caption="Figure 1. Illustrative fixture — click to test fullscreen zoom, panning, and keyboard shortcuts (+, -, 0, Esc)."
          width={960}
          height={420}
          zoomable
        />

        <H2 id="tabs-and-accordions">Tabs, accordion &amp; native details</H2>
        <Tabs defaultValue="pnpm">
          <TabsList>
            <TabsTrigger value="pnpm">pnpm</TabsTrigger>
            <TabsTrigger value="npm">npm</TabsTrigger>
          </TabsList>
          <TabsContent value="pnpm" className="pt-3">
            <CodeBlock code="pnpm install && pnpm build" language="bash" filename="Terminal" />
          </TabsContent>
          <TabsContent value="npm" className="pt-3">
            <CodeBlock code="npm install" language="bash" filename="Terminal" />
          </TabsContent>
        </Tabs>

        <Accordion title="Expandable technical explanation">
          Uses existing @synclab/ui Accordion primitive with keyboard support.
        </Accordion>

        <details>
          <summary>Native HTML details / summary block</summary>
          <p>Works cleanly inside scoped .docs-prose styling without extra JavaScript.</p>
        </details>

        <H2 id="steps-and-tree">Steps &amp; file tree</H2>
        <DocsSteps>
          <DocsStep title="Install dependencies">
            <p>
              Install workspace packages using <Code>pnpm install</Code>.
            </p>
          </DocsStep>
          <DocsStep title="Verify gates">
            <p>
              Run <Code>pnpm check:gates</Code> before opening a pull request.
            </p>
          </DocsStep>
        </DocsSteps>

        <DocsFileTree>
          <DocsFolder name="apps/web/src/features/docs" defaultOpen>
            <DocsFolder name="mdx" defaultOpen>
              <DocsFile name="mdx-components.tsx" highlight />
              <DocsFile name="DocsImage.tsx" />
              <DocsFile name="DocsImagePreview.tsx" />
            </DocsFolder>
            <DocsFile name="docs-registry.ts" />
          </DocsFolder>
        </DocsFileTree>

        <H2 id="link-cards">Link cards</H2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <DocsLinkCard
            title="Introduction"
            description="Return to the primary SyncLab documentation overview."
            href="/docs"
            icon="book"
          />
          <DocsLinkCard
            title="GitHub Repository"
            description="Inspect SyncLab source code and issues."
            href="https://github.com/CodeWithEswar/SyncLab"
            icon="github"
          />
        </div>

        <section className="docs-footnotes" aria-label="Footnotes">
          <ol>
            <li id="fn-1">
              Example footnote reference demonstrating accessible technical citations.
            </li>
          </ol>
        </section>
      </DocsContent>
    </article>
  );
}
