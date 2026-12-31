"use client";

import { useState } from "react";
import { formatarReais } from "@/lib/dinheiro";
import type { Conta } from "@/lib/pedidos";
import { mesaParada } from "@/lib/tempo";
import { tempoDesde, useConsultaPeriodica } from "../cliente-api";
import { usarAcao } from "./usarAcao";

type SessaoCaixa = { id: number; mesa: number; aberta_em: string; pediu_conta: boolean; ultimo_pedido_em: string | null; conta: Conta };

const FORMAS = [
  ["pix", "Pix"],
  ["cartao", "Cartão"],
  ["dinheiro", "Dinheiro"],
  ["outro", "Outro"],
] as const;

export default function PainelCaixa({ slug }: { slug: string }) {
  const { dados, erro, semConexao, atualizar } = useConsultaPeriodica<{ sessoes: SessaoCaixa[]; minutos_mesa_parada: number }>(
    `/api/equipe/${slug}/painel?visao=caixa`,
    4000,
  );
  const { agir, ocupado, erro: erroAcao } = usarAcao(slug, atualizar);
  const [forma, setForma] = useState<Record<number, string>>({});

  if (!dados) return <p className="suave">{erro ?? "Carregando…"}</p>;
  const sessoes = [...dados.sessoes].sort((a, b) => Number(b.pediu_conta) - Number(a.pediu_conta) || a.mesa - b.mesa);

  return (
    <section>
      {semConexao && <p className="aviso">Sem conexão. Tentando de novo…</p>}
      {erroAcao && <p className="erro">{erroAcao}</p>}
      <h2>Contas abertas ({sessoes.length})</h2>
      {sessoes.length === 0 && <p className="suave">Nenhuma mesa aberta.</p>}
      <div className="grade">
        {sessoes.map((s) => (
          <div key={s.id} className="cartao lista">
            <div className="linha">
              <strong style={{ fontSize: "1.2rem" }}>Mesa {s.mesa}</strong>
              {s.pediu_conta ? (
                <span className="selo destaque">Pediu a conta</span>
              ) : mesaParada(s.ultimo_pedido_em, false, Date.now(), dados.minutos_mesa_parada) ? (
                <span className="selo alerta">Sem pedido há {tempoDesde(s.ultimo_pedido_em!)}</span>
              ) : (
                <span className="suave pequeno">aberta há {tempoDesde(s.aberta_em)}</span>
              )}
            </div>
            {s.conta.itens.map((i) => (
              <div key={`${i.nome}-${i.preco_centavos}`} className="linha pequeno">
                <span>{i.quantidade}× {i.nome}</span>
                <span>{formatarReais(i.total_centavos)}</span>
              </div>
            ))}
            {s.conta.taxa_servico_centavos > 0 && (
              <div className="linha pequeno suave">
                <span>Serviço (10%)</span>
                <span>{formatarReais(s.conta.taxa_servico_centavos)}</span>
              </div>
            )}
            <div className="linha total">
              <span>Total</span>
              <span>{formatarReais(s.conta.total_centavos)}</span>
            </div>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {FORMAS.map(([valor, rotulo]) => (
                <button
                  key={valor}
                  onClick={() => setForma((f) => ({ ...f, [s.id]: valor }))}
                  style={forma[s.id] === valor ? { background: "var(--texto)", color: "#fff" } : undefined}
                  aria-pressed={forma[s.id] === valor}
                >
                  {rotulo}
                </button>
              ))}
            </div>
            <button
              className="primario"
              disabled={ocupado || !forma[s.id]}
              onClick={() => {
                if (confirm(`Fechar a mesa ${s.mesa} com ${formatarReais(s.conta.total_centavos)}?`)) {
                  agir({ acao: "fechar_conta", sessaoId: s.id, formaPagamento: forma[s.id], totalEsperadoCentavos: s.conta.total_centavos });
                }
              }}
            >
              Pago, liberar a mesa
            </button>
          </div>
        ))}
      </div>
    </section>
  );
}
