"use client";

import { useEffect, useRef } from "react";
import type { PedidoVisao } from "@/lib/pedidos";
import { bipe, NOMES_STATUS, tempoDesde, useConsultaPeriodica } from "../cliente-api";
import LigarSom from "./LigarSom";
import { usarAcao } from "./usarAcao";

type PedidoCozinha = PedidoVisao & { mesa: number; observacao: string };

const PROXIMO: Record<string, { status: string; rotulo: string }> = {
  recebido: { status: "preparando", rotulo: "Começar a preparar" },
  preparando: { status: "pronto", rotulo: "Marcar como pronto" },
};

/** Fila de preparo. A mesma tela serve à cozinha e ao bar. */
export default function PainelCozinha({ slug, destino = "cozinha" }: { slug: string; destino?: "cozinha" | "bar" }) {
  const { dados, erro, semConexao, atualizar } = useConsultaPeriodica<{ pedidos: PedidoCozinha[] }>(
    `/api/equipe/${slug}/painel?visao=${destino}`,
    3000,
  );
  const { agir, ocupado, erro: erroAcao } = usarAcao(slug, atualizar);
  const vistos = useRef<Set<number> | null>(null);

  // Bipa quando chega pedido novo (não na primeira carga).
  useEffect(() => {
    if (!dados) return;
    const ids = new Set(dados.pedidos.map((p) => p.id));
    if (vistos.current && [...ids].some((id) => !vistos.current!.has(id))) bipe();
    vistos.current = ids;
  }, [dados]);

  const pedidos = dados?.pedidos.filter((p) => p.status !== "pronto") ?? [];
  const prontos = dados?.pedidos.filter((p) => p.status === "pronto") ?? [];

  return (
    <section>
      <p>
        <LigarSom />
      </p>
      {semConexao && <p className="aviso">Sem conexão com o servidor. Os pedidos novos podem não aparecer até voltar.</p>}
      {(erro || erroAcao) && <p className="erro">{erro ?? erroAcao}</p>}
      <h2>{destino === "bar" ? "Bar: para preparar" : "Para preparar"} ({pedidos.length})</h2>
      {dados && pedidos.length === 0 && <p className="suave">Nenhum pedido na fila.</p>}
      <div className="grade">
        {pedidos.map((p) => (
          <div key={p.id} className="cartao">
            <div className="linha">
              <strong style={{ fontSize: "1.2rem" }}>Mesa {p.mesa}</strong>
              <span className="suave pequeno">há {tempoDesde(p.criado_em)}</span>
            </div>
            <div className="linha pequeno">
              <span className="suave">{p.nome_cliente || "Sem nome"}</span>
              <span className={`selo ${p.status === "preparando" ? "alerta" : ""}`}>{NOMES_STATUS[p.status]}</span>
            </div>
            <ul style={{ paddingLeft: 18 }}>
              {p.itens.map((i, n) => (
                <li key={n} style={{ fontSize: "1.05rem" }}>
                  <strong>{i.quantidade}×</strong> {i.nome}
                  {i.adicionais && <div className="pequeno"><strong>+ {i.adicionais}</strong></div>}
                  {i.observacao && <div className="erro pequeno">{i.observacao}</div>}
                </li>
              ))}
            </ul>
            {p.observacao && <p className="erro pequeno">{p.observacao}</p>}
            <div style={{ display: "flex", gap: 8 }}>
              {PROXIMO[p.status] && (
                <button
                  className="primario"
                  style={{ flex: 1 }}
                  disabled={ocupado}
                  onClick={() => agir({ acao: "avancar_pedido", pedidoId: p.id, status: PROXIMO[p.status].status })}
                >
                  {PROXIMO[p.status].rotulo}
                </button>
              )}
              {p.status === "recebido" && (
                <button
                  className="perigo"
                  disabled={ocupado}
                  onClick={() => {
                    if (confirm(`Recusar o pedido da mesa ${p.mesa}?`)) agir({ acao: "avancar_pedido", pedidoId: p.id, status: "recusado" });
                  }}
                >
                  Recusar
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
      {prontos.length > 0 && (
        <>
          <h2>Prontos, esperando o garçom ({prontos.length})</h2>
          <div className="lista">
            {prontos.map((p) => (
              <div key={p.id} className="cartao linha">
                <span>
                  <strong>Mesa {p.mesa}</strong> · {p.itens.map((i) => `${i.quantidade}× ${i.nome}`).join(", ")}
                </span>
                <span className="selo ok">Pronto</span>
              </div>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
