/** Erro esperado (entrada inválida, recurso inexistente). Vira resposta HTTP com a mensagem. */
export class ErroDeNegocio extends Error {
  constructor(
    message: string,
    public readonly status: number = 400,
  ) {
    super(message);
    this.name = "ErroDeNegocio";
  }
}

export function naoEncontrado(oque: string): ErroDeNegocio {
  return new ErroDeNegocio(`${oque} não encontrado.`, 404);
}
