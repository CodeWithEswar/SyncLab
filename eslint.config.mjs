import { createEslintConfig } from './packages/config/eslint/base.mjs';

export default createEslintConfig({
  runtime: 'node',
  ignores: ['apps/**', 'packages/**', 'docs/**', '.agents/**'],
});
