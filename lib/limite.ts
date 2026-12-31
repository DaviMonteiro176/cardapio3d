/**
 * Limite de tentativas de login, guardado no banco. Assim vale para todos os
 * servidores ao mesmo tempo (na Vercel, cada pedido pode cair num servidor diferente,
 * e um limite em memória seria contornado).
 *
 * Dois limites a cada 5 minutos:
 * - por restaurante e endereço: 5 erros;
 * - por restaurante, somando todos os endereços: 30 erros. O cabeçalho com o endereço
 *   do cliente pode ser forjado fora de um proxy confiável, e este limite segura quem
 *   troca de endereço a cada tentativa.
 */
import type { Db } from "./db";

const JANELA_MS = 5 * 60 * 1000;
export const MAX_POR_ENDERECO = 5;
export const MAX_POR_RESTAURANTE = 30;

const chaves = (slug: string, endereco: string) => ({
  endereco: `${slug}|${endereco.slice(0, 100)}`,
  restaurante: `${slug}|*`,
});

async function falhasValendo(db: Db, chave: string, agora: number): Promise<number> {
  const [t] = await db.query<{ falhas: number }>(
    "SELECT falhas FROM tentativas_login WHERE chave = $1 AND ate >= to_timestamp($2::float8 / 1000.0)",
    [chave, agora],
  );
  return t?.falhas ?? 0;
}

async function registrarFalha(db: Db, chave: string, agora: number): Promise<void> {
  // Janela vencida recomeça a contagem; senão, soma.
  await db.query(
    `INSERT INTO tentativas_login (chave, falhas, ate) VALUES ($1, 1, to_timestamp(($2::float8 + $3::float8) / 1000.0))
     ON CONFLICT (chave) DO UPDATE SET
       falhas = CASE WHEN tentativas_login.ate < to_timestamp($2::float8 / 1000.0) THEN 1 ELSE tentativas_login.falhas + 1 END,
       ate    = CASE WHEN tentativas_login.ate < to_timestamp($2::float8 / 1000.0) THEN EXCLUDED.ate ELSE tentativas_login.ate END`,
    [chave, agora, JANELA_MS],
  );
}

export async function loginBloqueado(db: Db, slug: string, endereco: string, agora = Date.now()): Promise<boolean> {
  const c = chaves(slug, endereco);
  return (
    (await falhasValendo(db, c.endereco, agora)) >= MAX_POR_ENDERECO ||
    (await falhasValendo(db, c.restaurante, agora)) >= MAX_POR_RESTAURANTE
  );
}

export async function falhaDeLogin(db: Db, slug: string, endereco: string, agora = Date.now()): Promise<void> {
  const c = chaves(slug, endereco);
  await registrarFalha(db, c.endereco, agora);
  await registrarFalha(db, c.restaurante, agora);
  // Faxina: tira o que venceu há mais de um dia, para a tabela não crescer sem fim.
  await db.query("DELETE FROM tentativas_login WHERE ate < to_timestamp($1::float8 / 1000.0) - interval '1 day'", [agora]);
}

/** Acerto limpa só o endereço que acertou; o total do restaurante segue contando. */
export async function acertoDeLogin(db: Db, slug: string, endereco: string): Promise<void> {
  await db.query("DELETE FROM tentativas_login WHERE chave = $1", [chaves(slug, endereco).endereco]);
}
