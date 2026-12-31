import { redirect } from "next/navigation";
import { restauranteLogado } from "@/lib/servidor";
import NavEquipe from "@/components/equipe/NavEquipe";
import PainelCardapio from "@/components/equipe/PainelCardapio";

export const dynamic = "force-dynamic";

export default async function Pagina({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const logado = await restauranteLogado(slug, "cardapio");
  if (!logado) redirect(`/equipe/${slug}`);
  return (
    <main className="pagina-larga">
      <NavEquipe slug={slug} nome={logado.restaurante.nome} papel={logado.papel} />
      <PainelCardapio slug={slug} />
    </main>
  );
}
