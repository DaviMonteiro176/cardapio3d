# cardapio3d

Cardápio digital com pedido na mesa e prato em realidade aumentada.

O cliente lê o QR code da mesa, escolhe os pratos no celular e envia. O pedido vai para a cozinha, o garçom é
avisado quando fica pronto, e a conta é paga no caixa ou com o garçom, como de costume. Nos pratos com modelo 3D,
o botão "Ver na mesa" mostra o prato em tamanho real sobre a mesa do cliente.

## Rodar no computador

Precisa do Node 20 ou mais novo.

```bash
npm install
npm run dev
```

Abra http://localhost:3000. O banco local é criado sozinho em `./.data/pglite`, já com o restaurante de demonstração:

- Cliente: http://localhost:3000/m/demo-mesa-1
- Equipe: http://localhost:3000/equipe/bar-demo (PIN `1234`)

As telas da equipe começam vazias. Para ver cozinha, bar, garçom, caixa e vendas com pedidos em todos os estados,
deixe o `npm run dev` rodando e, em outro terminal:

```bash
npm run demo:movimento
```

## Verificar

```bash
npm run verificar   # tipos, testes, build e teste de fumaça
```

## Configuração

Veja `.env.example`. Sem nenhuma variável, tudo roda localmente para desenvolvimento.

## Como o projeto evolui

O desenvolvimento acontece no ramo `evolucao`. As regras estão em `CLAUDE.md`, as próximas melhorias em
`ROADMAP.md` e o registro de cada rodada em `DIARIO.md`.
