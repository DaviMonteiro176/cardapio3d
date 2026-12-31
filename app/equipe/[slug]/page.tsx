import Link from "next/link";
import { notFound } from "next/navigation";
import { getDb } from "@/lib/db";
import { buscarRestaurantePorSlug } from "@/lib/equipe";
import { restauranteLogado } from "@/lib/servidor";
import LoginEquipe from "@/components/equipe/LoginEquipe";
import NavEquipe from "@/components/equipe/NavEquipe";

export const dynamic = "force-dynamic";

const AREAS = [
  { href: "cozinha", nome: "Cozinha", texto: "Fila de pedidos para preparar." },
  { href: "bar", nome: "Bar", texto: "Fila das bebidas e do que mais o dono mandar para o bar." },
  { href: "garcom", nome: "Garçom", texto: "Mesas, aprovações, pratos prontos e chamados." },
  { href: "caixa", nome: "Caixa", texto: "Contas abertas e fechamento das mesas." },
  { href: "cardapio", nome: "Cardápio", texto: "Pratos, preços e o que acabou." },
  { href: "mesas", nome: "Mesas e QR codes", texto: "Cadastrar mesas e imprimir os QR codes." },
  { href: "vendas", nome: "Vendas do dia", texto: "Total, formas de pagamento, pratos mais pedidos e tempo de preparo." },
];

export default async function PainelEquipe({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const db = await getDb();
  let restaurante;
  try {
    restaurante = await buscarRestaurantePorSlug(db, slug);
  } catch {
    notFound();
  }
  const logado = await restauranteLogado(slug);
  if (!logado) {
    return (
      <main className="pagina">
        <h1>{restaurante.nome}</h1>
        <LoginEquipe slug={slug} />
      </main>
    );
  }
  return (
    <main className="pagina-larga">
      <NavEquipe slug={slug} nome={restaurante.nome} />
      <div className="grade">
        {AREAS.map((a) => (
          <Link key={a.href} href={`/equipe/${slug}/${a.href}`} className="cartao" style={{ textDecoration: "none", color: "inherit" }}>
            <strong>{a.nome}</strong>
            <p className="suave pequeno" style={{ marginBottom: 0 }}>
              {a.texto}
            </p>
          </Link>
        ))}
      </div>
    </main>
  );
}
