import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { isCommentSide } from "./comment-sides";
import type { Comment, CommentTag } from "./comment-types";
import { getFileAtRef, resolveHeadCommit } from "./git";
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
    (comment.lineText === undefined || typeof comment.lineText === "string")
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
// stores the text of its line, and once the line at that number differs or is
// gone the comment is outdated. The new side (right) is the working tree and
// the old side (left) is HEAD, so committing can outdate an old-side comment.
type AnchorSource = (file: string, side: Comment["side"]) => Promise<string>;

const createAnchorSource = async (): Promise<AnchorSource> => {
  const head = await resolveHeadCommit();
  return (file, side) => {
    if (side === "right") {
      return getFileAtRef(file, "WORKING_TREE");
    }
    return head ? getFileAtRef(file, head) : Promise.resolve("");
  };
};

// getFileAtRef returns "" for a missing file, so an empty file has no lines.
const getLineText = (content: string, lineNumber: number): string | undefined => {
  if (!content || lineNumber < 1) {
    return undefined;
  }
  const lines = content.split("\n");
  if (content.endsWith("\n")) {
    lines.pop();
  }
  const line = lines[lineNumber - 1];
  return line?.endsWith("\r") ? line.slice(0, -1) : line;
};

const readAnchorLine = async (
  source: AnchorSource,
  comment: Pick<Comment, "file" | "lineNumber" | "side">,
): Promise<string | undefined> => {
  // Line 0 is a file-level comment, with no line to anchor to.
  if (comment.lineNumber < 1) {
    return undefined;
  }
  return getLineText(await source(comment.file, comment.side), comment.lineNumber);
};

/** Read comments and mark each one whose anchored line has changed as outdated. */
export const listComments = async (): Promise<Comment[]> => {
  const comments = readComments();
  if (comments.every((comment) => comment.lineText === undefined)) {
    return comments.map((comment) => ({ ...comment, outdated: false }));
  }
  const source = await createAnchorSource();
  return Promise.all(
    comments.map(async (comment) => {
      // Comments with no stored line text are never outdated.
      if (comment.lineText === undefined) {
        return { ...comment, outdated: false };
      }
      const current = await readAnchorLine(source, comment);
      return { ...comment, outdated: current !== comment.lineText };
    }),
  );
};

export const addComment = async (
  data: Omit<Comment, "id" | "createdAt" | "lineText" | "outdated">,
): Promise<Comment> => {
  const lineText = await readAnchorLine(await createAnchorSource(), data);
  return mutateComments((comments) => {
    const comment: Comment = {
      ...data,
      createdAt: new Date().toISOString(),
      id: crypto.randomUUID(),
      ...(lineText === undefined ? {} : { lineText }),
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
