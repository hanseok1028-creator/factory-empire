import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "FACTORY EMPIRE — 한빛정밀 제1공장",
  description: "현실형 3D 제조 공장 경영 시뮬레이션 — 모바일 우선(가로 기본) 3D 공장 · 터치 건설·배치 · 부지 확장",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  themeColor: "#0b1017",
  viewportFit: "cover",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ko">
      <body className="h-full overflow-hidden bg-[#0b1017] text-[#e8eef6] antialiased">{children}</body>
    </html>
  );
}
