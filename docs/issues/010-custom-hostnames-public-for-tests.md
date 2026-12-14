# Stop exporting `CustomHostnames.from_result/1` just for tests

**Labels:** tech-debt, backend, testing

## Where

`apps/backend/lib/phemera/cloudflare/custom_hostnames.ex`: `from_result/1` is public only so tests can call it.

## Problem

The module's public API includes a parser that callers shouldn't use. Its tests exercise the parser instead of the behaviour callers see.

## Suggested fix

Test through the public functions by answering the Cloudflare requests with a local fixture server (the pattern `CreemFixture` already uses), then make `from_result/1` private.

## Done when

`from_result/1` is `defp`.
