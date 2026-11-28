import type { Metadata } from "next";
import "./globals.css";

// 브랜드 폰트(학교안심 알림장)는 globals.css 의 @font-face 로 CDN 에서 불러온다.
// next/font/google 은 빌드 때 Google Fonts 에서 파일을 내려받는데, 이 과정이 실패하면
// 배포 전체가 막히므로 쓰지 않는다. 대체 글꼴은 기기에 설치된 한글 글꼴을 쓴다.

export const metadata: Metadata = {
  title: "KRC 조사설계 법령 및 인허가 검토 가이드",
  description: "인허가 절차, 설계기준 등 토목설계 업무 문서를 업로드하고 AI에게 질문하세요.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ko">
      <body className="antialiased">
        {children}
      </body>
    </html>
  );
}
