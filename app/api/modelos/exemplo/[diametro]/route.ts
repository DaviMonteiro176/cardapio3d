import { pratoDeExemplo } from "@/lib/glb";

/**
 * Prato de exemplo em 3D, no diâmetro pedido em centímetros (5 a 200).
 * Usado pelo restaurante de demonstração para testar o "Ver na mesa".
 */
export async function GET(_req: Request, { params }: { params: Promise<{ diametro: string }> }) {
  const { diametro } = await params;
  const cm = Number(diametro.replace(/\.glb$/, ""));
  if (!Number.isInteger(cm) || cm < 5 || cm > 200) return new Response("Diâmetro inválido", { status: 400 });
  return new Response(new Uint8Array(pratoDeExemplo(cm)), {
    headers: {
      "Content-Type": "model/gltf-binary",
      "Cache-Control": "public, max-age=86400",
    },
  });
}
