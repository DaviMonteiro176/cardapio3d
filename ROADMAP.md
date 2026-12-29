# ROADMAP

Lista viva de melhorias. Ela cresce a cada rodada e nunca fica "concluída".
Base do plano: cardápio com pedido na mesa (MVP), depois prato na mesa em 3D (fase 2), depois crescer (fase 3).

## Prioridade alta

- [ ] Modelos 3D por prato: envio de GLB e USDZ no painel do dono e botão "Ver na mesa" no cardápio.
- [ ] Prato de demonstração com um GLB de exemplo em escala real, para testar o "Ver na mesa" sem modelar nada.
- [ ] Garçom lança pedido já aprovado pela tela de mesas (hoje ele abre o cardápio do cliente e depois aprova).
- [ ] Aviso no caixa e no garçom para mesa aberta há muito tempo sem pedido novo.
- [ ] Limitar pedidos por mesa (por exemplo, no máximo 1 a cada 10 segundos) para evitar clique duplo e abuso.
- [ ] Reordenar categorias e pratos no painel do dono (subir e descer).
- [ ] Apagar categoria vazia e arquivar prato que saiu do cardápio de vez (sem perder o histórico dos pedidos).

## Prioridade média

- [ ] "Foto plana em escala": gerar um GLB de disco fino com a foto de cima e o diâmetro do prato, para todo prato ter "Ver na mesa".
- [ ] Papéis da equipe (dono, garçom, cozinha, caixa) com PINs separados e telas limitadas a cada papel.
- [ ] Limite de tentativas de login guardado no banco (hoje é em memória, por processo).
- [ ] Adicionais por prato (ex.: bacon extra) com preço.
- [ ] Vendas do dia no painel do dono: total, por forma de pagamento, pratos mais pedidos, tempo médio de preparo.
- [ ] Fila do bar separada da cozinha (categoria marcada como "bar").
- [ ] Migrações versionadas do banco em vez de só `CREATE ... IF NOT EXISTS`.
- [ ] Cadastro de restaurante novo (hoje só existe a demonstração) com slug, nome e PIN.
- [ ] Reduzir a foto no envio (largura máxima de 1200 px) direto no navegador, com canvas, para o cardápio abrir mais rápido no 4G.
- [ ] Tempo real com Server-Sent Events ou Supabase Realtime no lugar da consulta a cada 3 segundos.
- [ ] Revisão de acessibilidade: contraste, rótulos, navegação por teclado e leitores de tela.

## Ideias

- [ ] Instalar o painel da equipe na tela inicial (PWA) e notificação no celular do garçom.
- [ ] Modo escuro para a tela da cozinha.
- [ ] Cardápio em inglês para turistas.
- [ ] Avaliação dos pratos depois da conta.
- [ ] Impressão do pedido na cozinha.
- [ ] Restaurante pausar o pedido pelo celular em horário de pico (só cardápio).

## Precisa do Davi

- [ ] Guardar as fotos no Supabase Storage em produção. Hoje ficam numa pasta do servidor, que a Vercel apaga a cada publicação. Depende de criar o Supabase.
- [ ] Autorizar instalar o Playwright e o navegador dele, para o teste de interface no navegador (cliente pede, garçom aprova, cozinha prepara, caixa fecha). Nas rodadas automáticas não instalo pacote novo sem o sim dele.
- [ ] Publicar na Vercel e criar o banco no Supabase (contas e chaves são dele). Depois: definir `DATABASE_URL`, `SESSION_SECRET` e `APP_URL`.
- [ ] Decidir nome do produto, preços e domínio.
- [ ] Fotos e modelos 3D de um restaurante piloto.

## Travado

(nada por enquanto)

## Feito

- 29/12/2026: fotos dos pratos (envio, troca e remoção no painel do dono; tipo conferido pelos bytes; até 3 MB; foto antiga apagada).
- 29/12/2026: editar prato (nome, descrição, preço, categoria, serve, diâmetro), criar e renomear categorias. Demonstração com PIN 1234 deixa de ser criada em produção.
- 28/12/2026: base do MVP (cardápio por QR da mesa, pedido, aprovação do garçom, cozinha, avisos, pedir a conta, caixa, cardápio do dono, mesas com QR code, testes e teste de fumaça).
