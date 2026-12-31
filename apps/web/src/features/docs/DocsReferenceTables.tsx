import { useMemo, useState } from 'react';
import { REACT_HOOK_REGISTRY } from '@synclab/react';
import { SDK_ERROR_CODES, SDK_ERROR_METADATA, SDK_METHOD_REGISTRY } from '@synclab/sdk';
import { Badge, SearchInput } from '@synclab/ui';
import {
  DOCS_CLI_COMMANDS,
  DOCS_GLOSSARY,
  DOCS_GUARANTEES,
  type DocsTableKind,
} from './docs-registry';
import { docsMdxComponents } from './mdx/mdx-components';

const {
  table: MdxTable,
  thead: MdxTHead,
  tbody: MdxTBody,
  tr: MdxTR,
  th: MdxTH,
  td: MdxTD,
} = docsMdxComponents;

function FilterBox({
  value,
  onChange,
  placeholder,
  label,
}: {
  readonly value: string;
  readonly onChange: (val: string) => void;
  readonly placeholder: string;
  readonly label: string;
}) {
  return (
    <div className="mb-3 max-w-sm">
      <SearchInput
        aria-label={label}
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onClear={() => onChange('')}
      />
    </div>
  );
}

export function SdkMethodsTable() {
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const rows = useMemo(
    () =>
      SDK_METHOD_REGISTRY.filter(
        (m) =>
          !q ||
          m.name.toLowerCase().includes(q) ||
          m.signature.toLowerCase().includes(q) ||
          m.description.toLowerCase().includes(q),
      ),
    [q],
  );
  return (
    <div className="min-w-0">
      <FilterBox
        value={query}
        onChange={setQuery}
        label="Filter SDK methods"
        placeholder="Filter SDK methods…"
      />
      <MdxTable>
        <MdxTHead>
          <MdxTR>
            <MdxTH>Method</MdxTH>
            <MdxTH>Signature</MdxTH>
            <MdxTH>Description</MdxTH>
          </MdxTR>
        </MdxTHead>
        <MdxTBody>
          {rows.map((m) => (
            <MdxTR key={m.name}>
              <MdxTD className="font-mono text-xs font-medium whitespace-nowrap text-[var(--foreground)]">
                {m.name}
              </MdxTD>
              <MdxTD className="font-mono text-xs text-[var(--foreground-muted)]">
                {m.signature}
              </MdxTD>
              <MdxTD className="text-xs">{m.description}</MdxTD>
            </MdxTR>
          ))}
        </MdxTBody>
      </MdxTable>
    </div>
  );
}

export function ReactHooksTable() {
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const rows = useMemo(
    () =>
      REACT_HOOK_REGISTRY.filter(
        (h) =>
          !q ||
          h.name.toLowerCase().includes(q) ||
          h.signature.toLowerCase().includes(q) ||
          h.description.toLowerCase().includes(q),
      ),
    [q],
  );
  return (
    <div className="min-w-0">
      <FilterBox
        value={query}
        onChange={setQuery}
        label="Filter React hooks"
        placeholder="Filter React hooks…"
      />
      <MdxTable>
        <MdxTHead>
          <MdxTR>
            <MdxTH>Hook</MdxTH>
            <MdxTH>Signature</MdxTH>
            <MdxTH>Description</MdxTH>
          </MdxTR>
        </MdxTHead>
        <MdxTBody>
          {rows.map((h) => (
            <MdxTR key={h.name}>
              <MdxTD className="font-mono text-xs font-medium whitespace-nowrap text-[var(--foreground)]">
                {h.name}
              </MdxTD>
              <MdxTD className="font-mono text-xs text-[var(--foreground-muted)]">
                {h.signature}
              </MdxTD>
              <MdxTD className="text-xs">{h.description}</MdxTD>
            </MdxTR>
          ))}
        </MdxTBody>
      </MdxTable>
    </div>
  );
}

export function ErrorCodesTable() {
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const rows = useMemo(
    () =>
      SDK_ERROR_CODES.filter(
        (code) =>
          !q ||
          code.toLowerCase().includes(q) ||
          SDK_ERROR_METADATA[code].recommendedAction.toLowerCase().includes(q),
      ),
    [q],
  );
  return (
    <div className="min-w-0">
      <FilterBox
        value={query}
        onChange={setQuery}
        label="Filter error codes"
        placeholder="Filter error codes…"
      />
      <MdxTable>
        <MdxTHead>
          <MdxTR>
            <MdxTH>Code</MdxTH>
            <MdxTH>Recommended action</MdxTH>
          </MdxTR>
        </MdxTHead>
        <MdxTBody>
          {rows.map((code) => (
            <MdxTR key={code}>
              <MdxTD className="font-mono text-xs font-medium whitespace-nowrap text-[var(--foreground)]">
                {code}
              </MdxTD>
              <MdxTD className="text-xs">{SDK_ERROR_METADATA[code].recommendedAction}</MdxTD>
            </MdxTR>
          ))}
        </MdxTBody>
      </MdxTable>
    </div>
  );
}

export function CliCommandsTable() {
  return (
    <MdxTable>
      <MdxTHead>
        <MdxTR>
          <MdxTH>Command</MdxTH>
          <MdxTH>Category</MdxTH>
          <MdxTH>Description</MdxTH>
        </MdxTR>
      </MdxTHead>
      <MdxTBody>
        {DOCS_CLI_COMMANDS.map((cmd) => (
          <MdxTR key={cmd.command}>
            <MdxTD className="font-mono text-xs font-medium whitespace-nowrap text-[var(--foreground)]">
              {cmd.command}
            </MdxTD>
            <MdxTD>
              <Badge size="sm" tone="neutral" className="whitespace-nowrap">
                {cmd.category}
              </Badge>
            </MdxTD>
            <MdxTD className="text-xs">{cmd.description}</MdxTD>
          </MdxTR>
        ))}
      </MdxTBody>
    </MdxTable>
  );
}

export function GuaranteesTable() {
  return (
    <MdxTable>
      <MdxTHead>
        <MdxTR>
          <MdxTH>Topic</MdxTH>
          <MdxTH>Guarantee</MdxTH>
          <MdxTH>Limitation</MdxTH>
        </MdxTR>
      </MdxTHead>
      <MdxTBody>
        {DOCS_GUARANTEES.map((row) => (
          <MdxTR key={row.topic}>
            <MdxTD className="text-xs font-medium whitespace-nowrap text-[var(--foreground)]">
              {row.topic}
            </MdxTD>
            <MdxTD className="text-xs">{row.guarantee}</MdxTD>
            <MdxTD className="text-xs text-[var(--foreground-muted)]">{row.limitation}</MdxTD>
          </MdxTR>
        ))}
      </MdxTBody>
    </MdxTable>
  );
}

export function GlossaryTable() {
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const rows = useMemo(
    () =>
      DOCS_GLOSSARY.filter(
        (g) => !q || g.term.toLowerCase().includes(q) || g.def.toLowerCase().includes(q),
      ),
    [q],
  );
  return (
    <div className="min-w-0">
      <FilterBox
        value={query}
        onChange={setQuery}
        label="Filter glossary terms"
        placeholder="Filter terms…"
      />
      <MdxTable>
        <MdxTHead>
          <MdxTR>
            <MdxTH>Term</MdxTH>
            <MdxTH>Definition</MdxTH>
          </MdxTR>
        </MdxTHead>
        <MdxTBody>
          {rows.map((g) => (
            <MdxTR key={g.term}>
              <MdxTD className="font-mono text-xs font-medium whitespace-nowrap text-[var(--foreground)]">
                {g.term}
              </MdxTD>
              <MdxTD className="text-xs">{g.def}</MdxTD>
            </MdxTR>
          ))}
        </MdxTBody>
      </MdxTable>
    </div>
  );
}

export function DocsReferenceTable({ kind }: { readonly kind: DocsTableKind }) {
  if (kind === 'sdk-methods') return <SdkMethodsTable />;
  if (kind === 'react-hooks') return <ReactHooksTable />;
  if (kind === 'cli-commands') return <CliCommandsTable />;
  if (kind === 'error-codes') return <ErrorCodesTable />;
  if (kind === 'guarantees') return <GuaranteesTable />;
  return <GlossaryTable />;
}
