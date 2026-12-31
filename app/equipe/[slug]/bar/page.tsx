import { redirect } from "next/navigation";
import { restauranteLogado } from "@/lib/servidor";
import NavEquipe from "@/components/equipe/NavEquipe";
import PainelCozinha from "@/components/equipe/PainelCozinha";

export const dynamic = "force-dynamic";

export default async function Pagina({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const logado = await restauranteLogado(slug, "bar");
  if (!logado) redirect(`/equipe/${slug}`);
  return (
    <main className="pagina-larga">
      <NavEquipe slug={slug} nome={logado.restaurante.nome} papel={logado.papel} />
      <PainelCozinha slug={slug} destino="bar" />
    </main>
  );
}
