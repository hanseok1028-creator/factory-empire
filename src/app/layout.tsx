import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "FACTORY EMPIRE — 한빛정밀 제1공장",
  description: "현실형 3D 제조 공장 경영 시뮬레이션 (Phase 1~3: 기초 3D 공장 · 카메라 3종 · 산업용 UI)",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  themeColor: "#0b1017",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ko">
      <body className="h-full overflow-hidden bg-[#0b1017] text-[#e8eef6] antialiased">{children}</body>
    </html>
  );
}
