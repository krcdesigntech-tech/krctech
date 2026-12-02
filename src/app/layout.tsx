import type { Metadata, Viewport } from "next";
import "./globals.css";
import { NativeRuntime } from "@/components/native/NativeRuntime";

// 글꼴(Paperlogy)은 public/fonts 의 파일을 globals.css 의 @font-face 로 불러온다.
// next/font/google 은 빌드 때 Google Fonts 에서 파일을 내려받는데, 이 과정이 실패하면
// 배포 전체가 막히므로 쓰지 않는다. 대체 글꼴은 기기에 설치된 한글 글꼴을 쓴다.

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export const metadata: Metadata = {
  title: "기술박사의 농공노트",
  description: "농업토목 조사설계 법령·실무요령·기술사노트를 AI와 함께 찾아보는 농공노트.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ko">
      <body className="antialiased">
        <NativeRuntime />
        {children}
      </body>
    </html>
  );
}
