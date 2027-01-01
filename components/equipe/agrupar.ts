/** Junta os pedidos prontos por mesa, para o garçom levar tudo de uma vez. Mantém a ordem de chegada. */
export function agruparPorMesa<T extends { mesa: number }>(pedidos: T[]): { mesa: number; pedidos: T[] }[] {
  const grupos: { mesa: number; pedidos: T[] }[] = [];
  for (const p of pedidos) {
    const g = grupos.find((x) => x.mesa === p.mesa);
    if (g) g.pedidos.push(p);
    else grupos.push({ mesa: p.mesa, pedidos: [p] });
  }
  return grupos;
}
