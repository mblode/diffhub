// The file list (`git diff --numstat -z`, via getDiffStats) and the diff body
// (the raw patch the viewer parses with streamGitPatchFiles + processGitPatchFile)
// must name the same files. git quotes and escapes unusual names in patch
// headers but not in -z numstat output, so this covers the names a regex over
// "diff --git a/... b/..." gets wrong.

import { execFileSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { processGitPatchFile, streamGitPatchFiles } from "@diffhub/diff-core";
import { afterEach, describe, expect, it, vi } from "vitest";

const originalRepo = process.env.DIFFHUB_REPO;
let repoPath = "";

const git = (args: string[]): string =>
  execFileSync("git", args, {
    cwd: repoPath,
    encoding: "utf-8",
    env: { ...process.env, GIT_TERMINAL_PROMPT: "0" },
    stdio: ["ignore", "pipe", "pipe"],
  });

const write = (file: string, content: string | Buffer): void => {
  writeFileSync(join(repoPath, file), content);
};

const createRepo = (): void => {
  repoPath = mkdtempSync(join(tmpdir(), "diffhub-names-"));
  git(["init"]);
  git(["branch", "-M", "main"]);
  git(["config", "user.email", "test@example.com"]);
  git(["config", "user.name", "Diffhub Test"]);
  git(["config", "core.autocrlf", "false"]);

  mkdirSync(join(repoPath, "dir b"));
  write("plain.txt", "one\n");
  write("café.txt", "one\n");
  write("日本.md", "one\n");
  write('quo"te.txt', "one\n");
  write("dir b/inner.txt", "one\n");
  write("dir b/mode.sh", "echo\n");
  write("crlf.txt", "one\r\ntwo\r\n");
  write("no-newline.txt", "one");
  write("bin.dat", Buffer.from([0, 1, 2, 3]));
  write("old-name.txt", "a\nb\nc\nd\ne\nf\n");
  git(["add", "-A"]);
  git(["commit", "-m", "initial"]);

  write("plain.txt", "one\ntwo\n");
  write("café.txt", "one\ntwo\n");
  write("日本.md", "one\ntwo\n");
  write('quo"te.txt', "one\ntwo\n");
  write("dir b/inner.txt", "one\ntwo\n");
  write("crlf.txt", "one\r\nthree\r\n");
  write("no-newline.txt", "two");
  write("bin.dat", Buffer.from([0, 1, 2, 4]));
  git(["mv", "old-name.txt", "new-name.txt"]);
  chmodSync(join(repoPath, "dir b/mode.sh"), 0o755);
  write("new-name.txt", "a\nb\nc\nd\ne\nf\ng\n");
  write("untracked é.txt", "fresh\n");
  // Header-only patches: named from "diff --git" alone, which " b/" makes
  // ambiguous.
  write("dir b/empty.txt", "");
  write("dir b/mode.sh", "echo\n");
};

const loadGitModule = async () => {
  vi.resetModules();
  delete (globalThis as typeof globalThis & { __diffhubGitRuntimeState?: unknown })
    .__diffhubGitRuntimeState;
  return await import("./git");
};

describe("diff file names", () => {
  afterEach(() => {
    process.env.DIFFHUB_REPO = originalRepo;
    rmSync(repoPath, { force: true, recursive: true });
  });

  it("match between the file list and the streamed patch", async () => {
    createRepo();
    process.env.DIFFHUB_REPO = repoPath;
    const { getDiffStats, streamDiffPatch } = await loadGitModule();

    const stats = await getDiffStats(undefined, "touched");
    const streamed: string[] = [];
    await streamGitPatchFiles(await streamDiffPatch({ scope: "touched" }), (fileText) => {
      streamed.push(processGitPatchFile(fileText)?.name ?? "");
      return Promise.resolve();
    });

    const expected = [
      "bin.dat",
      "café.txt",
      "crlf.txt",
      "dir b/empty.txt",
      "dir b/inner.txt",
      "dir b/mode.sh",
      "new-name.txt",
      "no-newline.txt",
      "plain.txt",
      'quo"te.txt',
      "untracked é.txt",
      "日本.md",
    ];
    expect(stats.files.map((file) => file.file).toSorted()).toStrictEqual(expected);
    expect(streamed.toSorted()).toStrictEqual(expected);
  });
});
