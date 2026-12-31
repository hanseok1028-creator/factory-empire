import type { NextConfig } from "next";

/**
 * 정적 export(GitHub Pages) 지원 — 기본 로컬 개발·빌드에는 영향 없음.
 *  - NEXT_STATIC_EXPORT=1 일 때만 output: "export" 로 빌드한다.
 *  - NEXT_PUBLIC_BASE_PATH (예: "/factory-empire") 는 GitHub Pages 하위 경로 호스팅용.
 *  - 정적 export 빌드에서는 서버 API 라우트(src/app/api)를 제외해야 한다 → scripts/build-pages.sh 참고.
 */
const isStaticExport = process.env.NEXT_STATIC_EXPORT === "1";
const basePath = process.env.NEXT_PUBLIC_BASE_PATH || "";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  ...(isStaticExport ? { output: "export" as const, images: { unoptimized: true } } : {}),
  ...(basePath ? { basePath } : {}),
};

export default nextConfig;
