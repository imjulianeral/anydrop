import { redirect } from "@tanstack/react-router";

import { getAccountSession, isAccessLost } from "#/lib/auth.ts";
import type { AccountSession } from "#/lib/auth.ts";
import { getOperator } from "#/lib/backoffice.ts";
import type { Operator } from "#/lib/backoffice.ts";

export interface Access {
  session: AccountSession;
  operator: Operator | null;
}

let current: Promise<Access> | null = null;

async function loadAccess(): Promise<Access> {
  const session = await getAccountSession();
  if (!session.user) {
    return { session, operator: null };
  }
  try {
    const { operator } = await getOperator();
    return { session, operator };
  } catch (error) {
    if (isAccessLost(error)) {
      return { session, operator: null };
    }
    throw error;
  }
}

export function getAccess(): Promise<Access> {
  if (current === null) {
    const request = loadAccess();
    current = request;
    request.catch(() => {
      if (current === request) {
        current = null;
      }
    });
  }
  return current;
}

export function forgetAccess() {
  current = null;
}

export async function asOperator<T>(request: Promise<T>): Promise<T> {
  try {
    return await request;
  } catch (error) {
    if (isAccessLost(error)) {
      forgetAccess();
      throw redirect({ to: "/sign-in" });
    }
    throw error;
  }
}
