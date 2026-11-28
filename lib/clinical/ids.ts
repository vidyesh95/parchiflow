/**
 * Counter-based id generation. No Date.now()/Math.random(): ids are stable and
 * reproducible within a run, which keeps the engine deterministic for tests.
 */
export type IdGenerator = (prefix: string) => string;

export function createIdGenerator(): IdGenerator {
  let counter = 0;
  return (prefix: string) => {
    counter += 1;
    return `${prefix}_${counter}`;
  };
}

const shared = createIdGenerator();

/** Shared process-wide generator. Prefer `createIdGenerator()` in tests. */
export function makeId(prefix: string): string {
  return shared(prefix);
}
