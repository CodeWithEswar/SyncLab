import type { ThemeRegistrationRaw } from 'shiki/core';

/**
 * Coordinated SyncLab Graphite syntax themes matching `packages/ui/src/styles/code.css`.
 * Verified against #0d0d10 (dark) and #f8f8fa (light) backgrounds (CODE-002, CODE-013).
 */
export const SYNCLAB_GRAPHITE_DARK: ThemeRegistrationRaw = {
  name: 'synclab-graphite-dark',
  type: 'dark',
  bg: '#0d0d10',
  fg: '#d4d4d8',
  settings: [
    {
      scope: ['comment', 'punctuation.definition.comment'],
      settings: { foreground: '#8b949e', fontStyle: 'italic' },
    },
    {
      scope: [
        'keyword',
        'storage',
        'storage.type',
        'storage.modifier',
        'keyword.control',
        'keyword.operator.expression',
        'keyword.operator.new',
      ],
      settings: { foreground: '#c792ea' },
    },
    {
      scope: ['string', 'string.quoted', 'string.template', 'markup.inline.raw.string'],
      settings: { foreground: '#a5d6a7' },
    },
    {
      scope: [
        'entity.name.function',
        'support.function',
        'meta.function-call entity.name.function',
      ],
      settings: { foreground: '#82aaff' },
    },
    {
      scope: [
        'variable',
        'variable.parameter',
        'entity.name.type',
        'entity.name.class',
        'support.type',
        'support.class',
        'meta.object-literal.key',
        'support.type.property-name',
      ],
      settings: { foreground: '#e2c08d' },
    },
    {
      scope: ['constant.numeric', 'constant.language', 'constant.character', 'support.constant'],
      settings: { foreground: '#f78c6c' },
    },
    {
      scope: ['keyword.operator', 'punctuation.separator', 'punctuation.accessor'],
      settings: { foreground: '#89ddff' },
    },
    {
      scope: ['punctuation', 'meta.brace', 'meta.bracket'],
      settings: { foreground: '#d4d4d8' },
    },
    {
      scope: ['entity.name.tag', 'entity.other.attribute-name'],
      settings: { foreground: '#82aaff' },
    },
    { scope: ['markup.inserted'], settings: { foreground: '#a5d6a7' } },
    { scope: ['markup.deleted'], settings: { foreground: '#f87171' } },
    { scope: ['invalid'], settings: { foreground: '#f87171' } },
  ],
};

export const SYNCLAB_GRAPHITE_LIGHT: ThemeRegistrationRaw = {
  name: 'synclab-graphite-light',
  type: 'light',
  bg: '#f8f8fa',
  fg: '#18181b',
  settings: [
    {
      scope: ['comment', 'punctuation.definition.comment'],
      settings: { foreground: '#5c6470', fontStyle: 'italic' },
    },
    {
      scope: [
        'keyword',
        'storage',
        'storage.type',
        'storage.modifier',
        'keyword.control',
        'keyword.operator.expression',
        'keyword.operator.new',
      ],
      settings: { foreground: '#7c3aed' },
    },
    {
      scope: ['string', 'string.quoted', 'string.template', 'markup.inline.raw.string'],
      settings: { foreground: '#166534' },
    },
    {
      scope: [
        'entity.name.function',
        'support.function',
        'meta.function-call entity.name.function',
      ],
      settings: { foreground: '#1d4ed8' },
    },
    {
      scope: [
        'variable',
        'variable.parameter',
        'entity.name.type',
        'entity.name.class',
        'support.type',
        'support.class',
        'meta.object-literal.key',
        'support.type.property-name',
      ],
      settings: { foreground: '#92400e' },
    },
    {
      scope: ['constant.numeric', 'constant.language', 'constant.character', 'support.constant'],
      settings: { foreground: '#b45309' },
    },
    {
      scope: ['keyword.operator', 'punctuation.separator', 'punctuation.accessor'],
      settings: { foreground: '#0369a1' },
    },
    {
      scope: ['punctuation', 'meta.brace', 'meta.bracket'],
      settings: { foreground: '#27272a' },
    },
    {
      scope: ['entity.name.tag', 'entity.other.attribute-name'],
      settings: { foreground: '#1d4ed8' },
    },
    { scope: ['markup.inserted'], settings: { foreground: '#166534' } },
    { scope: ['markup.deleted'], settings: { foreground: '#991b1b' } },
    { scope: ['invalid'], settings: { foreground: '#991b1b' } },
  ],
};
