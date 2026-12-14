import { setTimeout as delay } from "node:timers/promises";

const POLL_INTERVAL_MS = 250;

export const pollUntil = async <T>(
  read: () => Promise<T | undefined>,
  { timeout, message }: { timeout: number; message: string }
): Promise<T> => {
  const deadline = Date.now() + timeout;
  const attempt = async (): Promise<T> => {
    const value = await read();
    if (value !== undefined) {
      return value;
    }
    if (Date.now() >= deadline) {
      throw new Error(message);
    }
    await delay(POLL_INTERVAL_MS);
    return await attempt();
  };
  return await attempt();
};
