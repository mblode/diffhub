import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const tempPaths: string[] = [];
const originalEnv = {
  DIFFHUB_DEBUG: process.env.DIFFHUB_DEBUG,
  DIFFHUB_REPO: process.env.DIFFHUB_REPO,
};

const runGit = (repoPath: string, args: string[]): string =>
  execFileSync("git", args, {
    cwd: repoPath,
    encoding: "utf-8",
    env: {
      ...process.env,
      GIT_TERMINAL_PROMPT: "0",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });

const createRepo = (): string => {
  const repoPath = mkdtempSync(join(tmpdir(), "diffhub-git-"));
  tempPaths.push(repoPath);

  runGit(repoPath, ["init"]);
  runGit(repoPath, ["branch", "-M", "main"]);
  runGit(repoPath, ["config", "user.email", "test@example.com"]);
  runGit(repoPath, ["config", "user.name", "Diffhub Test"]);

  writeFileSync(join(repoPath, "notes.txt"), "before\n", "utf-8");
  runGit(repoPath, ["add", "notes.txt"]);
  runGit(repoPath, ["commit", "-m", "initial"]);
  runGit(repoPath, ["checkout", "-b", "feature/logging"]);

  writeFileSync(join(repoPath, "notes.txt"), "before\nafter\n", "utf-8");

  return repoPath;
};

const loadGitModule = async () => {
  vi.resetModules();
  delete (
    globalThis as typeof globalThis & {
      __diffhubGitRuntimeState?: unknown;
    }
  ).__diffhubGitRuntimeState;
  return await import("./git");
};

const readStream = async (stream: ReadableStream<Uint8Array>): Promise<string> => {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let out = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) {
      break;
    }
    out += decoder.decode(value, { stream: true });
  }
  out += decoder.decode();
  return out;
};

describe("git snapshot logging", () => {
  beforeEach(() => {
    delete process.env.DIFFHUB_DEBUG;
    delete process.env.DIFFHUB_REPO;
  });

  afterEach(() => {
    vi.restoreAllMocks();
    process.env.DIFFHUB_DEBUG = originalEnv.DIFFHUB_DEBUG;
    process.env.DIFFHUB_REPO = originalEnv.DIFFHUB_REPO;

    for (const tempPath of tempPaths.splice(0)) {
      rmSync(tempPath, { force: true, recursive: true });
    }
  });

  it("stays quiet by default when recomputing a snapshot", async () => {
    const repoPath = createRepo();
    process.env.DIFFHUB_REPO = repoPath;

    const infoSpy = vi.spyOn(console, "info").mockImplementation(() => {});
    const { getDiffStats } = await loadGitModule();

    const result = await getDiffStats();

    expect(result.files).toStrictEqual(
      expect.arrayContaining([expect.objectContaining({ file: "notes.txt" })]),
    );
    expect(infoSpy).not.toHaveBeenCalled();
  });

  it("emits snapshot miss logs when debug logging is enabled", async () => {
    const repoPath = createRepo();
    process.env.DIFFHUB_DEBUG = "1";
    process.env.DIFFHUB_REPO = repoPath;

    const infoSpy = vi.spyOn(console, "info").mockImplementation(() => {});
    const { getDiffStats } = await loadGitModule();

    await getDiffStats();

    expect(infoSpy.mock.calls).toContainEqual([
      "[diffhub] snapshot cache miss",
      expect.objectContaining({
        generation: expect.any(String),
        repoPath,
        source: "recomputed",
      }),
    ]);
  });

  it("deduplicates concurrent getDiffStats calls into a single compute", async () => {
    const repoPath = createRepo();
    process.env.DIFFHUB_DEBUG = "1";
    process.env.DIFFHUB_REPO = repoPath;

    const infoSpy = vi.spyOn(console, "info").mockImplementation(() => {});
    const { getDiffStats } = await loadGitModule();

    const [first, second] = await Promise.all([getDiffStats(), getDiffStats()]);

    expect(first).toStrictEqual(second);

    const missCalls = infoSpy.mock.calls.filter(
      ([message, payload]) =>
        message === "[diffhub] snapshot cache miss" &&
        (payload as { source?: string } | undefined)?.source === "recomputed",
    );
    expect(missCalls).toHaveLength(1);
  });
});

describe("streamDiffPatch", () => {
  beforeEach(() => {
    delete process.env.DIFFHUB_DEBUG;
    delete process.env.DIFFHUB_REPO;
    delete process.env.DIFFHUB_BASE;
  });

  afterEach(() => {
    vi.restoreAllMocks();
    process.env.DIFFHUB_DEBUG = originalEnv.DIFFHUB_DEBUG;
    process.env.DIFFHUB_REPO = originalEnv.DIFFHUB_REPO;

    for (const tempPath of tempPaths.splice(0)) {
      rmSync(tempPath, { force: true, recursive: true });
    }
  });

  it("streams the raw working-tree git patch", async () => {
    const repoPath = createRepo();
    process.env.DIFFHUB_REPO = repoPath;
    const { streamDiffPatch } = await loadGitModule();

    const patch = await readStream(await streamDiffPatch({ scope: "touched" }));

    expect(patch).toContain("diff --git a/notes.txt b/notes.txt");
    expect(patch).toContain("+after");
  });

  it("appends synthesized patches for untracked files in untracked-inclusive scopes", async () => {
    const repoPath = createRepo();
    writeFileSync(join(repoPath, "fresh.txt"), "brand new\n", "utf-8");
    process.env.DIFFHUB_REPO = repoPath;
    const { streamDiffPatch } = await loadGitModule();

    const touched = await readStream(await streamDiffPatch({ scope: "touched" }));
    expect(touched).toContain("diff --git a/fresh.txt b/fresh.txt");
    expect(touched).toContain("new file mode");
    expect(touched).toContain("+brand new");

    // "unstaged" is tracked-only, so the untracked file must not appear.
    const unstaged = await readStream(await streamDiffPatch({ scope: "unstaged" }));
    expect(unstaged).not.toContain("fresh.txt");
  });

  // A subfolder with its own .git is left out of the diff, as before, but the
  // stats name it so the UI can say so instead of dropping it silently.
  it("lists nested repositories it leaves out of the diff", async () => {
    const repoPath = createRepo();
    mkdirSync(join(repoPath, "vendor", "lib"), { recursive: true });
    runGit(join(repoPath, "vendor", "lib"), ["init"]);
    writeFileSync(join(repoPath, "vendor", "lib", "inner.txt"), "inner\n", "utf-8");
    writeFileSync(join(repoPath, "fresh.txt"), "brand new\n", "utf-8");
    process.env.DIFFHUB_REPO = repoPath;
    const { getDiffStats, streamDiffPatch } = await loadGitModule();

    const touched = await getDiffStats(undefined, "touched");
    expect(touched.skippedNestedRepos).toStrictEqual(["vendor/lib"]);
    expect(touched.files.map((file) => file.file)).not.toContain("vendor/lib/");
    expect(touched.files.map((file) => file.file)).toContain("fresh.txt");

    const patch = await readStream(await streamDiffPatch({ scope: "touched" }));
    expect(patch).not.toContain("inner");

    // Tracked-only scopes never look at untracked folders.
    const unstaged = await getDiffStats(undefined, "unstaged");
    expect(unstaged.skippedNestedRepos).toStrictEqual([]);
  });

  it("drops whitespace-only changes when whitespace is 'ignore'", async () => {
    const repoPath = createRepo();
    process.env.DIFFHUB_REPO = repoPath;
    // Commit the current change, then make a whitespace-only working-tree edit.
    runGit(repoPath, ["add", "notes.txt"]);
    runGit(repoPath, ["commit", "-m", "second"]);
    writeFileSync(join(repoPath, "notes.txt"), "before \nafter\n", "utf-8");
    const { streamDiffPatch } = await loadGitModule();

    const withWhitespace = await readStream(await streamDiffPatch({ scope: "touched" }));
    expect(withWhitespace).toContain("diff --git a/notes.txt b/notes.txt");

    const ignored = await readStream(
      await streamDiffPatch({ scope: "touched", whitespace: "ignore" }),
    );
    expect(ignored).not.toContain("diff --git");
  });

  it("rejects with AbortError when the signal is already aborted", async () => {
    const repoPath = createRepo();
    process.env.DIFFHUB_REPO = repoPath;
    const { streamDiffPatch } = await loadGitModule();

    const controller = new AbortController();
    controller.abort();

    await expect(
      streamDiffPatch({ scope: "touched", signal: controller.signal }),
    ).rejects.toMatchObject({ name: "AbortError" });
  });
});
