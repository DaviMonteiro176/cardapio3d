/**
 * Limite simples de tentativas de login (em memória, por processo).
 * Basta para um servidor só; com vários servidores, trocar por algo no banco.
 */
const tentativas = new Map<string, { falhas: number; ate: number }>();
const JANELA_MS = 5 * 60 * 1000;
const MAX_FALHAS = 5;

export function bloqueado(chave: string, agora = Date.now()): boolean {
  const t = tentativas.get(chave);
  if (!t) return false;
  if (t.ate < agora) {
    tentativas.delete(chave);
    return false;
  }
  return t.falhas >= MAX_FALHAS;
}

export function registrarFalha(chave: string, agora = Date.now()): void {
  const t = tentativas.get(chave);
  if (!t || t.ate < agora) tentativas.set(chave, { falhas: 1, ate: agora + JANELA_MS });
  else t.falhas += 1;
}

export function limparFalhas(chave: string): void {
  tentativas.delete(chave);
}
