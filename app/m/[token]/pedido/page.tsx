import AcompanharMesa from "@/components/AcompanharMesa";

export default async function PaginaPedido({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <AcompanharMesa token={token} />;
}
