import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, describe, expect, it, vi } from "vitest";

const originalRepo = process.env.DIFFHUB_REPO;
let repoPath = "";

const git = (args: string[]): string =>
  execFileSync("git", args, {
    cwd: repoPath,
    encoding: "utf-8",
    stdio: ["ignore", "pipe", "pipe"],
  });

const read = (file: string): string => readFileSync(join(repoPath, file), "utf-8");

const loadGitModule = async () => {
  vi.resetModules();
  delete (globalThis as typeof globalThis & { __diffhubGitRuntimeState?: unknown })
    .__diffhubGitRuntimeState;
  return await import("./git");
};

describe("discardFile", () => {
  afterEach(() => {
    process.env.DIFFHUB_REPO = originalRepo;
    rmSync(repoPath, { force: true, recursive: true });
  });

  it("treats the file name literally, not as a glob", async () => {
    repoPath = mkdtempSync(join(tmpdir(), "diffhub-discard-"));
    git(["init", "-q"]);
    git(["config", "user.email", "test@example.com"]);
    git(["config", "user.name", "Diffhub Test"]);
    writeFileSync(join(repoPath, "a.txt"), "one\n");
    writeFileSync(join(repoPath, "[ab].txt"), "one\n");
    git(["add", "-A"]);
    git(["commit", "-q", "-m", "initial"]);

    writeFileSync(join(repoPath, "a.txt"), "keep me\n");
    writeFileSync(join(repoPath, "[ab].txt"), "discard me\n");
    git(["add", "[[]ab].txt"]);
    process.env.DIFFHUB_REPO = repoPath;
    const { discardFile } = await loadGitModule();

    await discardFile("[ab].txt");
    expect(read("[ab].txt")).toBe("one\n");
    expect(read("a.txt")).toBe("keep me\n");

    // An untracked name with no literal match used to fall back to the glob.
    writeFileSync(join(repoPath, "[a].txt"), "new\n");
    await expect(discardFile("[a].txt")).rejects.toThrow("did not match any file");
    expect(read("a.txt")).toBe("keep me\n");
  });
});
