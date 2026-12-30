import { defineConfig } from "oxlint"

export default defineConfig({
  ignorePatterns: ["node_modules/**"],
  plugins: ["eslint", "typescript", "unicorn", "import", "oxc", "node"],
  categories: {
    correctness: "error",
    suspicious: "warn",
    perf: "warn",
  },
  rules: {
    "import/no-cycle": ["error", { maxDepth: 3 }],
  },
  env: {
    builtin: true,
    node: true,
  },
})
