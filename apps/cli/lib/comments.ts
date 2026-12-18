import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { isCommentSide } from "./comment-sides";
import type { Comment, CommentAnchor, CommentTag } from "./comment-types";
import { DEFAULT_DIFF_SCOPE, parseDiffScope, readFileAtSide, resolveScopeSides } from "./git";
import type { DiffScope, DiffSideRef } from "./git";
import { getGitDirectory } from "./git-paths";
import { getConfiguredRepoPath } from "./repo-path";

export type { Comment, CommentTag } from "./comment-types";

const COMMENTS_FILENAME = "diffhub-comments.json";
let mutationQueue = Promise.resolve(null);

const getCommentsPath = (): string =>
  join(getGitDirectory(getConfiguredRepoPath()), COMMENTS_FILENAME);

const isCommentTag = (value: unknown): value is CommentTag =>
  value === "" ||
  value === "[must-fix]" ||
  value === "[suggestion]" ||
  value === "[nit]" ||
  value === "[question]";

const isCommentAnchor = (value: unknown): value is CommentAnchor => {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const anchor = value as Record<string, unknown>;
  return (
    typeof anchor.scope === "string" &&
    parseDiffScope(anchor.scope) !== null &&
    (anchor.base === undefined || typeof anchor.base === "string")
  );
};

const isComment = (value: unknown): value is Comment => {
  if (typeof value !== "object" || value === null) {
    return false;
  }

  const comment = value as Record<string, unknown>;
  return (
    typeof comment.body === "string" &&
    typeof comment.createdAt === "string" &&
    typeof comment.file === "string" &&
    typeof comment.id === "string" &&
    typeof comment.lineNumber === "number" &&
    isCommentSide(comment.side) &&
    isCommentTag(comment.tag) &&
    (comment.lineText === undefined || typeof comment.lineText === "string") &&
    (comment.anchor === undefined || isCommentAnchor(comment.anchor))
  );
};

export const readComments = (): Comment[] => {
  const path = getCommentsPath();
  if (!existsSync(path)) {
    return [];
  }

  const parsed = JSON.parse(readFileSync(path, "utf-8")) as unknown;
  if (!Array.isArray(parsed) || parsed.some((comment) => !isComment(comment))) {
    throw new Error("Comment store is corrupted");
  }

  return parsed;
};

const saveComments = (comments: Comment[]): void => {
  const path = getCommentsPath();
  const tempPath = `${path}.tmp`;
  // `outdated` is worked out on read, never stored.
  const stored = comments.map(({ outdated: _outdated, ...comment }) => comment);
  writeFileSync(tempPath, JSON.stringify(stored, null, 2));
  renameSync(tempPath, path);
};

const mutateComments = <T>(updater: (comments: Comment[]) => T): Promise<T> => {
  const runUpdate = (): T => {
    const comments = readComments();
    const result = updater(comments);
    saveComments(comments);
    return result;
  };

  // oxlint-disable-next-line promise/prefer-await-to-then
  const nextMutation = mutationQueue.then(runUpdate, runUpdate);
  // oxlint-disable-next-line promise/prefer-await-to-then
  mutationQueue = nextMutation.then(
    () => null,
    () => null,
  );
  return nextMutation;
};

// Comments follow GitHub's "outdated" model rather than re-anchoring: each
// stores the text of its line as the diff showed it, and once the line at that
// number differs or is gone the comment is outdated. Which commit, index or
// working tree a side shows depends on the diff scope (see resolveDiff in
// git.ts), so a comment also stores the view it was made in, and the check
// re-resolves that view now: the merge base moving or the working tree
// changing still outdates it.

/** Reads files from the sides of diff views, each (view, ref, file) at most once. */
interface AnchorReader {
  readLine: (
    anchor: CommentAnchor,
    comment: Pick<Comment, "file" | "lineNumber" | "side">,
  ) => Promise<string | undefined>;
  resolveAnchor: (scope: DiffScope) => Promise<CommentAnchor>;
}

// readFileAtSide returns "" for a missing file, so an empty file has no lines.
const getLineText = (content: string, lineNumber: number): string | undefined => {
  if (!content) {
    return undefined;
  }
  const lines = content.split("\n");
  if (content.endsWith("\n")) {
    lines.pop();
  }
  const line = lines[lineNumber - 1];
  return line?.endsWith("\r") ? line.slice(0, -1) : line;
};

const anchorKey = (anchor: CommentAnchor): string => `${anchor.scope}\0${anchor.base ?? ""}`;

const createAnchorReader = (): AnchorReader => {
  const sidesByView = new Map<string, ReturnType<typeof resolveScopeSides>>();
  const filesByRef = new Map<string, Promise<string>>();

  const getSides = (anchor: CommentAnchor) => {
    const key = anchorKey(anchor);
    let sides = sidesByView.get(key);
    if (!sides) {
      sides = resolveScopeSides(anchor.scope, anchor.base);
      sidesByView.set(key, sides);
    }
    return sides;
  };

  const readFile = (file: string, ref: DiffSideRef): Promise<string> => {
    const key = `${ref ?? ""}\0${file}`;
    let content = filesByRef.get(key);
    if (!content) {
      content = readFileAtSide(file, ref);
      filesByRef.set(key, content);
    }
    return content;
  };

  return {
    async readLine(anchor, comment) {
      // Line 0 is a file-level comment, with no line to anchor to.
      if (comment.lineNumber < 1) {
        return;
      }
      const sides = await getSides(anchor);
      const ref = comment.side === "left" ? sides.left : sides.right;
      return getLineText(await readFile(comment.file, ref), comment.lineNumber);
    },
    async resolveAnchor(scope) {
      const anchor: CommentAnchor = { scope };
      const sides = await getSides(anchor);
      // Pin the base branch the view resolved, so later checks use the same one.
      return sides.baseBranch === undefined ? anchor : { base: sides.baseBranch, scope };
    },
  };
};

/** Read comments and mark each one whose anchored line has changed as outdated. */
export const listComments = (): Promise<Comment[]> => {
  const comments = readComments();
  const reader = createAnchorReader();
  return Promise.all(
    comments.map(async (comment) => {
      // Comments without a stored line and view are never outdated.
      if (comment.lineText === undefined || comment.anchor === undefined) {
        return { ...comment, outdated: false };
      }
      try {
        const current = await reader.readLine(comment.anchor, comment);
        return { ...comment, outdated: current !== comment.lineText };
      } catch {
        // The view cannot be resolved now (say its base branch is gone), so
        // there is nothing to compare against.
        return { ...comment, outdated: false };
      }
    }),
  );
};

interface CommentView {
  /** The diff scope the comment was made in; /api/diff's default when omitted. */
  scope?: DiffScope;
}

export const addComment = async (
  data: Omit<Comment, "id" | "createdAt" | "lineText" | "anchor" | "outdated">,
  view: CommentView = {},
): Promise<Comment> => {
  let anchored: Pick<Comment, "anchor" | "lineText"> = {};
  if (data.lineNumber >= 1) {
    try {
      const reader = createAnchorReader();
      const anchor = await reader.resolveAnchor(view.scope ?? DEFAULT_DIFF_SCOPE);
      const lineText = await reader.readLine(anchor, data);
      if (lineText !== undefined) {
        anchored = { anchor, lineText };
      }
    } catch {
      // Not a git repository, or no base branch: store the comment without a
      // line, which is never outdated.
    }
  }
  return mutateComments((comments) => {
    const comment: Comment = {
      ...data,
      createdAt: new Date().toISOString(),
      id: crypto.randomUUID(),
      ...anchored,
    };
    comments.push(comment);
    return comment;
  });
};

export const deleteComment = (id: string): Promise<void> =>
  mutateComments((comments) => {
    const index = comments.findIndex((comment) => comment.id === id);
    if (index !== -1) {
      comments.splice(index, 1);
    }
  });

export const clearComments = (): Promise<void> =>
  mutateComments((comments) => {
    comments.splice(0);
  });
