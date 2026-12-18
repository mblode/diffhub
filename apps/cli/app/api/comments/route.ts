import { NextResponse } from "next/server";
import { parseCommentSide } from "@/lib/comment-sides";
import { addComment, clearComments, deleteComment, listComments } from "@/lib/comments";
import type { CommentTag } from "@/lib/comments";
import { parseDiffScope } from "@/lib/git";

const VALID_TAGS = new Set<CommentTag>(["[must-fix]", "[suggestion]", "[nit]", "[question]", ""]);

export const GET = async () => {
  try {
    return NextResponse.json(await listComments());
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Internal server error" },
      { status: 500 },
    );
  }
};

export const POST = async (request: Request) => {
  const data = (await request.json()) as Record<string, unknown>;

  if (typeof data.file !== "string" || !data.file) {
    return NextResponse.json({ error: "file is required" }, { status: 400 });
  }
  // 0 is a file-level comment; a negative or fractional line points nowhere.
  if (
    typeof data.lineNumber !== "number" ||
    !Number.isInteger(data.lineNumber) ||
    data.lineNumber < 0
  ) {
    return NextResponse.json(
      { error: "lineNumber must be a non-negative integer" },
      { status: 400 },
    );
  }
  if (typeof data.body !== "string" || !data.body) {
    return NextResponse.json({ error: "body is required" }, { status: 400 });
  }
  const side = parseCommentSide(data.side);
  if (side === null) {
    return NextResponse.json(
      { error: "side must be 'left', 'right', 'deletions', or 'additions'" },
      { status: 400 },
    );
  }
  if (data.tag !== undefined && typeof data.tag !== "string") {
    return NextResponse.json({ error: "invalid tag" }, { status: 400 });
  }
  if (!VALID_TAGS.has((data.tag ?? "") as CommentTag)) {
    return NextResponse.json({ error: "invalid tag" }, { status: 400 });
  }

  // The diff scope the comment was made in decides which commit, index or
  // working tree each side's line text comes from. Omitted means /api/diff's
  // default, which is what a client that sends no mode is looking at.
  const scope = typeof data.scope === "string" ? parseDiffScope(data.scope) : null;
  if (data.scope !== undefined && scope === null) {
    return NextResponse.json(
      { error: "scope must be 'all', 'committed', 'staged', 'unstaged', or 'touched'" },
      { status: 400 },
    );
  }

  try {
    const comment = await addComment(
      {
        body: data.body,
        file: data.file,
        lineNumber: data.lineNumber,
        side,
        tag: (data.tag ?? "") as CommentTag,
      },
      { scope: scope ?? undefined },
    );
    return NextResponse.json(comment, { status: 201 });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Internal server error" },
      { status: 500 },
    );
  }
};

export const DELETE = async (request: Request) => {
  const { searchParams } = new URL(request.url);
  const clearAll = searchParams.get("all") === "1";
  const id = searchParams.get("id");
  if (!clearAll && !id) {
    return NextResponse.json({ error: "id required" }, { status: 400 });
  }

  try {
    if (clearAll) {
      await clearComments();
    } else if (id) {
      await deleteComment(id);
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Internal server error" },
      { status: 500 },
    );
  }
};
