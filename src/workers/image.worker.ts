/// <reference lib="webworker" />
import { createOffscreenEnv } from '../image-engine/env';
import { handleRequest } from './handlers';
import type { WorkerEnvelope, WorkerReply } from './protocol';

const env = createOffscreenEnv();
const scope = self as unknown as DedicatedWorkerGlobalScope;

scope.onmessage = async (event: MessageEvent<WorkerEnvelope>) => {
  const { taskId, request } = event.data;
  try {
    const { result, transfer } = await handleRequest(env, request);
    const reply: WorkerReply = { taskId, ok: true, result };
    scope.postMessage(reply, transfer);
  } catch (err) {
    const e = err as Error;
    const reply: WorkerReply = {
      taskId,
      ok: false,
      error: e?.message || 'Processing failed',
      aborted: e?.name === 'AbortError',
    };
    scope.postMessage(reply);
  }
};
