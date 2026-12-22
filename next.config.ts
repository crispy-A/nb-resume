import type { NextConfig } from "next";

/** 子路径部署（如 nginx 的 /nbResume）：构建时设 NEXT_PUBLIC_BASE_PATH，默认空串 = 根路径 */
const basePath = (process.env.NEXT_PUBLIC_BASE_PATH ?? "").replace(/\/+$/, "");

const nextConfig: NextConfig = {
  /* config options here */
  basePath: basePath || undefined,
  cacheComponents: true,
  partialPrefetching: true,
  // 自托管：产出 .next/standalone（含最小 server.js），Docker 镜像只带运行时需要的文件
  output: "standalone",
  poweredByHeader: false,
  // 关掉开发态左下角的 Next 指示器：它会压住管理页/展示页的画面元素（编译与运行报错仍会显示）
  devIndicators: false,
  async redirects() {
    return [
      // 旧的登录页地址：密钥入口已统一到首页的 START 弹层
      { source: '/login', destination: '/?start=1', permanent: false },
    ];
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          // 展示页 / 编辑器是流式渲染：nginx 等反向代理默认会缓冲响应，这个头把它关掉
          { key: "X-Accel-Buffering", value: "no" },
        ],
      },
    ];
  },
  // better-sqlite3 按平台用模板字符串 require 预编译二进制，文件追踪看不出来，手动带上
  outputFileTracingIncludes: {
    "**": ["node_modules/better-sqlite3/prebuilds/**/*"],
  },
  turbopack: {
    rules: {
      // 只对全局样式跑 Tailwind；CSS Modules 走默认管线，否则导出会变成 undefined
      "**/app/globals.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
