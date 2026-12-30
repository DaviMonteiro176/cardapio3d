import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // O PGlite (Postgres local) carrega arquivos próprios e não deve ser empacotado.
  serverExternalPackages: ["@electric-sql/pglite"],
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: "/:caminho*",
        headers: [
          // Nenhum site pode abrir o sistema dentro de um quadro (evita clique enganado no painel da equipe).
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          // A câmera é usada pela realidade aumentada; microfone e localização não são usados.
          { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=()" },
        ],
      },
    ];
  },
};

export default nextConfig;
