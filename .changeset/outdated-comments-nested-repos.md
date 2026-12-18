---
"diffhub": minor
---

Mark comments outdated when their code changes, and name skipped nested repositories.

- A new comment stores the text of the line it is anchored to, read from the side the diff showed: for its scope, the merge base, `HEAD`, the index or the working tree. It also stores that view (the scope, and the base branch for "all" and "committed"). When comments are read, the view's sides are resolved again, and a comment whose line now differs or no longer exists is marked `outdated`. The viewer shows an "Outdated" badge and the original line. Comments are not re-anchored, and comments saved before this change are never marked outdated. `POST /api/comments` takes an optional `scope`, which defaults to `touched` as `/api/diff` does.
- A nested repository (a folder with its own `.git`) is still left out of the diff, but `/api/files` now returns it in `skippedNestedRepos` and the viewer shows a notice naming it.
