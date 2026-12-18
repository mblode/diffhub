import type { DiffMode } from "@diffhub/diff-core/react";
import type { CommentSide } from "./comment-sides";

export type CommentTag = "[must-fix]" | "[suggestion]" | "[nit]" | "[question]" | "";

export interface Comment {
  id: string;
  file: string;
  lineNumber: number;
  side: CommentSide;
  body: string;
  tag: CommentTag;
  createdAt: string;
  /**
   * Text of the anchored line when the comment was created. Missing for
   * file-level comments and for comments saved before this was stored.
   */
  lineText?: string;
  /**
   * The diff view the comment was made in: its scope, and for "all" and
   * "committed" the base branch. Outdated checks re-resolve this view's sides
   * now, so they compare against what the same view would show today.
   */
  anchor?: CommentAnchor;
  /**
   * Set when comments are read: true once the anchored line differs from
   * `lineText` or no longer exists. Not persisted.
   */
  outdated?: boolean;
}

export interface CommentAnchor {
  scope: DiffMode;
  base?: string;
}
