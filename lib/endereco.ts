/**
 * Endereço (IP) do cliente para o limite de tentativas de login.
 *
 * - Na Vercel (VERCEL=1): a Vercel escreve x-forwarded-for e x-vercel-forwarded-for
 *   ela mesma e não repassa o que o cliente mandou, então dá para confiar. Preferimos
 *   x-vercel-forwarded-for, que não muda se houver outro proxy na frente.
 * - Fora da Vercel: o primeiro item de x-forwarded-for é o que o cliente diz, e ele
 *   pode inventar um a cada tentativa. Usamos o último, que é o que o nosso proxy
 *   (nginx, por exemplo) acrescentou. Sem proxy nenhum, qualquer valor é do cliente;
 *   por isso existe também o limite por restaurante, que não depende do endereço.
 */
export function enderecoDoCliente(headers: Headers, env: Record<string, string | undefined> = process.env): string {
  const limpar = (v: string | null | undefined) => (v ?? "").trim().slice(0, 64);
  if (env.VERCEL === "1") {
    const daVercel = limpar(headers.get("x-vercel-forwarded-for")?.split(",")[0]);
    if (daVercel) return daVercel;
    const primeiro = limpar(headers.get("x-forwarded-for")?.split(",")[0]);
    if (primeiro) return primeiro;
  }
  const lista = (headers.get("x-forwarded-for") ?? "").split(",").map((p) => p.trim()).filter(Boolean);
  const ultimo = limpar(lista[lista.length - 1]);
  return ultimo || limpar(headers.get("x-real-ip")) || "local";
}
