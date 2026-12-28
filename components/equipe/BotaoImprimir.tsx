"use client";

export default function BotaoImprimir() {
  return <button onClick={() => window.print()}>Imprimir QR codes</button>;
}
