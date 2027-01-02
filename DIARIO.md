# DIÁRIO

Registro de cada rodada de trabalho, mais recente no topo.

## 02/01/2027, 15h40 (rodada 33): garçom repete a última rodada

- Feito: na tela de lançar pedido, o garçom tem "Repetir a última rodada", que enche o carrinho com o último envio da mesa (prato e bebida do mesmo envio juntos, sem o que foi recusado), com adicionais e observações. O que acabou desde então fica de fora, com aviso.
- Feito: `ultimaRodada` em lib/pedidos.ts e `rodadaParaCarrinho` em components/carrinho.ts. Os adicionais voltam pelo nome, porque o pedido guarda os nomes.
- Feito: a conferência do carrinho da rodada 30 ("acabou enquanto você escolhia") agora vale também na tela do garçom.
- Revisão (banco): a busca da última rodada usa os índices de pedidos por sessão e de itens por pedido, que já existiam. Nada errado encontrado.
- Testes: 132 passando (1 novo), teste de fumaça com 1 verificação nova, build ok.
- Próximo: medir o USDZ.

## 02/01/2027, 12h40 (rodada 32): busca por adicional e sinônimos

- Feito: a busca do cardápio do cliente também olha os adicionais ("bacon" acha a Batata frita) e aceita sinônimos simples: refri e refrigerante; cerva, breja, chope e cerveja; petisco, porção e tira-gosto; bife e filé; batatinha e batata; água. Todas as palavras continuam precisando aparecer, então "refri laranja" não acha nada.
- Revisão (segurança): conferi que os cookies da equipe e os PINs são comparados em tempo constante, que as páginas mandam nosniff e a política de referência, e que o endpoint novo da rodada 30 (cardápio da mesa) só mostra o que a própria página da mesa já mostra. Nada errado encontrado.
- Testes: 131 passando (1 novo), build e teste de fumaça ok.
- Próximo: medir o USDZ.

## 02/01/2027, 09h40 (rodada 31): faxina de arquivos sozinha

- Feito: `faxinaDeTempoEmTempo` em lib/faxina.ts. Depois de um envio de foto ou modelo 3D, o servidor responde e, em seguida (com `after` do Next), apaga os arquivos sem uso, no máximo uma vez por dia por servidor. A regra de segurança é a mesma do botão: só apaga arquivo com nome gerado pelo sistema, que nenhum prato usa e que tem mais de uma hora. Erro na faxina nunca atrapalha o envio.
- Feito: o painel do cardápio explica que a limpeza também é automática.
- Revisão (telas da equipe): conferi que o caixa manda o total que viu ao fechar a conta (o servidor recusa se a mesa pediu algo no meio) e que o botão de faxina fica travado enquanto roda. Nada errado encontrado.
- Testes: 130 passando (1 novo), build e teste de fumaça ok.
- Próximo: medir o USDZ.

## 02/01/2027, 06h40 (rodada 30): carrinho confere o que acabou

- Feito: ao abrir o carrinho, o cardápio do cliente busca o cardápio de agora (`GET /api/mesa/[token]/cardapio`) e tira o prato ou adicional que acabou enquanto ele escolhia, com o aviso "Acabou enquanto você escolhia e saiu do pedido". O total passa a usar o preço atual. Antes, o cliente só descobria no erro do envio.
- Feito: `paraSalvar` em components/carrinho.ts, usado ao guardar o carrinho na aba e nessa conferência.
- Revisão (telas do cliente): o carrinho guardado e o conferido passam pela mesma função (`restaurarCarrinho`), então os limites (20 unidades, 200 letras na observação) valem nos dois caminhos. Sem rede, a conferência é pulada e o servidor confere no envio.
- Testes: 129 passando (1 novo), teste de fumaça com 2 verificações novas, build ok.
- Próximo: medir o USDZ; faxina automática de arquivos.

## 02/01/2027, 03h40 (rodada 29): pratos que mais demoram

- Feito: `vendasDoDia` devolve `preparo_por_prato`, os 5 pratos com maior tempo médio da entrada na fila até ficar pronto. Como o pedido fica pronto inteiro, o tempo do pedido conta para cada prato dele, uma vez por pedido. A tela de vendas mostra "Pratos que mais demoraram" (quando há dois ou mais) e a planilha ganha uma linha por prato.
- Revisão (equipe): conferi que as ações de adicionais, chamados e cópia de adicionais só mexem em dados do próprio restaurante. Nada errado encontrado; atender um chamado já atendido é inofensivo.
- Testes: 128 passando (1 novo), build e teste de fumaça ok.
- Próximo: medir o USDZ; faxina automática de arquivos.

## 02/01/2027, 00h40 (rodada 28): movimento de demonstração

- Motivo: o Davi quis ver como as telas estão. Não consegui tirar prints (a nuvem não abre navegador), e rodando no computador dele as telas da equipe começariam vazias.
- Feito: `npm run demo:movimento` (scripts/movimento-demo.mjs), só com `fetch`, sem pacote novo. Com o app rodando, enche a demonstração: mesa 2 esperando o garçom, mesa 3 na fila da cozinha e do bar, mesa 4 com prato em preparo, bebida pronta e chamando o garçom, mesa 5 pedindo a conta, mesa 6 fechada no Pix. README explica.
- Feito: o teste de fumaça roda o movimento no fim e confere prato em preparo, mesa para aprovar e duas mesas fechadas nas vendas.
- Revisão (pedidos): rodei o movimento duas vezes seguidas num banco novo; a segunda foi barrada pela proteção de pedido repetido (certo). A mensagem do script mandava "rodar o npm run dev" nesse caso; agora só diz isso quando o app não responde, e no 409 explica que é preciso esperar 10 segundos.
- Testes: 127 passando, build ok, teste de fumaça com 4 verificações novas.
- Próximo: tempo de preparo por prato; medir o USDZ.

## 01/01/2027, 21h40 (rodada 27): preparo por fila e atalho no erro

- Feito: `vendasDoDia` devolve `preparo_por_fila` (cozinha e bar, com minutos e número de pedidos). A tela de vendas mostra "Cozinha: 25 min · Bar: 4 min" quando há as duas filas, e a planilha ganha uma linha para cada.
- Feito: quando o servidor barra o pedido repetido, a mensagem de erro no carrinho do cliente traz o link "Ver os pedidos da mesa".
- Revisão (banco): as consultas de vendas filtram por data, mas não havia índice por data; com meses de uso, o banco leria todas as mesas e pedidos antigos. Criei um índice parcial em `sessoes_mesa(fechada_em)` para as mesas fechadas e outro em `pedidos(criado_em)`.
- Testes: 127 passando (1 novo, 1 ampliado), build e teste de fumaça ok.
- Próximo: tempo de preparo por prato; medir o USDZ.

## 01/01/2027, 18h40 (rodada 26): faxina de arquivos sem uso

- Feito: `lib/faxina.ts` lista a pasta de arquivos, junta todos os endereços que os pratos usam (foto, miniatura, GLB e USDZ, de todos os restaurantes) e apaga só os arquivos com o nome que o sistema gera, sem uso e com mais de uma hora (para não pegar um envio que está acontecendo). Ação `faxina_arquivos`, só do dono, e botão "Limpar fotos e 3D sem uso" no cardápio.
- Revisão (segurança e telas da equipe): a faxina nunca toca em arquivo com nome fora do padrão nem em arquivo em uso; o teste confere os dois casos. O texto de ajuda do cardápio ainda falava em "até 3 MB" e formatos fixos, desde a rodada 18 desatualizado; agora explica que a foto do celular é reduzida antes de enviar.
- Testes: 126 passando (1 novo), build e teste de fumaça ok.
- Próximo: rodar a faxina sozinha de vez em quando; medir o USDZ.

## 01/01/2027, 15h40 (rodada 25): entregar tudo de uma vez

- Feito: `agruparPorMesa` junta os prontos por mesa na tela do garçom: um card com "Cozinha: ..." e "Bar: ...", e o botão "Entreguei tudo na mesa". Ação nova `entregar_pedidos` (tudo ou nada, numa transação, só pedidos prontos do restaurante). O garçom pode usá-la; a regra foi acrescentada em `lib/papeis.ts`.
- Revisão (equipe): `avancar_pedido` lia o estado, conferia a transição e gravava sem olhar se o estado tinha mudado no meio. Com a cozinha e o garçom tocando ao mesmo tempo, um podia passar por cima do outro. Agora o UPDATE exige o estado lido e devolve 409 se mudou. Um teste de concorrência de verdade (duas conexões) fica para o Postgres real, no ROADMAP.
- Testes: 125 passando (2 novos), build e teste de fumaça ok.
- Próximo: faxina de arquivos órfãos; medir o USDZ.

## 01/01/2027, 12h40 (rodada 24): a outra metade do pedido e copiar adicionais

- Feito: `painelCozinha` devolve `outra_fila`, a situação da outra parte do mesmo envio (mesma sessão, mesma hora, outra fila). A cozinha vê "A bebida desta mesa já está pronta" em verde, ou "está na fila"/"em preparo"; o bar vê o mesmo sobre a comida.
- Feito: ação `copiar_adicionais` (pula os que o destino já tem com o mesmo nome, sem diferença de maiúscula, e não copia pela metade se passaria de 10). No painel do dono, "Copiar os adicionais de" com os outros pratos que têm adicionais.
- Revisão (pedidos): conferi que ligar as partes pelo mesmo horário é seguro: as partes nascem na mesma transação (mesmo `now()`), e dois envios da mesma mesa não coincidem porque a mesa fica travada durante o envio. Deixei no ROADMAP uma coluna própria para isso.
- Testes: 123 passando (2 novos), build e teste de fumaça ok.
- Próximo: juntar prato e bebida prontos num card do garçom; faxina de arquivos órfãos.

## 01/01/2027, 09h40 (rodada 23): editar e ordenar adicionais

- Feito: a edição de adicional usava duas janelas `prompt()` do navegador, ruins no celular. Virou um formulário na própria linha, com Salvar e Cancelar.
- Feito: ação `mover_adicional` e setas ↑↓ em cada adicional. A função `reordenar` passou a aceitar adicionais, conferindo o restaurante pelo prato (adicional não tem coluna de restaurante).
- Revisão (banco e código): o comentário "Lê e valida os campos de um prato" tinha ficado em cima da função dos adicionais na rodada 22; cada função voltou a ter o seu. Nada mais achado.
- Testes: 121 passando (1 novo), build e teste de fumaça ok.
- Próximo: copiar adicionais entre pratos; faxina de arquivos órfãos.

## 01/01/2027, 06h40 (rodada 22): endereço do cliente e editar adicional

- Feito: `lib/endereco.ts`. Li a documentação da Vercel sobre os cabeçalhos da requisição: ela sobrescreve x-forwarded-for e não repassa o que o cliente mandou, para evitar falsificação, e x-vercel-forwarded-for é igual mas não muda com outro proxy na frente. Com `VERCEL=1` (variável que a própria Vercel define), usamos esse. Fora da Vercel, usamos o último item de x-forwarded-for (o que o nosso proxy acrescentou), não o primeiro (que o cliente pode inventar a cada tentativa). O endereço é cortado em 64 caracteres antes de virar chave no banco.
- Feito: ação `editar_adicional` e botão "Editar" nos adicionais do painel do dono. Pedidos antigos continuam com o nome e o preço da hora.
- Revisão (segurança): o login usava o primeiro item de x-forwarded-for, que fora da Vercel é escolhido pelo cliente; trocando o valor a cada tentativa, o limite de 5 erros por endereço não pegava. (O limite de 30 por restaurante já segurava o pior.) Coberto acima.
- Testes: 120 passando (3 novos), build e teste de fumaça ok.
- Próximo: reordenar adicionais; faxina de arquivos órfãos.

## 01/01/2027, 03h40 (rodada 21): miniatura da foto

- Feito: `pratos.miniatura_url`. No envio, o navegador faz duas versões (1600 px e 480 px); a rota de foto aceita o campo "miniatura" (até 300 KB, tipo conferido pelos bytes). A lista do cardápio usa a miniatura, e o detalhe do prato usa a grande. Trocar ou remover a foto apaga as duas. Sem miniatura (navegador que não reduz), a lista usa a foto grande, como antes.
- Revisão (telas do cliente e arquivos): apagar uma categoria apagava os pratos arquivados dela no banco, mas deixava as fotos e os modelos 3D deles perdidos no disco. Agora os arquivos vão junto.
- Testes: 117 passando (2 novos), build e teste de fumaça ok.
- Próximo: endereço do cliente confiável atrás da Vercel; faxina de arquivos órfãos.

## 01/01/2027, 00h40 (rodada 20): preparo desde a aprovação e aviso no carrinho

- Feito: `pedidos.recebido_em`, gravado quando o pedido entra na fila (na criação, se a mesa já está aprovada; na aprovação do garçom, se não). As vendas medem o preparo de `recebido_em` até `pronto_em` (pedidos antigos, sem a coluna, usam a hora do pedido). Antes, uma mesa que esperou 30 minutos pela aprovação parecia ter levado 30 minutos a mais na cozinha.
- Feito: o carrinho guardado também guarda o nome do prato; `restaurarCarrinho` devolve o que saiu, e o cardápio mostra "Saiu do seu pedido porque acabou: ..." com um botão "Entendi".
- Revisão (equipe): sem erro novo nas ações da equipe; todas conferem o restaurante e, pela rota, o papel.
- Testes: 115 passando (1 novo, 2 ampliados), build e teste de fumaça ok.
- Próximo: miniatura menor da foto para a lista; endereço do cliente confiável atrás da Vercel.

## 31/12/2026, 21h40 (rodada 19): busca no cardápio e tela da cozinha

- Feito: `filtrarCardapio` em `components/carrinho.ts` (testado): todas as palavras precisam aparecer no nome, na descrição ou na categoria, sem diferença de acento e maiúscula. O campo de busca aparece no cardápio do cliente quando há mais de 8 pratos.
- Feito: `ManterTelaAcesa` usa a trava de tela do navegador (Wake Lock) na cozinha e no bar, e pede de novo quando a aba volta a aparecer; avisa quando o navegador não tem isso. Faixa "Pedido novo: mesa X" piscando por 8 segundos (sem animação para quem pediu menos movimento no sistema).
- Feito: ao ajustar a escala do GLB, o aviso de confirmação lembra que o USDZ do iPhone não muda.
- Revisão (pedidos): sem erro novo. Achei e evitei um erro antes de enviar: o temporizador da faixa era zerado a cada consulta de 3 segundos e a faixa nunca sumiria; ficou num efeito separado.
- Testes: 114 passando (1 novo), build e teste de fumaça ok. A trava de tela e a faixa só rodam no navegador e ainda não foram vistas funcionando.
- Próximo: miniatura menor da foto para a lista; endereço do cliente confiável atrás da Vercel.

## 31/12/2026, 15h40 (rodada 18): foto reduzida no navegador

- Feito: `components/equipe/reduzirFoto.ts` abre a foto com `createImageBitmap` (respeitando a rotação do celular), reduz o lado maior para até 1600 px e salva em JPG 85% com fundo branco. Foto pequena em JPG ou PNG vai como está; WebP e HEIC (quando o navegador abre) viram JPG. Se o navegador não abrir a imagem, manda a original e o servidor decide.
- Antes, a foto de um iPhone (uns 4 MB) era recusada por passar de 3 MB; agora vira algumas centenas de KB. O campo aceita qualquer imagem.
- Revisão (banco): o Postgres de produção abria 5 conexões fixas por instância. Na Vercel, com várias instâncias, isso esgota o limite do Supabase. Agora `DB_MAX_CONEXOES` define o número (de 1 a 20) e conexões paradas fecham em 20 s; o `.env.example` explica o uso do pooler na porta 6543.
- Testes: 113 passando (2 novos), build e teste de fumaça ok. A redução em si (canvas) só roda no navegador e ainda não foi vista funcionando; entra no teste de interface quando o Playwright for liberado.
- Próximo: miniatura menor para a lista do cardápio; endereço do cliente confiável atrás da Vercel.

## 31/12/2026, 12h40 (rodada 17): corrigir escala do 3D e limite de login no banco

- Feito: `reescalarGlb` em `lib/medida.ts` reescreve só o bloco JSON do GLB, pondo um nó com a escala por cima das raízes da cena (o bloco binário fica igual, byte a byte). Ação `corrigir_escala`: lê o GLB enviado, calcula o fator para o maior lado bater com o diâmetro cadastrado, guarda o arquivo novo, atualiza a medida e apaga o antigo. Não mexe se já estiver em escala, e pede o diâmetro se faltar.
- Feito: no cardápio do dono, quando o modelo está fora de escala, aparece "Ajustar para X cm" ao lado do aviso.
- Revisão (segurança): o limite de tentativas de login ficava na memória de cada servidor; na Vercel, cada tentativa pode cair num servidor diferente, e o limite seria contornado. Agora fica na tabela `tentativas_login` (com faxina das linhas vencidas). Também deixei explícito o tipo dos parâmetros de hora (`::float8`) nas consultas, porque o Postgres de verdade não adivinha o tipo de `$2 + $3`.
- Testes: 111 passando (4 novos), build e teste de fumaça ok.
- Próximo: endereço do cliente confiável atrás da Vercel; foto reduzida no navegador.

## 31/12/2026, 09h40 (rodada 16): medida do 3D e tempo da mesa parada

- Feito: `lib/medida.ts` lê o JSON do GLB e calcula largura, profundidade e altura em cm a partir do min/max do POSITION, aplicando matriz ou translação, rotação e escala de cada nó (com proteção contra ciclo e árvore enorme). O envio do GLB guarda `pratos.modelo_diametro_mm`; remover o modelo apaga a medida. A demonstração já nasce com a medida.
- Feito: no cardápio do dono, cada prato com 3D mostra "o modelo mede X cm, o prato cadastrado tem Y cm", em vermelho quando foge mais de 25%, e o botão "Ver prévia do 3D".
- Feito: `restaurantes.minutos_mesa_parada` (0, 30, 45, 60, 90, 120 ou 180; 0 desliga). Garçom e caixa recebem o valor no painel; o dono escolhe na tela de mesas.
- Revisão (telas da equipe): as telas do garçom e do caixa usavam o limite fixo em código; agora vêm do servidor. Sem outros problemas achados nesta área.
- Testes: 107 passando (5 novos), build e teste de fumaça ok.
- Próximo: corrigir escala do modelo com um botão, ou foto reduzida no navegador antes do envio.

## 31/12/2026, 06h40 (rodada 15): dia de trabalho, planilha e carrinho guardado

- Feito: `restaurantes.hora_virada` (padrão 5, de 0 a 12) e `diaOperacional(agora, horaVirada)`. As vendas usam a virada em todas as consultas; o dono troca na tela de vendas (ação `definir_virada`). Oportuno na virada do ano: o que for vendido até as 5h do dia 1º conta no dia 31.
- Feito: rota `/api/equipe/[slug]/vendas-csv` (só quem abre Vendas) com ponto e vírgula, vírgula decimal e BOM, e proteção contra fórmula em nome de prato (=, +, -, @ ganham apóstrofo). Link "Baixar planilha do dia".
- Revisão (telas do cliente): o carrinho ficava só na memória da página; ir em "Acompanhar pedidos" e voltar esvaziava tudo. Agora fica guardado na aba (`sessionStorage`), remontado com o cardápio de agora (`components/carrinho.ts`, testado), e é apagado logo depois de o pedido ser aceito.
- Testes: os testes de vendas usavam a data do calendário e quebrariam entre meia-noite e 5h; passaram a usar o dia de trabalho. 102 passando (4 novos), build e teste de fumaça (com a planilha) ok.
- Próximo: revisão das telas da equipe; itens do ROADMAP como busca de prato ou foto reduzida no navegador.

## 31/12/2026, 03h40 (rodada 14): papéis da equipe

- Feito: `lib/papeis.ts` com as telas (`podeVer`) e as ações (`podeFazer`) de cada papel. Garçom: aprovar, recusar, lançar, entregar, atender chamado. Cozinha e bar: avançar pedido e marcar o que acabou. Caixa: fechar conta e atender chamado. Dono: tudo.
- Feito: tabela `pins_equipe` (garçom, cozinha, caixa) e `restaurantes.pin_alterado_em`. O login descobre o papel pelo PIN; o cookie agora leva o papel (`id.papel.expira.assinatura`) e a sessão só vale se o PIN do papel não mudou depois do login. Os cookies antigos, de 3 partes, deixam de valer (é preciso entrar de novo).
- Feito: as rotas de painel, ação, foto e modelo conferem o papel (403); as páginas mandam de volta ao início quem não pode abrir. Menu e início mostram só as telas do papel, com o nome do papel ao lado de "Sair". Tela "PINs" para o dono.
- Revisão (equipe): `exigirEquipe` só olhava o restaurante; qualquer pessoa com o PIN fazia tudo, inclusive mudar preço e fechar conta. Coberto acima. Teste de fumaça ganhou 9 conferências de papéis pelas rotas de verdade.
- Testes: 98 passando (7 novos), build e teste de fumaça ok.
- Próximo: revisão das telas do cliente; ideias novas no ROADMAP (PIN por pessoa, registro de ações).

## 31/12/2026, 00h40 (rodada 13): fila do bar

- Feito: colunas `categorias.destino` e `pedidos.destino` ('cozinha' ou 'bar', com CHECK criado só se ainda não existe). `criarPedido` separa o envio por fila e cria um pedido para cada; devolve `pedidoIds`. A demonstração manda Bebidas para o bar.
- Feito: `painelCozinha(db, id, "bar")` e a visão `bar` no painel; página `/equipe/[slug]/bar` (a mesma tela da cozinha). O dono escolhe a fila de cada categoria no cardápio. O garçom vê "bebida pronta no bar" ou "prato pronto na cozinha", e o cliente vê "bar" no acompanhamento.
- Revisão (pedidos): com o envio dividido em dois pedidos, o clique duplo e o limite por minuto quebrariam. Agora a comparação junta os pedidos do mesmo envio (mesma hora da transação) e o limite conta envios, não pedidos. Teste antigo ajustado: o pedido do garçom com batata e cerveja agora cai metade na cozinha e metade no bar.
- Testes: 91 passando (4 novos), build e teste de fumaça ok.
- Próximo: papéis da equipe com PINs separados (a cozinha e o bar não precisam ver o caixa).

## 30/12/2026, 21h40 (rodada 12): foco nas folhas, som dos avisos e trava do esquema

- Feito: componente `Folha` (detalhe do prato e carrinho) com `aria-modal`, foco que entra ao abrir, Tab preso dentro (função `proximoFoco`, testada), Esc fecha, rolagem do fundo travada e foco devolvido ao botão que abriu.
- Feito: botão "Ligar o som dos avisos" nas telas da cozinha e do garçom. O navegador só toca som depois de um toque; o botão faz o toque, testa o bipe e vira "Som ligado". Qualquer toque na tela também libera, sem bipar. Se o navegador suspender o som, o botão volta.
- Revisão (banco): o esquema rodava sem trava. Na Vercel, várias instâncias sobem juntas e dois `CREATE TABLE IF NOT EXISTS` ao mesmo tempo podem falhar no Postgres. Agora `aplicarEsquema` roda numa transação com `pg_advisory_xact_lock`, junto com a semente da demonstração.
- Testes: 87 passando (3 novos), build e teste de fumaça ok.
- Próximo: papéis da equipe com PINs separados, ou fila do bar separada da cozinha.

## 30/12/2026, 18h40 (rodada 11): adicionais por prato

- Feito: tabela `adicionais` (por prato, com preço e "acabou/voltou") e coluna `itens_pedido.adicionais` com os nomes da hora do pedido. O preço do item já soma os adicionais, e a conta separa "Batata frita" de "Batata frita (+ Cheddar e bacon)".
- Feito: o pedido confere que cada adicional é do mesmo prato, existe e está disponível. Ações do dono `criar_adicional`, `alternar_adicional` e `apagar_adicional`, sempre conferindo o restaurante. Até 10 adicionais por prato, até R$ 1.000 cada.
- Feito: no cardápio do cliente, caixas de marcar no detalhe do prato (marcar num prato fora do pedido já põe uma unidade). Carrinho, acompanhamento e cozinha mostram os adicionais. Painel do dono ganhou "Adicionais" em cada prato. A demonstração tem adicionais na batata e no filé.
- Revisão (segurança): `lerJson` lia o corpo inteiro das rotas públicas da mesa, sem teto. Agora conta os bytes enquanto lê e para em 64 KB (413), mesmo sem Content-Length.
- Testes: 84 passando (9 novos), build e teste de fumaça ok.
- Próximo: prender o foco na folha aberta (acessibilidade) ou papéis da equipe.

## 30/12/2026, 15h40 (rodada 10): pedido repetido e o que a mesa já pediu

- Feito: `criarPedido` agora confere, com a mesa travada, se o mesmo pedido (mesmo nome, mesmos itens e observações) foi feito na sessão nos últimos 10 segundos e devolve 409. Pedido recusado não conta. Uma mesa não passa de 8 pedidos por minuto (429). Vale também para o garçom.
- Feito: a tela de lançar pedido do garçom mostra os itens que a mesa já pediu e o total até agora, e avisa se a mesa ainda espera aprovação.
- Revisão (telas do cliente): o botão "Enviar para a cozinha" voltava a ficar ativo antes de a tela seguinte abrir, e um segundo toque mandava o pedido de novo. Agora só volta no erro. No acompanhamento, o rótulo "Dividir por" apontava para um texto, não para um campo; virou rótulo acessível com leitura ao vivo do número.
- Testes: 75 passando (4 novos), build e teste de fumaça ok.
- Próximo: adicionais por prato (bacon extra) ou prender o foco na folha aberta.

## 30/12/2026, 12h40 (rodada 9): vendas do dia

**O que foi feito**
- Tela "Vendas" na área da equipe: total recebido, mesas fechadas, ticket médio por mesa, total por forma de
  pagamento, os 10 pratos mais pedidos e o tempo médio até o prato ficar pronto. Dá para escolher outro dia.
- O dia é contado no fuso de São Paulo. Coluna nova `pedidos.pronto_em`, gravada quando a cozinha marca "pronto".

**Revisão de código (área: equipe)**
- Achei um erro: se o caixa fechava a mesa com um pedido ainda "pronto" (o garçom não tinha marcado como entregue),
  esse pedido ficava para sempre nas telas da cozinha e do garçom. Agora as duas telas só mostram pedidos de mesas
  abertas ou esperando aprovação.

**Testes**
- 71 testes passando (4 novos: soma do dia por forma de pagamento com mesa recusada fora, outro dia e outro
  restaurante vazios, data inválida e fuso, pedido pronto de mesa fechada). Teste de fumaça com 2 verificações novas.

**Próximo passo**
- Adicionais por prato (ex.: bacon extra).

## 30/12/2026, 9h40 (rodada 8): foto plana em escala

**O que foi feito**
- Todo prato com foto JPG ou PNG e diâmetro cadastrado ganha "Ver na mesa", mesmo sem modelo 3D. O sistema monta
  na hora um disco fino do tamanho real com a foto de cima estampada (`pratoComFoto` em `lib/glb.ts`, rota
  `/api/modelos/foto/[prato].glb`). O cliente vê o aviso "Foto do prato no tamanho real".
- O gerador de GLB agora embute imagens (textura com coordenadas UV), seguindo o glTF 2.0 sem extensões.
- O endereço do 3D muda quando a foto ou o diâmetro mudam, para o celular não ficar com uma versão velha guardada.
- O modelo enviado pelo dono continua tendo prioridade sobre a foto plana.

**Revisão de código (área: pedidos)**
- Preço até R$ 100.000 por prato, com 30 itens de 20 unidades, podia passar do limite de número inteiro do banco no
  total da mesa. Limitei o preço a R$ 10.000 por prato (mais que isso é quase sempre erro de digitação) e passei o
  total pago para BIGINT, com uma alteração que só roda se a coluna ainda for INTEGER.

**Testes**
- 67 testes passando (3 novos: UV da tampa, foto embutida e ligada à textura, escolha entre modelo do dono, foto
  plana e nada; mais as verificações de preço máximo e do tipo BIGINT). Teste de fumaça com 2 verificações novas.

**Ainda não verificado**
- A aparência da foto plana num celular de verdade. Continua em "Precisa do Davi".

**Próximo passo**
- Adicionais por prato (ex.: bacon extra), ou vendas do dia no painel do dono.

## 30/12/2026, 6h40 (rodada 7): arquivar prato e apagar categoria

**O que foi feito**
- O dono arquiva um prato que saiu do cardápio de vez. Ele some do cardápio do cliente, não pode mais ser pedido,
  e vai para a lista "Arquivados" no painel, de onde pode voltar. Os pedidos antigos continuam com o nome e o preço
  da época.
- O dono apaga uma categoria que não tem pratos ativos. Se ela tiver pratos arquivados, o painel avisa que eles
  serão apagados de vez antes de confirmar.
- Coluna nova `pratos.arquivado`, criada com `ADD COLUMN IF NOT EXISTS`, então bancos que já existiam também
  recebem a coluna ao iniciar.

**Revisão de código (área: banco)**
- O Postgres não cria índice para chave estrangeira sozinho, e várias buscas de toda hora não tinham índice: itens
  por pedido (a fila da cozinha lê isso a cada 3 segundos), chamados por sessão, pratos e categorias por restaurante,
  sessões por mesa. Criei os cinco.

**Testes**
- 64 testes passando (4 novos: arquivar e restaurar, apagar categoria, isolamento entre restaurantes, esquema
  aplicado de novo sem perder dados). Teste de fumaça com 2 verificações novas, tudo passando.

**Próximo passo**
- "Foto plana em escala" (todo prato com foto ganha "Ver na mesa"), ou adicionais por prato.

## 30/12/2026, 3h40 (rodada 6): ordem do cardápio e segurança

**O que foi feito**
- O dono sobe e desce categorias e pratos no painel do cardápio, com setas. O cliente vê a nova ordem na hora.
  Cada movimento regrava a ordem de todos os irmãos (0, 1, 2…), o que conserta ordens repetidas antigas.

**Revisão de código (área: segurança)**
- O limite de login era só por endereço, e o cabeçalho com o endereço do cliente pode ser forjado fora de um proxy
  confiável. Agora há também um limite de 30 erros a cada 5 minutos por restaurante, somando todos os endereços.
  Com PIN de 4 dígitos, isso ainda é fraco a longo prazo; foi para o ROADMAP pedir 6 dígitos e deixar o dono trocar o PIN.
- Cabeçalhos de segurança em todas as páginas: nenhuma pode abrir dentro de um quadro de outro site (protege o
  painel da equipe contra clique enganado), nosniff, referrer e permissões (só a câmera, que a realidade aumentada usa).
  A política de conteúdo (CSP) ficou para o ROADMAP, porque precisa ser testada com o model-viewer.

**Testes**
- 60 testes passando (5 novos: ordem de categorias e pratos, pontas, outro restaurante e direção inválida; limites
  de login por endereço, por restaurante e acerto). Teste de fumaça com 2 verificações novas, tudo passando.

**Próximo passo**
- Apagar categoria vazia e arquivar prato que saiu do cardápio de vez.

## 30/12/2026, 0h40 (rodada 5): aviso de mesa parada

**O que foi feito**
- Mesa aberta sem pedido novo há 60 minutos aparece em amarelo no mapa do garçom, com "Sem pedido há 1h05", e ganha
  um aviso na lista: passar na mesa para ver se precisam de algo ou se já querem a conta. No caixa, a mesa mostra
  o mesmo selo. Mesa que já pediu a conta não entra no aviso.
- Regra em `lib/tempo.ts` (`mesaParada`), usada pelas duas telas. Os painéis agora trazem a hora do último pedido.

**Revisão de código (área: telas da equipe)**
- O bipe da cozinha e do garçom criava um AudioContext novo a cada aviso. O Chrome limita quantos podem existir,
  então o som parava depois de alguns pedidos. Agora há um só, reaproveitado. Ficou uma ideia no ROADMAP: um botão
  para liberar o som, porque o navegador só toca som depois de um toque na página.

**Testes**
- 55 testes passando (4 novos: limite de 60 minutos, mesa que pediu a conta, minutos nunca negativos, painéis com a
  hora do último pedido e o aviso sumindo depois de um pedido novo). Teste de fumaça passando.

**Próximo passo**
- Reordenar categorias e pratos, ou apagar categoria vazia e arquivar prato.

## 29/12/2026, 21h40 (rodada 4): garçom lança pedido

**O que foi feito**
- Na tela do garçom, tocar numa mesa abre o cardápio no modo garçom. O pedido lançado ali vai direto para a cozinha.
  Se a mesa estava vazia, ela abre já aprovada; se esperava aprovação, o pedido do garçom aprova a mesa e libera os
  pedidos que estavam esperando. Nome do cliente é opcional nesse modo.
- Ação `lancar_pedido` reaproveita `criarPedido` com a opção `peloGarcom`, e a mesa é buscada pelo restaurante
  logado, então um restaurante não lança pedido na mesa de outro.

**Revisão de código (área: telas do cliente)**
- O detalhe do prato e o carrinho não fechavam com a tecla Esc. Agora fecham. Ficou para o ROADMAP prender o foco
  dentro da folha aberta, para leitores de tela.

**Testes**
- 51 testes passando (3 novos: mesa vazia, mesa esperando aprovação, mesa de outro restaurante ou inexistente).
- Teste de fumaça com 2 verificações novas (tela de lançar pedido e pedido indo direto para a cozinha).

**Próximo passo**
- Aviso para mesa aberta há muito tempo, ou reordenar categorias e pratos.

## 29/12/2026, 15h40 (rodada 3): modelos 3D por prato

**O que foi feito**
- O dono envia o modelo 3D de cada prato no painel: GLB (Android e navegador) e, opcional, USDZ (iPhone). Sem USDZ,
  o model-viewer gera um no iPhone na hora. Tipos conferidos pelos bytes (GLB começa com "glTF" versão 2; USDZ é ZIP).
  Limite de 15 MB. Trocar ou tirar o 3D apaga os arquivos antigos.
- `lib/glb.ts`: gerador de GLB sem dependências. Faz um prato raso com a porção por cima, no diâmetro real, em metros.
  A rota `/api/modelos/exemplo/[diametro].glb` entrega esse prato.
- A demonstração agora tem dois pratos com "Ver na mesa": Batata frita (24 cm) e Filé à parmegiana (32 cm).
  Bancos locais criados antes desta rodada não recebem isso; apague `./.data` para recriar a demonstração.

**Revisão de código (área: equipe)**
- Achei uma corrida no fechamento da conta: se a mesa pedisse algo entre a soma e o fechamento, a conta fechava com
  um total diferente do que o caixa viu. Agora o fechamento trava a mesa (o mesmo bloqueio do pedido novo) e a tela
  do caixa envia o total que mostrou; se mudou, o sistema avisa para conferir de novo.

**Testes**
- 48 testes passando (8 novos: estrutura do GLB gerado conferida byte a byte, escala em metros, envio, troca e remoção
  de GLB e USDZ, isolamento entre restaurantes, fechamento com total diferente).
- Teste de fumaça com 6 verificações novas (GLB de exemplo, diâmetro inválido, "Ver na mesa" no cardápio, envio e
  entrega do modelo), tudo passando.

**Ainda não verificado**
- O "Ver na mesa" num celular de verdade. Foi para "Precisa do Davi".

**Próximo passo**
- Garçom lança pedido já aprovado pela tela de mesas.

## 29/12/2026, 6h40 (rodada 2): fotos dos pratos

**O que foi feito**
- O dono põe, troca e remove a foto de cada prato no painel do cardápio. O cliente já vê a foto no cardápio e no detalhe.
- O tipo do arquivo é conferido pelos primeiros bytes (JPG, PNG ou WebP), não pelo nome. Limite de 3 MB.
- As fotos ficam em `./.data/uploads` (ou `UPLOADS_DIR`) e são servidas por `/api/arquivos/[nome]`, que só aceita
  nomes no formato que o próprio sistema gera (evita ler outros arquivos do servidor).
- O arquivo só é gravado depois de conferir que o prato é do restaurante logado; a foto antiga é apagada na troca.

**Revisão de código (área: pedidos)**
- Reli `lib/pedidos.ts`. Não achei defeito. Ficou uma ideia: limitar a frequência de pedidos por mesa, contra
  clique duplo e abuso (foi para o ROADMAP).

**Testes**
- 40 testes passando (8 novos de fotos: tipos, troca, remoção, limites, isolamento entre restaurantes, nomes inválidos).
- Teste de fumaça com 4 verificações novas (envio da foto, foto servida como PNG, nome inválido dá 404, foto no cardápio).

**Próximo passo**
- Modelos 3D por prato (envio de GLB e USDZ) e um prato de demonstração com modelo em escala real.

## 29/12/2026, 3h40 (rodada 1): editar pratos e categorias

**O que foi feito**
- Dono edita prato inteiro no painel (nome, descrição, preço, categoria, serve, diâmetro) e cria e renomeia categorias,
  sem nome repetido. Categoria vazia continua escondida para o cliente.
- Validação dos campos de prato unificada em `lerCamposPrato` (criar e editar usam a mesma), com limites de preço,
  pessoas e diâmetro.

**Revisão de código (área: banco)**
- Achei que o restaurante de demonstração, com PIN 1234, seria criado também em produção. Agora só é criado fora de
  produção, ou com `SEMEAR_DEMO=sim`. O teste de fumaça passa `SEMEAR_DEMO=sim`.

**Testes**
- 32 testes passando (5 novos: edição, pedido antigo mantém nome e preço da hora do pedido, validação e isolamento
  da edição, categorias, regra da demonstração).
- Teste de fumaça com 3 verificações novas (criar categoria, editar prato, cardápio mostra a edição), tudo passando.

**Decisão**
- O teste de interface com Playwright precisa instalar pacote e navegador novos. Nas rodadas automáticas não instalo
  pacote novo sem o sim do Davi, então o item foi para "Precisa do Davi" e a regra entrou no CLAUDE.md.

**Próximo passo**
- Fotos dos pratos (envio pelo painel do dono), depois modelos 3D por prato.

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
