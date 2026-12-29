import { lerArquivo } from "@/lib/arquivos";

export async function GET(_req: Request, { params }: { params: Promise<{ nome: string }> }) {
  const { nome } = await params;
  const arquivo = await lerArquivo(nome);
  if (!arquivo) return new Response("Não encontrado", { status: 404 });
  return new Response(new Uint8Array(arquivo.bytes), {
    headers: {
      "Content-Type": arquivo.mime,
      // O nome é aleatório e muda a cada envio, então pode ficar em cache por muito tempo.
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
