import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  PostgresClientManager,
  PostgresPullRepository,
  PostgresPushProcessor,
} from '@synclab/postgres-adapter';
import { PostgresSyncPushService } from '../modules/synchronization/service.js';

// Never read a workspace database URL. Create an empty loopback-only cluster for each test.
export async function temporaryPostgres(bin: string) {
  const port = await new Promise<number>((resolve, reject) => {
    const socket = createServer();
    socket.on('error', reject);
    socket.listen(0, '127.0.0.1', () => {
      const address = socket.address();
      socket.close();
      if (address && typeof address === 'object') resolve(address.port);
      else reject(new Error('Missing local port'));
    });
  });
  const dir = mkdtempSync(join(tmpdir(), 'synclab-pg-'));
  const data = join(dir, 'data');
  const file = join(dir, 'init');
  const password = randomBytes(24).toString('hex');
  const tool = (name: string, args: string[]) =>
    execFileSync(join(bin, name + (process.platform === 'win32' ? '.exe' : '')), args, {
      windowsHide: true,
      timeout: 30000,
      stdio: name === 'pg_ctl' ? 'ignore' : 'pipe',
    });
  let started = false;
  const db = new PostgresClientManager({
    connectionString: 'postgres://postgres:' + password + '@127.0.0.1:' + port + '/postgres',
    ssl: false,
  });
  async function close() {
    try {
      await db.close();
    } finally {
      if (started || existsSync(join(data, 'postmaster.pid')))
        tool('pg_ctl', ['-D', data, '-m', 'fast', '-w', 'stop']);
      rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
    }
  }
  try {
    writeFileSync(file, password + '\n', { mode: 0o600 });
    tool('initdb', [
      '-D',
      data,
      '-U',
      'postgres',
      '-E',
      'UTF8',
      '--no-locale',
      '--auth=scram-sha-256',
      '--pwfile=' + file,
    ]);
    rmSync(file);
    tool('pg_ctl', [
      '-D',
      data,
      '-l',
      join(dir, 'postgres.log'),
      '-o',
      '-h 127.0.0.1 -p ' + port,
      '-w',
      'start',
    ]);
    started = true;
    const conn = await db.connect();
    try {
      await conn.query(`CREATE ROLE anon;CREATE ROLE authenticated;CREATE ROLE service_role;
 CREATE SCHEMA auth; CREATE TABLE auth.users(id uuid PRIMARY KEY,raw_user_meta_data jsonb DEFAULT '{}');
 CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE SQL STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
 GRANT USAGE ON SCHEMA auth TO authenticated;`);
      const migrations = fileURLToPath(
        new URL('../../../../supabase/migrations/', import.meta.url),
      );
      for (const name of readdirSync(migrations)
        .sort()
        .filter(
          (n) => /_phase(04|05|06|11|12|13)_/.test(n) || n.includes('fix_workspace_role_of_grants'),
        )) {
        await conn.query(readFileSync(join(migrations, name), 'utf8'));
      }
    } finally {
      conn.release();
    }
    return {
      db,
      close,
      service: new PostgresSyncPushService(
        new PostgresPushProcessor(db),
        new PostgresPullRepository(db),
      ),
    };
  } catch (error) {
    await close();
    throw error;
  }
}
