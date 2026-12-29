# Regras do projeto cardapio3d

Cardápio digital com pedido na mesa para restaurantes. O cliente lê o QR code da
mesa, pede pelo celular, o pedido vai para a cozinha e o garçom é avisado. O
cliente **não paga pelo app**: vê o total e pede a conta, que é paga no caixa ou
com o garçom. O restaurante paga uma mensalidade pelo sistema. Pratos com modelo
3D podem ser vistos em realidade aumentada, em tamanho real, sobre a mesa.

O Davi é o dono do projeto e revisa tudo pelo ramo `evolucao`.

## Rodada de evolução

Quando uma mensagem pedir uma "Rodada de evolução", faça este ciclo inteiro:

1. **Atualizar:** `git fetch origin`, ficar no ramo `evolucao` e trazer o que houver de novo nele.
2. **Ler:** as últimas entradas do `DIARIO.md` e o `ROADMAP.md` inteiro.
3. **Escolher:** um item só, na ordem: algo quebrado, depois "Prioridade alta", depois "Prioridade média".
   Prefira itens que cabem numa rodada. Item grande demais: quebre em partes menores no ROADMAP e faça a primeira.
4. **Implementar** com testes. Toda regra nova de negócio ganha teste em `tests/`.
5. **Verificar:** `npm run verificar` (tipos, testes, build e teste de fumaça). Se falhar, corrija antes de salvar.
   Nunca faça commit com a verificação falhando.
6. **Revisar:** leia com calma uma parte do código que já existe (uma por rodada, em rodízio: banco, pedidos,
   equipe, telas do cliente, telas da equipe, segurança). Corrija o que achar de errado ou confuso.
7. **Ampliar o ROADMAP:** mova o item feito para "Feito" com a data e acrescente pelo menos uma ideia nova
   que você percebeu durante a rodada. O ROADMAP nunca termina.
8. **Registrar** no `DIARIO.md`: data e hora, o que fez, o que testou, problemas encontrados e o próximo passo.
9. **Salvar:** commit com mensagem em português e `git push origin evolucao`.

## Nunca

- Declarar o projeto "pronto", "concluído" ou "finalizado". Sempre existe a próxima melhoria.
- Fazer push no `main`, fazer merge no `main`, usar `--force` ou reescrever o histórico.
- Apagar, pular ou enfraquecer um teste para a verificação passar.
- Colocar senhas, chaves ou tokens no código. Configuração vai em variáveis de ambiente (ver `.env.example`).
- Criar contas, contratar serviços pagos ou depender de serviço externo que precise de chave. Itens assim vão
  para a seção "Precisa do Davi" do ROADMAP.
- Instalar pacote novo numa rodada automática. Item que precise de pacote novo vai para "Precisa do Davi"
  no ROADMAP, com o nome do pacote e o motivo. Com o Davi presente, só pacotes amplamente usados do npm.

## Se travar

Se o mesmo item falhar em duas rodadas seguidas, mova-o para "Travado" no ROADMAP com o motivo e escolha outro.

## Como o código está organizado

- `lib/db.ts`: banco. Sem `DATABASE_URL`, usa PGlite (Postgres local em `./.data/pglite`); com ela, Postgres real.
- `lib/schema.ts`: tabelas (`CREATE ... IF NOT EXISTS`). Dinheiro sempre em centavos, inteiro.
- `lib/seed.ts`: restaurante de demonstração `bar-demo`, PIN `1234`, mesas `demo-mesa-1` a `demo-mesa-6`.
- `lib/pedidos.ts`: lado do cliente (pedido, situação da mesa, conta, chamar garçom).
- `lib/equipe.ts`: painéis e ações da equipe. **Toda consulta filtra pelo restaurante logado.**
- `lib/auth.ts`: PIN com scrypt e cookie assinado (HMAC com `SESSION_SECRET`).
- `app/m/[token]`: telas do cliente. `app/equipe/[slug]`: telas da equipe. `app/api`: rotas.
- `components/VerNaMesa.tsx`: realidade aumentada com o model-viewer (`ar-scale="fixed"` para tamanho real).
- Telas da equipe atualizam por consulta periódica (`useConsultaPeriodica`).

## Regras de negócio que não podem quebrar

- O primeiro pedido de uma mesa vazia espera o garçom aprovar (evita trote). Os seguintes vão direto para a cozinha.
- Um restaurante nunca vê nem altera dados de outro.
- Pedido recusado não entra na conta. Serviço de 10% opcional, configurável por restaurante.
- O app não recebe pagamento do cliente.
- Textos para o usuário em português do Brasil.
