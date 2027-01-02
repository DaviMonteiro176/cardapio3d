# ROADMAP

Lista viva de melhorias. Ela cresce a cada rodada e nunca fica "concluída".
Base do plano: cardápio com pedido na mesa (MVP), depois prato na mesa em 3D (fase 2), depois crescer (fase 3).

## Prioridade alta

- [ ] Medir também o USDZ (hoje só o GLB é medido; o iPhone usa o USDZ quando existe).

## Prioridade média

- [ ] PIN por pessoa (Ana, garçonete) em vez de por papel, para saber quem aprovou, lançou ou fechou cada conta.
- [ ] Registro das ações da equipe (quem fez o quê e quando), visível só para o dono.
- [ ] Trocar o PIN 1234 da demonstração obrigatoriamente no primeiro acesso de um restaurante de verdade.
- [ ] Política de segurança de conteúdo (CSP) testada com o model-viewer, que usa workers e blobs.
- [ ] Migrações versionadas do banco em vez de só `CREATE ... IF NOT EXISTS` e `ADD COLUMN IF NOT EXISTS` (a rodada 7 já precisou de uma coluna nova).
- [ ] Teste que roda o esquema e as consultas num Postgres de verdade (o mesmo do Supabase), além do PGlite.
- [ ] Cadastro de restaurante novo (hoje só existe a demonstração) com slug, nome e PIN.
- [ ] Recortar a foto em círculo no painel do dono, para a foto plana não mostrar o fundo da mesa nas bordas.
- [ ] Vendas: fuso por restaurante (hoje é fixo em São Paulo) e comparar com o mesmo dia da semana anterior.
- [ ] Vendas: planilha de um período (semana, mês), não só de um dia.
- [ ] Modo "tela cheia" da cozinha, com letras maiores e sem o menu, para tablet na parede.
- [ ] Coluna própria para ligar as partes do mesmo envio (hoje a ligação é pela mesma hora da transação, que funciona porque a mesa fica travada).
- [ ] Teste de concorrência de verdade (duas conexões ao mesmo tempo) para as trocas de estado, num Postgres real.
- [ ] Foto no formato WebP para os navegadores que aceitam (ainda menor que JPG), com JPG de reserva.
- [ ] Recorte da foto (quadrado ou círculo) na hora do envio, no navegador.
- [ ] Teto de pedidos por minuto configurável pelo dono (hoje é fixo em 8 por mesa).
- [ ] Destino por prato, além do da categoria (ex.: caipirinha na categoria Petiscos indo para o bar).
- [ ] Mais filas configuráveis (ex.: sobremesas, churrasqueira), não só cozinha e bar.
- [ ] Adicionais diferentes por unidade no carrinho (hoje os adicionais marcados valem para todas as unidades do mesmo prato).
- [ ] Grupos de opções obrigatórias (ex.: ponto da carne, escolha de molho) com mínimo e máximo, além dos adicionais livres.
- [ ] Vendas: adicionais mais pedidos e quanto rendem no dia.
- [ ] Avisar o cliente quando o preço de um prato do carrinho mudou desde que ele escolheu (hoje o total só se atualiza).
- [ ] Guardar a hora da última faxina no banco, para valer entre servidores (hoje fica na memória de cada um).
- [ ] Mostrar ao dono quanto espaço as fotos e modelos ocupam.
- [ ] Sinônimos da busca editáveis pelo dono (cada restaurante tem suas gírias, como "breja" ou "tira-gosto").
- [ ] Busca tolerante a um erro de digitação ("parmegina" acha "parmegiana").
- [ ] Guardar os ids dos adicionais no item do pedido (hoje só os nomes, separados por vírgula; um adicional com vírgula no nome não volta ao repetir a rodada).
- [ ] Cliente repetir a última rodada pelo próprio celular ("mais uma igual").
- [ ] Tempo de preparo por prato medido por item (a cozinha marca cada prato pronto), não pelo pedido inteiro.
- [ ] Aviso na cozinha quando um pedido passa do tempo médio daquele prato.
- [ ] Tempo real com Server-Sent Events ou Supabase Realtime no lugar da consulta a cada 3 segundos.
- [ ] Revisão de acessibilidade: contraste, rótulos, navegação por teclado e leitores de tela.

## Ideias

- [ ] Botão "Encher com pedidos de exemplo" no painel do dono, só no restaurante de demonstração, para quem não usa terminal.
- [ ] Página de apresentação (/demo) com links para cada tela e o PIN, para mostrar o sistema a um restaurante.
- [ ] Instalar o painel da equipe na tela inicial (PWA) e notificação no celular do garçom.
- [ ] Modo escuro para a tela da cozinha.
- [ ] Cardápio em inglês para turistas.
- [ ] Avaliação dos pratos depois da conta.
- [ ] Impressão do pedido na cozinha.
- [ ] Restaurante pausar o pedido pelo celular em horário de pico (só cardápio).

## Precisa do Davi

- [ ] Testar o "Ver na mesa" num iPhone e num Android de verdade, com o prato de exemplo da demonstração (Batata frita ou Filé à parmegiana). Só dá para conferir em aparelho.
- [ ] Guardar as fotos no Supabase Storage em produção. Hoje ficam numa pasta do servidor, que a Vercel apaga a cada publicação. Depende de criar o Supabase.
- [ ] Autorizar instalar o Playwright e o navegador dele, para o teste de interface no navegador (cliente pede, garçom aprova, cozinha prepara, caixa fecha). Nas rodadas automáticas não instalo pacote novo sem o sim dele.
- [ ] Publicar na Vercel e criar o banco no Supabase (contas e chaves são dele). Depois: definir `DATABASE_URL`, `SESSION_SECRET` e `APP_URL`.
- [ ] Decidir nome do produto, preços e domínio.
- [ ] Fotos e modelos 3D de um restaurante piloto.

## Travado

(nada por enquanto)

## Feito

- 01/01/2027: vendas mostram o tempo de preparo da cozinha e do bar separados (na tela e na planilha). No erro de pedido repetido, o cliente tem um atalho para ver os pedidos da mesa. Índices por data para as consultas de vendas.
- 01/01/2027: botão "Limpar fotos e 3D sem uso" no cardápio do dono (apaga só arquivos sem prato e com mais de uma hora). Texto de ajuda do envio de foto atualizado para a redução automática.
- 01/01/2027: o garçom vê prato e bebida prontos da mesma mesa num card só e entrega tudo com um toque. A troca de estado do pedido só vale se ele ainda estiver no estado que a tela viu.
- 01/01/2027: a cozinha vê se a bebida da mesma mesa já está pronta no bar (e o bar vê a comida), para o garçom levar tudo junto. O dono copia os adicionais de um prato para outro.
- 01/01/2027: adicionais editados na própria linha (nome e preço), sem janelas do navegador, e com subir e descer para mudar a ordem em que o cliente vê.
- 01/01/2027: endereço do cliente confiável para o limite de login (na Vercel, o cabeçalho que ela mesma escreve; fora dela, o que o proxy acrescentou, não o que o cliente inventou). Editar nome e preço de um adicional.
- 01/01/2027: miniatura da foto (480 px) feita no navegador e usada na lista do cardápio; a foto grande fica para o detalhe. Apagar uma categoria agora apaga do disco as fotos e os 3D dos pratos arquivados dela.
- 01/01/2027: tempo de preparo conta a partir da aprovação da mesa (coluna nova com a hora em que o pedido entrou na fila), sem somar a espera do garçom. O cliente é avisado quando um prato ou adicional do carrinho guardado saiu porque acabou.
- 31/12/2026: busca no cardápio do cliente (sem acento, por nome, descrição ou categoria, aparece com mais de 8 pratos). Tela da cozinha e do bar fica acesa enquanto aberta e mostra uma faixa piscando com as mesas de pedido novo. Aviso de que o USDZ do iPhone não muda ao ajustar a escala do GLB.
- 31/12/2026: foto reduzida no navegador antes do envio (lado maior até 1600 px, em JPG), o que aceita foto de celular de mais de 3 MB e converte WebP e HEIC para JPG, que a foto plana em escala aceita. Número de conexões do banco configurável para a Vercel.
- 31/12/2026: botão "Ajustar para X cm" que corrige o modelo 3D fora de escala (põe uma escala por cima da cena, sem mexer na geometria). Limite de tentativas de login guardado no banco, valendo para todos os servidores.
- 31/12/2026: o dono vê a medida do modelo 3D (calculada do arquivo GLB, com as escalas dos nós) ao lado do diâmetro cadastrado, com aviso de fora de escala e prévia do 3D no painel. Tempo do aviso de mesa parada escolhido pelo dono (de 30 minutos a 3 horas, ou desligado).
- 31/12/2026: dia de trabalho que vira às 5h (o dono escolhe de meia-noite a 12h), para a madrugada do bar contar no dia anterior. Planilha do dia em CSV para o Excel. Carrinho do cliente guardado na aba, para não sumir quando ele vai em "Acompanhar" e volta.
- 31/12/2026: papéis da equipe com PINs separados (dono, garçom, cozinha e bar, caixa). Cada papel só abre as suas telas e só faz as suas ações (o servidor confere). O dono cria, troca e apaga os PINs pela tela "PINs"; PIN novo tem de 6 a 8 números; dois papéis não podem ter o mesmo PIN; trocar ou apagar um PIN derruba quem entrou com o antigo.
- 31/12/2026: fila do bar separada da cozinha. Cada categoria diz para onde vão os pedidos (cozinha ou bar); um envio com comida e bebida vira dois pedidos, um em cada fila, com a conta junta. Tela "Bar" na equipe. O garçom vê se o pronto é prato ou bebida.
- 30/12/2026: folhas do cardápio (detalhe do prato e carrinho) acessíveis: o foco entra, o Tab não sai, Esc fecha e o foco volta ao botão que abriu. Botão "Ligar o som dos avisos" na cozinha e no garçom. Esquema do banco aplicado com trava, para várias instâncias subirem juntas.
- 30/12/2026: adicionais por prato (ex.: cheddar e bacon) com preço: o dono cria, pausa e apaga; o cliente marca no detalhe do prato; o preço soma no item; a cozinha vê o adicional em destaque; o pedido guarda o nome e o preço da hora. Corpo JSON das rotas públicas com teto de 64 KB.
- 30/12/2026: o mesmo pedido mandado de novo em 10 segundos é barrado como clique duplo (vale para cliente e garçom), e uma mesa não passa de 8 pedidos por minuto. O botão de enviar fica travado até a tela seguinte abrir. O garçom vê o que a mesa já pediu e o total antes de lançar mais.
- 30/12/2026: vendas do dia no painel (total, mesas fechadas, ticket médio, por forma de pagamento, pratos mais pedidos, tempo médio de preparo). Corrigido pedido pronto de mesa já fechada que ficava preso nas telas da cozinha e do garçom.
- 30/12/2026: "foto plana em escala": todo prato com foto (JPG ou PNG) e diâmetro ganha "Ver na mesa", com a foto num disco do tamanho real. Preço máximo de R$ 10.000 por prato e total da mesa em BIGINT.
- 30/12/2026: arquivar e trazer de volta prato (sai do cardápio, mas o histórico dos pedidos fica), apagar categoria sem pratos ativos. Índices que faltavam no banco.
- 30/12/2026: reordenar categorias e pratos (subir e descer). Limite de login por restaurante, além do limite por endereço. Cabeçalhos de segurança (sem abrir em quadro de outro site, nosniff, referrer, permissões).
- 30/12/2026: aviso de mesa aberta sem pedido há 60 minutos, para o garçom e o caixa. Corrigido o bipe que parava depois de alguns pedidos.
- 29/12/2026: garçom lança pedido pela tela de mesas, direto para a cozinha (e aprova a mesa se ela estava esperando). Tecla Esc fecha o detalhe do prato e o carrinho.
- 29/12/2026: modelos 3D por prato (GLB e USDZ no painel do dono), prato 3D de exemplo gerado em código no tamanho real, dois pratos da demonstração com "Ver na mesa". Fechamento da conta trava a mesa e confere o total que o caixa viu.
- 29/12/2026: fotos dos pratos (envio, troca e remoção no painel do dono; tipo conferido pelos bytes; até 3 MB; foto antiga apagada).
- 29/12/2026: editar prato (nome, descrição, preço, categoria, serve, diâmetro), criar e renomear categorias. Demonstração com PIN 1234 deixa de ser criada em produção.
- 28/12/2026: base do MVP (cardápio por QR da mesa, pedido, aprovação do garçom, cozinha, avisos, pedir a conta, caixa, cardápio do dono, mesas com QR code, testes e teste de fumaça).
