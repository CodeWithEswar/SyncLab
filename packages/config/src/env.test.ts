import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { EnvValidationError, loadEnv, parseEnv, splitCsvEnv } from './env.js';

describe('@synclab/config env utilities', () => {
  const schema = z.object({
    APP_NAME: z.string().min(1),
    PORT: z.coerce.number().int().min(1).max(65535),
    SECRET_TOKEN: z.string().min(16),
  });

  it('returns parsed data for valid input', () => {
    const result = parseEnv(schema, {
      APP_NAME: 'SyncLab',
      PORT: '4000',
      SECRET_TOKEN: 'a-very-long-valid-token',
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data).toEqual({
        APP_NAME: 'SyncLab',
        PORT: 4000,
        SECRET_TOKEN: 'a-very-long-valid-token',
      });
    }
  });

  it('redacts raw secret values from EnvValidationError messages', () => {
    const leakedSecret = 'super-short';
    let caught: unknown;

    try {
      loadEnv('test', schema, {
        APP_NAME: '',
        PORT: '99999',
        SECRET_TOKEN: leakedSecret,
      });
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(EnvValidationError);
    if (caught instanceof EnvValidationError) {
      expect(caught.message).toContain('APP_NAME');
      expect(caught.message).toContain('PORT');
      expect(caught.message).toContain('SECRET_TOKEN');
      expect(caught.message).not.toContain(leakedSecret);
      expect(caught.issues).toHaveLength(3);
    }
  });

  it('normalizes comma-separated lists and drops empty segments', () => {
    expect(splitCsvEnv(' http://localhost:5173 , , http://127.0.0.1:5173 ')).toEqual([
      'http://localhost:5173',
      'http://127.0.0.1:5173',
    ]);
    expect(splitCsvEnv('   ')).toEqual([]);
  });
});
