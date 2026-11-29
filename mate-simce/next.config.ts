import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // El artefacto standalone se genera solo para Docker; Vercel conserva su configuración.
  output: process.env.MATESIMCE_DOCKER_BUILD === "true" ? "standalone" : undefined,
  devIndicators: false,
  allowedDevOrigins: ["192.168.1.64", "192.168.1.8"],
};

export default nextConfig;
