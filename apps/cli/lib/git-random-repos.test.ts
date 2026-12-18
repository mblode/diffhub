// Integration property: fast-check builds random git repositories (adds,
// edits, deletes, renames, mode changes, binary files, staged and committed
// work, untracked files) and, for every scope, checks that the file list
// (getDiffStats) agrees with the diff the viewer renders (streamDiffPatch
// parsed by streamGitPatchFiles + processGitPatchFile) and with git's own view of
// which paths changed.

import { execFileSync } from "node:child_process";
import { chmodSync, existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { processGitPatchFile, streamGitPatchFiles } from "@diffhub/diff-core";
import * as fc from "fast-check";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { DiffScope } from "./git";

const originalRepo = process.env.DIFFHUB_REPO;
const originalBase = process.env.DIFFHUB_BASE;
const repos: string[] = [];

const NAMES = ["a.txt", "b.md", "café.txt", "dir b/c.txt", "日本.ts", 'q"t.txt', "bin.dat"];

type Op =
  | { kind: "write"; file: string; lines: string[] }
  | { kind: "binary"; file: string; seed: number }
  | { kind: "delete"; file: string }
  | { kind: "rename"; file: string; to: string }
  | { kind: "chmod"; file: string }
  | { kind: "stage" }
  | { kind: "commit" };

const line = fc.constantFrom("alpha", "beta", "++x", "-y", "", "  indented", "ünï", "tab\there");
const name = fc.constantFrom(...NAMES);
const op: fc.Arbitrary<Op> = fc.oneof(
  {
    arbitrary: fc.record({
      file: name,
      kind: fc.constant("write" as const),
      lines: fc.array(line, { maxLength: 6 }),
    }),
    weight: 5,
  },
  {
    arbitrary: fc.record({ file: name, kind: fc.constant("binary" as const), seed: fc.nat(255) }),
    weight: 1,
  },
  { arbitrary: fc.record({ file: name, kind: fc.constant("delete" as const) }), weight: 2 },
  {
    arbitrary: fc.record({ file: name, kind: fc.constant("rename" as const), to: name }),
    weight: 2,
  },
  { arbitrary: fc.record({ file: name, kind: fc.constant("chmod" as const) }), weight: 1 },
  { arbitrary: fc.constant({ kind: "stage" as const }), weight: 1 },
  { arbitrary: fc.constant({ kind: "commit" as const }), weight: 1 },
);

const git = (repo: string, args: string[]): string =>
  execFileSync("git", args, {
    cwd: repo,
    encoding: "utf-8",
    env: { ...process.env, GIT_TERMINAL_PROMPT: "0" },
    stdio: ["ignore", "pipe", "pipe"],
  });

const apply = (repo: string, step: Op): void => {
  const at = (file: string) => join(repo, file);
  switch (step.kind) {
    case "write": {
      writeFileSync(at(step.file), step.lines.map((value) => `${value}\n`).join(""));
      return;
    }
    case "binary": {
      writeFileSync(at(step.file), Buffer.from([0, step.seed, 0, 255 - step.seed]));
      return;
    }
    case "delete": {
      rmSync(at(step.file), { force: true });
      return;
    }
    case "rename": {
      if (existsSync(at(step.file)) && !existsSync(at(step.to))) {
        execFileSync("mv", [at(step.file), at(step.to)]);
      }
      return;
    }
    case "chmod": {
      if (existsSync(at(step.file))) {
        chmodSync(at(step.file), 0o755);
      }
      return;
    }
    case "stage": {
      git(repo, ["add", "-A"]);
      return;
    }
    case "commit": {
      git(repo, ["add", "-A"]);
      git(repo, ["commit", "-q", "--allow-empty", "-m", "step"]);
      return;
    }
    default: {
      throw new Error("unknown op");
    }
  }
};

const createRepo = (initial: Op[], ops: Op[]): string => {
  const repo = mkdtempSync(join(tmpdir(), "diffhub-random-"));
  repos.push(repo);
  git(repo, ["init", "-q"]);
  git(repo, ["branch", "-M", "main"]);
  git(repo, ["config", "user.email", "test@example.com"]);
  git(repo, ["config", "user.name", "Diffhub Test"]);
  git(repo, ["config", "core.autocrlf", "false"]);
  git(repo, ["config", "core.quotepath", "true"]);
  execFileSync("mkdir", ["-p", join(repo, "dir b")]);
  writeFileSync(join(repo, "seed.txt"), "seed\n");
  for (const step of initial) {
    apply(repo, step);
  }
  git(repo, ["add", "-A"]);
  git(repo, ["commit", "-q", "--allow-empty", "-m", "initial"]);
  git(repo, ["checkout", "-q", "-b", "feature"]);
  for (const step of ops) {
    apply(repo, step);
  }
  return repo;
};

// Lines added and removed inside the hunks of one file's patch.
const countPatchLines = (patch: string) => {
  let insertions = 0;
  let deletions = 0;
  let inHunk = false;
  for (const text of patch.split("\n")) {
    if (text.startsWith("diff --git ")) {
      inHunk = false;
    } else if (text.startsWith("@@")) {
      inHunk = true;
    } else if (inHunk && text.startsWith("+")) {
      insertions += 1;
    } else if (inHunk && text.startsWith("-")) {
      deletions += 1;
    }
  }
  return { deletions, insertions };
};

const RANGE: Record<DiffScope, string[]> = {
  all: ["main"],
  committed: ["main", "HEAD"],
  staged: ["--cached"],
  touched: ["HEAD"],
  unstaged: [],
};
const WITH_UNTRACKED = new Set<DiffScope>(["all", "touched"]);

// The paths git itself says changed in this scope, read with -z so no name is
// quoted.
const gitChangedPaths = (repo: string, scope: DiffScope): string[] => {
  const fields = git(repo, ["diff", "-M", "--name-status", "-z", ...RANGE[scope]])
    .split("\0")
    .filter(Boolean);
  const paths: string[] = [];
  for (let index = 0; index < fields.length;) {
    const status = fields[index];
    if (status.startsWith("R") || status.startsWith("C")) {
      paths.push(fields[index + 2]);
      index += 3;
    } else {
      paths.push(fields[index + 1]);
      index += 2;
    }
  }
  if (WITH_UNTRACKED.has(scope)) {
    const untracked = git(repo, ["ls-files", "--others", "--exclude-standard", "-z"])
      .split("\0")
      .filter(Boolean);
    paths.push(...untracked);
  }
  return paths.toSorted();
};

const loadGitModule = async () => {
  vi.resetModules();
  delete (globalThis as typeof globalThis & { __diffhubGitRuntimeState?: unknown })
    .__diffhubGitRuntimeState;
  return await import("./git");
};

const checkRepo = async (repo: string, scope: DiffScope): Promise<void> => {
  process.env.DIFFHUB_REPO = repo;
  process.env.DIFFHUB_BASE = "main";
  const { getDiffStats, streamDiffPatch } = await loadGitModule();

  const stats = await getDiffStats(undefined, scope);
  const rendered = new Map<string, { deletions: number; insertions: number }>();
  await streamGitPatchFiles(await streamDiffPatch({ scope }), (fileText) => {
    const fileName = processGitPatchFile(fileText)?.name ?? "";
    rendered.set(fileName, countPatchLines(fileText));
    return Promise.resolve();
  });

  const listed = stats.files.map((file) => file.file).toSorted();
  expect(listed).toStrictEqual(gitChangedPaths(repo, scope));
  expect([...rendered.keys()].toSorted()).toStrictEqual(listed);
  for (const file of stats.files) {
    if (!file.binary) {
      expect({ file: file.file, ...rendered.get(file.file) }).toStrictEqual({
        deletions: file.deletions,
        file: file.file,
        insertions: file.insertions,
      });
    }
  }
};

describe("random repositories", () => {
  afterEach(() => {
    process.env.DIFFHUB_REPO = originalRepo;
    process.env.DIFFHUB_BASE = originalBase;
    for (const repo of repos.splice(0)) {
      rmSync(repo, { force: true, recursive: true });
    }
  });

  it("list the same files, with the same counts, as the rendered diff and git", async () => {
    expect.hasAssertions();
    await fc.assert(
      fc.asyncProperty(
        fc.array(op, { maxLength: 4 }),
        fc.array(op, { maxLength: 8, minLength: 1 }),
        fc.constantFrom<DiffScope>("all", "committed", "staged", "unstaged", "touched"),
        async (initial, ops, scope) => {
          const repo = createRepo(initial, ops);
          try {
            await checkRepo(repo, scope);
          } finally {
            rmSync(repo, { force: true, recursive: true });
          }
        },
      ),
      { numRuns: 60 },
    );
  }, 300_000);
});
