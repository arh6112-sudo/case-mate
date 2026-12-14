import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';

export default defineConfig({
  resolve: { alias: { '@': fileURLToPath(new URL('.', import.meta.url)) } },
  test: { environment: 'node', include: ['tests/**/*.test.ts'], testTimeout: 60000, hookTimeout: 60000, setupFiles: ['tests/setup.ts'],
    // existing suites test the complete engine; release tests set the release state they need themselves
    env: { NEXT_PUBLIC_RELEASE_STAGE: 'internal' } },
});
