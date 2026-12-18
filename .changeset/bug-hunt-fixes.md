---
"diffhub": patch
---

Fix three bugs found by new property and random-repository tests:

- A new untracked file's line count skipped added lines that start with `++` (for example `++i;`).
- A file with no content lines (an empty file, a mode-only change or a binary file) inside a folder whose path contains ` b/` was shown under a wrong name, so it no longer matched the file list.
- A multi-line comment could break the copied review prompt: a line such as `- **x.ts:3**: ...` read as another comment, and a blank line ended the list. Continuation lines are now indented under their comment.

Comments with a negative or fractional line number are now rejected.

Discarding a file now treats its name literally. Before, git read a name such as `[a].txt` as a glob, so discarding it could revert `a.txt` instead.

The local server now refuses write requests (POST, DELETE and others) whose `Origin` is another site, so a web page open in the same browser can no longer discard changes or edit comments.

The local server also refuses any request whose Host is not localhost, 127.0.0.1 or [::1], which blocks DNS rebinding: a site whose name re-resolves to 127.0.0.1 can no longer read the diff or change anything.
