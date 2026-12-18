import type { Comment } from "./comment-types";

export const exportCommentsAsPrompt = (comments: Comment[]): string => {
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
