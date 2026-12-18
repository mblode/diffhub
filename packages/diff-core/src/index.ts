// Framework-agnostic diff utilities, types, and client-safe catalogs shared by
// the DiffHub CLI viewer and the blode.co/diffhub live demo.

export * from "./stream/constants";
export * from "./stream/gitPatchMetadata";
export * from "./stream/processGitPatchFile";
export * from "./stream/streamGitPatchFiles";
export * from "./stream/diffItemAccumulator";
export * from "./themes/diff-themes";
export * from "./display/display-settings";
export type { DiffFileStat } from "./lib/diff-file-stat";
export * from "./lib/review-prompt";
