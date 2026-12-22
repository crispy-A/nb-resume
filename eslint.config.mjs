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
    // 本地数据
    "data/**",
    // 桌面端为其它 agent 会话建的 git worktree（同一份源码的另一个检出，不是本项目的文件）
    ".agents/**",
  ]),
  {
    // 这里的 <img> 渲染的是用户上传 / 外链的简历图片（/api/uploads/... 需要会话鉴权，尺寸未知），
    // 不能交给 next/image 的优化器回源；纸面模板（PDF）还需要原始比例。保持原生 <img>。
    files: ["components/showcase/showcase.tsx", "components/resume/sheet.tsx"],
    rules: { "@next/next/no-img-element": "off" },
  },
]);

export default eslintConfig;
