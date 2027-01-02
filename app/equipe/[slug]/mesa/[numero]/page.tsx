import { notFound, redirect } from "next/navigation";
import { buscarCardapio } from "@/lib/cardapio";
import { calcularConta, sessaoAtiva, ultimaRodada } from "@/lib/pedidos";
import { rodadaParaCarrinho } from "@/components/carrinho";
import { formatarReais } from "@/lib/dinheiro";
import { restauranteLogado } from "@/lib/servidor";
import CardapioCliente from "@/components/CardapioCliente";
import NavEquipe from "@/components/equipe/NavEquipe";

export const dynamic = "force-dynamic";

/** O garçom lança o pedido de uma mesa pela tela dele. */
export default async function LancarPedido({ params }: { params: Promise<{ slug: string; numero: string }> }) {
  const { slug, numero } = await params;
  const logado = await restauranteLogado(slug, "garcom");
  if (!logado) redirect(`/equipe/${slug}`);
  const { db, restaurante } = logado;
  const n = Number(numero);
  if (!Number.isInteger(n) || n <= 0) notFound();
  const [mesa] = await db.query<{ id: number; token: string }>(
    "SELECT id, token FROM mesas WHERE restaurante_id = $1 AND numero = $2",
    [restaurante.id, n],
  );
  if (!mesa) notFound();
  const categorias = await buscarCardapio(db, restaurante.id);
  // O garçom vê o que a mesa já pediu antes de lançar mais, para não repetir a rodada.
  const sessao = await sessaoAtiva(db, mesa.id);
  const conta = sessao ? await calcularConta(db, sessao.id, restaurante.taxa_servico) : null;
  const rodada = sessao ? rodadaParaCarrinho(await ultimaRodada(db, sessao.id), categorias) : [];
  return (
    <>
      <div className="pagina-larga" style={{ paddingBottom: 0 }}>
        <NavEquipe slug={slug} nome={restaurante.nome} papel={logado.papel} />
        <section className="cartao" aria-label={`O que a mesa ${n} já pediu`}>
          {!conta || conta.itens.length === 0 ? (
            <p className="suave">A mesa {n} ainda não pediu nada.</p>
          ) : (
            <>
              <h2 style={{ marginTop: 0 }}>Mesa {n} já pediu</h2>
              {sessao?.status === "aguardando_aprovacao" && (
                <p className="erro pequeno">A mesa espera aprovação. O seu pedido aprova a mesa.</p>
              )}
              <ul>
                {conta.itens.map((i) => (
                  <li key={`${i.nome}-${i.preco_centavos}`}>
                    {i.quantidade}× {i.nome} <span className="suave">{formatarReais(i.total_centavos)}</span>
                  </li>
                ))}
              </ul>
              <p>
                <strong>Total até agora: {formatarReais(conta.total_centavos)}</strong>
                {conta.taxa_servico_centavos > 0 && <span className="suave pequeno"> (com 10% de serviço)</span>}
              </p>
            </>
          )}
        </section>
      </div>
      <CardapioCliente token={mesa.token} restaurante={restaurante.nome} mesa={n} categorias={categorias} modoGarcom={{ slug, ultimaRodada: rodada }} />
    </>
  );
}
