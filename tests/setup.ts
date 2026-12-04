/**
 * Yield to the event loop after every test. Geometry tests are long synchronous WASM work; without a
 * macrotask break between them the worker cannot answer the runner's RPC heartbeat and Vitest reports
 * "Timeout calling onTaskUpdate" (an infrastructure error, not a failed assertion).
 */
import { afterEach } from 'vitest';
afterEach(() => new Promise<void>((r) => setTimeout(r, 0)));
