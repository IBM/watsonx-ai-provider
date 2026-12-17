import type { NextConfig } from "next";
import path from "node:path";
import dotenv from "dotenv";

dotenv.config({ path: "../../.env", quiet: true });

const nextConfig: NextConfig = {
  // watsonx-ai-provider is linked from ../../package; Turbopack only resolves
  // files inside its root.
  turbopack: { root: path.join(__dirname, "../..") },
};

export default nextConfig;
