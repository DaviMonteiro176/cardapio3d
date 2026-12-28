# DIÁRIO

Registro de cada rodada de trabalho, mais recente no topo.

## 28/12/2026, 19h: base do MVP

**O que foi feito**
- Projeto Next.js 16 com TypeScript, do zero.
- Banco: PGlite (Postgres local, sem senha) para desenvolvimento e testes; Postgres real quando houver `DATABASE_URL`.
- Restaurante de demonstração `bar-demo` com 6 mesas, 3 categorias e 9 pratos.
- Cliente: cardápio pelo QR da mesa, carrinho com observação, envio para a cozinha, acompanhamento dos pedidos,
  conta com serviço de 10% e divisão por pessoa, "Chamar garçom" e "Pedir a conta". Sem pagamento no app.
- Garçom: aprova a mesa nova (evita trote), vê pratos prontos e chamados, mapa de mesas.
- Cozinha: fila com tempo desde o pedido, preparar, pronto, recusar, bipe para pedido novo.
- Caixa: contas abertas, escolhe a forma de pagamento e libera a mesa.
- Dono: pausa prato que acabou, cria prato, cadastra mesas e imprime os QR codes.
- Prato em 3D com o model-viewer (`ar-scale="fixed"`), carregado só quando o prato tem modelo.
- Login da equipe por PIN (scrypt) com cookie assinado e limite de 5 tentativas a cada 5 minutos.

**Testes**
- 27 testes de unidade e de fluxo (Vitest) passando, incluindo isolamento entre restaurantes.
- Teste de fumaça (`npm run fumaca`) com 21 verificações por HTTP no app compilado, todas passando.

**Problemas encontrados e corrigidos**
- O PGlite não criava a pasta `.data`; agora o código cria antes de abrir o banco.
- O cookie da equipe era marcado como seguro em produção mesmo em HTTP local; agora depende de a conexão ser HTTPS.
- O preço "32.50" virava R$ 3.250,00 no cadastro de prato; corrigido e coberto por teste.
- O teste de fumaça deixava o servidor vivo ao terminar; agora encerra o grupo de processos.

**Ainda não verificado**
- A aparência das telas num navegador de verdade (só testei por HTTP). O primeiro item do ROADMAP cobre isso.
- O "Ver na mesa" num celular, porque ainda não há nenhum modelo 3D cadastrado.

**Próximo passo**
- Teste de interface no navegador e, em seguida, edição de pratos e envio de fotos.
