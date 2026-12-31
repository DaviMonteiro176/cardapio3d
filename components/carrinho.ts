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

export type ItemSalvo = { pratoId: number; quantidade: number; observacao: string; adicionais: number[] };

/**
 * Remonta o carrinho guardado com o cardápio de agora: some o prato que saiu
 * ou acabou e o adicional que não existe mais, e a quantidade fica no limite.
 */
export function restaurarCarrinho(salvo: unknown, categorias: Categoria[]): Map<number, ItemCarrinho> {
  const pratos = new Map(categorias.flatMap((c) => c.pratos).map((p) => [p.id, p]));
  const carrinho = new Map<number, ItemCarrinho>();
  if (!Array.isArray(salvo)) return carrinho;
  for (const bruto of salvo as Partial<ItemSalvo>[]) {
    const prato = pratos.get(Number(bruto?.pratoId));
    const quantidade = Math.min(20, Math.floor(Number(bruto?.quantidade)));
    if (!prato || !(quantidade >= 1)) continue;
    const ids = new Set(prato.adicionais.map((a) => a.id));
    carrinho.set(prato.id, {
      prato,
      quantidade,
      observacao: typeof bruto.observacao === "string" ? bruto.observacao.slice(0, 200) : "",
      adicionais: Array.isArray(bruto.adicionais) ? bruto.adicionais.map(Number).filter((id) => ids.has(id)) : [],
    });
  }
  return carrinho;
}

