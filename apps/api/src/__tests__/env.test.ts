import { describe, expect, it } from 'vitest';
import { EnvValidationError } from '@synclab/config';
import { loadApiConfig } from '../env.js';

describe('@synclab/api environment validation', () => {
  it('parses valid development defaults', () => {
    const config = loadApiConfig({});
    expect(config.NODE_ENV).toBe('development');
    expect(config.HOST).toBe('127.0.0.1');
    expect(config.PORT).toBe(4000);
    expect(config.LOG_LEVEL).toBe('info');
    expect(config.CORS_ORIGINS).toEqual(['http://localhost:5173']);
  });

  it('rejects wildcard CORS origins, paths, and invalid ports', () => {
    expect(() => loadApiConfig({ CORS_ORIGINS: '*' })).toThrow(EnvValidationError);
    expect(() => loadApiConfig({ CORS_ORIGINS: 'http://localhost:5173/app' })).toThrow(
      EnvValidationError,
    );
    expect(() => loadApiConfig({ PORT: '70000' })).toThrow(EnvValidationError);
    expect(() => loadApiConfig({ LOG_LEVEL: 'verbose' })).toThrow(EnvValidationError);
  });
});
