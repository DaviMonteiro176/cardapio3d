import Link from "next/link";

export default function Inicio() {
  return (
    <main className="pagina">
      <h1>Cardápio 3D</h1>
      <p>
        Cardápio digital com pedido pela mesa: o cliente lê o QR code, escolhe os pratos no celular, e o pedido vai
        direto para a cozinha. Nos pratos com modelo 3D, dá para ver o prato servido na própria mesa, em tamanho real.
      </p>
      <div className="lista">
        <div className="cartao">
          <strong>Testar como cliente</strong>
          <p className="suave pequeno">Mesa 1 do restaurante de demonstração.</p>
          <Link href="/m/demo-mesa-1">Abrir o cardápio da mesa 1</Link>
        </div>
        <div className="cartao">
          <strong>Testar como equipe</strong>
          <p className="suave pequeno">PIN da demonstração: 1234.</p>
          <Link href="/equipe/bar-demo">Entrar no painel do Bar Demo</Link>
        </div>
      </div>
    </main>
  );
}
