import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const root = fileURLToPath(new URL('../', import.meta.url));
const web = 'apps/web/src/';
const dir = web + 'dev/design-system/';
const ui = 'packages/ui/src/';
const abs = (p) => path.join(root, p);
const read = (p) => fs.readFileSync(abs(p), 'utf8').replaceAll('\r\n', '\n');
const relative = (p) => path.relative(root, p).replaceAll('\\', '/');
const walk = (p) =>
  fs.readdirSync(abs(p), { recursive: true }).map((f) => p + f.replaceAll('\\', '/'));

const fail = (message) => {
  throw new Error(message);
};
const literal = (node) =>
  node &&
  (ts.isStringLiteral(node) ||
    ts.isNumericLiteral(node) ||
    ['true', 'false'].includes(node.getText()))
    ? node.getText()
    : undefined;
const inherited = new Set([
  'id',
  'className',
  'children',
  'disabled',
  'required',
  'readOnly',
  'placeholder',
  'defaultValue',
  'value',
  'type',
  'name',
  'maxLength',
  'onChange',
  'onClick',
  'aria-label',
  'aria-describedby',
  'title',
  'href',
]);
function defaults(decl, name) {
  const result = {};
  if (!decl) return result;
  const init = decl.initializer;
  const fn = ts.isFunctionDeclaration(decl)
    ? decl
    : init && ts.isCallExpression(init)
      ? init.arguments[0]
      : init;
  const bindings = fn?.parameters?.[0]?.name;
  if (bindings && ts.isObjectBindingPattern(bindings))
    for (const el of bindings.elements) {
      const value = literal(el.initializer);
      if (value) result[el.name.getText()] = value;
    }
  const variants = name[0].toLowerCase() + name.slice(1) + 'Variants';
  for (const statement of decl.getSourceFile().statements) {
    if (!ts.isVariableStatement(statement)) continue;
    for (const v of statement.declarationList.declarations) {
      if (v.name.getText() !== variants) continue;
      const options = v.initializer?.arguments?.[1]?.properties?.find(
        (p) => p.name?.getText() === 'defaultVariants',
      );
      for (const item of options?.initializer?.properties ?? [])
        result[item.name.getText()] = literal(item.initializer);
    }
  }
  return result;
}
function audit() {
  const files = walk(web).filter(
    (p) => /\.tsx?$/.test(p) && !/(\/dev\/|__tests__|\.test\.|\/test\/)/.test(p),
  );
  const program = ts.createProgram([ui + 'index.ts', ...files].map(abs), {
    jsx: ts.JsxEmit.ReactJSX,
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    strict: true,
    skipLibCheck: true,
    types: [],
  });
  const checker = program.getTypeChecker();
  const source = (p) => program.getSourceFile(abs(p));
  const symbols = (p) => checker.getExportsOfModule(checker.getSymbolAtLocation(source(p)));
  const unwrap = (s) => (s.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(s) : s);
  const references = new Map();
  const add = (key, file) => {
    if (!references.has(key)) references.set(key, new Set());
    references.get(key).add(file);
  };
  const domains = [];
  for (const p of files.filter((f) => f.endsWith('.tsx'))) {
    const file = source(p);
    function visit(node) {
      if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
        const symbol = checker.getSymbolAtLocation(node.tagName);
        if (symbol) {
          const origin = unwrap(symbol);
          const declaration = origin.valueDeclaration;
          if (declaration) add(declaration, p);
          const specifier = symbol.declarations?.find(ts.isImportSpecifier);
          if (specifier?.parent.parent.parent.moduleSpecifier.text === '@synclab/ui')
            add((specifier.propertyName ?? specifier.name).text, p);
        }
      }
      ts.forEachChild(node, visit);
    }
    visit(file);
    if (!file.symbol) continue;
    for (const s of symbols(p)) {
      const target = unwrap(s);
      const decl = target.valueDeclaration;
      if (
        !decl ||
        decl.getSourceFile() !== file ||
        !(ts.isFunctionDeclaration(decl) || ts.isVariableDeclaration(decl))
      )
        continue;
      const name = s.name === 'default' ? decl.name?.getText() : s.name;
      if (!name || !/^[A-Z][a-z]/.test(name)) continue;
      const sig = checker.getTypeOfSymbolAtLocation(target, decl).getCallSignatures()[0];
      if (!sig || !/(Element|ReactNode)/.test(checker.typeToString(sig.getReturnType()))) continue;
      domains.push({
        name,
        decl,
        source: p,
        feature: p.slice(web.length).split('/').slice(0, 2).join('/'),
      });
    }
  }
  const inventory = domains.map(({ decl, ...item }) => ({
    ...item,
    usage: [...(references.get(decl) ?? [])],
  }));
  function describe(name, target) {
    const decl = target.valueDeclaration;
    const sig = decl && checker.getTypeOfSymbolAtLocation(target, decl).getCallSignatures()[0];
    const param = sig?.parameters[0];
    const type = param && checker.getTypeOfSymbolAtLocation(param, decl);
    const initial = defaults(decl, name);
    const props = [];
    let native = 0;
    for (const prop of type?.getProperties() ?? []) {
      const key = prop.name;
      const d = prop.declarations?.[0] ?? decl;
      const origin = d.getSourceFile().fileName.replaceAll('\\', '/');
      if (origin.includes('/@types/react/') && !inherited.has(key)) {
        native++;
        continue;
      }
      if (['ref', 'key'].includes(key) || key.startsWith('__')) continue;
      const t = checker.getTypeOfSymbolAtLocation(prop, decl);
      const choices = t.isUnion()
        ? t.types
            .filter((t) => t.isStringLiteral() || t.isNumberLiteral())
            .map((t) => String(t.value))
        : [];
      const formatted = checker
        .typeToString(t, decl, ts.TypeFormatFlags.NoTruncation)
        .replace(/import\("[^"]*"\)\./g, '')
        .replace(/ \| undefined$/, '');
      props.push({
        name: key,
        type:
          choices.length > 20
            ? key === 'name' || key === 'icon'
              ? 'SyncLabIconName'
              : formatted
            : formatted,
        required: !(prop.flags & ts.SymbolFlags.Optional),
        choices,
        initial: initial[key],
        description: origin.includes('node_modules')
          ? ''
          : ts.displayPartsToString(prop.getDocumentationComment(checker)),
        deprecated: prop.getJsDocTags().some((tag) => tag.name === 'deprecated'),
      });
    }
    return {
      name,
      source: relative(decl.getSourceFile().fileName),
      usage: [...(references.get(name) ?? references.get(decl) ?? [])].sort(),
      props,
      native,
    };
  }
  const components = [],
    utilities = [],
    types = [];
  for (const s of symbols(ui + 'index.ts')) {
    const target = unwrap(s);
    if (!target.valueDeclaration) {
      types.push(s.name);
      continue;
    }
    if (/^[A-Z][a-z]/.test(s.name) && s.name !== 'BoundedHighlightCache')
      components.push(describe(s.name, target));
    else utilities.push(s.name);
  }
  return {
    components,
    types,
    utilities,
    inventory,
    domain: (name) => {
      const match = domains.find((d) => d.name === name);
      if (!match) fail('Unknown feature ' + name);
      return describe(name, checker.getSymbolAtLocation(match.decl.name));
    },
  };
}

function controls(file, parts) {
  const text = read(file);
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const fn = source.statements.find(ts.isFunctionDeclaration);
  const inputs = fn?.parameters[0]?.name;
  if (!inputs || !ts.isObjectBindingPattern(inputs)) return [];
  return inputs.elements.map((el) => {
    const name = el.name.getText();
    const initial = literal(el.initializer);
    const prop = parts.flatMap((p) => p.props).find((p) => p.name === name);
    if (!prop || !initial) fail(file + ' invalid control ' + name);
    const value = JSON.parse(initial.replaceAll("'", '"'));
    if (
      (typeof value === 'string' || (typeof value === 'number' && prop.choices.length)) &&
      !prop.choices.includes(String(value))
    )
      fail(file + ' invalid choice ' + value);
    return { name, value, choices: prop.choices };
  });
}

export function catalog(check = false) {
  const auditResult = audit();
  const { components, types, utilities, inventory } = auditResult;
  const ids = new Set(),
    covered = new Set();
  const entries = [];
  const examples = walk(dir + 'examples/').filter((f) => f.endsWith('.tsx'));
  const tokens = [
    ...new Set([...read(ui + 'styles/tokens.css').matchAll(/^\s*(--[\w-]+):/gm)].map((m) => m[1])),
  ];
  for (const file of walk(dir + 'articles/').filter((f) => f.endsWith('.mdx'))) {
    const text = read(file);
    const [, title, description] = text.match(/^# (.+)\n\n([^\n]+)/m) ?? [];
    const [group, filename] = file.slice((dir + 'articles/').length).split('/');
    const id = filename.slice(0, -4);
    const names = text.match(/^export const members =\s*'([^']+)'/m)?.[1].split(' ') ?? [];
    if (!title || !description || ids.has(id)) fail('Invalid or duplicate article ' + file);
    ids.add(id);
    if (
      group === 'components' &&
      names.some((name) => !components.some((component) => component.name === name))
    )
      fail('Unknown public export in ' + file);
    if (new Set(names).size !== names.length) fail('Duplicate member in ' + file);
    const parts = names.map((name) => {
      const component = components.find((c) => c.name === name);
      if (!component) return auditResult.domain(name);
      if (covered.has(name)) fail('Duplicate component ' + name);
      covered.add(name);
      return component;
    });
    const headings = [...text.replace(/```[\s\S]*?```/g, '').matchAll(/^(##?)# (.+)$/gm)].map(
      ([, hashes, text]) => ({ text, level: hashes.length + 1 }),
    );
    const example = dir + 'examples/' + id + '.tsx';
    const preview = examples.includes(example);
    if (
      preview !== text.includes('<Playground />') ||
      (!preview && group === 'components' && id !== 'theme-provider')
    )
      fail('Missing example ' + id);
    const keywords = [
      ...names,
      ...parts.flatMap((p) => p.props.map((prop) => prop.name)),
      ...headings.map((h) => h.text),
    ];
    if (preview) keywords.push(...new Set(read(example).match(/[\w-]{4,}/g)));
    if (id === 'colors' || id === 'tokens') keywords.push(...tokens);
    entries.push({
      id,
      group,
      title,
      description,
      sourceFile: file,
      parts,
      keywords,
      headings,
      preview,
      controls: preview ? controls(example, parts) : [],
    });
  }
  if (check)
    for (const entry of entries) {
      const mdx = read(entry.sourceFile);
      const related = [...mdx.matchAll(/<Links ids="([^"]+)"/g)].flatMap((match) =>
        match[1].split(' '),
      );
      const paths = [...mdx.matchAll(/\]\(\/dev\/design-system\/([\w-]+)/g)].map(
        (match) => match[1],
      );
      for (const id of [...related, ...paths])
        if (!ids.has(id)) fail('Broken design system link ' + id + ' in ' + entry.id);
      for (const match of mdx.matchAll(/\bvar\((--[\w-]+)/g))
        if (!tokens.includes(match[1])) fail('Missing token ' + match[1]);
      if (
        !entry.headings.length ||
        new Set(entry.headings.map((h) => h.text)).size !== entry.headings.length
      )
        fail('Check headings in ' + entry.id);
    }
  const missing = components.filter((c) => !covered.has(c.name)).map((c) => c.name);
  const summary =
    components.length +
    ' UI components, ' +
    covered.size +
    ' covered, ' +
    inventory.length +
    ' application exports, ' +
    tokens.length +
    ' CSS properties, ' +
    entries.length +
    ' articles, ' +
    examples.length +
    ' examples';
  if (check) console.log(summary);
  if (missing.length) fail('Missing UI articles for ' + missing.join(', '));
  for (const file of examples)
    if (!ids.has(path.basename(file, '.tsx'))) fail('Orphan example ' + file);
  return {
    entries,
    inventory,
    tokens,
    types,
    utilities,
    paths: Object.keys(JSON.parse(read('packages/ui/package.json')).exports),
    summary,
  };
}

export function designSystemPlugin() {
  return {
    name: 'synclab-design-system',
    resolveId(id) {
      if (id === 'virtual:design-system') return '\0' + id;
    },
    load(id) {
      if (id !== '\0virtual:design-system') return;
      for (const p of [dir + 'articles/', dir + 'examples/', ui])
        for (const file of walk(p))
          if (/\.(mdx|tsx?|css)$/.test(file)) this.addWatchFile(abs(file));
      return 'export default ' + JSON.stringify(catalog());
    },
  };
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.includes('--audit')) {
    const { components, inventory } = audit();
    console.log(components.map((c) => c.name).join(' '));
    console.log(inventory.map((i) => i.name).join(' '));
  } else catalog(true);
}
