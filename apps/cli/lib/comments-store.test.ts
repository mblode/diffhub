// Kills mutation-testing survivors in the comment store's validation, the
// side mapping and the prompt's line-ending handling: each case is a stored or
// submitted value the code must accept or refuse.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { formatReviewPrompt } from "@diffhub/diff-core";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { parseCommentSide, toAnnotationSide, toCommentSide } from "./comment-sides";
import { addComment, deleteComment, readComments } from "./comments";

const valid = {
  body: "b",
  createdAt: "2026-01-01T00:00:00.000Z",
  file: "a.ts",
  id: "1",
  lineNumber: 3,
  side: "right",
  tag: "",
};

let repoPath = "";
const storePath = () => join(repoPath, ".git", "diffhub-comments.json");
const store = (value: unknown) => writeFileSync(storePath(), JSON.stringify(value));

describe("comment store validation", () => {
  beforeEach(() => {
    repoPath = mkdtempSync(join(tmpdir(), "diffhub-store-"));
    mkdirSync(join(repoPath, ".git"));
    process.env.DIFFHUB_REPO = repoPath;
  });

  afterEach(() => {
    delete process.env.DIFFHUB_REPO;
    rmSync(repoPath, { force: true, recursive: true });
  });

  it.each(["", "[must-fix]", "[suggestion]", "[nit]", "[question]"])("reads tag %j", (tag) => {
    store([{ ...valid, side: "left", tag }]);
    expect(readComments()).toStrictEqual([{ ...valid, side: "left", tag }]);
  });

  it.each([
    ["a null entry", null],
    ["a string entry", "x"],
    ["an unknown tag", { ...valid, tag: "[blocker]" }],
    ["an unknown side", { ...valid, side: "both" }],
    ["a numeric body", { ...valid, body: 1 }],
    ["a missing createdAt", { ...valid, createdAt: undefined }],
    ["a numeric file", { ...valid, file: 1 }],
    ["a numeric id", { ...valid, id: 1 }],
    ["a string lineNumber", { ...valid, lineNumber: "3" }],
  ])("refuses %s", (_name, entry) => {
    store([valid, entry]);
    expect(() => readComments()).toThrow("Comment store is corrupted");
  });

  it("keeps other comments when deleting an unknown id", async () => {
    store([valid]);
    await deleteComment("nope");
    expect(readComments()).toStrictEqual([valid]);
  });

  it("keeps accepting writes after one fails", async () => {
    writeFileSync(storePath(), "{");
    await expect(
      addComment({ body: "x", file: "a.ts", lineNumber: 1, side: "right", tag: "" }),
    ).rejects.toThrow(SyntaxError);
    store([]);
    const added = await addComment({
      body: "x",
      file: "a.ts",
      lineNumber: 1,
      side: "right",
      tag: "",
    });
    expect(readComments()).toStrictEqual([added]);
  });
});

describe("comment sides", () => {
  it.each([
    ["left", "left"],
    ["right", "right"],
    ["deletions", "left"],
    ["additions", "right"],
    ["", null],
    [null, null],
  ])("parses %j as %j", (value, side) => {
    expect(parseCommentSide(value)).toBe(side);
  });

  it("round-trips between comment and annotation sides", () => {
    expect(toCommentSide("deletions")).toBe("left");
    expect(toCommentSide("additions")).toBe("right");
    expect(toAnnotationSide("left")).toBe("deletions");
    expect(toAnnotationSide("right")).toBe("additions");
  });
});

const prompt = (body: string) =>
  formatReviewPrompt([{ body, file: "a.ts", lineNumber: 0, side: "right", tag: "" }]);

describe("prompt line endings", () => {
  it("treats CRLF and lone CR as one line break", () => {
    expect(prompt("one\r\ntwo")).toBe(prompt("one\ntwo"));
    expect(prompt("one\rtwo")).toBe(prompt("one\ntwo"));
    expect(prompt("one\ntwo")).toContain("one\n  two");
  });
});
