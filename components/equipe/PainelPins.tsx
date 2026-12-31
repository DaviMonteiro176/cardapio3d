"use client";

import { useState } from "react";
import { NOMES_PAPEL, type Papel } from "@/lib/papeis";
import { useConsultaPeriodica } from "../cliente-api";
import { usarAcao } from "./usarAcao";

type Dados = { papeis: { papel: Papel; tem_pin: boolean; alterado_em: string | null }[] };

const O_QUE_ABRE: Record<Papel, string> = {
  dono: "Abre tudo: cardápio, mesas, vendas e PINs.",
  garcom: "Abre a tela do garçom e as filas da cozinha e do bar. Aprova mesas, lança e entrega pedidos.",
  cozinha: "Abre as filas da cozinha e do bar. Avança os pedidos e marca o que acabou.",
  caixa: "Abre o caixa e a tela do garçom. Fecha contas.",
};

function FormPin({
  papel,
  ocupado,
  salvar,
}: {
  papel: Papel;
  ocupado: boolean;
  salvar: (pin: string) => Promise<boolean>;
}) {
  const [pin, setPin] = useState("");
  const [confirma, setConfirma] = useState("");
  const [aviso, setAviso] = useState<string | null>(null);
  const id = `pin-${papel}`;
  return (
    <form
      className="linha"
      style={{ gap: 6, flexWrap: "wrap", alignItems: "center" }}
      onSubmit={async (e) => {
        e.preventDefault();
        if (!/^\d{6,8}$/.test(pin)) return setAviso("Use de 6 a 8 números.");
        if (pin !== confirma) return setAviso("Os dois PINs não são iguais.");
        setAviso(null);
        if (await salvar(pin)) {
          setPin("");
          setConfirma("");
          setAviso("PIN salvo. Quem entrou com o PIN antigo precisa entrar de novo.");
        }
      }}
    >
      <label className="pequeno" htmlFor={id}>
        Novo PIN
      </label>
      <input id={id} type="password" inputMode="numeric" autoComplete="new-password" maxLength={8} value={pin} onChange={(e) => setPin(e.target.value)} style={{ maxWidth: 120 }} />
      <input aria-label="Repita o novo PIN" type="password" inputMode="numeric" autoComplete="new-password" maxLength={8} value={confirma} onChange={(e) => setConfirma(e.target.value)} placeholder="Repita" style={{ maxWidth: 120 }} />
      <button type="submit" disabled={ocupado}>
        Salvar
      </button>
      {aviso && <span className="pequeno">{aviso}</span>}
    </form>
  );
}

/** O dono cria, troca e apaga os PINs da equipe, e troca o próprio. */
export default function PainelPins({ slug }: { slug: string }) {
  const { dados, erro, atualizar } = useConsultaPeriodica<Dados>(`/api/equipe/${slug}/painel?visao=pins`, 30000);
  const { agir, ocupado, erro: erroAcao } = usarAcao(slug, atualizar);

  if (!dados) return <p className="suave">{erro ?? "Carregando…"}</p>;

  return (
    <section>
      <h2>PINs da equipe</h2>
      <p className="suave pequeno">
        Cada papel entra com o seu PIN e só vê as telas do seu trabalho. Trocar ou apagar um PIN tira do sistema quem
        entrou com o antigo.
      </p>
      {erroAcao && <p className="erro">{erroAcao}</p>}
      <div className="lista">
        {dados.papeis.map((p) => (
          <div key={p.papel} className="cartao">
            <div className="linha">
              <strong>{NOMES_PAPEL[p.papel]}</strong>
              <span className={`selo ${p.tem_pin ? "ok" : ""}`}>{p.tem_pin ? "Tem PIN" : "Sem PIN"}</span>
            </div>
            <p className="suave pequeno">{O_QUE_ABRE[p.papel]}</p>
            <FormPin papel={p.papel} ocupado={ocupado} salvar={async (pin) => (await agir({ acao: "definir_pin", papel: p.papel, pin })) !== null} />
            {p.tem_pin && (
              <button
                type="button"
                className="perigo"
                style={{ marginTop: 8 }}
                disabled={ocupado}
                onClick={() => {
                  if (confirm(`Apagar o PIN de ${NOMES_PAPEL[p.papel]}? Quem está usando sai do sistema.`)) {
                    agir({ acao: "remover_pin", papel: p.papel });
                  }
                }}
              >
                Apagar PIN
              </button>
            )}
          </div>
        ))}
        <div className="cartao">
          <div className="linha">
            <strong>{NOMES_PAPEL.dono}</strong>
            <span className="selo ok">Você</span>
          </div>
          <p className="suave pequeno">{O_QUE_ABRE.dono} Ao trocar, você entra de novo com o PIN novo.</p>
          <FormPin
            papel="dono"
            ocupado={ocupado}
            salvar={async (pin) => {
              const ok = (await agir({ acao: "definir_pin", papel: "dono", pin })) !== null;
              if (ok) window.location.href = `/equipe/${slug}`;
              return ok;
            }}
          />
        </div>
      </div>
    </section>
  );
}
