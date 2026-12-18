/**
 * The prompt "Copy & clear comments" writes for a coding agent. The CLI viewer
 * and the landing page demo both import this one function, so the demo cannot
 * show a format the product no longer writes.
 *
 * No imports: the demo is a client island and this stays a leaf module.
 */

type ReviewTag = "[must-fix]" | "[suggestion]" | "[nit]" | "[question]" | "";

export type ReviewSide = "left" | "right";

export interface ReviewComment {
  body: string;
  file: string;
  /** 0 is a file-level comment, which carries no line or side. */
  lineNumber: number;
  side: ReviewSide;
  tag: ReviewTag;
}

export const formatReviewPrompt = (comments: readonly ReviewComment[]): string => {
  if (comments.length === 0) {
    return "No comments.";
  }
  const lines = comments.map((c) => {
    const tag = c.tag ? `${c.tag} ` : "";
    const loc = c.lineNumber > 0 ? `:${c.lineNumber}` : "";
    const side = c.lineNumber > 0 ? ` (${c.side === "left" ? "old" : "new"} side)` : "";
    // Indent continuation lines so a multi-line body stays inside its own
    // list item: a body line such as "- **x.ts:3**: ..." must not read as
    // another comment, and a blank line must not end the list.
    const body = c.body.replaceAll(/\r\n?/g, "\n").replaceAll("\n", "\n  ");
    return `- ${tag}**${c.file}${loc}**${side}: ${body}`;
  });
  return `## Code Review Comments\n\nPlease address the following:\n\n${lines.join("\n")}`;
};
