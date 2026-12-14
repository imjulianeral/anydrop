interface AttemptHandlers<R> {
  readonly onError?: (error: unknown) => R;
  readonly onSettled?: () => void;
}

export async function attempt<T, R = never>(
  task: () => Promise<T>,
  { onError, onSettled }: AttemptHandlers<R> = {}
): Promise<T | R> {
  try {
    return await task();
  } catch (error) {
    if (!onError) {
      throw error;
    }
    return onError(error);
  } finally {
    onSettled?.();
  }
}
