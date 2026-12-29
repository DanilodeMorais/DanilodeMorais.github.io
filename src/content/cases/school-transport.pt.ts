import type { CaseStudy } from '../../contracts.ts';

export const schoolTransportPt: CaseStudy & { readonly key: 'school-transport' } = {
  slug: 'transporte-escolar',
  key: 'school-transport',
  title: 'Plataforma de transporte escolar',
  summary: 'Diz a uma cidade quais alunos têm direito ao ônibus, onde cada um embarca e de quantos veículos as rotas precisam.',
  role: 'Projeto, arquitetura e desenvolvimento',
  period: 'Desde novembro de 2025',
  status: 'Em uso e ainda em desenvolvimento. Última alteração em dezembro de 2026',
  stack: ['Node.js', 'Express', 'PostgreSQL', 'PostGIS', 'Socket.IO', 'Flutter', 'APIs do Google Maps'],
  concepts: ['Offline-first', 'Idempotência', 'Restrições no banco', 'Trava por linha', 'Multi-tenancy', 'Consultas geográficas'],
  mainStack: ['Node.js', 'Express', 'PostgreSQL', 'PostGIS', 'Flutter'],
  problem: [
    'Todo ano a secretaria de educação de uma cidade responde às mesmas perguntas. Quem mora longe demais para ir a pé? Qual ponto atende cada criança? Quantos veículos, em qual turno? Como estão a estrada e o ônibus?',
    'As respostas mudam com o ano letivo em andamento, e uma resposta errada deixa uma criança em casa. Quem responde são funcionários da secretaria, empresas de transporte, motoristas e fiscais de estrada, e cada um enxerga só uma parte.',
  ],
  contribution: [
    'Projetei o modelo de dados, a API, as páginas da secretaria e os dois aplicativos: um de vistoria de estradas, que funciona sem internet, e um para o turno do motorista e a conferência do veículo.',
    'Construí as regras que decidem quem tem direito ao transporte, a escolha do ponto mais próximo pela distância a pé e o planejamento de frota e rotas, com heurísticas que mostram uma prévia antes de trocar alunos de rota.',
    'Em maio de 2026 a plataforma também abrigou uma primeira versão da gestão escolar, com turmas, matrículas e frequência, que depois foi separada.',
  ],
  architecture: {
    intro: 'Uma única aplicação Node.js atende a API e as páginas. Antes de chegar às regras de negócio, cada pedido passa por login, perfil, cidade e ano letivo. A busca pelos pontos mais próximos de cada casa roda dentro do PostgreSQL, com o PostGIS.',
    diagram: {
      caption: 'Tudo passa por uma API só. A área a pé de cada escola é calculada uma vez com o serviço de mapas e fica guardada.',
      nodes: [
        { id: 'office', label: 'Páginas da secretaria', kind: 'client', column: 0, row: 0 },
        { id: 'field', label: 'Aplicativos de campo', note: 'vistoria sem internet', kind: 'client', column: 0, row: 1 },
        { id: 'family', label: 'Portal da família', kind: 'client', column: 0, row: 2 },
        { id: 'api', label: 'API Express', note: 'perfil, cidade e ano', kind: 'service', column: 1, row: 1 },
        { id: 'maps', label: 'APIs do Google Maps', kind: 'external', column: 2, row: 0 },
        { id: 'database', label: 'PostgreSQL + PostGIS', note: 'regras e geografia', kind: 'store', column: 2, row: 1 },
        { id: 'enrolment', label: 'Sistema de matrículas', note: 'da rede de ensino', kind: 'external', column: 2, row: 2 },
      ],
      edges: [
        { from: 'office', to: 'api' },
        { from: 'field', to: 'api', label: 'envio' },
        { from: 'family', to: 'api' },
        { from: 'api', to: 'maps', label: 'trajetos' },
        { from: 'api', to: 'database' },
        { from: 'enrolment', to: 'api', label: 'importação' },
      ],
    },
  },
  decisions: [
    {
      title: 'Medir a caminhada em vez do raio',
      problem: 'O direito ao transporte depende da distância a pé. Um círculo de 2 km no mapa ignora rios, rodovias e o desenho das ruas, e o serviço de mapas não devolve uma área de caminhada pronta.',
      decision: 'O sistema pede trajetos a pé até 192 pontos em três anéis ao redor da escola, corta cada caminho na distância exata e guarda o lugar mais distante alcançado em cada setor de 5 graus. O contorno fica gravado, então conferir uma casa é só perguntar se ela cai dentro dele. Se os trajetos não vêm, o cálculo termina em erro em vez de desenhar um círculo.',
      alternative: 'Medir a distância até pontos soltos. O serviço de mapas puxa cada ponto para a rua mais próxima, e isso entorta o contorno.',
      tradeoff: 'Até cerca de 282 chamadas ao serviço de mapas por escola, feitas uma vez e guardadas. O contorno guarda um ponto por direção, então uma casa que exige dar a volta pode cair dentro dele e ter o pedido negado por engano. A escola que ainda não tem contorno usa a linha reta. Dois quilômetros ou mais assim bastam com certeza, porque nenhuma caminhada é mais curta. Abaixo disso a negativa pode estar errada, então a secretaria confere.',
    },
    {
      title: 'Dois anos letivos abertos ao mesmo tempo',
      problem: 'As rotas do ano que vem são planejadas com os ônibus deste ano ainda rodando, sobre um banco pensado para um ano só.',
      decision: 'Cada ano tem a sua situação, e o banco permite um único ano vigente por cidade. Gatilhos preenchem o ano para as telas antigas, que não precisaram ser reescritas. A virada é uma transação só, com trava, e o administrador precisa digitar o ano para confirmar.',
      tradeoff: 'Parte da informação fica guardada duas vezes, e gatilho é mais difícil de ler que código comum. Em troca, não foi preciso mudar todas as telas de uma vez.',
    },
    {
      title: 'Um ensaio que é a própria importação',
      problem: 'Um arquivo de matrículas com erro pode mudar alunos de escola e tirar o transporte deles sem ninguém perceber.',
      decision: 'O ensaio executa a mesma transação da importação real e depois desfaz tudo. O resumo mostra quem perderia o transporte, quais escolas não foram encontradas e quais alunos ficaram como estavam.',
      alternative: 'Uma consulta de prévia separada. As regras que casam os alunos moram na importação, então a prévia estaria prevendo outra coisa.',
      tradeoff: 'Ensaiar custa o mesmo que importar e mantém uma transação aberta enquanto roda.',
    },
    {
      title: 'Vistoria sem sinal',
      problem: 'Estrada rural não tem cobertura, e um celular que tenta de novo não pode criar uma segunda vistoria.',
      decision: 'Até os dados chegarem, vale o que está no banco do próprio celular. Cada vistoria já nasce com um identificador criado no aparelho, e o servidor devolve o registro existente quando esse identificador aparece de novo.',
      tradeoff: 'Dois pedidos idênticos no mesmo instante dão um sucesso e um erro. Nunca surge uma segunda vistoria, mas o aplicativo precisa tentar outra vez.',
    },
  ],
  reliability: [
    'A cidade de cada pedido vem só da sessão assinada, nunca do endereço nem do que foi digitado.',
    'O login trava por períodos cada vez maiores depois de erros repetidos, e existe um segundo fator opcional.',
    'Depois de uma troca de senha, de perfil ou de situação da conta, a API deixa de aceitar as sessões abertas antes.',
    'As estatísticas públicas escondem contagens de 1 a 4, para que um número pequeno não identifique ninguém.',
  ],
  failure: [
    'Se a primeira API de mapas responde com erro durante o cálculo da área de caminhada, o sistema passa para outra. Se as duas falham, o cálculo termina em erro.',
    'Se não dá para saber de qual ano letivo é o pedido, ele é negado. O sistema não chuta.',
    'Se o ano novo não tem matrículas, a virada é negada com o motivo. Com três viradas válidas enviadas no mesmo instante, uma passou e duas foram negadas.',
  ],
  evidence: [
    {
      image: 'evidence/school-rehearsal.webp', width: 592, height: 1222,
      alt: 'Janela com um aviso azul que diz que nada foi gravado. Abaixo, 237 matrículas recebidas e 215 alunos atualizados. Um aviso amarelo diz que seis alunos perderiam o transporte e começa a listá-los.',
      caption: 'Ensaio de uma importação de matrículas, com alunos e escolas inventados.',
      notes: [
        { x: 93.5, y: 12.8, text: 'Nada foi gravado: a importação rodou e foi desfeita.' },
        { x: 73, y: 37.6, text: 'O que o arquivo mudaria: 237 matrículas recebidas, 215 alunos atualizados, nenhum erro.' },
        { x: 93.5, y: 61.2, text: 'Seis alunos perderiam o direito ao transporte por mudar de escola. Os nomes vêm em seguida, com a escola antiga e a nova.' },
      ],
    },
    {
      image: 'evidence/school-inspections.webp', width: 900, height: 1524,
      alt: 'Tela de celular com três vistorias de estrada. As duas primeiras têm uma nuvem riscada, e a terceira não.',
      caption: 'Aplicativo de vistoria sem conexão. A tela foi desenhada pelo código do próprio aplicativo em um teste, não fotografada em um celular. Lugares inventados.',
      notes: [
        { x: 70.9, y: 4.3, text: 'Nuvem riscada: o celular está sem conexão.' },
        { x: 65, y: 15.7, text: 'Pendente: ainda há algo para enviar.' },
        { x: 81.2, y: 43.9, text: 'Por enquanto, esta vistoria só existe no celular.' },
        { x: 88.7, y: 83.6, text: 'Esta já chegou ao servidor, por isso não tem nuvem.' },
      ],
    },
  ],
  testRun: {
    date: '28 de dezembro de 2026',
    kind: 'Testes de unidade das regras, sem banco e sem rede. O serviço de mapas é trocado por uma imitação.',
    totals: '88 de 88 aprovados',
    failed: 'Nada falhou. Isso prova as regras e não diz nada sobre a API, o banco ou as telas.',
    stops: [
      { value: '13', label: 'para o login: a trava depois dos erros e o segundo fator' },
      { value: '10', label: 'para o planejamento da frota, como quantos veículos um turno pede' },
      { value: '7', label: 'para quem tem direito ao ônibus' },
    ],
  },
  facts: [
    { value: '192', label: 'trajetos a pé calculados ao redor de cada escola' },
    { value: '2', label: 'aplicativos de celular, um deles funciona sem internet' },
    { value: '396', label: 'endpoints declarados no código da API' },
  ],
  limits: [
    'Antes de dizer que está pronto: testes automáticos da API e do banco, executados a cada mudança, e métricas da operação.',
    'Ele roda em uma instância só, porque alguns limites e caches vivem na memória. Uma segunda exige guardar isso em um lugar comum.',
    'O planejamento de frota e rotas usa heurísticas. O plano dá para explicar, sem promessa de ser o melhor possível.',
    'Ele não acompanha os ônibus ao vivo. Isso é trabalho da plataforma de frotas, no próximo caso.',
  ],
  shows: 'Transformar uma regra pública em geometria que o computador confere, e fazer um banco antigo evoluir em passos pequenos, sem reescrever tudo de uma vez.',
  exhibit: {
    id: 'walking-area',
    title: 'O círculo e a caminhada',
    intro: 'Uma cidade inventada, com um rio e uma rodovia. Mude a casa de lugar, feche a ponte e compare o que diz o círculo com o que dizem as ruas.',
    alternative: 'A simulação compara dois jeitos de decidir quem tem direito ao ônibus. Um círculo ao redor da escola conta como perto as casas do outro lado do rio. A área que se alcança a pé deixa essas casas de fora, porque a caminhada precisa dar a volta pela ponte.',
  },
};
