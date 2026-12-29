import type { CaseStudy } from '../../contracts.ts';

export const publicAuctionPt: CaseStudy & { readonly key: 'public-auction' } = {
  slug: 'pregao-eletronico',
  key: 'public-auction',
  title: 'Compras públicas com pregão ao vivo',
  summary: 'Conduz uma compra pública do primeiro pedido ao resultado: propostas em sigilo e depois uma disputa ao vivo, em que vence o menor preço.',
  role: 'Projeto, arquitetura e desenvolvimento',
  period: 'Setembro de 2026',
  status: 'Implementado e testado, não está em produção',
  stack: ['TypeScript', 'NestJS', 'Next.js', 'PostgreSQL', 'Prisma', 'Redis', 'BullMQ', 'Socket.IO', 'Playwright'],
  concepts: ['Transactional outbox', 'Trava pessimista', 'Chaves de idempotência', 'Novas tentativas com espera crescente', 'Cifra no navegador', 'Modelo de ameaças', 'Registros de decisão (ADR)'],
  mainStack: ['TypeScript', 'NestJS', 'Next.js', 'PostgreSQL', 'Redis'],
  problem: [
    'No pregão eletrônico os fornecedores baixam o preço ao vivo, e muitos esperam os últimos segundos. Dois lances podem cair no mesmo instante, e cada lance novo pode prorrogar o prazo. Quem perde pode recorrer, então a ordem dos fatos precisa se sustentar depois.',
    'Antes dessa fase existe outra promessa a cumprir: ninguém no órgão pode ver uma proposta antes da hora da abertura, nem os administradores.',
  ],
  contribution: [
    'Modelei o processo inteiro, do pedido interno ao julgamento e aos recursos, tomando como base a legislação brasileira de licitações.',
    'Construí o motor de lances, o sigilo das propostas e a sala de disputa ao vivo, e registrei cada decisão de arquitetura por escrito, com os motivos e as consequências.',
  ],
  architecture: {
    intro: 'Comandos e telas seguem caminhos separados. Um lance é um pedido HTTP que termina em uma transação no banco. A mesma transação grava um evento, um processo à parte (worker) recolhe esse evento e as telas são atualizadas a partir dele.',
    diagram: {
      caption: 'Até a caixa de saída (outbox), o sistema decide. Do processo à parte em diante, ele só conta às pessoas o que foi decidido.',
      nodes: [
        { id: 'supplier', label: 'Navegador', note: 'cifra a proposta', kind: 'client', column: 0, row: 0 },
        { id: 'api', label: 'API NestJS', note: 'não lê as propostas', kind: 'service', column: 1, row: 0 },
        { id: 'database', label: 'PostgreSQL', note: 'trava, relógio, regras', kind: 'store', column: 2, row: 0 },
        { id: 'outbox', label: 'Caixa de saída', note: 'gravada com o lance', kind: 'queue', column: 3, row: 0 },
        { id: 'worker', label: 'Processo à parte', note: 'publica o evento', kind: 'service', column: 3, row: 1 },
        { id: 'redis', label: 'Redis', note: 'transporta, não decide', kind: 'queue', column: 2, row: 1 },
        { id: 'gateway', label: 'Canal WebSocket', kind: 'service', column: 1, row: 1 },
        { id: 'room', label: 'Sala de disputa', note: 'fornecedores e órgão', kind: 'client', column: 0, row: 1 },
      ],
      edges: [
        { from: 'supplier', to: 'api', label: 'lance' },
        { from: 'api', to: 'database', label: 'transação' },
        { from: 'database', to: 'outbox' },
        { from: 'outbox', to: 'worker', label: 'evento' },
        { from: 'worker', to: 'redis' },
        { from: 'redis', to: 'gateway' },
        { from: 'gateway', to: 'room', label: 'estado' },
      ],
    },
  },
  decisions: [
    {
      title: 'O PostgreSQL é o juiz de cada lance',
      problem: 'Com lances chegando no último segundo, a ordem, o prazo e a prorrogação precisam ter uma resposta só, seja qual for o servidor que recebeu cada pedido.',
      decision: 'Cada lance é uma transação. Ela trava o item em disputa e só então lê o relógio, que é o do próprio banco. Com a trava na mão, confere as regras, numera o lance, grava e prorroga o prazo.',
      alternative: 'Guardar o estado da disputa no Redis. Ele deixaria de ser durável, e um comando errado poderia apagar um pregão.',
      tradeoff: 'Lances para o mesmo item esperam em fila, então existe um limite de quantos cabem em um segundo. Aceitei uma disputa mais lenta em cada item em troca de uma ordem que dá para defender. O horário que vale é o de quando o lance pega a trava, não o da chegada, então o que espera além do prazo é negado. A regra é igual para todos e fica registrada.',
    },
    {
      title: 'Propostas que a API não consegue abrir',
      problem: 'Uma regra que diz “não olhe” vale pouco quando os administradores têm acesso ao banco.',
      decision: 'A proposta é cifrada no navegador do fornecedor. A chave que abre o cofre fica só com um processo à parte, que espera o prazo pelo relógio do banco. Se a API encontra essa chave na própria configuração, ela se recusa a ligar. O fornecedor sai com um recibo assinado.',
      tradeoff: 'Quem controla a máquina desse processo ainda poderia quebrar o sigilo, e o projeto diz isso por escrito. O código que cifra também vem do servidor web da própria plataforma, então quem puder alterar essa página poderia ler propostas novas. Os anexos só podem passar pelo antivírus depois de abertos.',
    },
    {
      title: 'Histórico que a aplicação não consegue editar',
      problem: 'Combinar com a equipe que ninguém edita uma tabela não basta. No PostgreSQL, quem é dono da tabela pode desligar as proteções dela.',
      decision: 'A aplicação se conecta com um usuário do banco que não é dono das tabelas. Catorze delas só aceitam linhas novas vindas dele. Gatilhos também negam a alteração feita pelo dono, que teria de desligá-los antes.',
      tradeoff: 'Correção é sempre um registro novo. As permissões precisam ser aplicadas de novo a cada migração, e esse é mais um passo que tem de sair certo. Quem tiver a senha do dono ainda poderia desligar os gatilhos, então essa senha fica fora da aplicação.',
    },
    {
      title: 'A tela ao vivo mostra e nunca decide',
      problem: 'Conexão ao vivo cai, repete e chega fora de ordem, justamente nos minutos em que todo mundo está nervoso.',
      decision: 'Cada mudança leva um número de versão criado dentro da transação do lance. O navegador compara as versões: aplica a próxima, ignora a antiga e recarrega quando falta alguma.',
      alternative: 'Dar lances pela conexão ao vivo. Seria um segundo caminho de escrita, fora da transação que decide.',
      tradeoff: 'A entrega ao vivo pode falhar, então toda tela precisa de um segundo caminho para buscar o estado atual.',
    },
  ],
  reliability: [
    'Um modelo de ameaças por escrito diz o que o sigilo das propostas cobre e o que não cobre.',
    'Fornecedores e servidores do órgão entram por logins separados, e a sessão de um não vale no outro.',
    'O navegador entra na sala ao vivo com um bilhete que vale uma vez e expira em 30 segundos. O sistema guarda só o hash dele.',
    'Repetir um pedido com a mesma chave não repete o efeito.',
  ],
  failure: [
    'Se o worker para ou o Redis fica vazio, os lances continuam aceitos e ordenados, e os eventos esperam na caixa de saída. Sem o worker, fechar itens e abrir propostas também esperam.',
    'O evento que falha é tentado de novo com esperas cada vez maiores. Quando as tentativas acabam, ele fica guardado para análise.',
    'O efeito de um evento no banco e a marca de processado são gravados juntos, então uma nova tentativa não aplica duas vezes.',
  ],
  evidence: [
    {
      image: 'evidence/auction-same-price.webp', width: 1700, height: 770,
      alt: 'Tela de disputa de um fornecedor. O melhor valor é R$ 2.750, o campo de novo lance também tem 2.750, e um aviso vermelho nega o envio.',
      caption: 'Dois fornecedores enviaram o mesmo valor no mesmo instante, em navegadores separados. Esta é a tela de quem ficou em segundo. Empresas inventadas.',
      notes: [
        { x: 15.9, y: 58.9, text: 'O melhor valor até ali, R$ 2.750, veio do outro fornecedor.' },
        { x: 19.3, y: 86.1, text: 'Este fornecedor enviou o mesmo valor.' },
        { x: 54.8, y: 68.9, text: 'A resposta: já existe um lance com esse valor, envie um melhor. Só um dos dois foi gravado.' },
      ],
      narrow: { image: 'evidence/auction-same-price-narrow.webp', width: 1010, height: 406, marks: [{ x: 26.5, y: 13.8 }, { x: 40.7, y: 73.4 }, { x: 88.6, y: 54.9 }] },
    },
    {
      image: 'evidence/auction-no-live.webp', width: 1700, height: 770,
      alt: 'Tela de disputa. Um ponto laranja avisa que a atualização ao vivo está indisponível. Abaixo, um aviso verde confirma um lance recebido às 23:45:13.',
      caption: 'A mesma disputa com a atualização ao vivo fora do ar. A queda foi provocada de propósito.',
      notes: [
        { x: 68.2, y: 28.6, text: 'A tela avisa que a atualização ao vivo está indisponível.' },
        { x: 52.6, y: 69.2, text: 'O lance entra às 23:45:13 e prorroga o prazo. É o número 9 porque as três propostas iniciais também contam.' },
      ],
      narrow: { image: 'evidence/auction-no-live-narrow.webp', width: 972, height: 658, marks: [{ x: 92.7, y: 12.5 }, { x: 92.7, y: 50.2 }] },
    },
  ],
  testRun: {
    date: '28 de dezembro de 2026',
    kind: 'Todos os testes do sistema, com PostgreSQL, Redis e Chrome de verdade.',
    totals: '1.092 de 1.094 aprovados',
    failed: 'Dois testes falharam. Os dois são da etapa de desempate, que ainda está em construção: uma permissão nova foge da regra de nomes, e uma tela mudou de texto antes do teste dela.',
    stops: [
      { value: '8', label: 'fazem lances e encerramentos disputarem o mesmo item, e todos passaram' },
      { value: '65', label: 'de 66 passaram em um navegador de verdade, com a API real' },
      { value: '1.000', label: 'lances de 50 fornecedores em um teste de estresse à parte, todos gravados, em ordem em cada item' },
    ],
  },
  facts: [
    { value: '51', label: 'decisões de arquitetura registradas com os motivos' },
    { value: '14', label: 'tabelas que só aceitam linhas novas' },
    { value: '8', label: 'tentativas de entregar um evento antes de separá-lo' },
  ],
  limits: [
    'O sistema ainda não conduziu uma compra real, não está ligado aos sistemas do governo e precisa de uma revisão jurídica antes do uso real.',
    'Guarda gerenciada de chaves, antivírus e um segundo fator de login para fornecedores estão na lista de condições que o próprio projeto põe para entrar em produção.',
    'Quem separa os dados de cada órgão é a aplicação. A segurança por linha do PostgreSQL ainda está por vir.',
    'O teste de estresse rodou em uma máquina de desenvolvimento e, com ela sobrecarregada, alguns lances foram negados. Falta um teste de carga em servidores parecidos com os de produção.',
  ],
  shows: 'Concorrência, criptografia e lei no mesmo projeto, com os pontos fracos anotados ao lado dos fortes.',
  exhibit: {
    id: 'auction-referee',
    title: 'O último segundo',
    intro: 'Três fornecedores apertam o botão perto do fim do prazo. Compare um servidor que confere e depois grava com um banco que primeiro trava.',
    alternative: 'A simulação executa os mesmos lances de dois jeitos. De um lado, o servidor lê o melhor preço, olha o próprio relógio e grava um instante depois, então dois lances podem achar que estão vencendo. Do outro, cada lance trava o item antes de olhar o relógio e o preço, e o resultado tem uma ordem só e um vencedor só.',
  },
};
