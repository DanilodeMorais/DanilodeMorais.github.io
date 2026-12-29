import type { CaseStudy } from '../../contracts.ts';

export const publicAuctionPt: CaseStudy & { readonly key: 'public-auction' } = {
  slug: 'pregao-eletronico',
  key: 'public-auction',
  title: 'Compras públicas com pregão ao vivo',
  summary: 'Conduz uma compra pública do primeiro pedido ao resultado: propostas em sigilo e depois uma disputa ao vivo, em que vence o menor preço.',
  role: 'Projeto, arquitetura e desenvolvimento',
  period: 'Setembro de 2026',
  status: 'Construído e testado, não está em produção',
  stack: ['TypeScript', 'NestJS', 'Next.js', 'PostgreSQL', 'Prisma', 'Redis', 'BullMQ', 'Socket.IO', 'Playwright'],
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
    intro: 'Comandos e telas seguem caminhos separados. Um lance é um pedido HTTP que termina em uma transação no banco. A mesma transação grava um evento, um processo à parte recolhe esse evento e as telas são atualizadas a partir dele. Se o caminho ao vivo falha, nenhum lance se perde: a tela percebe o buraco e pergunta de novo.',
    diagram: {
      caption: 'Até a caixa de saída, o sistema decide. Do processo à parte em diante, ele só conta às pessoas o que foi decidido.',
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
      decision: 'A aplicação se conecta com um papel que não é dono das tabelas. Catorze delas só aceitam linhas novas vindas dele. Gatilhos também negam a alteração feita pelo dono, que teria de desligá-los antes.',
      tradeoff: 'Correção é sempre um registro novo. As permissões precisam ser aplicadas de novo a cada migração, e esse é mais um passo que tem de sair certo. Quem tiver a senha do dono ainda poderia desligar os gatilhos, então essa senha fica fora da aplicação.',
    },
    {
      title: 'A tela ao vivo mostra e nunca decide',
      problem: 'Conexão ao vivo cai, repete e chega fora de ordem, justamente nos minutos em que todo mundo está nervoso.',
      decision: 'Cada mudança leva um número de versão criado dentro da transação do lance. O navegador compara as versões: aplica a próxima, ignora a antiga e recarrega quando falta alguma.',
      tradeoff: 'A entrega ao vivo pode falhar, então toda tela precisa de um segundo caminho para buscar a verdade.',
    },
  ],
  reliability: [
    'Cada evento é reservado por um processo só, e o efeito dele no banco é gravado junto com a marca de processado.',
    'O evento que continua falhando espera cada vez mais e, no fim, fica guardado para análise.',
    'Repetir um pedido com a mesma chave não repete o efeito.',
    'O navegador entra na sala ao vivo com um bilhete que só vale uma vez.',
    'Um teste de estresse joga 1.000 lances de 50 fornecedores em dois itens e confere que nenhum se perdeu, se repetiu ou passou do prazo.',
  ],
  facts: [
    { value: '995', label: 'casos de teste escritos, 66 deles em um navegador de verdade' },
    { value: '8', label: 'deles fazem lances e encerramentos disputarem o mesmo item' },
    { value: '51', label: 'decisões de arquitetura registradas com os motivos' },
    { value: '14', label: 'tabelas que só aceitam linhas novas' },
  ],
  limits: [
    'O sistema ainda não conduziu uma compra real, não está ligado aos sistemas do governo e precisa de uma revisão jurídica antes do uso real.',
    'Guarda gerenciada de chaves, antivírus e um segundo fator de login para fornecedores estão na lista de condições que o próprio projeto põe para entrar em produção.',
    'Quem separa os dados de cada órgão é a aplicação. A segurança por linha do PostgreSQL ainda está por vir.',
    'Os testes de estresse rodaram em uma máquina de desenvolvimento. Falta um teste de carga em servidores parecidos com os de produção.',
  ],
  shows: 'Concorrência, criptografia e lei no mesmo projeto, com os pontos fracos anotados ao lado dos fortes.',
  exhibit: {
    id: 'auction-referee',
    title: 'O último segundo',
    intro: 'Três fornecedores apertam o botão perto do fim do prazo. Compare um servidor que confere e depois grava com um banco que primeiro trava.',
    alternative: 'A simulação executa os mesmos lances de dois jeitos. De um lado, o servidor lê o melhor preço, olha o próprio relógio e grava um instante depois, então dois lances podem achar que estão vencendo. Do outro, cada lance trava o item antes de olhar o relógio e o preço, e o resultado tem uma ordem só e um vencedor só.',
  },
};
