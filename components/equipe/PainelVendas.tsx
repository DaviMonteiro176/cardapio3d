"use client";

import { useState } from "react";
import { formatarReais } from "@/lib/dinheiro";
import { useConsultaPeriodica } from "../cliente-api";
import { usarAcao } from "./usarAcao";

type Vendas = {
  data: string;
  hora_virada: number;
  total_centavos: number;
  mesas_fechadas: number;
  ticket_medio_centavos: number;
  por_forma: { forma: string; mesas: number; total_centavos: number }[];
  pratos: { nome: string; quantidade: number; total_centavos: number }[];
  preparo_medio_minutos: number | null;
  pedidos_com_preparo: number;
  preparo_por_fila: { destino: "cozinha" | "bar"; minutos: number; pedidos: number }[];
  preparo_por_prato: { nome: string; minutos: number; pedidos: number }[];
};

const FORMAS: Record<string, string> = { pix: "Pix", cartao: "Cartão", dinheiro: "Dinheiro", outro: "Outro" };

export default function PainelVendas({ slug }: { slug: string }) {
  const [data, setData] = useState("");
  const url = `/api/equipe/${slug}/painel?visao=vendas${data ? `&data=${data}` : ""}`;
  const { dados, erro, atualizar } = useConsultaPeriodica<Vendas>(url, 30000);
  const { agir, ocupado, erro: erroAcao } = usarAcao(slug, atualizar);

  return (
    <section>
      <div className="linha" style={{ alignItems: "center", marginBottom: 12 }}>
        <h2 style={{ margin: 0 }}>Vendas do dia</h2>
        <input
          type="date"
          aria-label="Dia"
          value={data || dados?.data || ""}
          onChange={(e) => setData(e.target.value)}
          style={{ width: "auto" }}
        />
      </div>
      {dados && (
        <p className="linha pequeno" style={{ gap: 12, flexWrap: "wrap", alignItems: "center" }}>
          <label style={{ display: "inline-flex", gap: 6, alignItems: "center" }}>
            O dia de trabalho vira às
            <select
              value={dados.hora_virada}
              disabled={ocupado}
              onChange={(e) => agir({ acao: "definir_virada", hora: Number(e.target.value) })}
              style={{ width: "auto" }}
            >
              {Array.from({ length: 13 }, (_, h) => (
                <option key={h} value={h}>
                  {h === 0 ? "meia-noite" : `${h}h`}
                </option>
              ))}
            </select>
          </label>
          <span className="suave">
            {dados.hora_virada > 0
              ? `O que acontece até as ${dados.hora_virada}h conta no dia anterior.`
              : "Cada dia vai de meia-noite a meia-noite."}
          </span>
          <a href={`/api/equipe/${slug}/vendas-csv?data=${dados.data}`} download>
            Baixar planilha do dia
          </a>
        </p>
      )}
      {erroAcao && <p className="erro">{erroAcao}</p>}
      {erro && <p className="erro">{erro}</p>}
      {!dados ? (
        <p className="suave">Carregando…</p>
      ) : (
        <>
          <div className="grade">
            <div className="cartao">
              <span className="suave pequeno">Total recebido</span>
              <div className="total">{formatarReais(dados.total_centavos)}</div>
            </div>
            <div className="cartao">
              <span className="suave pequeno">Mesas fechadas</span>
              <div className="total">{dados.mesas_fechadas}</div>
            </div>
            <div className="cartao">
              <span className="suave pequeno">Ticket médio por mesa</span>
              <div className="total">{formatarReais(dados.ticket_medio_centavos)}</div>
            </div>
            <div className="cartao">
              <span className="suave pequeno">Tempo médio até o prato ficar pronto</span>
              <div className="total">{dados.preparo_medio_minutos === null ? "Sem dados" : `${dados.preparo_medio_minutos} min`}</div>
              {dados.pedidos_com_preparo > 0 && <span className="suave pequeno">{dados.pedidos_com_preparo} pedidos</span>}
              {dados.preparo_por_fila.length > 1 && (
                <div className="suave pequeno">
                  {dados.preparo_por_fila
                    .map((f) => `${f.destino === "bar" ? "Bar" : "Cozinha"}: ${f.minutos} min`)
                    .join(" · ")}
                </div>
              )}
            </div>
          </div>

          {dados.preparo_por_prato.length > 1 && (
            <div style={{ marginTop: 16 }}>
              <h3>Pratos que mais demoraram</h3>
              <p className="suave pequeno">
                Tempo médio do pedido em que o prato veio, da entrada na fila até ficar pronto.
              </p>
              <div className="lista">
                {dados.preparo_por_prato.map((f) => (
                  <div key={f.nome} className="cartao linha">
                    <span>
                      {f.nome} <span className="suave pequeno">· {f.pedidos} pedido(s)</span>
                    </span>
                    <strong>{f.minutos} min</strong>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="colunas" style={{ marginTop: 16 }}>
            <div>
              <h3>Por forma de pagamento</h3>
              {dados.por_forma.length === 0 && <p className="suave">Nenhuma mesa fechada neste dia.</p>}
              <div className="lista">
                {dados.por_forma.map((f) => (
                  <div key={f.forma} className="cartao linha">
                    <span>
                      {FORMAS[f.forma] ?? f.forma} <span className="suave pequeno">· {f.mesas} mesa(s)</span>
                    </span>
                    <strong>{formatarReais(f.total_centavos)}</strong>
                  </div>
                ))}
              </div>
            </div>
            <div>
              <h3>Pratos mais pedidos</h3>
              {dados.pratos.length === 0 && <p className="suave">Nenhum pedido neste dia.</p>}
              <div className="lista">
                {dados.pratos.map((p, i) => (
                  <div key={p.nome} className="cartao linha">
                    <span>
                      {i + 1}. {p.nome} <span className="suave pequeno">· {p.quantidade}×</span>
                    </span>
                    <span>{formatarReais(p.total_centavos)}</span>
                  </div>
                ))}
              </div>
              <p className="suave pequeno">O valor dos pratos não inclui a taxa de serviço.</p>
            </div>
          </div>
        </>
      )}
    </section>
  );
}
