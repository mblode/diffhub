---
"diffhub": patch
---

Fix three bugs found by new property and random-repository tests:

- A new untracked file's line count skipped added lines that start with `++` (for example `++i;`).
- A file with no content lines (an empty file, a mode-only change or a binary file) inside a folder whose path contains ` b/` was shown under a wrong name, so it no longer matched the file list.
- A multi-line comment could break the copied review prompt: a line such as `- **x.ts:3**: ...` read as another comment, and a blank line ended the list. Continuation lines are now indented under their comment.

Comments with a negative or fractional line number are now rejected.
