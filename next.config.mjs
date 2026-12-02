/** @type {import('next').NextConfig} */
const nextConfig = {
  experimental: {
    serverComponentsExternalPackages: ["pdf-parse", "mammoth"],
    // 탭 간 왕복 시 클라이언트 라우터 캐시를 재사용해 즉시 전환한다.
    staleTimes: {
      dynamic: 30,
      static: 180,
    },
  },
  images: {
    remotePatterns: [],
  },
};

export default nextConfig;
