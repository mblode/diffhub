// Outdated comments follow GitHub's model: a comment stores the text of the
// line it was anchored to, and is marked outdated once that line changes or
// disappears. There is no re-anchoring.

import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { addComment, listComments, readComments } from "./comments";
import { clearGitMemoryCache } from "./git";

const tempPaths: string[] = [];

const git = (repoPath: string, args: string[]): string =>
  execFileSync("git", args, {
    cwd: repoPath,
    encoding: "utf-8",
    env: { ...process.env, GIT_TERMINAL_PROMPT: "0" },
    stdio: ["ignore", "pipe", "pipe"],
  });

const createRepo = (): string => {
  const repoPath = mkdtempSync(join(tmpdir(), "diffhub-comments-outdated-"));
  tempPaths.push(repoPath);
  git(repoPath, ["init", "-b", "main"]);
  git(repoPath, ["config", "user.email", "test@example.com"]);
  git(repoPath, ["config", "user.name", "Diffhub Test"]);
  git(repoPath, ["config", "commit.gpgsign", "false"]);
  writeFileSync(join(repoPath, "a.ts"), "one\n  two\nthree\n", "utf-8");
  git(repoPath, ["add", "a.ts"]);
  git(repoPath, ["commit", "-m", "initial"]);
  // "all" and "committed" compare against the merge base with main.
  git(repoPath, ["checkout", "-b", "feature"]);
  return repoPath;
};

const repo = (): string => process.env.DIFFHUB_REPO as string;

const write = (content: string): void => {
  writeFileSync(join(repo(), "a.ts"), content, "utf-8");
};

const commitAll = (message: string): void => {
  git(repo(), ["commit", "-am", message]);
  // Commits move HEAD; drop git.ts's short-lived caches as a refresh would.
  clearGitMemoryCache();
};

const outdatedById = async (): Promise<Record<string, boolean | undefined>> => {
  const comments = await listComments();
  return Object.fromEntries(comments.map((comment) => [comment.body, comment.outdated]));
};

describe("outdated comments", () => {
  beforeEach(() => {
    process.env.DIFFHUB_REPO = createRepo();
    clearGitMemoryCache();
  });

  afterEach(() => {
    delete process.env.DIFFHUB_REPO;
    for (const tempPath of tempPaths.splice(0)) {
      rmSync(tempPath, { force: true, recursive: true });
    }
  });

  it("stores the text of the anchored line when a comment is created", async () => {
    writeFileSync(join(repo(), "a.ts"), "one\n  two changed\nthree\n", "utf-8");

    const right = await addComment({
      body: "new side",
      file: "a.ts",
      lineNumber: 2,
      side: "right",
      tag: "",
    });
    const left = await addComment({
      body: "old side",
      file: "a.ts",
      lineNumber: 2,
      side: "left",
      tag: "",
    });

    // The new side is the working tree; the old side is HEAD.
    expect(right.lineText).toBe("  two changed");
    expect(left.lineText).toBe("  two");
    expect(readComments().map((comment) => comment.lineText)).toStrictEqual([
      "  two changed",
      "  two",
    ]);
  });

  it("keeps a comment current while its line is unchanged", async () => {
    await addComment({ body: "same", file: "a.ts", lineNumber: 2, side: "right", tag: "" });
    // An edit elsewhere in the file does not touch line 2.
    writeFileSync(join(repo(), "a.ts"), "one\n  two\nthree!\nfour\n", "utf-8");

    await expect(outdatedById()).resolves.toStrictEqual({ same: false });
  });

  it("marks a comment outdated when its line changes", async () => {
    await addComment({ body: "edited", file: "a.ts", lineNumber: 2, side: "right", tag: "" });
    writeFileSync(join(repo(), "a.ts"), "one\n  TWO\nthree\n", "utf-8");

    const [comment] = await listComments();
    // Outdated, and the original line text is kept for display.
    expect(comment).toMatchObject({ lineText: "  two", outdated: true });
  });

  it("marks a comment outdated when its line no longer exists", async () => {
    await addComment({ body: "gone", file: "a.ts", lineNumber: 3, side: "right", tag: "" });
    await addComment({ body: "deleted", file: "a.ts", lineNumber: 1, side: "right", tag: "" });
    writeFileSync(join(repo(), "a.ts"), "one\n", "utf-8");
    await expect(outdatedById()).resolves.toStrictEqual({ deleted: false, gone: true });

    unlinkSync(join(repo(), "a.ts"));
    await expect(outdatedById()).resolves.toStrictEqual({ deleted: true, gone: true });
  });

  it("marks an old-side comment outdated when HEAD moves", async () => {
    await addComment({ body: "base", file: "a.ts", lineNumber: 1, side: "left", tag: "" });
    writeFileSync(join(repo(), "a.ts"), "ONE\n  two\nthree\n", "utf-8");
    await expect(outdatedById()).resolves.toStrictEqual({ base: false });

    git(repo(), ["commit", "-am", "change line 1"]);
    await expect(outdatedById()).resolves.toStrictEqual({ base: true });
  });

  it("never marks comments without stored line text as outdated", async () => {
    // A comment saved before line text was stored, on a line that has since gone.
    writeFileSync(
      join(repo(), ".git", "diffhub-comments.json"),
      JSON.stringify([
        {
          body: "legacy",
          createdAt: "2026-01-01T00:00:00.000Z",
          file: "a.ts",
          id: "legacy-1",
          lineNumber: 99,
          side: "right",
          tag: "",
        },
      ]),
    );
    // A file-level comment (line 0) has no line to store.
    const fileLevel = await addComment({
      body: "file",
      file: "a.ts",
      lineNumber: 0,
      side: "right",
      tag: "",
    });
    expect(fileLevel.lineText).toBeUndefined();
    unlinkSync(join(repo(), "a.ts"));

    await expect(outdatedById()).resolves.toStrictEqual({ file: false, legacy: false });
  });

  // Each scope shows each side from a different place (see resolveDiff in
  // git.ts). A comment stores the line from the side it was made on, and is
  // checked against the same scope's current refs.
  describe("per diff scope", () => {
    it("all: an old-side comment reads the merge base, and an unrelated commit keeps it current", async () => {
      write("ONE\n  two\nthree\n");
      commitAll("change line 1 on the branch");

      const comment = await addComment(
        { body: "base", file: "a.ts", lineNumber: 1, side: "left", tag: "" },
        { scope: "all" },
      );
      // The old side of "all" is the merge base with main, not HEAD.
      expect(comment.lineText).toBe("one");

      write("ONE\n  two\nthree!\n");
      commitAll("change line 3 on the branch");
      await expect(outdatedById()).resolves.toStrictEqual({ base: false });
    });

    it("all: an old-side comment goes outdated when the merge base's line changes", async () => {
      await addComment(
        { body: "base", file: "a.ts", lineNumber: 1, side: "left", tag: "" },
        { scope: "all" },
      );
      git(repo(), ["checkout", "main"]);
      write("one (main)\n  two\nthree\n");
      commitAll("change line 1 on main");
      git(repo(), ["checkout", "feature"]);
      git(repo(), ["merge", "--no-edit", "main"]);
      clearGitMemoryCache();

      await expect(outdatedById()).resolves.toStrictEqual({ base: true });
    });

    it("committed: a new-side comment reads HEAD, not the working tree", async () => {
      write("one\n  TWO\nthree\n");
      commitAll("change line 2");
      write("one\n  uncommitted\nthree\n");

      const comment = await addComment(
        { body: "head", file: "a.ts", lineNumber: 2, side: "right", tag: "" },
        { scope: "committed" },
      );
      expect(comment.lineText).toBe("  TWO");
      // Uncommitted edits are not part of the "committed" view.
      await expect(outdatedById()).resolves.toStrictEqual({ head: false });

      commitAll("commit the edit");
      await expect(outdatedById()).resolves.toStrictEqual({ head: true });
    });

    it("staged: a new-side comment reads the index, and an old-side comment reads HEAD", async () => {
      write("one\n  staged\nthree\n");
      git(repo(), ["add", "a.ts"]);
      write("one\n  unstaged\nthree\n");

      const right = await addComment(
        { body: "index", file: "a.ts", lineNumber: 2, side: "right", tag: "" },
        { scope: "staged" },
      );
      const left = await addComment(
        { body: "head", file: "a.ts", lineNumber: 2, side: "left", tag: "" },
        { scope: "staged" },
      );
      expect(right.lineText).toBe("  staged");
      expect(left.lineText).toBe("  two");
      await expect(outdatedById()).resolves.toStrictEqual({ head: false, index: false });

      // Staging the working-tree edit changes the index side only.
      git(repo(), ["add", "a.ts"]);
      await expect(outdatedById()).resolves.toStrictEqual({ head: false, index: true });
    });

    it("unstaged: an old-side comment reads the index", async () => {
      write("one\n  staged\nthree\n");
      git(repo(), ["add", "a.ts"]);
      write("one\n  unstaged\nthree\n");

      const comment = await addComment(
        { body: "index", file: "a.ts", lineNumber: 2, side: "left", tag: "" },
        { scope: "unstaged" },
      );
      expect(comment.lineText).toBe("  staged");
      await expect(outdatedById()).resolves.toStrictEqual({ index: false });
    });
  });
});
