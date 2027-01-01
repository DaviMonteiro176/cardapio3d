"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import type { PedidoVisao } from "@/lib/pedidos";
import { mesaParada } from "@/lib/tempo";
import { bipe, tempoDesde, useConsultaPeriodica } from "../cliente-api";
import { agruparPorMesa } from "./agrupar";
import LigarSom from "./LigarSom";
import { usarAcao } from "./usarAcao";

type MesaGarcom = {
  id: number;
  numero: number;
  token: string;
  sessao_id: number | null;
  sessao_status: string | null;
  ultimo_pedido_em: string | null;
  chamados: string[];
};

function parada(m: MesaGarcom, limite: number): boolean {
  return m.sessao_status === "aberta" && mesaParada(m.ultimo_pedido_em, m.chamados.includes("conta"), Date.now(), limite);
}
type Chamado = { id: number; tipo: string; criado_em: string; mesa: number; sessao_id: number };
type PedidoGarcom = PedidoVisao & { mesa: number; sessao_id: number; destino: "cozinha" | "bar" };
type Dados = { minutos_mesa_parada: number; mesas: MesaGarcom[]; chamados: Chamado[]; aprovacoes: PedidoGarcom[]; prontos: PedidoGarcom[] };

function classeMesa(m: MesaGarcom, limite: number): string {
  if (m.chamados.length > 0) return "mesa chamando";
  if (m.sessao_status === "aguardando_aprovacao") return "mesa aguardando";
  if (parada(m, limite)) return "mesa parada";
  if (m.sessao_status === "aberta") return "mesa ocupada";
  return "mesa";
}

function textoMesa(m: MesaGarcom, limite: number): string {
  if (m.chamados.includes("conta")) return "Pediu a conta";
  if (m.chamados.includes("garcom")) return "Chamando";
  if (m.sessao_status === "aguardando_aprovacao") return "Aprovar";
  if (parada(m, limite)) return `Sem pedido há ${tempoDesde(m.ultimo_pedido_em!)}`;
  if (m.sessao_status === "aberta") return "Ocupada";
  return "Livre";
}

export default function PainelGarcom({ slug }: { slug: string }) {
  const { dados, erro, semConexao, atualizar } = useConsultaPeriodica<Dados>(`/api/equipe/${slug}/painel?visao=garcom`, 3000);
  const { agir, ocupado, erro: erroAcao } = usarAcao(slug, atualizar);
  const vistos = useRef<string | null>(null);

  // Bipa quando aparece aviso novo: aprovação, prato pronto ou chamado.
  useEffect(() => {
    if (!dados) return;
    const chave = [
      ...dados.aprovacoes.map((p) => `a${p.sessao_id}`),
      ...dados.prontos.map((p) => `p${p.id}`),
      ...dados.chamados.map((c) => `c${c.id}`),
    ];
    if (vistos.current !== null) {
      const antes = new Set(vistos.current.split(","));
      if (chave.some((k) => !antes.has(k))) bipe();
    }
    vistos.current = chave.join(",");
  }, [dados]);

  if (!dados) return <p className="suave">{erro ?? "Carregando…"}</p>;

  const paradas = dados.mesas.filter((m) => parada(m, dados.minutos_mesa_parada));

  // Agrupa os pedidos aguardando por mesa (uma aprovação por sessão).
  const porSessao = new Map<number, PedidoGarcom[]>();
  for (const p of dados.aprovacoes) porSessao.set(p.sessao_id, [...(porSessao.get(p.sessao_id) ?? []), p]);

  return (
    <div className="colunas">
      <section>
        <p>
          <LigarSom />
        </p>
        {semConexao && <p className="aviso">Sem conexão. Tentando de novo…</p>}
        {erroAcao && <p className="erro">{erroAcao}</p>}

        <h2>Avisos</h2>
        {porSessao.size === 0 && dados.prontos.length === 0 && dados.chamados.length === 0 && paradas.length === 0 && (
          <p className="suave">Nada pendente.</p>
        )}
        <div className="lista">
          {[...porSessao.entries()].map(([sessaoId, pedidos]) => (
            <div key={`a${sessaoId}`} className="cartao">
              <div className="linha">
                <strong>Mesa {pedidos[0].mesa}: confirmar mesa nova</strong>
                <span className="selo alerta">há {tempoDesde(pedidos[0].criado_em)}</span>
              </div>
              <p className="pequeno suave">
                Confira se há gente na mesa antes de liberar o pedido para a cozinha.
              </p>
              <ul style={{ paddingLeft: 18 }}>
                {pedidos.flatMap((p) => p.itens.map((i, n) => (
                  <li key={`${p.id}-${n}`}>
                    {i.quantidade}× {i.nome} {p.nome_cliente && <span className="suave pequeno">({p.nome_cliente})</span>}
                  </li>
                )))}
              </ul>
              <div style={{ display: "flex", gap: 8 }}>
                <button className="primario" style={{ flex: 1 }} disabled={ocupado} onClick={() => agir({ acao: "aprovar_mesa", sessaoId })}>
                  Confirmar e mandar para a cozinha
                </button>
                <button className="perigo" disabled={ocupado} onClick={() => agir({ acao: "recusar_mesa", sessaoId })}>
                  Recusar
                </button>
              </div>
            </div>
          ))}

          {agruparPorMesa(dados.prontos).map((g) => (
            <div key={`p${g.pedidos.map((p) => p.id).join("-")}`} className="cartao">
              <div className="linha">
                <strong>Mesa {g.mesa}: pronto para levar</strong>
                <span className="selo ok">Pronto</span>
              </div>
              {g.pedidos.map((p) => (
                <p key={p.id} className="pequeno" style={{ margin: "4px 0" }}>
                  <strong>{p.destino === "bar" ? "Bar" : "Cozinha"}:</strong> {p.itens.map((i) => `${i.quantidade}× ${i.nome}`).join(", ")}
                </p>
              ))}
              <button
                className="primario"
                style={{ width: "100%" }}
                disabled={ocupado}
                onClick={() => agir({ acao: "entregar_pedidos", pedidoIds: g.pedidos.map((p) => p.id) })}
              >
                {g.pedidos.length > 1 ? "Entreguei tudo na mesa" : "Entreguei na mesa"}
              </button>
            </div>
          ))}

          {paradas.map((m) => (
            <div key={`parada${m.id}`} className="cartao">
              <strong>Mesa {m.numero}: sem pedido há {tempoDesde(m.ultimo_pedido_em!)}</strong>
              <p className="pequeno suave" style={{ marginBottom: 0 }}>
                Passe na mesa para ver se precisam de algo ou se já querem a conta.
              </p>
            </div>
          ))}

          {dados.chamados.map((c) => (
            <div key={`c${c.id}`} className="cartao linha" style={{ alignItems: "center" }}>
              <span>
                <strong>Mesa {c.mesa}</strong> {c.tipo === "conta" ? "pediu a conta" : "chamou"}
                <span className="suave pequeno"> · há {tempoDesde(c.criado_em)}</span>
              </span>
              <button disabled={ocupado} onClick={() => agir({ acao: "atender_chamado", chamadoId: c.id })}>
                Atendido
              </button>
            </div>
          ))}
        </div>
      </section>

      <section>
        <h2>Mesas</h2>
        <div className="mesas">
          {dados.mesas.map((m) => (
            <Link key={m.id} href={`/equipe/${slug}/mesa/${m.numero}`} className={classeMesa(m, dados.minutos_mesa_parada)} style={{ textDecoration: "none", color: "inherit" }}>
              <strong style={{ fontSize: "1.3rem" }}>{m.numero}</strong>
              <div className="pequeno">{textoMesa(m, dados.minutos_mesa_parada)}</div>
            </Link>
          ))}
        </div>
        <p className="suave pequeno">Toque numa mesa para lançar o pedido de quem não quer usar o celular. Ele vai direto para a cozinha.</p>
      </section>
    </div>
  );
}
