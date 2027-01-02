"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { ehFotoPlana, modeloVerNaMesa, type Categoria, type Prato } from "@/lib/cardapio";
import { formatarReais } from "@/lib/dinheiro";
import { enviar } from "./cliente-api";
import Folha from "./Folha";
import { filtrarCardapio, nomesAdicionais, paraSalvar, precoUnitario, restaurarCarrinho, type ItemCarrinho, type ItemSalvo } from "./carrinho";

const VerNaMesa = dynamic(() => import("./VerNaMesa"), { ssr: false });

type Props = {
  token: string;
  restaurante: string;
  mesa: number;
  categorias: Categoria[];
  /** Quando o garçom lança o pedido pela tela dele: vai direto para a cozinha. */
  /** Tela do garçom: envia pela equipe; ultimaRodada enche o carrinho com o último envio da mesa. */
  modoGarcom?: { slug: string; ultimaRodada?: ItemSalvo[] };
};

export function iniciais(nome: string): string {
  return nome
    .split(/\s+/)
    .filter((p) => p.length > 2)
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join("") || nome.slice(0, 1).toUpperCase();
}

function FotoPrato({ prato, grande = false }: { prato: Prato; grande?: boolean }) {
  const estilo = grande ? { width: "100%", height: 220 } : undefined;
  if (prato.foto_url) {
    // Na lista, a miniatura (leve no 4G); no detalhe, a foto grande.
    const src = grande ? prato.foto_url : (prato.miniatura_url ?? prato.foto_url);
    // eslint-disable-next-line @next/next/no-img-element
    return <img className="prato-foto" style={estilo} src={src} alt={prato.nome} loading="lazy" />;
  }
  return (
    <div className="prato-foto" style={estilo} aria-hidden>
      {iniciais(prato.nome)}
    </div>
  );
}

function Tamanho({ prato }: { prato: Prato }) {
  const partes: string[] = [];
  partes.push(prato.serve === 1 ? "Serve 1 pessoa" : `Serve ${prato.serve} pessoas`);
  if (prato.diametro_cm) partes.push(`prato de ${prato.diametro_cm} cm`);
  return <span className="suave pequeno">{partes.join(" · ")}</span>;
}

export default function CardapioCliente({ token, restaurante, mesa, categorias, modoGarcom }: Props) {
  const router = useRouter();
  const [carrinho, setCarrinho] = useState<Map<number, ItemCarrinho>>(new Map());
  const [aberto, setAberto] = useState<Prato | null>(null);
  const [verCarrinho, setVerCarrinho] = useState(false);
  const [nome, setNome] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [busca, setBusca] = useState("");
  const [avisoCarrinho, setAvisoCarrinho] = useState<string | null>(null);
  const visiveis = useMemo(() => filtrarCardapio(categorias, busca), [categorias, busca]);
  const totalPratos = categorias.reduce((t, c) => t + c.pratos.length, 0);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    if (!modoGarcom) setNome(localStorage.getItem("cardapio_nome") ?? "");
  }, [modoGarcom]);

  // O carrinho sobrevive a uma ida a "Acompanhar" e à volta (fica só nesta aba).
  const chaveCarrinho = modoGarcom ? null : `carrinho_${token}`;
  const [carregado, setCarregado] = useState(false);
  useEffect(() => {
    if (!chaveCarrinho) return setCarregado(true);
    try {
      const salvo = JSON.parse(sessionStorage.getItem(chaveCarrinho) ?? "[]");
      const { carrinho: restaurado, removidos } = restaurarCarrinho(salvo, categorias);
      setCarrinho(restaurado);
      if (removidos.length > 0) setAvisoCarrinho(`Saiu do seu pedido porque acabou: ${removidos.join(", ")}.`);
    } catch {
      // Carrinho guardado ilegível: começa vazio.
    }
    setCarregado(true);
  }, [chaveCarrinho, categorias]);
  useEffect(() => {
    if (!chaveCarrinho || !carregado) return;
    const itens: ItemSalvo[] = paraSalvar(carrinho);
    try {
      sessionStorage.setItem(chaveCarrinho, JSON.stringify(itens));
    } catch {
      // Sem espaço ou modo privado: segue sem guardar.
    }
  }, [carrinho, chaveCarrinho, carregado]);


  // Ao abrir o carrinho, confere com a cozinha o que acabou enquanto o cliente escolhia,
  // para ele saber antes de tocar em enviar (o servidor também recusa, mas só no envio).
  const [avisoEsgotado, setAvisoEsgotado] = useState<string | null>(null);
  async function abrirCarrinho() {
    setVerCarrinho(true);
    setAvisoEsgotado(null);
    try {
      const res = await fetch(`/api/mesa/${token}/cardapio`, { cache: "no-store" });
      if (!res.ok) return;
      const { categorias: agora } = (await res.json()) as { categorias: Categoria[] };
      setCarrinho((atual) => {
        const { carrinho: conferido, removidos } = restaurarCarrinho(paraSalvar(atual), agora);
        if (removidos.length > 0) setAvisoEsgotado(`Acabou enquanto você escolhia e saiu do pedido: ${removidos.join(", ")}.`);
        // Usa o cardápio de agora também para o preço: se o dono mudou, o total mostra o que vai ser cobrado.
        return conferido;
      });
    } catch {
      // Sem rede agora: o envio confere de novo no servidor.
    }
  }

  /** Garçom: põe no carrinho o último envio da mesa, com o que ainda está disponível. */
  function repetirRodada() {
    const { carrinho: rodada, removidos } = restaurarCarrinho(modoGarcom?.ultimaRodada ?? [], categorias);
    setCarrinho(rodada);
    setAvisoEsgotado(removidos.length > 0 ? `Ficou de fora porque acabou: ${removidos.join(", ")}.` : null);
    setVerCarrinho(true);
  }

  const itens = useMemo(() => [...carrinho.values()], [carrinho]);
  const total = itens.reduce((s, i) => s + precoUnitario(i) * i.quantidade, 0);
  const qtdTotal = itens.reduce((s, i) => s + i.quantidade, 0);

  function mudar(prato: Prato, delta: number) {
    setCarrinho((atual) => {
      const novo = new Map(atual);
      const item = novo.get(prato.id) ?? { prato, quantidade: 0, observacao: "", adicionais: [] };
      const quantidade = Math.min(20, item.quantidade + delta);
      if (quantidade <= 0) novo.delete(prato.id);
      else novo.set(prato.id, { ...item, quantidade });
      return novo;
    });
  }

  /** Marca ou desmarca um adicional. Marcar num prato fora do pedido já põe uma unidade. */
  function alternarAdicional(prato: Prato, adicionalId: number) {
    setCarrinho((atual) => {
      const novo = new Map(atual);
      const item = novo.get(prato.id) ?? { prato, quantidade: 1, observacao: "", adicionais: [] };
      const adicionais = item.adicionais.includes(adicionalId)
        ? item.adicionais.filter((id) => id !== adicionalId)
        : [...item.adicionais, adicionalId];
      novo.set(prato.id, { ...item, adicionais });
      return novo;
    });
  }

  function observar(pratoId: number, observacao: string) {
    setCarrinho((atual) => {
      const novo = new Map(atual);
      const item = novo.get(pratoId);
      if (item) novo.set(pratoId, { ...item, observacao });
      return novo;
    });
  }

  async function enviarPedido() {
    setEnviando(true);
    setErro(null);
    try {
      const corpo = {
        nomeCliente: nome,
        itens: itens.map((i) => ({
          pratoId: i.prato.id,
          quantidade: i.quantidade,
          observacao: i.observacao,
          adicionais: i.adicionais,
        })),
      };
      if (modoGarcom) {
        await enviar(`/api/equipe/${modoGarcom.slug}/acao`, { acao: "lancar_pedido", mesa, ...corpo });
        setCarrinho(new Map());
        router.push(`/equipe/${modoGarcom.slug}/garcom`);
        return;
      }
      localStorage.setItem("cardapio_nome", nome.trim());
      await enviar(`/api/mesa/${token}/pedidos`, corpo);
      // Apaga já o carrinho guardado: a tela troca antes de o efeito salvar o vazio.
      if (chaveCarrinho) sessionStorage.removeItem(chaveCarrinho);
      setCarrinho(new Map());
      router.push(`/m/${token}/pedido`);
    } catch (e) {
      setErro((e as Error).message);
      // Só libera o botão no erro: no acerto ele fica travado até a próxima tela abrir,
      // senão um segundo toque durante a troca de tela mandava o pedido de novo.
      setEnviando(false);
    }
  }

  return (
    <main className="pagina">
      <div className="topo">
        <h1>{restaurante}</h1>
        <span className="selo destaque">Mesa {mesa}</span>
      </div>
      {modoGarcom ? (
        <>
          <p className="aviso pequeno">Pedido lançado pelo garçom: vai direto para a cozinha, sem aprovação.</p>
          {(modoGarcom.ultimaRodada?.length ?? 0) > 0 && (
            <p>
              <button type="button" onClick={repetirRodada}>
                Repetir a última rodada
              </button>
            </p>
          )}
        </>
      ) : (
        <p className="pequeno">
          <Link href={`/m/${token}/pedido`}>Acompanhar pedidos e conta da mesa</Link>
        </p>
      )}

      {avisoCarrinho && (
        <p className="aviso" role="status">
          {avisoCarrinho}{" "}
          <button type="button" onClick={() => setAvisoCarrinho(null)}>
            Entendi
          </button>
        </p>
      )}

      <nav className="abas" aria-label="Categorias">
        {categorias.map((c) => (
          <a key={c.id} href={`#cat-${c.id}`}>
            {c.nome}
          </a>
        ))}
      </nav>

      {categorias.length === 0 && <p className="suave">O cardápio ainda está vazio.</p>}

      {totalPratos > 8 && (
        <p>
          <input
            type="search"
            aria-label="Buscar no cardápio"
            placeholder="Buscar prato ou bebida"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
          />
        </p>
      )}
      {busca && visiveis.length === 0 && <p className="suave">Nada com &quot;{busca}&quot; no cardápio.</p>}

      {visiveis.map((c) => (
        <section key={c.id} id={`cat-${c.id}`} style={{ scrollMarginTop: 56 }}>
          <h2>{c.nome}</h2>
          <div className="lista">
            {c.pratos.map((p) => {
              const noCarrinho = carrinho.get(p.id)?.quantidade ?? 0;
              return (
                <button key={p.id} className="cartao prato" onClick={() => setAberto(p)}>
                  <FotoPrato prato={p} />
                  <span className="prato-info">
                    <span className="prato-nome">{p.nome}</span>
                    <span className="suave pequeno">{p.descricao}</span>
                    <Tamanho prato={p} />
                    <span className="linha" style={{ marginTop: "auto" }}>
                      <span className="preco">{formatarReais(p.preco_centavos)}</span>
                      {modeloVerNaMesa(p) && <span className="selo destaque">Ver na mesa</span>}
                      {noCarrinho > 0 && <span className="selo ok">{noCarrinho} no pedido</span>}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      ))}

      {qtdTotal > 0 && (
        <div className="barra-fixa">
          <div className="conteudo">
            <button className="primario" onClick={abrirCarrinho}>
              Ver pedido ({qtdTotal}) · {formatarReais(total)}
            </button>
          </div>
        </div>
      )}

      {aberto && (
        <Folha rotulo={aberto.nome} aoFechar={() => setAberto(null)}>
            {modeloVerNaMesa(aberto) ? (
              <div style={{ position: "relative" }}>
                <VerNaMesa nome={aberto.nome} glb={modeloVerNaMesa(aberto)!} usdz={aberto.modelo_usdz_url} />
              </div>
            ) : (
              <FotoPrato prato={aberto} grande />
            )}
            <h2 style={{ marginBottom: 4 }}>{aberto.nome}</h2>
            <p className="suave" style={{ marginTop: 0 }}>
              {aberto.descricao}
            </p>
            <p>
              <Tamanho prato={aberto} />
            </p>
            {modeloVerNaMesa(aberto) && (
              <p className="suave pequeno">
                {ehFotoPlana(aberto, modeloVerNaMesa(aberto))
                  ? "Foto do prato no tamanho real, para você ter noção do tamanho na mesa."
                  : "Imagem ilustrativa em tamanho real. O prato servido pode variar um pouco."}
              </p>
            )}
            <div className="linha" style={{ alignItems: "center" }}>
              <span className="preco">{formatarReais(aberto.preco_centavos)}</span>
              <span className="quantidade">
                <button aria-label="Tirar um" onClick={() => mudar(aberto, -1)}>
                  −
                </button>
                <strong>{carrinho.get(aberto.id)?.quantidade ?? 0}</strong>
                <button aria-label="Pôr mais um" onClick={() => mudar(aberto, 1)}>
                  +
                </button>
              </span>
            </div>
            {aberto.adicionais.length > 0 && (
              <fieldset className="adicionais">
                <legend className="pequeno suave">Adicionais (valem para todas as unidades deste prato)</legend>
                {aberto.adicionais.map((a) => (
                  <label key={a.id} className="linha">
                    <span>
                      <input
                        type="checkbox"
                        checked={carrinho.get(aberto.id)?.adicionais.includes(a.id) ?? false}
                        onChange={() => alternarAdicional(aberto, a.id)}
                      />{" "}
                      {a.nome}
                    </span>
                    <span className="suave">+ {formatarReais(a.preco_centavos)}</span>
                  </label>
                ))}
              </fieldset>
            )}
            {carrinho.has(aberto.id) && (
              <p>
                <input
                  placeholder="Observação (ex.: sem cebola)"
                  maxLength={200}
                  value={carrinho.get(aberto.id)?.observacao ?? ""}
                  onChange={(e) => observar(aberto.id, e.target.value)}
                />
              </p>
            )}
            <button className="primario" style={{ width: "100%" }} onClick={() => setAberto(null)}>
              {carrinho.has(aberto.id) ? "Continuar escolhendo" : "Fechar"}
            </button>
        </Folha>
      )}

      {verCarrinho && (
        <Folha rotulo="Seu pedido" aoFechar={() => setVerCarrinho(false)}>
            <h2>Seu pedido</h2>
            {avisoEsgotado && (
              <p className="aviso" role="status">
                {avisoEsgotado}
              </p>
            )}
            <div className="lista">
              {itens.map((i) => (
                <div key={i.prato.id} className="linha" style={{ alignItems: "center" }}>
                  <span>
                    <strong>{i.prato.nome}</strong>
                    {nomesAdicionais(i) && <span className="pequeno"> + {nomesAdicionais(i)}</span>}
                    {i.observacao && <span className="suave pequeno"> · {i.observacao}</span>}
                    <br />
                    <span className="suave pequeno">{formatarReais(precoUnitario(i) * i.quantidade)}</span>
                  </span>
                  <span className="quantidade">
                    <button aria-label={`Tirar um ${i.prato.nome}`} onClick={() => mudar(i.prato, -1)}>
                      −
                    </button>
                    <strong>{i.quantidade}</strong>
                    <button aria-label={`Pôr mais um ${i.prato.nome}`} onClick={() => mudar(i.prato, 1)}>
                      +
                    </button>
                  </span>
                </div>
              ))}
            </div>
            <p className="linha total">
              <span>Total</span>
              <span>{formatarReais(total)}</span>
            </p>
            <label className="pequeno suave" htmlFor="nome">
              {modoGarcom ? "Nome do cliente (opcional)" : "Seu nome (para o garçom saber de quem é)"}
            </label>
            <input id="nome" value={nome} maxLength={40} onChange={(e) => setNome(e.target.value)} placeholder="Ex.: Ana" />
            {erro && (
              <p className="erro">
                {erro}
                {!modoGarcom && /acabou de ser enviado/.test(erro) && (
                  <>
                    {" "}
                    <Link href={`/m/${token}/pedido`}>Ver os pedidos da mesa</Link>
                  </>
                )}
              </p>
            )}
            {!modoGarcom && <p className="suave pequeno">O pagamento é feito no caixa ou com o garçom, como de costume.</p>}
            <button
              className="primario"
              style={{ width: "100%" }}
              disabled={enviando || itens.length === 0}
              onClick={enviarPedido}
            >
              {enviando ? "Enviando…" : "Enviar para a cozinha"}
            </button>
        </Folha>
      )}
    </main>
  );
}
