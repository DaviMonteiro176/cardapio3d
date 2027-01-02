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
 * Filtra o cardápio pelo que o cliente digitou: nome, descrição ou categoria.
 * Todas as palavras precisam aparecer. Categoria sem prato que bate some.
 */
export function filtrarCardapio(categorias: Categoria[], termo: string): Categoria[] {
  const palavras = normalizar(termo).split(/\s+/).filter(Boolean);
  if (palavras.length === 0) return categorias;
  return categorias
    .map((c) => ({
      ...c,
      pratos: c.pratos.filter((p) => {
        const texto = normalizar(`${p.nome} ${p.descricao} ${c.nome}`);
        return palavras.every((w) => texto.includes(w));
      }),
    }))
    .filter((c) => c.pratos.length > 0);
}
