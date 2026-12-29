import { notFound, redirect } from "next/navigation";
import { buscarCardapio } from "@/lib/cardapio";
import { restauranteLogado } from "@/lib/servidor";
import CardapioCliente from "@/components/CardapioCliente";
import NavEquipe from "@/components/equipe/NavEquipe";

export const dynamic = "force-dynamic";

/** O garçom lança o pedido de uma mesa pela tela dele. */
export default async function LancarPedido({ params }: { params: Promise<{ slug: string; numero: string }> }) {
  const { slug, numero } = await params;
  const logado = await restauranteLogado(slug);
  if (!logado) redirect(`/equipe/${slug}`);
  const { db, restaurante } = logado;
  const n = Number(numero);
  if (!Number.isInteger(n) || n <= 0) notFound();
  const [mesa] = await db.query<{ token: string }>(
    "SELECT token FROM mesas WHERE restaurante_id = $1 AND numero = $2",
    [restaurante.id, n],
  );
  if (!mesa) notFound();
  const categorias = await buscarCardapio(db, restaurante.id);
  return (
    <>
      <div className="pagina-larga" style={{ paddingBottom: 0 }}>
        <NavEquipe slug={slug} nome={restaurante.nome} />
      </div>
      <CardapioCliente token={mesa.token} restaurante={restaurante.nome} mesa={n} categorias={categorias} modoGarcom={{ slug }} />
    </>
  );
}
