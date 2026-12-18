import { configDefaults, defineConfig, mergeConfig } from "vitest/config";

import baseConfig from "./vitest.config";

// Mutation testing reruns the covering tests once per mutant, so it leaves out
// the random-repository test (about 30 s a run). `pnpm run test` still runs it.
export default mergeConfig(
  baseConfig,
  defineConfig({
    test: {
      exclude: [...configDefaults.exclude, "lib/git-random-repos.test.ts"],
    },
  }),
);
