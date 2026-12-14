export const ignoreFailure = (): null => null;

export function bestEffort<T>(task: () => T): T | null {
  try {
    return task();
  } catch {
    return null;
  }
}

export async function bestEffortAsync<T>(
  task: () => Promise<T> | T
): Promise<T | null> {
  try {
    return await task();
  } catch {
    return null;
  }
}
