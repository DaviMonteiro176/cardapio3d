import { notFound } from "next/navigation";
import { getDb } from "@/lib/db";
import { buscarCardapio, buscarMesa } from "@/lib/cardapio";
import { ErroDeNegocio } from "@/lib/erros";
import CardapioCliente from "@/components/CardapioCliente";

export const dynamic = "force-dynamic";

export default async function PaginaDaMesa({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const db = await getDb();
  let mesa;
  try {
    mesa = await buscarMesa(db, token);
  } catch (e) {
    if (e instanceof ErroDeNegocio && e.status === 404) notFound();
    throw e;
  }
  const categorias = await buscarCardapio(db, mesa.restaurante_id);
  return (
    <CardapioCliente
      token={token}
      restaurante={mesa.restaurante_nome}
      mesa={mesa.numero}
      categorias={categorias}
    />
  );
}
