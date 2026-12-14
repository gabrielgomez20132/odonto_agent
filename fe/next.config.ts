import type { NextConfig } from "next";
import { config as loadEnv } from "dotenv";
import path from "node:path";

// El .env vive en la raiz del monorepo y lo comparten el frontend y la API.
loadEnv({ path: path.resolve(process.cwd(), "..", ".env") });

const nextConfig: NextConfig = {
  // Genera .next/standalone con un server.js y solo las dependencias que se
  // usan en runtime: es lo que copia la imagen de Docker.
  output: "standalone",
  // be/ expone el contrato (schemas Zod y tipos) como TypeScript sin compilar.
  transpilePackages: ["@odonto/be"],
  outputFileTracingRoot: path.resolve(process.cwd(), ".."),
  images: {
    remotePatterns: [],
  },
};

export default nextConfig;
