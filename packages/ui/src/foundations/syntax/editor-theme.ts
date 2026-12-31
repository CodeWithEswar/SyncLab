import type * as Monaco from 'monaco-editor';
let themesDefined = false;

export function defineGraphiteThemes(monaco: typeof Monaco) {
  if (themesDefined) return;
  monaco.editor.defineTheme('synclab-graphite-dark', {
    base: 'vs-dark',
    inherit: true,
    rules: [
      { token: 'comment', foreground: '8b949e', fontStyle: 'italic' },
      { token: 'keyword', foreground: 'c792ea' },
      { token: 'string', foreground: 'a5d6a7' },
      { token: 'number', foreground: 'f78c6c' },
      { token: 'identifier', foreground: 'e2c08d' },
      { token: 'type', foreground: 'e2c08d' },
      { token: 'operator', foreground: '89ddff' },
    ],
    colors: {
      'editor.background': '#171717',
      'editor.foreground': '#d4d4d8',
      'editorLineNumber.foreground': '#a1a1aa',
      'editorLineNumber.activeForeground': '#fafafa',
      'editor.selectionBackground': '#272f45',
      'editor.lineHighlightBackground': '#1c2029',
    },
  });

  monaco.editor.defineTheme('synclab-graphite-light', {
    base: 'vs',
    inherit: true,
    rules: [
      { token: 'comment', foreground: '5c6470', fontStyle: 'italic' },
      { token: 'keyword', foreground: '7c3aed' },
      { token: 'string', foreground: '166534' },
      { token: 'number', foreground: 'b45309' },
      { token: 'identifier', foreground: '92400e' },
      { token: 'type', foreground: '92400e' },
      { token: 'operator', foreground: '0369a1' },
    ],
    colors: {
      'editor.background': '#f8f8fa',
      'editor.foreground': '#18181b',
      'editorLineNumber.foreground': '#71717a',
      'editorLineNumber.activeForeground': '#09090b',
      'editor.selectionBackground': '#dbeafe',
      'editor.lineHighlightBackground': '#eef2ff',
    },
  });
  themesDefined = true;
}
