"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { NOMES_PAPEL, podeVer, type Papel } from "@/lib/papeis";

const LINKS = [
  ["cozinha", "Cozinha"],
  ["bar", "Bar"],
  ["garcom", "Garçom"],
  ["caixa", "Caixa"],
  ["cardapio", "Cardápio"],
  ["mesas", "Mesas"],
  ["vendas", "Vendas"],
  ["pins", "PINs"],
] as const;

export default function NavEquipe({ slug, nome, papel }: { slug: string; nome: string; papel: Papel }) {
  const caminho = usePathname();
  const router = useRouter();

  async function sair() {
    await fetch(`/api/equipe/${slug}/sair`, { method: "POST" });
    router.push(`/equipe/${slug}`);
    router.refresh();
  }

  return (
    <header style={{ marginBottom: 16 }}>
      <div className="topo">
        <h1>
          <Link href={`/equipe/${slug}`} style={{ color: "inherit", textDecoration: "none" }}>
            {nome}
          </Link>
        </h1>
        <span style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <span className="selo">{NOMES_PAPEL[papel]}</span>
          <button onClick={sair}>Sair</button>
        </span>
      </div>
      <nav className="abas" aria-label="Áreas da equipe">
        {LINKS.filter(([href]) => podeVer(papel, href)).map(([href, rotulo]) => {
          const ativo = caminho?.endsWith(`/${href}`);
          return (
            <Link
              key={href}
              href={`/equipe/${slug}/${href}`}
              style={ativo ? { background: "var(--destaque)", color: "#fff", borderColor: "var(--destaque)" } : undefined}
            >
              {rotulo}
            </Link>
          );
        })}
      </nav>
    </header>
  );
}
