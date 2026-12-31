/** Minutos sem pedido novo para uma mesa aberta ser lembrada ao garçom e ao caixa. */
export const MINUTOS_MESA_PARADA = 60;

/** Minutos desde um horário (ISO ou Date), nunca negativo. */
export function minutosDesde(quando: string | Date, agora = Date.now()): number {
  const t = typeof quando === "string" ? new Date(quando).getTime() : quando.getTime();
  return Math.max(0, Math.floor((agora - t) / 60000));
}

/**
 * Mesa aberta sem pedido novo há muito tempo: pode ter ido embora sem pagar,
 * ou está esperando alguém passar. Não conta mesa que já pediu a conta.
 */
export function mesaParada(
  ultimoPedidoEm: string | Date | null,
  pediuConta: boolean,
  agora = Date.now(),
  limite = MINUTOS_MESA_PARADA,
): boolean {
  if (!ultimoPedidoEm || pediuConta || limite <= 0) return false;
  return minutosDesde(ultimoPedidoEm, agora) >= limite;
}
