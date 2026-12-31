/**
 * Login da equipe por PIN do restaurante.
 *
 * O PIN é guardado com scrypt e sal. A sessão da equipe é um cookie assinado
 * com HMAC (SESSION_SECRET), no formato `restauranteId.papel.expiraEm.assinatura`.
 */
import { createHmac, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { ehPapel, type Papel } from "./papeis";

export const COOKIE_EQUIPE = "cardapio_equipe";
const DURACAO_MS = 1000 * 60 * 60 * 16; // um turno longo

export function hashPin(pin: string, sal = randomBytes(16).toString("hex")): string {
  const hash = scryptSync(pin, sal, 32).toString("hex");
  return `${sal}:${hash}`;
}

export function conferirPin(pin: string, guardado: string): boolean {
  const [sal, hash] = guardado.split(":");
  if (!sal || !hash) return false;
  const calculado = Buffer.from(scryptSync(pin, sal, 32).toString("hex"));
  const esperado = Buffer.from(hash);
  return calculado.length === esperado.length && timingSafeEqual(calculado, esperado);
}

function segredo(): string {
  const s = process.env.SESSION_SECRET;
  if (s && s.length >= 16) return s;
  if (process.env.NODE_ENV === "production") {
    throw new Error("Defina SESSION_SECRET (16 caracteres ou mais) em produção.");
  }
  return "segredo-de-desenvolvimento-nao-usar-em-producao";
}

function assinar(dados: string): string {
  return createHmac("sha256", segredo()).update(dados).digest("base64url");
}

export function criarTokenEquipe(restauranteId: number, papel: Papel, agora = Date.now()): string {
  const dados = `${restauranteId}.${papel}.${agora + DURACAO_MS}`;
  return `${dados}.${assinar(dados)}`;
}

export type SessaoEquipe = { restauranteId: number; papel: Papel; emitidoEm: number };

/** Lê o token da equipe. Nulo se a assinatura não confere ou se expirou. */
export function lerTokenEquipe(token: string | undefined, agora = Date.now()): SessaoEquipe | null {
  if (!token) return null;
  const partes = token.split(".");
  if (partes.length !== 4) return null;
  const [id, papel, expira, assinatura] = partes;
  const dados = `${id}.${papel}.${expira}`;
  const esperada = Buffer.from(assinar(dados));
  const recebida = Buffer.from(assinatura);
  if (esperada.length !== recebida.length || !timingSafeEqual(esperada, recebida)) return null;
  const fim = Number(expira);
  if (!Number.isFinite(fim) || fim < agora) return null;
  const n = Number(id);
  if (!Number.isInteger(n) || n <= 0 || !ehPapel(papel)) return null;
  return { restauranteId: n, papel, emitidoEm: fim - DURACAO_MS };
}

export const DURACAO_COOKIE_SEGUNDOS = DURACAO_MS / 1000;
