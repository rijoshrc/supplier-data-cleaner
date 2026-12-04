// @ts-check
/**
 * Code mutation testing with StrykerJS: it makes small changes ("mutants") to the source, such as
 * flipping `<` to `<=` or deleting a statement, and re-runs the tests. A mutant the tests catch is
 * "killed"; one they miss "survives" and points at behaviour no test pins down.
 *
 * Run with `npm run test:mutation`. The HTML report goes to reports/mutation/index.html.
 *
 * @type {import('@stryker-mutator/api/core').PartialStrykerOptions}
 */
export default {
  testRunner: 'vitest',
  vitest: { configFile: 'vitest.config.ts' },
  mutate: [
    'src/**/*.ts',
    // Same exclusions as code coverage: startup script, types only, re-exports only.
    '!src/server.ts',
    '!src/types.ts',
    '!src/normalize/index.ts',
  ],
  coverageAnalysis: 'perTest',
  // Stryker rewrites tsconfig.json in its sandbox using TypeScript's JS API, which TypeScript 7
  // (the native compiler) no longer ships. Vitest doesn't read tsconfig paths here, so the rewrite
  // isn't needed: pointing at a file that doesn't exist makes Stryker skip it.
  tsconfigFile: 'tsconfig.stryker-skip.json',
  reporters: ['clear-text', 'progress', 'html'],
  htmlReporter: { fileName: 'reports/mutation/index.html' },
  thresholds: { high: 90, low: 80, break: 80 },
  tempDirName: '.stryker-tmp',
  cleanTempDir: 'always',
};
