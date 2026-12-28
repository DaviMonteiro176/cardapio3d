"use client";

import { useState } from "react";
import type { Categoria } from "@/lib/cardapio";
import { formatarReais, lerPreco } from "@/lib/dinheiro";
import { useConsultaPeriodica } from "../cliente-api";
import { usarAcao } from "./usarAcao";

export default function PainelCardapio({ slug }: { slug: string }) {
  const { dados, erro, atualizar } = useConsultaPeriodica<{ categorias: Categoria[] }>(`/api/equipe/${slug}/painel?visao=dono`, 15000);
  const { agir, ocupado, erro: erroAcao } = usarAcao(slug, atualizar);
  const [novo, setNovo] = useState({ categoriaId: "", nome: "", descricao: "", preco: "", serve: "1", diametroCm: "" });
  const [erroForm, setErroForm] = useState<string | null>(null);

  if (!dados) return <p className="suave">{erro ?? "Carregando…"}</p>;

  async function criar(e: React.FormEvent) {
    e.preventDefault();
    setErroForm(null);
    const precoCentavos = lerPreco(novo.preco);
    if (precoCentavos === null) {
      setErroForm("Preço inválido. Use, por exemplo, 32,50.");
      return;
    }
    const r = await agir({
      acao: "criar_prato",
      categoriaId: Number(novo.categoriaId),
      nome: novo.nome,
      descricao: novo.descricao,
      precoCentavos,
      serve: novo.serve,
      diametroCm: novo.diametroCm,
    });
    if (r) setNovo({ ...novo, nome: "", descricao: "", preco: "", diametroCm: "" });
  }

  return (
    <div className="colunas">
      <section>
        {erroAcao && <p className="erro">{erroAcao}</p>}
        {dados.categorias.map((c) => (
          <div key={c.id}>
            <h2>{c.nome}</h2>
            <div className="lista">
              {c.pratos.map((p) => (
                <div key={p.id} className="cartao linha" style={{ alignItems: "center", opacity: p.disponivel ? 1 : 0.6 }}>
                  <span>
                    <strong>{p.nome}</strong> · {formatarReais(p.preco_centavos)}
                    <br />
                    <span className="suave pequeno">
                      Serve {p.serve}
                      {p.diametro_cm ? ` · ${p.diametro_cm} cm` : ""}
                      {p.modelo_glb_url ? " · tem 3D" : ""}
                    </span>
                  </span>
                  <button disabled={ocupado} onClick={() => agir({ acao: "alternar_prato", pratoId: p.id })}>
                    {p.disponivel ? "Acabou" : "Voltou"}
                  </button>
                </div>
              ))}
            </div>
          </div>
        ))}
      </section>
      <section>
        <h2>Novo prato</h2>
        <form onSubmit={criar} className="cartao lista">
          <select required value={novo.categoriaId} onChange={(e) => setNovo({ ...novo, categoriaId: e.target.value })}>
            <option value="">Categoria</option>
            {dados.categorias.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nome}
              </option>
            ))}
          </select>
          <input required placeholder="Nome" maxLength={80} value={novo.nome} onChange={(e) => setNovo({ ...novo, nome: e.target.value })} />
          <input placeholder="Descrição" maxLength={300} value={novo.descricao} onChange={(e) => setNovo({ ...novo, descricao: e.target.value })} />
          <input required placeholder="Preço (ex.: 32,50)" inputMode="decimal" value={novo.preco} onChange={(e) => setNovo({ ...novo, preco: e.target.value })} />
          <div style={{ display: "flex", gap: 8 }}>
            <input type="number" min={1} placeholder="Serve" value={novo.serve} onChange={(e) => setNovo({ ...novo, serve: e.target.value })} />
            <input type="number" min={1} placeholder="Diâmetro (cm)" value={novo.diametroCm} onChange={(e) => setNovo({ ...novo, diametroCm: e.target.value })} />
          </div>
          {erroForm && <p className="erro" style={{ margin: 0 }}>{erroForm}</p>}
          <button className="primario" disabled={ocupado}>
            Adicionar prato
          </button>
        </form>
        <p className="suave pequeno">Fotos e modelos 3D dos pratos chegam numa próxima etapa.</p>
      </section>
    </div>
  );
}
