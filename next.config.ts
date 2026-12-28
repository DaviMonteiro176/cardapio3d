import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // O PGlite (Postgres local) carrega arquivos próprios e não deve ser empacotado.
  serverExternalPackages: ["@electric-sql/pglite"],
};

export default nextConfig;
