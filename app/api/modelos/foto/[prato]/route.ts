import { lerArquivo, nomeLocal } from "@/lib/arquivos";
import { getDb } from "@/lib/db";
import { pratoComFoto } from "@/lib/glb";

/** "Foto plana em escala" de um prato: a foto de cima num disco do diâmetro real. */
export async function GET(_req: Request, { params }: { params: Promise<{ prato: string }> }) {
  const { prato } = await params;
  const id = Number(prato.replace(/\.glb$/, ""));
  if (!Number.isInteger(id) || id <= 0) return new Response("Prato inválido", { status: 400 });
  const db = await getDb();
  const [p] = await db.query<{ foto_url: string | null; diametro_cm: number | null }>(
    "SELECT foto_url, diametro_cm FROM pratos WHERE id = $1 AND NOT arquivado",
    [id],
  );
  const nome = nomeLocal(p?.foto_url);
  if (!p || !nome || !p.diametro_cm) return new Response("Sem foto ou diâmetro", { status: 404 });
  const arquivo = await lerArquivo(nome);
  if (!arquivo || (arquivo.mime !== "image/jpeg" && arquivo.mime !== "image/png")) {
    return new Response("Foto indisponível", { status: 404 });
  }
  const glb = pratoComFoto(p.diametro_cm, { bytes: new Uint8Array(arquivo.bytes), mime: arquivo.mime });
  return new Response(new Uint8Array(glb), {
    headers: { "Content-Type": "model/gltf-binary", "Cache-Control": "public, max-age=86400" },
  });
}
