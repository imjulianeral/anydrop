# Issue drafts

Issues found during the comment sweep ([ADR 0001](../adr/0001-no-code-comments.md)). Each one comes from an "excuse" comment: a comment that let a workaround stand without a fix. They're drafts so they can be filed in the tracker; once one is filed, replace its file with a link to the issue.

| # | Title |
| --- | --- |
| [001](001-share-backend-constants-with-clients.md) | Share backend constants with the clients instead of copying them |
| [002](002-remove-anyshare-rename-migrations.md) | Decide when to drop the AnyShare → Phemera migration code |
| [003](003-alchemy-env-encoding-workarounds.md) | Remove the Alchemy env-var workarounds for the backend container |
| [004](004-react-compiler-workarounds.md) | Revisit the React Compiler workaround helpers |
| [005](005-short-link-never-settling-promise.md) | Replace the never-settling promise in the short link route |
| [006](006-workerd-percent-encoded-split-routes.md) | Restore code splitting for /s/$code once workerd serves encoded `$` paths |
| [007](007-qr-download-revoke-timeout.md) | Don't revoke QR download URLs on a fixed 1 s timer |
| [008](008-tanstack-head-ld-json-cast.md) | Remove the cast in `routeHead` for JSON-LD meta tags |
| [009](009-island-activity-effect-without-deps.md) | Give `useIslandActivity` a real dependency list |
| [010](010-custom-hostnames-public-for-tests.md) | Stop exporting `CustomHostnames.from_result/1` just for tests |
| [011](011-fill-legal-placeholders.md) | Appoint GDPR/UK GDPR Art. 27 representatives and fill the legal placeholders |

To file them all once `gh` is authenticated:

```sh
for f in docs/issues/0*.md; do
  gh issue create --title "$(head -1 "$f" | sed 's/^# //')" --body-file "$f"
done
```
