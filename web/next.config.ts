import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["@grpc/grpc-js", "@grpc/proto-loader", "pg", "pg-copy-streams"],
};

export default nextConfig;
