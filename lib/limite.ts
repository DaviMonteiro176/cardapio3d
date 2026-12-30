/**
 * Limite de tentativas de login (em memória, por processo).
 * Basta para um servidor só; com vários servidores, trocar por algo no banco (ROADMAP).
 *
 * Dois limites a cada 5 minutos:
 * - por restaurante e endereço: 5 erros;
 * - por restaurante, somando todos os endereços: 30 erros. O cabeçalho com o endereço
 *   do cliente pode ser forjado fora de um proxy confiável, e este limite segura quem
 *   troca de endereço a cada tentativa.
 */
const tentativas = new Map<string, { falhas: number; ate: number }>();
const JANELA_MS = 5 * 60 * 1000;
export const MAX_POR_ENDERECO = 5;
export const MAX_POR_RESTAURANTE = 30;

export function bloqueado(chave: string, max: number, agora = Date.now()): boolean {
  const t = tentativas.get(chave);
  if (!t) return false;
  if (t.ate < agora) {
    tentativas.delete(chave);
    return false;
  }
  return t.falhas >= max;
}

export function registrarFalha(chave: string, agora = Date.now()): void {
  const t = tentativas.get(chave);
  if (!t || t.ate < agora) tentativas.set(chave, { falhas: 1, ate: agora + JANELA_MS });
  else t.falhas += 1;
}

export function limparFalhas(chave: string): void {
  tentativas.delete(chave);
}

const chaves = (slug: string, endereco: string) => ({ endereco: `${slug}|${endereco}`, restaurante: `${slug}|*` });

export function loginBloqueado(slug: string, endereco: string, agora = Date.now()): boolean {
  const c = chaves(slug, endereco);
  return bloqueado(c.endereco, MAX_POR_ENDERECO, agora) || bloqueado(c.restaurante, MAX_POR_RESTAURANTE, agora);
}

export function falhaDeLogin(slug: string, endereco: string, agora = Date.now()): void {
  const c = chaves(slug, endereco);
  registrarFalha(c.endereco, agora);
  registrarFalha(c.restaurante, agora);
}

/** Acerto limpa só o endereço que acertou; o total do restaurante segue contando. */
export function acertoDeLogin(slug: string, endereco: string): void {
  limparFalhas(chaves(slug, endereco).endereco);
}
