import { NextResponse } from "next/server";
import { COOKIE_EQUIPE, criarTokenEquipe, DURACAO_COOKIE_SEGUNDOS } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { enderecoDoCliente } from "@/lib/endereco";
import { buscarRestaurantePorSlug, entrarComPin } from "@/lib/equipe";
import { ErroDeNegocio } from "@/lib/erros";
import { acertoDeLogin, falhaDeLogin, loginBloqueado } from "@/lib/limite";
import { lerJson, respostaDeErro } from "@/lib/servidor";

export async function POST(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await params;
    const ip = enderecoDoCliente(req.headers);
    const db = await getDb();
    if (await loginBloqueado(db, slug, ip)) throw new ErroDeNegocio("Muitas tentativas. Espere 5 minutos.", 429);

    const corpo = (await lerJson(req)) as { pin?: unknown } | null;
    const pin = typeof corpo?.pin === "string" ? corpo.pin : "";
    const restaurante = await buscarRestaurantePorSlug(db, slug);
    const papel = await entrarComPin(db, restaurante, pin);
    if (!papel) {
      await falhaDeLogin(db, slug, ip);
      throw new ErroDeNegocio("PIN incorreto.", 401);
    }
    await acertoDeLogin(db, slug, ip);
    const res = NextResponse.json({ ok: true, papel });
    res.cookies.set(COOKIE_EQUIPE, criarTokenEquipe(restaurante.id, papel), {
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
