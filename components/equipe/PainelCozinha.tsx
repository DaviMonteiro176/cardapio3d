"use client";

import { useEffect, useRef, useState } from "react";
import type { PedidoVisao } from "@/lib/pedidos";
import { bipe, NOMES_STATUS, tempoDesde, useConsultaPeriodica } from "../cliente-api";
import LigarSom from "./LigarSom";
import ManterTelaAcesa from "./ManterTelaAcesa";
import { usarAcao } from "./usarAcao";

type PedidoCozinha = PedidoVisao & { mesa: number; observacao: string; outra_fila: string | null };

/** Frase sobre a outra metade do envio (bebida para a cozinha, comida para o bar). */
function textoOutraFila(destino: "cozinha" | "bar", status: string | null): string | null {
  if (!status || status === "recusado" || status === "entregue") return null;
  const oque = destino === "cozinha" ? "A bebida" : "A comida";
  if (status === "pronto") return `${oque} desta mesa já está pronta`;
  return `${oque} desta mesa está ${status === "preparando" ? "em preparo" : "na fila"}`;
}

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
  // Mesas com pedido novo: a faixa pisca por alguns segundos, para quem não ouviu o bipe.
  const [novas, setNovas] = useState<number[]>([]);

  // Bipa e pisca quando chega pedido novo (não na primeira carga).
  useEffect(() => {
    if (!dados) return;
    const ids = new Set(dados.pedidos.map((p) => p.id));
    const chegaram = vistos.current ? dados.pedidos.filter((p) => !vistos.current!.has(p.id)) : [];
    vistos.current = ids;
    if (chegaram.length === 0) return;
    bipe();
    setNovas([...new Set(chegaram.map((p) => p.mesa))]);
  }, [dados]);

  // A faixa some 8 segundos depois do último pedido novo (a consulta a cada 3 s não reinicia a conta).
  useEffect(() => {
    if (novas.length === 0) return;
    const t = window.setTimeout(() => setNovas([]), 8000);
    return () => window.clearTimeout(t);
  }, [novas]);

  const pedidos = dados?.pedidos.filter((p) => p.status !== "pronto") ?? [];
  const prontos = dados?.pedidos.filter((p) => p.status === "pronto") ?? [];

  return (
    <section>
      <p style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        <LigarSom />
        <ManterTelaAcesa />
      </p>
      {novas.length > 0 && (
        <p className="aviso piscando" role="status">
          Pedido novo: mesa {novas.join(", ")}
        </p>
      )}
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
            {textoOutraFila(destino, p.outra_fila) && (
              <p
                className={`pequeno ${p.outra_fila === "pronto" ? "" : "suave"}`}
                style={{ margin: "4px 0", color: p.outra_fila === "pronto" ? "var(--ok)" : undefined, fontWeight: p.outra_fila === "pronto" ? 600 : undefined }}
              >
                {textoOutraFila(destino, p.outra_fila)}
              </p>
            )}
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
