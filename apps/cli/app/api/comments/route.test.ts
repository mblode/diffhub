import { mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { DELETE, GET, POST } from "./route";

const tempPaths: string[] = [];

const createTempRepo = (): string => {
  const repoPath = mkdtempSync(join(tmpdir(), "diffhub-comments-route-"));
  mkdirSync(join(repoPath, ".git"));
  tempPaths.push(repoPath);
  return repoPath;
};

describe("/api/comments", () => {
  beforeEach(() => {
    process.env.DIFFHUB_REPO = createTempRepo();
  });

  afterEach(() => {
    delete process.env.DIFFHUB_REPO;

    for (const tempPath of tempPaths.splice(0)) {
      rmSync(tempPath, { force: true, recursive: true });
    }
  });

  it("returns an empty list when no comment store exists", async () => {
    const response = await GET();

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toStrictEqual([]);
  });

  it("accepts diff annotation sides and persists normalized comment sides", async () => {
    const response = await POST(
      new Request("http://localhost/api/comments", {
        body: JSON.stringify({
          body: "Review this hunk",
          file: "src/a.ts",
          lineNumber: 12,
          side: "additions",
          tag: "",
        }),
        headers: { "Content-Type": "application/json" },
        method: "POST",
      }),
    );

    expect(response.status).toBe(201);
    await expect(response.json()).resolves.toMatchObject({
      body: "Review this hunk",
      file: "src/a.ts",
      lineNumber: 12,
      side: "right",
      tag: "",
    });

    const storedComments = JSON.parse(
      readFileSync(
        join(process.env.DIFFHUB_REPO as string, ".git", "diffhub-comments.json"),
        "utf-8",
      ),
    ) as Record<string, unknown>[];
    expect(storedComments).toHaveLength(1);
    expect(storedComments[0]?.side).toBe("right");
  });

  it("rejects invalid side values", async () => {
    const response = await POST(
      new Request("http://localhost/api/comments", {
        body: JSON.stringify({
          body: "Review this hunk",
          file: "src/a.ts",
          lineNumber: 12,
          side: "center",
          tag: "",
        }),
        headers: { "Content-Type": "application/json" },
        method: "POST",
      }),
    );

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toStrictEqual({
      error: "side must be 'left', 'right', 'deletions', or 'additions'",
    });
  });

  it("rejects an unknown diff scope", async () => {
    const response = await POST(
      new Request("http://localhost/api/comments", {
        body: JSON.stringify({
          body: "Review this hunk",
          file: "src/a.ts",
          lineNumber: 12,
          scope: "sideways",
          side: "right",
          tag: "",
        }),
        headers: { "Content-Type": "application/json" },
        method: "POST",
      }),
    );

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toStrictEqual({
      error: "scope must be 'all', 'committed', 'staged', 'unstaged', or 'touched'",
    });
  });

  it("rejects line numbers that point nowhere", async () => {
    for (const lineNumber of [-1, 1.5]) {
      const response = await POST(
        new Request("http://localhost/api/comments", {
          body: JSON.stringify({ body: "x", file: "src/a.ts", lineNumber, side: "right" }),
          headers: { "Content-Type": "application/json" },
          method: "POST",
        }),
      );
      expect(response.status).toBe(400);
    }
    const listResponse = await GET();
    expect(listResponse.status).toBe(200);
    await expect(listResponse.json()).resolves.toStrictEqual([]);
  });

  it("requires an id to delete a comment", async () => {
    const response = await DELETE(
      new Request("http://localhost/api/comments", { method: "DELETE" }),
    );

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toStrictEqual({ error: "id required" });
  });

  it("clears all comments when requested", async () => {
    for (const body of ["First review note", "Second review note"]) {
      const response = await POST(
        new Request("http://localhost/api/comments", {
          body: JSON.stringify({
            body,
            file: "src/a.ts",
            lineNumber: 12,
            side: "right",
            tag: "",
          }),
          headers: { "Content-Type": "application/json" },
          method: "POST",
        }),
      );
      expect(response.status).toBe(201);
    }

    const beforeClear = await GET();
    await expect(beforeClear.json()).resolves.toHaveLength(2);

    const response = await DELETE(
      new Request("http://localhost/api/comments?all=1", { method: "DELETE" }),
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toStrictEqual({ ok: true });
    const afterClear = await GET();
    await expect(afterClear.json()).resolves.toStrictEqual([]);
  });
});
