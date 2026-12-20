// Process environment without @types/node (the tests are type-checked with the browser lib set only).
export const env: Readonly<Record<string, string | undefined>> =
  (globalThis as unknown as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {};
