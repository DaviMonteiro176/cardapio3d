"use client";

import dynamic from "next/dynamic";
import { useState } from "react";
import { foraDeEscala } from "@/lib/medida";
import type { Categoria, Prato } from "@/lib/cardapio";
import { formatarReais, lerPreco } from "@/lib/dinheiro";
import { useConsultaPeriodica } from "../cliente-api";
import { usarAcao } from "./usarAcao";
import EnviarFoto from "./EnviarFoto";
import EnviarModelo from "./EnviarModelo";

const VerNaMesa = dynamic(() => import("../VerNaMesa"), { ssr: false });

/** Prévia do modelo 3D e a medida dele comparada com o diâmetro cadastrado. */
function PreviaModelo({
  prato,
  ocupado,
  agir,
}: {
  prato: Prato;
  ocupado: boolean;
  agir: (corpo: Record<string, unknown>) => Promise<unknown>;
}) {
  const [aberta, setAberta] = useState(false);
  if (!prato.modelo_glb_url) return null;
  const medido = prato.modelo_diametro_mm === null ? null : prato.modelo_diametro_mm / 10;
  const fora = medido !== null && foraDeEscala(medido, prato.diametro_cm);
  return (
    <div className="pequeno" style={{ marginTop: 8 }}>
      {medido === null ? (
        <span className="suave">Não deu para medir o modelo 3D. Confira o tamanho na prévia.</span>
      ) : (
        <span className={fora ? "erro" : "suave"}>
          O modelo 3D mede {medido.toLocaleString("pt-BR")} cm de lado
          {prato.diametro_cm ? `, e o prato cadastrado tem ${prato.diametro_cm} cm` : ""}.
          {fora && " Parece fora de escala: no celular o prato vai aparecer com o tamanho do modelo."}
        </span>
      )}{" "}
      {fora && prato.modelo_glb_url.startsWith("/api/arquivos/") && (
        <>
          <button
            type="button"
            className="primario"
            disabled={ocupado}
            onClick={() => {
              const aviso = prato.modelo_usdz_url
                ? " O arquivo do iPhone (USDZ) não muda: envie um USDZ novo no tamanho certo."
                : "";
              if (confirm(`Ajustar o modelo 3D de ${prato.nome} para ${prato.diametro_cm} cm? O arquivo enviado é trocado pelo ajustado.${aviso}`)) {
                agir({ acao: "corrigir_escala", pratoId: prato.id });
              }
            }}
          >
            Ajustar para {prato.diametro_cm} cm
          </button>{" "}
        </>
      )}
      <button type="button" onClick={() => setAberta((v) => !v)}>
        {aberta ? "Fechar prévia" : "Ver prévia do 3D"}
      </button>
      {aberta && (
        <div style={{ position: "relative", marginTop: 8 }}>
          <VerNaMesa nome={prato.nome} glb={prato.modelo_glb_url} usdz={prato.modelo_usdz_url} />
        </div>
      )}
    </div>
  );
}

type CamposPrato = { categoriaId: string; nome: string; descricao: string; preco: string; serve: string; diametroCm: string };

const VAZIO: CamposPrato = { categoriaId: "", nome: "", descricao: "", preco: "", serve: "1", diametroCm: "" };

function camposDe(p: Prato): CamposPrato {
  return {
    categoriaId: String(p.categoria_id),
    nome: p.nome,
    descricao: p.descricao,
    preco: (p.preco_centavos / 100).toFixed(2).replace(".", ","),
    serve: String(p.serve),
    diametroCm: p.diametro_cm ? String(p.diametro_cm) : "",
  };
}

/** Formulário de prato, usado para criar e para editar. */
function FormPrato({
  categorias,
  inicial,
  rotulo,
  ocupado,
  aoSalvar,
  aoCancelar,
}: {
  categorias: Categoria[];
  inicial: CamposPrato;
  rotulo: string;
  ocupado: boolean;
  aoSalvar: (dados: Record<string, unknown>) => Promise<boolean>;
  aoCancelar?: () => void;
}) {
  const [campos, setCampos] = useState(inicial);
  const [erro, setErro] = useState<string | null>(null);
  const mudar = (k: keyof CamposPrato) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setCampos({ ...campos, [k]: e.target.value });

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    setErro(null);
    const precoCentavos = lerPreco(campos.preco);
    if (precoCentavos === null) {
      setErro("Preço inválido. Use, por exemplo, 32,50.");
      return;
    }
    const ok = await aoSalvar({
      categoriaId: Number(campos.categoriaId),
      nome: campos.nome,
      descricao: campos.descricao,
      precoCentavos,
      serve: campos.serve,
      diametroCm: campos.diametroCm,
    });
    if (ok && !aoCancelar) setCampos({ ...VAZIO, categoriaId: campos.categoriaId });
  }

  return (
    <form onSubmit={salvar} className="lista">
      <select required aria-label="Categoria" value={campos.categoriaId} onChange={mudar("categoriaId")}>
        <option value="">Categoria</option>
        {categorias.map((c) => (
          <option key={c.id} value={c.id}>
            {c.nome}
          </option>
        ))}
      </select>
      <input required aria-label="Nome" placeholder="Nome" maxLength={80} value={campos.nome} onChange={mudar("nome")} />
      <input aria-label="Descrição" placeholder="Descrição" maxLength={300} value={campos.descricao} onChange={mudar("descricao")} />
      <input required aria-label="Preço" placeholder="Preço (ex.: 32,50)" inputMode="decimal" value={campos.preco} onChange={mudar("preco")} />
      <div style={{ display: "flex", gap: 8 }}>
        <input type="number" min={1} max={50} aria-label="Serve quantas pessoas" placeholder="Serve" value={campos.serve} onChange={mudar("serve")} />
        <input type="number" min={1} max={200} aria-label="Diâmetro do prato em cm" placeholder="Diâmetro (cm)" value={campos.diametroCm} onChange={mudar("diametroCm")} />
      </div>
      {erro && <p className="erro" style={{ margin: 0 }}>{erro}</p>}
      <div style={{ display: "flex", gap: 8 }}>
        <button className="primario" style={{ flex: 1 }} disabled={ocupado}>
          {rotulo}
        </button>
        {aoCancelar && (
          <button type="button" onClick={aoCancelar}>
            Cancelar
          </button>
        )}
      </div>
    </form>
  );
}

function NomeCategoria({ categoria, ocupado, renomear }: { categoria: Categoria; ocupado: boolean; renomear: (nome: string) => Promise<boolean> }) {
  const [editando, setEditando] = useState(false);
  const [nome, setNome] = useState(categoria.nome);
  if (!editando) {
    return (
      <div className="linha" style={{ alignItems: "center" }}>
        <h2>{categoria.nome}</h2>
        <button onClick={() => { setNome(categoria.nome); setEditando(true); }}>Renomear</button>
      </div>
    );
  }
  return (
    <form
      style={{ display: "flex", gap: 8, margin: "16px 0" }}
      onSubmit={async (e) => {
        e.preventDefault();
        if (await renomear(nome)) setEditando(false);
      }}
    >
      <input aria-label="Nome da categoria" required maxLength={40} value={nome} onChange={(e) => setNome(e.target.value)} />
      <button className="primario" disabled={ocupado}>Salvar</button>
      <button type="button" onClick={() => setEditando(false)}>Cancelar</button>
    </form>
  );
}

/** Botões para subir e descer um item na ordem do cardápio. */
function Setas({
  rotulo,
  primeiro,
  ultimo,
  ocupado,
  mover,
}: {
  rotulo: string;
  primeiro: boolean;
  ultimo: boolean;
  ocupado: boolean;
  mover: (direcao: "subir" | "descer") => void;
}) {
  return (
    <span style={{ display: "inline-flex", gap: 4 }}>
      <button type="button" aria-label={`Subir ${rotulo}`} disabled={ocupado || primeiro} onClick={() => mover("subir")}>
        ↑
      </button>
      <button type="button" aria-label={`Descer ${rotulo}`} disabled={ocupado || ultimo} onClick={() => mover("descer")}>
        ↓
      </button>
    </span>
  );
}

/** Adicionais de um prato (ex.: bacon extra): criar, pausar e apagar. */
function Adicionais({
  prato,
  outros,
  ocupado,
  agir,
}: {
  prato: Prato;
  /** Outros pratos que têm adicionais, para copiar deles. */
  outros: Prato[];
  ocupado: boolean;
  agir: (corpo: Record<string, unknown>) => Promise<unknown>;
}) {
  const [nome, setNome] = useState("");
  const [preco, setPreco] = useState("");
  const [aviso, setAviso] = useState<string | null>(null);
  const [editando, setEditando] = useState<number | null>(null);
  const [nomeEdicao, setNomeEdicao] = useState("");
  const [precoEdicao, setPrecoEdicao] = useState("");

  async function criar(e: React.FormEvent) {
    e.preventDefault();
    const centavos = lerPreco(preco);
    if (centavos === null) {
      setAviso("Preço inválido. Use, por exemplo, 4,50.");
      return;
    }
    setAviso(null);
    if ((await agir({ acao: "criar_adicional", pratoId: prato.id, nome, precoCentavos: centavos })) !== null) {
      setNome("");
      setPreco("");
    }
  }

  return (
    <details className="pequeno" style={{ marginTop: 8 }}>
      <summary>Adicionais ({prato.adicionais.length})</summary>
      <ul style={{ paddingLeft: 18 }}>
        {prato.adicionais.map((a, i) =>
          editando === a.id ? (
            <li key={a.id}>
              <form
                className="linha"
                style={{ gap: 6, flexWrap: "wrap" }}
                onSubmit={async (e) => {
                  e.preventDefault();
                  const centavos = lerPreco(precoEdicao);
                  if (centavos === null) return setAviso("Preço inválido. Use, por exemplo, 4,50.");
                  setAviso(null);
                  const ok = await agir({ acao: "editar_adicional", adicionalId: a.id, nome: nomeEdicao, precoCentavos: centavos });
                  if (ok !== null) setEditando(null);
                }}
              >
                <input aria-label="Nome do adicional" maxLength={60} required value={nomeEdicao} onChange={(e) => setNomeEdicao(e.target.value)} />
                <input
                  aria-label="Preço do adicional"
                  inputMode="decimal"
                  required
                  style={{ maxWidth: 90 }}
                  value={precoEdicao}
                  onChange={(e) => setPrecoEdicao(e.target.value)}
                />
                <button type="submit" className="primario" disabled={ocupado}>
                  Salvar
                </button>
                <button type="button" onClick={() => setEditando(null)}>
                  Cancelar
                </button>
              </form>
            </li>
          ) : (
            <li key={a.id} style={{ opacity: a.disponivel ? 1 : 0.6 }}>
              {a.nome} · + {formatarReais(a.preco_centavos)}
              {!a.disponivel && " · pausado"}{" "}
              <Setas
                rotulo={`o adicional ${a.nome}`}
                primeiro={i === 0}
                ultimo={i === prato.adicionais.length - 1}
                ocupado={ocupado}
                mover={(direcao) => agir({ acao: "mover_adicional", adicionalId: a.id, direcao })}
              />{" "}
              <button
                type="button"
                disabled={ocupado}
                onClick={() => {
                  setNomeEdicao(a.nome);
                  setPrecoEdicao((a.preco_centavos / 100).toFixed(2).replace(".", ","));
                  setEditando(a.id);
                }}
              >
                Editar
              </button>{" "}
              <button type="button" disabled={ocupado} onClick={() => agir({ acao: "alternar_adicional", adicionalId: a.id })}>
                {a.disponivel ? "Acabou" : "Voltou"}
              </button>{" "}
              <button
                type="button"
                className="perigo"
                disabled={ocupado}
                onClick={() => {
                  if (confirm(`Apagar o adicional ${a.nome}? Os pedidos já feitos não mudam.`)) {
                    agir({ acao: "apagar_adicional", adicionalId: a.id });
                  }
                }}
              >
                Apagar
              </button>
            </li>
          ),
        )}
      </ul>
      <form onSubmit={criar} className="linha" style={{ gap: 6, flexWrap: "wrap" }}>
        <input
          aria-label={`Nome do adicional de ${prato.nome}`}
          placeholder="Ex.: Bacon extra"
          maxLength={60}
          required
          value={nome}
          onChange={(e) => setNome(e.target.value)}
        />
        <input
          aria-label="Preço do adicional"
          placeholder="4,50"
          inputMode="decimal"
          required
          style={{ maxWidth: 90 }}
          value={preco}
          onChange={(e) => setPreco(e.target.value)}
        />
        <button type="submit" disabled={ocupado}>
          Adicionar
        </button>
      </form>
      {outros.length > 0 && (
        <label style={{ display: "inline-flex", gap: 6, alignItems: "center", marginTop: 6 }}>
          Copiar os adicionais de
          <select
            value=""
            disabled={ocupado}
            style={{ width: "auto" }}
            onChange={(e) => {
              const de = Number(e.target.value);
              if (de) agir({ acao: "copiar_adicionais", dePratoId: de, paraPratoId: prato.id });
            }}
          >
            <option value="">escolha um prato</option>
            {outros.map((o) => (
              <option key={o.id} value={o.id}>
                {o.nome} ({o.adicionais.length})
              </option>
            ))}
          </select>
        </label>
      )}
      {aviso && <p className="erro">{aviso}</p>}
    </details>
  );
}

export default function PainelCardapio({ slug }: { slug: string }) {
  const { dados, erro, atualizar } = useConsultaPeriodica<{ categorias: Categoria[] }>(`/api/equipe/${slug}/painel?visao=dono`, 15000);
  const { agir, ocupado, erro: erroAcao } = usarAcao(slug, atualizar);
  const [editando, setEditando] = useState<number | null>(null);
  const [novaCategoria, setNovaCategoria] = useState("");
  const [faxina, setFaxina] = useState<string | null>(null);

  if (!dados) return <p className="suave">{erro ?? "Carregando…"}</p>;
  const categorias = dados.categorias;

  return (
    <div className="colunas">
      <section>
        {erroAcao && <p className="erro">{erroAcao}</p>}
        {categorias.length === 0 && <p className="suave">Crie uma categoria para começar o cardápio.</p>}
        {categorias.map((c, ic) => (
          <div key={c.id}>
            <NomeCategoria
              categoria={c}
              ocupado={ocupado}
              renomear={async (nome) => (await agir({ acao: "renomear_categoria", categoriaId: c.id, nome })) !== null}
            />
            <Setas
              rotulo={`a categoria ${c.nome}`}
              primeiro={ic === 0}
              ultimo={ic === categorias.length - 1}
              ocupado={ocupado}
              mover={(direcao) => agir({ acao: "mover_categoria", categoriaId: c.id, direcao })}
            />
            <label className="pequeno suave" style={{ display: "inline-flex", gap: 6, alignItems: "center", marginLeft: 8 }}>
              Os pedidos vão para
              <select
                value={c.destino}
                disabled={ocupado}
                onChange={(e) => agir({ acao: "destino_categoria", categoriaId: c.id, destino: e.target.value })}
              >
                <option value="cozinha">a cozinha</option>
                <option value="bar">o bar</option>
              </select>
            </label>
            {c.pratos.every((p) => p.arquivado) && (
              <p className="suave pequeno">
                Nenhum prato nesta categoria. Ela não aparece para o cliente.{" "}
                <button
                  type="button"
                  className="perigo"
                  disabled={ocupado}
                  onClick={() => {
                    const arquivados = c.pratos.length;
                    const aviso = arquivados > 0 ? ` Os ${arquivados} prato(s) arquivados dela serão apagados de vez.` : "";
                    if (confirm(`Apagar a categoria ${c.nome}?${aviso}`)) agir({ acao: "apagar_categoria", categoriaId: c.id });
                  }}
                >
                  Apagar categoria
                </button>
              </p>
            )}
            <div className="lista">
              {c.pratos.filter((p) => !p.arquivado).map((p, ip, ativos) =>
                editando === p.id ? (
                  <div key={p.id} className="cartao">
                    <FormPrato
                      categorias={categorias}
                      inicial={camposDe(p)}
                      rotulo="Salvar alterações"
                      ocupado={ocupado}
                      aoCancelar={() => setEditando(null)}
                      aoSalvar={async (dadosPrato) => {
                        const ok = (await agir({ acao: "editar_prato", pratoId: p.id, ...dadosPrato })) !== null;
                        if (ok) setEditando(null);
                        return ok;
                      }}
                    />
                  </div>
                ) : (
                  <div key={p.id} className="cartao" style={{ opacity: p.disponivel ? 1 : 0.6 }}>
                  <div className="linha" style={{ alignItems: "center" }}>
                    <span>
                      <strong>{p.nome}</strong> · {formatarReais(p.preco_centavos)}
                      <br />
                      <span className="suave pequeno">
                        Serve {p.serve}
                        {p.diametro_cm ? ` · ${p.diametro_cm} cm` : ""}
                        {p.modelo_glb_url ? " · tem 3D" : ""}
                        {!p.disponivel ? " · pausado" : ""}
                      </span>
                    </span>
                    <span style={{ display: "flex", gap: 6, flexWrap: "wrap", justifyContent: "flex-end" }}>
                      <Setas
                        rotulo={p.nome}
                        primeiro={ip === 0}
                        ultimo={ip === ativos.length - 1}
                        ocupado={ocupado}
                        mover={(direcao) => agir({ acao: "mover_prato", pratoId: p.id, direcao })}
                      />
                      <EnviarFoto
                        slug={slug}
                        pratoId={p.id}
                        fotoUrl={p.foto_url}
                        aoMudar={atualizar}
                        aoRemover={() => {
                          if (confirm(`Remover a foto de ${p.nome}?`)) agir({ acao: "remover_foto", pratoId: p.id });
                        }}
                      />
                      <EnviarModelo
                        slug={slug}
                        pratoId={p.id}
                        glb={p.modelo_glb_url}
                        usdz={p.modelo_usdz_url}
                        aoMudar={atualizar}
                        aoRemover={() => {
                          if (confirm(`Tirar o modelo 3D de ${p.nome}?`)) agir({ acao: "remover_modelo", pratoId: p.id });
                        }}
                      />
                      <button disabled={ocupado} onClick={() => setEditando(p.id)}>
                        Editar
                      </button>
                      <button
                        className="perigo"
                        disabled={ocupado}
                        onClick={() => {
                          if (confirm(`Arquivar ${p.nome}? Ele sai do cardápio, e você pode trazer de volta depois.`)) {
                            agir({ acao: "arquivar_prato", pratoId: p.id });
                          }
                        }}
                      >
                        Arquivar
                      </button>
                      <button disabled={ocupado} onClick={() => agir({ acao: "alternar_prato", pratoId: p.id })}>
                        {p.disponivel ? "Acabou" : "Voltou"}
                      </button>
                    </span>
                  </div>
                  <PreviaModelo prato={p} ocupado={ocupado} agir={agir} />
                  <Adicionais
                    prato={p}
                    outros={categorias.flatMap((c2) => c2.pratos).filter((o) => o.id !== p.id && !o.arquivado && o.adicionais.length > 0)}
                    ocupado={ocupado}
                    agir={agir}
                  />
                  </div>
                ),
              )}
            </div>
          </div>
        ))}
      </section>
      <section>
        <h2>Novo prato</h2>
        <div className="cartao">
          <FormPrato
            categorias={categorias}
            inicial={VAZIO}
            rotulo="Adicionar prato"
            ocupado={ocupado}
            aoSalvar={async (dadosPrato) => (await agir({ acao: "criar_prato", ...dadosPrato })) !== null}
          />
        </div>
        {categorias.some((c) => c.pratos.some((p) => p.arquivado)) && (
          <>
            <h2>Arquivados</h2>
            <div className="lista">
              {categorias.flatMap((c) =>
                c.pratos
                  .filter((p) => p.arquivado)
                  .map((p) => (
                    <div key={p.id} className="cartao linha" style={{ alignItems: "center" }}>
                      <span>
                        <strong>{p.nome}</strong> <span className="suave pequeno">· {c.nome}</span>
                      </span>
                      <button disabled={ocupado} onClick={() => agir({ acao: "restaurar_prato", pratoId: p.id })}>
                        Trazer de volta
                      </button>
                    </div>
                  )),
              )}
            </div>
          </>
        )}
        <h2>Nova categoria</h2>
        <form
          className="cartao"
          style={{ display: "flex", gap: 8 }}
          onSubmit={async (e) => {
            e.preventDefault();
            if ((await agir({ acao: "criar_categoria", nome: novaCategoria })) !== null) setNovaCategoria("");
          }}
        >
          <input aria-label="Nome da categoria nova" required maxLength={40} placeholder="Ex.: Sobremesas" value={novaCategoria} onChange={(e) => setNovaCategoria(e.target.value)} />
          <button className="primario" disabled={ocupado}>Criar</button>
        </form>
        <p className="suave pequeno">
          Pode mandar a foto direto do celular: o sistema reduz antes de enviar. Uma foto de cima, com boa luz, mostra melhor o
          tamanho do prato. O modelo 3D vai em GLB, em metros e no tamanho real do prato, até 15 MB; o USDZ é opcional e deixa o
          iPhone mais fiel.
        </p>
        <p className="pequeno">
          <button
            type="button"
            disabled={ocupado}
            onClick={async () => {
              const r = (await agir({ acao: "faxina_arquivos" })) as { apagados: number } | null;
              if (r) setFaxina(r.apagados === 0 ? "Nenhum arquivo sem uso." : `${r.apagados} arquivo(s) sem uso apagado(s).`);
            }}
          >
            Limpar fotos e 3D sem uso
          </button>{" "}
          {faxina && <span className="suave">{faxina}</span>}
          <br />
          <span className="suave">O sistema também faz essa limpeza sozinho, uma vez por dia, depois de um envio de foto ou 3D.</span>
        </p>
      </section>
    </div>
  );
}
