/**
 * Papéis da equipe. Cada papel tem o seu PIN e só abre as telas do seu trabalho.
 * O PIN do dono é o do restaurante (restaurantes.pin_hash); os outros ficam em pins_equipe.
 */
export type Papel = "dono" | "garcom" | "cozinha" | "caixa";
export const PAPEIS: Papel[] = ["dono", "garcom", "cozinha", "caixa"];

export const NOMES_PAPEL: Record<Papel, string> = {
  dono: "Dono",
  garcom: "Garçom",
  cozinha: "Cozinha e bar",
  caixa: "Caixa",
};

export type Area = "cozinha" | "bar" | "garcom" | "caixa" | "cardapio" | "mesas" | "vendas" | "pins";

/** Telas que cada papel abre. O dono abre todas. */
const AREAS: Record<Papel, Area[]> = {
  dono: ["cozinha", "bar", "garcom", "caixa", "cardapio", "mesas", "vendas", "pins"],
  garcom: ["garcom", "cozinha", "bar"],
  cozinha: ["cozinha", "bar"],
  caixa: ["caixa", "garcom"],
};

/** Ações que cada papel faz, além do dono, que faz todas. */
const ACOES: Record<Exclude<Papel, "dono">, string[]> = {
  garcom: ["aprovar_mesa", "recusar_mesa", "avancar_pedido", "entregar_pedidos", "atender_chamado", "lancar_pedido"],
  // A cozinha marca o que acabou, sem precisar chamar o dono.
  cozinha: ["avancar_pedido", "alternar_prato", "alternar_adicional"],
  caixa: ["fechar_conta", "atender_chamado"],
};

export function ehPapel(v: unknown): v is Papel {
  return typeof v === "string" && (PAPEIS as string[]).includes(v);
}

export function podeVer(papel: Papel, area: Area): boolean {
  return AREAS[papel].includes(area);
}

export function areasDe(papel: Papel): Area[] {
  return AREAS[papel];
}

export function podeFazer(papel: Papel, acao: unknown): boolean {
  if (papel === "dono") return true;
  return typeof acao === "string" && ACOES[papel].includes(acao);
}

/** PIN novo: de 6 a 8 dígitos (o PIN 1234 da demonstração é só para testar). */
export function pinValido(pin: unknown): pin is string {
  return typeof pin === "string" && /^\d{6,8}$/.test(pin);
}
