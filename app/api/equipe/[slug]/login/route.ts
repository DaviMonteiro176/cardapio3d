import { NextResponse } from "next/server";
import { COOKIE_EQUIPE, conferirPin, criarTokenEquipe, DURACAO_COOKIE_SEGUNDOS } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { buscarRestaurantePorSlug } from "@/lib/equipe";
import { ErroDeNegocio } from "@/lib/erros";
import { bloqueado, limparFalhas, registrarFalha } from "@/lib/limite";
import { lerJson, respostaDeErro } from "@/lib/servidor";

export async function POST(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await params;
    const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
    const chave = `${slug}|${ip}`;
    if (bloqueado(chave)) throw new ErroDeNegocio("Muitas tentativas. Espere 5 minutos.", 429);

    const corpo = (await lerJson(req)) as { pin?: unknown } | null;
    const pin = typeof corpo?.pin === "string" ? corpo.pin : "";
    const db = await getDb();
    const restaurante = await buscarRestaurantePorSlug(db, slug);
    if (!conferirPin(pin, restaurante.pin_hash)) {
      registrarFalha(chave);
      throw new ErroDeNegocio("PIN incorreto.", 401);
    }
    limparFalhas(chave);
    const res = NextResponse.json({ ok: true });
    res.cookies.set(COOKIE_EQUIPE, criarTokenEquipe(restaurante.id), {
      httpOnly: true,
      sameSite: "lax",
      // Cookie seguro sempre que a conexão for HTTPS (direta ou atrás de proxy).
      secure: new URL(req.url).protocol === "https:" || req.headers.get("x-forwarded-proto") === "https",
      path: "/",
      maxAge: DURACAO_COOKIE_SEGUNDOS,
    });
    return res;
  } catch (e) {
    return respostaDeErro(e);
  }
}
