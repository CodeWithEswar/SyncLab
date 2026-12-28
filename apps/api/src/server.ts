import process from 'node:process';
import { buildApp } from './app.js';
import { loadApiConfig } from './env.js';

/**
 * Starts the SyncLab API server with graceful shutdown handling.
 */
async function startServer(): Promise<void> {
  const config = loadApiConfig();
  let shuttingDown = false;

  const app = await buildApp(config, {
    isShuttingDown: () => shuttingDown,
  });

  const shutdown = async (signal: NodeJS.Signals): Promise<void> => {
    if (shuttingDown) return;
    shuttingDown = true;
    app.log.info({ signal }, 'Graceful shutdown initiated');

    try {
      await app.close();
      app.log.info('Server closed cleanly');
      process.exit(0);
    } catch (error) {
      app.log.error({ err: error }, 'Error during graceful shutdown');
      process.exit(1);
    }
  };

  process.once('SIGINT', () => void shutdown('SIGINT'));
  process.once('SIGTERM', () => void shutdown('SIGTERM'));

  try {
    await app.listen({ host: config.HOST, port: config.PORT });
    app.log.info(
      { host: config.HOST, port: config.PORT, env: config.NODE_ENV },
      'SyncLab API listening',
    );
  } catch (error) {
    app.log.error({ err: error }, 'Failed to start SyncLab API');
    process.exit(1);
  }
}

void startServer();
