/** @type {import('next').NextConfig} */
const nextConfig = {
  // 日常本机版使用独立产物，避免 next dev / CI 构建清掉快速启动缓存。
  ...(process.env.ORGANIZE_LOCAL_BUILD === "1" ? {
    distDir: ".next-local",
    typescript: { tsconfigPath: "tsconfig.local.json" },
  } : {}),
  async headers() {
    // 只有文件名带内容哈希的公共字体可以跨导航和发布版本长期复用。
    return [{
      source: "/fonts/misans/:file([a-z]+\\.[0-9a-f]{16}\\.\\d+\\.woff2)",
      headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
    }];
  },
  transpilePackages: [
    "@organize/shared",
    "@organize/plugin-sdk",
    "@organize/plugin-ai-summary",
    "@organize/plugin-material-organizer",
    "@organize/plugin-tag-suggest",
  ],
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "**",
      },
    ],
  },
  // pdfjs-dist 在 Node API route 用 legacy build + 禁用 worker 解析（任务 0 选型）；
  // 列入 serverExternalPackages 规避 Next.js 打包期 worker/asset 解析问题
  serverExternalPackages: ["pdfjs-dist"],
};

export default nextConfig;
