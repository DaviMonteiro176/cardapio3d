/** Formata centavos em reais: 3250 → "R$ 32,50". */
export function formatarReais(centavos: number): string {
  const negativo = centavos < 0;
  const abs = Math.abs(Math.round(centavos));
  const reais = Math.floor(abs / 100)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  const cent = (abs % 100).toString().padStart(2, "0");
  return `${negativo ? "-" : ""}R$ ${reais},${cent}`;
}

/** Taxa de serviço de 10%, arredondada para o centavo mais próximo. */
export function taxaServico(subtotalCentavos: number): number {
  return Math.round(subtotalCentavos * 0.1);
}

/**
 * Divide um total entre pessoas sem perder centavos: as primeiras pessoas
 * pagam 1 centavo a mais quando a divisão não é exata.
 */
export function dividirConta(totalCentavos: number, pessoas: number): number[] {
  const n = Math.max(1, Math.floor(pessoas));
  const base = Math.floor(totalCentavos / n);
  const resto = totalCentavos - base * n;
  return Array.from({ length: n }, (_, i) => base + (i < resto ? 1 : 0));
}

/** Converte "32,50", "32.50" ou "R$ 1.032,50" em centavos. Devolve null se não for um valor válido. */
export function lerPreco(texto: string): number | null {
  let limpo = texto.trim().replace(/^R\$\s*/i, "");
  // Com vírgula, o ponto é separador de milhar ("1.032,50"); sem vírgula, o ponto é decimal ("32.50").
  if (limpo.includes(",")) limpo = limpo.replace(/\./g, "").replace(",", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(limpo)) return null;
  return Math.round(Number(limpo) * 100);
}
