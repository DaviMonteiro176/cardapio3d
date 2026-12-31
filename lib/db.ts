/**
 * Camada de banco de dados.
 *
 * - Sem DATABASE_URL: usa o PGlite (Postgres rodando dentro do Node), com os
 *   dados em ./.data/pglite. Serve para desenvolvimento e testes, sem senha.
 * - Com DATABASE_URL: usa um Postgres de verdade (por exemplo, o do Supabase).
 *
 * As duas opções expõem a mesma interface `Db`, então o resto do código não
 * sabe qual banco está por trás.
 */
import { SCHEMA_SQL } from "./schema";
import { semearDemo } from "./seed";

export interface Db {
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]>;
  exec(sql: string): Promise<void>;
  transaction<R>(fn: (tx: Db) => Promise<R>): Promise<R>;
}

type PgliteLike = {
  query: (sql: string, params?: unknown[]) => Promise<{ rows: unknown[] }>;
  exec: (sql: string) => Promise<unknown>;
  transaction: <R>(fn: (tx: PgliteLike) => Promise<R>) => Promise<R>;
};

function dePglite(pg: PgliteLike): Db {
  return {
    async query<T>(sql: string, params: unknown[] = []) {
      const r = await pg.query(sql, params);
      return r.rows as T[];
    },
    async exec(sql: string) {
      await pg.exec(sql);
    },
    transaction<R>(fn: (tx: Db) => Promise<R>) {
      return pg.transaction((tx) => fn(deTransacaoPglite(tx)));
    },
  };
}

function deTransacaoPglite(tx: PgliteLike): Db {
  return {
    async query<T>(sql: string, params: unknown[] = []) {
      const r = await tx.query(sql, params);
      return r.rows as T[];
    },
    async exec(sql: string) {
      await tx.exec(sql);
    },
    // Já estamos dentro de uma transação: só executa a função.
    transaction<R>(fn: (inner: Db) => Promise<R>) {
      return fn(deTransacaoPglite(tx));
    },
  };
}

/** Banco em memória com o esquema aplicado. Usado nos testes. */
export async function criarBancoEmMemoria(): Promise<Db> {
  const { PGlite } = await import("@electric-sql/pglite");
  const pg = new PGlite();
  const db = dePglite(pg as unknown as PgliteLike);
  await aplicarEsquema(db, false);
  return db;
}

async function criarBancoLocal(): Promise<Db> {
  const { PGlite } = await import("@electric-sql/pglite");
  const { mkdirSync } = await import("node:fs");
  const pasta = process.env.PGLITE_DIR ?? "./.data/pglite";
  // O PGlite não cria as pastas acima da dele.
  mkdirSync(pasta, { recursive: true });
  const pg = new PGlite(pasta);
  return dePglite(pg as unknown as PgliteLike);
}

async function criarBancoPostgres(url: string): Promise<Db> {
  const { default: postgres } = await import("postgres");
  // prepare: false porque o pooler do Supabase em modo transação não guarda comandos preparados.
  // Na Vercel cada instância abre as suas conexões: com muitas instâncias, 5 cada esgota o banco.
  const max = Math.min(20, Math.max(1, Number(process.env.DB_MAX_CONEXOES) || 5));
  const sql = postgres(url, { max, prepare: false, idle_timeout: 20 });
  // Tipagem frouxa de propósito: o objeto de transação do `postgres` não tem `begin`.
  type Conexao = {
    unsafe: (text: string, params?: never[]) => Promise<unknown>;
    begin?: (fn: (tx: Conexao) => Promise<unknown>) => Promise<unknown>;
  };
  const deSql = (s: Conexao): Db => ({
    async query<T>(text: string, params: unknown[] = []) {
      const rows = await s.unsafe(text, params as never[]);
      return rows as unknown as T[];
    },
    async exec(text: string) {
      await s.unsafe(text);
    },
    transaction<R>(fn: (tx: Db) => Promise<R>) {
      if (typeof s.begin === "function") {
        return s.begin((tx) => fn(deSql(tx))) as Promise<R>;
      }
      return fn(deSql(s));
    },
  });
  return deSql(sql as unknown as Conexao);
}

/**
 * O restaurante de demonstração (PIN 1234) só é criado fora de produção,
 * ou em produção se SEMEAR_DEMO=sim. SEMEAR_DEMO=nao desliga sempre.
 */
export function deveSemearDemo(env: Record<string, string | undefined>): boolean {
  if (env.SEMEAR_DEMO === "nao") return false;
  if (env.SEMEAR_DEMO === "sim") return true;
  return env.NODE_ENV !== "production";
}

/** Número fixo da trava do esquema no Postgres (qualquer número serve, desde que seja sempre o mesmo). */
const TRAVA_ESQUEMA = 727274;

/**
 * Aplica o esquema (e a demonstração, se pedida) numa transação com trava.
 * Na Vercel, várias instâncias sobem juntas e rodam o esquema ao mesmo tempo;
 * sem a trava, dois `CREATE TABLE IF NOT EXISTS` simultâneos podem falhar.
 */
export async function aplicarEsquema(db: Db, semear: boolean): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.query("SELECT pg_advisory_xact_lock($1)", [TRAVA_ESQUEMA]);
    await tx.exec(SCHEMA_SQL);
    if (semear) await semearDemo(tx);
  });
}

const global = globalThis as unknown as { __cardapioDb?: Promise<Db> };

/** Banco da aplicação (um só por processo). Aplica o esquema e semeia a demonstração. */
export function getDb(): Promise<Db> {
  if (!global.__cardapioDb) {
    global.__cardapioDb = (async () => {
      const url = process.env.DATABASE_URL;
      const db = url ? await criarBancoPostgres(url) : await criarBancoLocal();
      await aplicarEsquema(db, deveSemearDemo(process.env));
      return db;
    })();
    global.__cardapioDb.catch(() => {
      global.__cardapioDb = undefined;
    });
  }
  return global.__cardapioDb;
}
