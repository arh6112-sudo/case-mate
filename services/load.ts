/**
 * Loading parts of the program on demand. One dropped request must not take the page down: a failed import is tried again
 * (webpack forgets a failed chunk, so a new import really asks again). What still fails ends in app/error.tsx.
 */
export async function load<T>(get: () => Promise<T>, waits = [400, 1500, 4000]): Promise<T> {
  for (const ms of waits) {
    try { return await get(); } catch (e) { if (!isLoadError(e)) throw e; }
    await new Promise((r) => setTimeout(r, ms));
  }
  return get();
}

/** A script or style sheet did not arrive: connection lost, or the website was updated while the page was open. */
export const isLoadError = (e: unknown) => {
  const { name = '', message = '' } = (e ?? {}) as Partial<Error>;
  return name === 'ChunkLoadError' || /loading (css )?chunk|dynamically imported module|importing a module script/i.test(message);
};
