import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // 验收用原型与本地数据
    "prototypes/**",
    "data/**",
    // 桌面端为其它 agent 会话建的 git worktree（同一份源码的另一个检出，不是本项目的文件）
    ".agents/**",
  ]),
]);

export default eslintConfig;
