---
"diffhub": minor
---

Mark comments outdated when their code changes, and name skipped nested repositories.

- A new comment stores the text of the line it is anchored to. When comments are read, a comment whose line now differs or no longer exists is marked `outdated`. The new side is checked against the working tree and the old side against `HEAD`. The viewer shows an "Outdated" badge and the original line. Comments are not re-anchored, and comments saved before this change are never marked outdated.
- A nested repository (a folder with its own `.git`) is still left out of the diff, but `/api/files` now returns it in `skippedNestedRepos` and the viewer shows a notice naming it.
