import { toSdkError, type SdkErrorCode } from '@synclab/sdk';
import type { Lab, View } from './lab';
export function workerLab(): Lab {
  const worker = new Worker(new URL('./lab.worker.ts', import.meta.url), { type: 'module' });
  let pending: ((v: View) => void) | undefined;
  let reject: ((e: Error) => void) | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let closed = false;
  function clear() {
    clearTimeout(timer);
    pending = undefined;
    reject = undefined;
  }
  function terminate(code: SdkErrorCode) {
    closed = true;
    worker.terminate();
    reject?.(toSdkError(null, code));
    clear();
  }
  worker.onmessage = ({ data }: MessageEvent<View>) => {
    pending?.(data);
    clear();
  };
  worker.onerror = worker.onmessageerror = () => terminate('STORAGE_UNAVAILABLE');
  return {
    run(command) {
      return new Promise((resolve, fail) => {
        if (closed || pending) {
          fail(toSdkError(null, closed ? 'STORAGE_UNAVAILABLE' : 'RESOURCE_LIMIT_EXCEEDED'));
          return;
        }
        pending = resolve;
        reject = fail;
        timer = setTimeout(() => terminate('REQUEST_TIMEOUT'), 30000);
        try {
          worker.postMessage(command);
        } catch {
          terminate('STORAGE_UNAVAILABLE');
        }
      });
    },
    async close() {
      terminate('OPERATION_CANCELLED');
    },
  };
}
