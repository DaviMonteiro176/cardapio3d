"use client";

import Link from "next/link";
import { useState } from "react";
import { dividirConta, formatarReais } from "@/lib/dinheiro";
import type { Conta, PedidoVisao, StatusSessao } from "@/lib/pedidos";
import { enviar, NOMES_STATUS, useConsultaPeriodica } from "./cliente-api";

type Situacao = {
  mesa: { numero: number; restaurante: string };
  sessao: { id: number; status: StatusSessao } | null;
  pedidos: PedidoVisao[];
  conta: Conta | null;
  chamados: string[];
};

const CLASSE_STATUS: Record<string, string> = {
  aguardando_aprovacao: "alerta",
  recebido: "",
  preparando: "alerta",
  pronto: "ok",
  entregue: "ok",
  recusado: "perigo",
};

export default function AcompanharMesa({ token }: { token: string }) {
  const { dados, erro, semConexao, atualizar } = useConsultaPeriodica<Situacao>(`/api/mesa/${token}/situacao`, 5000);
  const [pessoas, setPessoas] = useState(1);
  const [enviando, setEnviando] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  async function chamar(tipo: "garcom" | "conta") {
    setEnviando(tipo);
    setAviso(null);
    try {
      await enviar(`/api/mesa/${token}/chamar`, { tipo });
      setAviso(tipo === "conta" ? "Pedido de conta enviado. O garçom já vem." : "O garçom foi chamado.");
      atualizar();
    } catch (e) {
      setAviso((e as Error).message);
    } finally {
      setEnviando(null);
    }
  }

  if (erro) {
    return (
      <main className="pagina">
        <p className="erro">{erro}</p>
      </main>
    );
  }
  if (!dados) {
    return (
      <main className="pagina">
        <p className="suave">Carregando…</p>
      </main>
    );
  }

  const { mesa, sessao, pedidos, conta, chamados } = dados;
  const partes = conta ? dividirConta(conta.total_centavos, pessoas) : [];

  return (
    <main className="pagina">
      <div className="topo">
        <h1>{mesa.restaurante}</h1>
        <span className="selo destaque">Mesa {mesa.numero}</span>
      </div>
      {semConexao && <p className="aviso">Sem conexão. Tentando de novo…</p>}

      <p>
        <Link href={`/m/${token}`}>Voltar ao cardápio</Link>
      </p>

      {!sessao && <p className="suave">Nenhum pedido aberto nesta mesa ainda.</p>}

      {sessao?.status === "aguardando_aprovacao" && (
        <p className="aviso">O garçom vai confirmar a sua mesa, e aí o pedido segue para a cozinha.</p>
      )}

      {pedidos.length > 0 && (
        <section>
          <h2>Pedidos</h2>
          <div className="lista">
            {pedidos.map((p) => (
              <div key={p.id} className="cartao">
                <div className="linha">
                  <strong>
                    {p.nome_cliente || "Pedido"}
                    {p.destino === "bar" && <span className="suave pequeno"> · bar</span>}
                  </strong>
                  <span className={`selo ${CLASSE_STATUS[p.status] ?? ""}`}>{NOMES_STATUS[p.status] ?? p.status}</span>
                </div>
                <ul style={{ margin: "6px 0 0", paddingLeft: 18 }}>
                  {p.itens.map((i, n) => (
                    <li key={n}>
                      {i.quantidade}× {i.nome}
                      {i.adicionais && <span className="pequeno"> + {i.adicionais}</span>}
                      {i.observacao && <span className="suave pequeno"> · {i.observacao}</span>}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </section>
      )}

      {conta && conta.itens.length > 0 && (
        <section>
          <h2>Conta da mesa</h2>
          <div className="cartao lista">
            {conta.itens.map((i) => (
              <div key={`${i.nome}-${i.preco_centavos}`} className="linha">
                <span>
                  {i.quantidade}× {i.nome}
                </span>
                <span>{formatarReais(i.total_centavos)}</span>
              </div>
            ))}
            <div className="linha suave">
              <span>Subtotal</span>
              <span>{formatarReais(conta.subtotal_centavos)}</span>
            </div>
            {conta.taxa_servico_centavos > 0 && (
              <div className="linha suave">
                <span>Serviço (10%, opcional)</span>
                <span>{formatarReais(conta.taxa_servico_centavos)}</span>
              </div>
            )}
            <div className="linha total">
              <span>Total</span>
              <span>{formatarReais(conta.total_centavos)}</span>
            </div>
            <div className="linha" style={{ alignItems: "center" }}>
              <span id="rotulo-pessoas">Dividir por</span>
              <span className="quantidade">
                <button aria-label="Menos uma pessoa" onClick={() => setPessoas((n) => Math.max(1, n - 1))}>
                  −
                </button>
                <strong aria-labelledby="rotulo-pessoas" aria-live="polite">{pessoas}</strong>
                <button aria-label="Mais uma pessoa" onClick={() => setPessoas((n) => Math.min(30, n + 1))}>
                  +
                </button>
              </span>
            </div>
            {pessoas > 1 && (
              <p className="suave pequeno" style={{ margin: 0 }}>
                {partes[0] === partes[partes.length - 1]
                  ? `${formatarReais(partes[0])} por pessoa`
                  : `${formatarReais(partes[0])} para ${partes.filter((x) => x === partes[0]).length} pessoa(s) e ${formatarReais(partes[partes.length - 1])} para as outras`}
              </p>
            )}
          </div>
          <p className="suave pequeno">O pagamento é feito no caixa ou com o garçom.</p>
        </section>
      )}

      {aviso && <p className="aviso">{aviso}</p>}

      {sessao && (
        <div className="barra-fixa">
          <div className="conteudo">
            <button disabled={enviando !== null || chamados.includes("garcom")} onClick={() => chamar("garcom")}>
              {chamados.includes("garcom") ? "Garçom chamado" : "Chamar garçom"}
            </button>
            <button
              className="primario"
              disabled={enviando !== null || sessao.status !== "aberta" || chamados.includes("conta")}
              onClick={() => chamar("conta")}
            >
              {chamados.includes("conta") ? "Conta pedida" : "Pedir a conta"}
            </button>
          </div>
        </div>
      )}
    </main>
  );
}
