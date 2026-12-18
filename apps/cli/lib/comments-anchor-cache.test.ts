// listComments reads each (ref, file) once per call, however many comments
// point into it, and resolves each diff view once.

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const gitMock = vi.hoisted(() => ({
  readFileAtSide: vi.fn<(file: string, ref: string | null) => Promise<string>>(() =>
    Promise.resolve("one\ntwo\nthree\n"),
  ),
  resolveScopeSides: vi.fn<() => Promise<{ left: string; right: string }>>(() =>
    Promise.resolve({ left: "base-sha", right: "WORKING_TREE" }),
  ),
}));

vi.mock(import("./git"), async (importOriginal) => ({
  ...(await importOriginal()),
  readFileAtSide: gitMock.readFileAtSide,
  resolveScopeSides: gitMock.resolveScopeSides,
}));

const { listComments } = await import("./comments");

const tempPaths: string[] = [];

const comment = (id: string, file: string, lineNumber: number, side: "left" | "right") => ({
  anchor: { scope: "touched" },
  body: id,
  createdAt: "2026-01-01T00:00:00.000Z",
  file,
  id,
  lineNumber,
  lineText: "two",
  side,
  tag: "",
});

describe("listComments file reads", () => {
  beforeEach(() => {
    const repoPath = mkdtempSync(join(tmpdir(), "diffhub-anchor-cache-"));
    mkdirSync(join(repoPath, ".git"));
    tempPaths.push(repoPath);
    process.env.DIFFHUB_REPO = repoPath;
    gitMock.readFileAtSide.mockClear();
    gitMock.resolveScopeSides.mockClear();
  });

  afterEach(() => {
    delete process.env.DIFFHUB_REPO;
    for (const tempPath of tempPaths.splice(0)) {
      rmSync(tempPath, { force: true, recursive: true });
    }
  });

  it("reads each file once per side", async () => {
    writeFileSync(
      join(process.env.DIFFHUB_REPO as string, ".git", "diffhub-comments.json"),
      JSON.stringify([
        comment("a", "a.ts", 1, "right"),
        comment("b", "a.ts", 2, "right"),
        comment("c", "a.ts", 3, "right"),
        comment("d", "a.ts", 2, "left"),
        comment("e", "b.ts", 2, "right"),
      ]),
    );

    const comments = await listComments();

    expect(comments.map((item) => item.outdated)).toStrictEqual([true, false, true, false, false]);
    expect(gitMock.resolveScopeSides).toHaveBeenCalledOnce();
    expect(gitMock.readFileAtSide.mock.calls.toSorted()).toStrictEqual([
      ["a.ts", "WORKING_TREE"],
      ["a.ts", "base-sha"],
      ["b.ts", "WORKING_TREE"],
    ]);
  });
});
