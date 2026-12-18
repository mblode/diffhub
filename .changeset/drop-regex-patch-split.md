---
"diffhub": patch
---

Remove the unused per-file patch split. It found files with a regex over `diff --git` headers, which dropped files whose names git quotes (non-ASCII names, names with quotes) and mis-keyed paths containing ` b/`. Nothing read the result, so the diff snapshot no longer stores it. A new test checks that the file list and the streamed diff name the same files for those cases.
