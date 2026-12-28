#!/usr/bin/env node
import { EXIT_CODES } from '../contracts.js';
import { runCli } from '../cli.js';

let interrupted = false;
const onSigInt = () => {
  interrupted = true;
  process.stderr.write('Interrupted (SIGINT). Committed local operations remain preserved.\n');
  process.exitCode = EXIT_CODES.interrupted;
};
process.once('SIGINT', onSigInt);

try {
  const result = await runCli(process.argv.slice(2));
  if (!interrupted) {
    process.exitCode = result.exitCode;
  }
} catch (err) {
  process.stderr.write(`${err instanceof Error ? err.message : 'Unexpected CLI error.'}\n`);
  process.exitCode = EXIT_CODES.unexpectedFailure;
} finally {
  process.removeListener('SIGINT', onSigInt);
}
