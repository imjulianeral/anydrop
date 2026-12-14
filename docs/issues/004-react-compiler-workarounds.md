# Revisit the React Compiler workaround helpers

**Labels:** tech-debt, frontend

## Where

- `apps/web/src/lib/attempt.ts` (`attempt`): wraps `try`/`catch`/`finally` in a function because React Compiler can't compile `finally`, `try` without `catch`, `throw` inside `try`, or conditionals inside `try`.
- `apps/web/src/lib/refs.ts` (`assignRef`): exists so React Compiler can optimize components that forward refs they received as props.

## Problem

Both helpers exist to get around current compiler limitations, not because the code needs them. They spread to every component that touches these patterns.

## Suggested fix

On each React Compiler upgrade, try plain `try/finally` in one component that uses `attempt`, and check the compiled output. Once the compiler supports the pattern, inline `attempt` and `assignRef` and delete them.

## Done when

`attempt.ts` and `refs.ts` are gone, or this issue links the upstream compiler issue that blocks it.
