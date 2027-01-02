import type { Categoria, Prato } from "@/lib/cardapio";

export type ItemCarrinho = { prato: Prato; quantidade: number; observacao: string; adicionais: number[] };

/** Preço de uma unidade com os adicionais marcados. */
export function precoUnitario(i: ItemCarrinho): number {
  return i.prato.adicionais
    .filter((a) => i.adicionais.includes(a.id))
    .reduce((t, a) => t + a.preco_centavos, i.prato.preco_centavos);
}

export function nomesAdicionais(i: ItemCarrinho): string {
  return i.prato.adicionais
    .filter((a) => i.adicionais.includes(a.id))
    .map((a) => a.nome)
    .join(", ");
}

export type ItemSalvo = { pratoId: number; nome?: string; quantidade: number; observacao: string; adicionais: number[] };

/** O carrinho no formato guardado (e no formato que o restaurarCarrinho entende). */
export function paraSalvar(carrinho: Map<number, ItemCarrinho>): ItemSalvo[] {
  return [...carrinho.values()].map((i) => ({
    pratoId: i.prato.id,
    nome: i.prato.nome,
    quantidade: i.quantidade,
    observacao: i.observacao,
    adicionais: i.adicionais,
  }));
}

/**
 * Converte a última rodada da mesa (como foi guardada nos pedidos) para o formato do
 * carrinho. Os adicionais voltam pelo nome, porque o pedido guarda os nomes; o mesmo
 * prato repetido na rodada vira uma linha só, somando as unidades.
 */
export function rodadaParaCarrinho(
  linhas: { prato_id: number | null; nome: string; quantidade: number; observacao: string; adicionais: string }[],
  categorias: Categoria[],
): ItemSalvo[] {
  const pratos = new Map(categorias.flatMap((c) => c.pratos).map((p) => [p.id, p]));
  const porPrato = new Map<number, ItemSalvo>();
  for (const l of linhas) {
    if (l.prato_id === null) continue;
    const nomes = l.adicionais ? l.adicionais.split(", ") : [];
    const prato = pratos.get(l.prato_id);
    const ids = prato ? prato.adicionais.filter((a) => nomes.includes(a.nome)).map((a) => a.id) : [];
    const atual = porPrato.get(l.prato_id);
    if (atual) atual.quantidade += l.quantidade;
    else porPrato.set(l.prato_id, { pratoId: l.prato_id, nome: l.nome, quantidade: l.quantidade, observacao: l.observacao, adicionais: ids });
  }
  return [...porPrato.values()];
}

/**
 * Remonta o carrinho guardado com o cardápio de agora: some o prato que saiu
 * ou acabou e o adicional que não existe mais, e a quantidade fica no limite.
 */
export function restaurarCarrinho(
  salvo: unknown,
  categorias: Categoria[],
): { carrinho: Map<number, ItemCarrinho>; removidos: string[] } {
  const pratos = new Map(categorias.flatMap((c) => c.pratos).map((p) => [p.id, p]));
  const carrinho = new Map<number, ItemCarrinho>();
  // O que saiu do carrinho porque acabou ou mudou, para avisar o cliente.
  const removidos: string[] = [];
  if (!Array.isArray(salvo)) return { carrinho, removidos };
  for (const bruto of salvo as Partial<ItemSalvo>[]) {
    const quantidade = Math.min(20, Math.floor(Number(bruto?.quantidade)));
    if (!(quantidade >= 1)) continue;
    const nome = typeof bruto?.nome === "string" ? bruto.nome.slice(0, 80) : "";
    const prato = pratos.get(Number(bruto?.pratoId));
    if (!prato) {
      if (nome) removidos.push(nome);
      continue;
    }
    const ids = new Set(prato.adicionais.map((a) => a.id));
    const pedidos = Array.isArray(bruto.adicionais) ? bruto.adicionais.map(Number) : [];
    const adicionais = pedidos.filter((id) => ids.has(id));
    if (adicionais.length < pedidos.length) removidos.push(`um adicional de ${prato.nome}`);
    carrinho.set(prato.id, {
      prato,
      quantidade,
      observacao: typeof bruto.observacao === "string" ? bruto.observacao.slice(0, 200) : "",
      adicionais,
    });
  }
  return { carrinho, removidos };
}


/** Texto sem acento e em minúsculas, para a busca achar "file" em "Filé". */
export function normalizar(t: string): string {
  return t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
}

/**
 * Palavras que o cliente usa e o cardápio escreve de outro jeito. Cada grupo vale como
 * a mesma coisa na busca (já sem acento e em minúsculas).
 */
const SINONIMOS: string[][] = [
  ["refri", "refrigerante"],
  ["cerva", "breja", "cerveja", "chope", "chopp"],
  ["petisco", "porcao", "tira-gosto", "tiragosto"],
  ["bife", "file"],
  ["batatinha", "batata"],
  ["agua", "h2o"],
];
const GRUPO = new Map(SINONIMOS.flatMap((g) => g.map((w) => [w, g] as const)));

/** Formas que uma palavra da busca pode ter no cardápio. */
export function formasDaPalavra(palavra: string): string[] {
  return GRUPO.get(palavra) ?? [palavra];
}

/**
 * Filtra o cardápio pelo que o cliente digitou: nome, descrição, categoria ou adicional
 * ("bacon" acha a batata que tem bacon como adicional). Todas as palavras precisam
 * aparecer, aceitando os sinônimos simples acima. Categoria sem prato que bate some.
 */
export function filtrarCardapio(categorias: Categoria[], termo: string): Categoria[] {
  const palavras = normalizar(termo).split(/\s+/).filter(Boolean).map(formasDaPalavra);
  if (palavras.length === 0) return categorias;
  return categorias
    .map((c) => ({
      ...c,
      pratos: c.pratos.filter((p) => {
        const texto = normalizar(`${p.nome} ${p.descricao} ${c.nome} ${p.adicionais.map((a) => a.nome).join(" ")}`);
        return palavras.every((formas) => formas.some((w) => texto.includes(w)));
      }),
    }))
    .filter((c) => c.pratos.length > 0);
}
