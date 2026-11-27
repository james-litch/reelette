import type { NextConfig } from "next"

const nextConfig: NextConfig = {
  experimental: {
    agentUpgrade: "security",
  },
  images: {
    remotePatterns: [new URL("https://image.tmdb.org/t/p/**")],
  },
}

export default nextConfig
