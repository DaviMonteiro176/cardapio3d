import { headers } from "next/headers";
import { redirect } from "next/navigation";
import QRCode from "qrcode";
import { restauranteLogado } from "@/lib/servidor";
import ConfigMesaParada from "@/components/equipe/ConfigMesaParada";
import NavEquipe from "@/components/equipe/NavEquipe";
import NovaMesa from "@/components/equipe/NovaMesa";
import BotaoImprimir from "@/components/equipe/BotaoImprimir";

export const dynamic = "force-dynamic";

async function enderecoBase(): Promise<string> {
  if (process.env.APP_URL) return process.env.APP_URL.replace(/\/$/, "");
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

export default async function PaginaMesas({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const logado = await restauranteLogado(slug, "mesas");
  if (!logado) redirect(`/equipe/${slug}`);
  const { db, restaurante } = logado;
  const mesas = await db.query<{ numero: number; token: string }>(
    "SELECT numero, token FROM mesas WHERE restaurante_id = $1 ORDER BY numero",
    [restaurante.id],
  );
  const [cfg] = await db.query<{ m: number }>("SELECT minutos_mesa_parada AS m FROM restaurantes WHERE id = $1", [restaurante.id]);
  const base = await enderecoBase();
  const comQr = await Promise.all(
    mesas.map(async (m) => {
      const url = `${base}/m/${m.token}`;
      return { ...m, url, svg: await QRCode.toString(url, { type: "svg", margin: 1, width: 180 }) };
    }),
  );
  return (
    <main className="pagina-larga">
      <div className="nao-imprimir">
        <NavEquipe slug={slug} nome={restaurante.nome} papel={logado.papel} />
        <div className="linha" style={{ alignItems: "center", marginBottom: 12 }}>
          <NovaMesa slug={slug} />
          <BotaoImprimir />
        </div>
        <p>
          <ConfigMesaParada slug={slug} minutos={cfg?.m ?? 60} />
        </p>
      </div>
      <div className="grade">
        {comQr.map((m) => (
          <div key={m.token} className="cartao qr" style={{ textAlign: "center" }}>
            <strong style={{ fontSize: "1.3rem" }}>Mesa {m.numero}</strong>
            <div dangerouslySetInnerHTML={{ __html: m.svg }} />
            <p className="pequeno" style={{ margin: 0 }}>
              Aponte a câmera para ver o cardápio e pedir
            </p>
            <a className="pequeno nao-imprimir" href={`/m/${m.token}`}>
              Abrir como cliente
            </a>
          </div>
        ))}
      </div>
    </main>
  );
}
