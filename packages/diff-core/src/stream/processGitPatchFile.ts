import { processFile } from "@pierre/diffs";

const GIT_HEADER_PREFIX = "diff --git ";
const RENAME_OR_COPY_PATTERN = /^(?:rename|copy) (?:from|to) /m;

type ProcessFileOptions = Parameters<typeof processFile>[1];

/**
 * The path in an unquoted `diff --git a/<path> b/<path>` header when both
 * sides name the same file, which is every header without a rename or copy.
 * git itself resolves the header this way, because a path containing " b/"
 * makes the split otherwise ambiguous.
 */
export const getUnquotedGitHeaderPath = (fileText: string): string | undefined => {
  const lineEnd = fileText.indexOf("\n");
  const header = lineEnd === -1 ? fileText : fileText.slice(0, lineEnd);
  if (!header.startsWith(`${GIT_HEADER_PREFIX}a/`) || RENAME_OR_COPY_PATTERN.test(fileText)) {
    return undefined;
  }

  const sides = header.slice(GIT_HEADER_PREFIX.length);
  // "a/<path> b/<path>" is 2 * path.length + 5 characters long.
  if ((sides.length - 5) % 2 !== 0) {
    return undefined;
  }
  const path = sides.slice(2, 2 + (sides.length - 5) / 2);
  return sides === `a/${path} b/${path}` ? path : undefined;
};

/**
 * `processFile` for one file of a git patch. A patch with no `---`/`+++` lines
 * (an empty file, a mode-only change, a binary file) is named from its
 * `diff --git` header alone, and `processFile` splits a path containing " b/"
 * at the wrong place; this corrects the name the way git does.
 */
export const processGitPatchFile = (fileText: string, options?: ProcessFileOptions) => {
  const fileDiff = processFile(fileText, { ...options, isGitDiff: true });
  if (fileDiff === undefined) {
    return;
  }
  const headerPath = getUnquotedGitHeaderPath(fileText);
  if (headerPath !== undefined && fileDiff.name !== headerPath) {
    fileDiff.name = headerPath;
  }
  return fileDiff;
};
