import { describe, expect, it } from 'vitest';
import { loadApiConfig } from '../env.js';

describe('@synclab/api DATABASE_SSL_CA configuration', () => {
  it('normalizes escaped newlines in inline DATABASE_SSL_CA PEM strings', () => {
    const cfg = loadApiConfig({
      NODE_ENV: 'test',
      CORS_ORIGINS: 'http://localhost:5173',
      DATABASE_SSL: 'true',
      DATABASE_SSL_CA: '-----BEGIN CERTIFICATE-----\\nMIIB\\n-----END CERTIFICATE-----',
    });
    expect(cfg.DATABASE_SSL_CA).toBe(
      '-----BEGIN CERTIFICATE-----\nMIIB\n-----END CERTIFICATE-----',
    );
  });

  it('treats empty DATABASE_SSL_CA and DATABASE_SSL_CA_PATH as undefined', () => {
    const cfg = loadApiConfig({
      NODE_ENV: 'test',
      CORS_ORIGINS: 'http://localhost:5173',
      DATABASE_SSL_CA: '   ',
      DATABASE_SSL_CA_PATH: '',
    });
    expect(cfg.DATABASE_SSL_CA).toBeUndefined();
    expect(cfg.DATABASE_SSL_CA_PATH).toBeUndefined();
  });
});
