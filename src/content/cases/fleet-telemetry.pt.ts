import type { CaseStudy } from '../../contracts.ts';

export const fleetTelemetryPt: CaseStudy & { readonly key: 'fleet-telemetry' } = {
  slug: 'telemetria-de-frotas',
  key: 'fleet-telemetry',
  title: 'Rastreamento e telemetria de frotas',
  summary: 'Escuta os rastreadores GPS instalados nos veículos e transforma os bytes em mapa ao vivo e alertas para quem cuida de uma frota.',
  role: 'Projeto, arquitetura e desenvolvimento',
  period: 'Desde agosto de 2025',
  status: 'Em uso e ainda em desenvolvimento. Última alteração em dezembro de 2026',
  stack: ['Node.js', 'Express', 'TCP', 'Socket.IO', 'PostgreSQL', 'React', 'Leaflet', 'Flutter', 'AWS'],
  concepts: ['Protocolo binário sobre TCP', 'Eventos fora de ordem', 'Trava por linha', 'Restrições no banco', 'Multi-tenancy', 'Acesso por perfil'],
  mainStack: ['Node.js', 'TCP', 'Socket.IO', 'PostgreSQL', 'React', 'Flutter'],
  problem: [
    'Um rastreador é uma caixinha com um chip de celular. Ele fala um protocolo binário, perde o sinal em túnel e em estrada de terra, e depois manda de uma vez tudo o que guardou. As mensagens chegam coladas, cortadas ao meio, repetidas ou atrasadas.',
    'Quem olha o mapa não deveria notar nada disso. A pessoa quer saber onde o veículo está agora, o que merece atenção e se o comando que ela mandou fez efeito.',
  ],
  contribution: [
    'Projetei a plataforma e construí o caminho da conexão do rastreador até a tela: protocolo, armazenamento, alertas, canal ao vivo, sistema web e aplicativo Flutter.',
    'Modelei o acesso de oito perfis, do administrador da plataforma ao motorista, com uma regra só, usada pela API e pelo canal ao vivo.',
  ],
  architecture: {
    intro: 'É um único processo Node.js, de propósito. Os rastreadores se conectam a portas TCP fixas, e os comandos voltam para cada veículo pela conexão que o próprio veículo abriu. Primeiro a posição é gravada, e em seguida vai para o canal ao vivo. Alertas e cercas virtuais rodam depois, à parte.',
    diagram: {
      caption: 'Do veículo até a tela. Tudo o que fica entre os rastreadores e o PostgreSQL vive em um processo só.',
      nodes: [
        { id: 'tracker', label: 'Rastreadores GPS', note: 'pela rede de celular', kind: 'external', column: 0, row: 0 },
        { id: 'listener', label: 'Receptor TCP', note: 'uma mensagem por vez', kind: 'service', column: 1, row: 0 },
        { id: 'decoder', label: 'Leitor do protocolo', note: 'funções puras', kind: 'service', column: 2, row: 0 },
        { id: 'database', label: 'PostgreSQL', note: 'posições em ordem', kind: 'store', column: 3, row: 0 },
        { id: 'alerts', label: 'Alertas e geocercas', kind: 'service', column: 3, row: 1 },
        { id: 'rooms', label: 'Canal ao vivo', note: 'uma sala por veículo', kind: 'service', column: 2, row: 1 },
        { id: 'screens', label: 'Web e app Flutter', kind: 'client', column: 1, row: 1 },
      ],
      edges: [
        { from: 'tracker', to: 'listener', label: 'bytes' },
        { from: 'listener', to: 'decoder' },
        { from: 'decoder', to: 'database', label: 'posição' },
        { from: 'database', to: 'alerts' },
        { from: 'decoder', to: 'rooms', label: 'já gravada' },
        { from: 'alerts', to: 'rooms', label: 'incidentes' },
        { from: 'rooms', to: 'screens', label: 'ao vivo' },
        { from: 'screens', to: 'listener', label: 'comandos' },
      ],
    },
  },
  decisions: [
    {
      title: 'Um leitor que nunca viu uma rede',
      problem: 'O TCP entrega uma sequência de bytes e não diz onde cada mensagem termina. Uma versão antiga lia dois bytes a mais e perdia a mensagem seguinte.',
      decision: 'O protocolo vive em funções puras, sem conexão e sem banco. Elas cortam a sequência em mensagens, guardam a incompleta para depois e acham de novo o começo certo quando há ruído no meio. O caso que falhava virou um dos testes.',
      tradeoff: 'Eu mantenho o protocolo em vez de usar um programa pronto. Isso dá controle total e comandos nos dois sentidos, e cada modelo novo de rastreador dá trabalho.',
    },
    {
      title: 'Posição atrasada ou repetida tem lugar certo',
      problem: 'Depois de uma hora sem sinal, o rastreador manda posições antigas misturadas com novas. Somadas na ordem de chegada, elas inventam uma viagem que não existiu.',
      decision: 'Toda posição é classificada antes de contar: válida, repetida, oscilação do GPS, salto impossível e assim por diante. A atrasada entra entre as vizinhas no histórico do veículo. Enquanto isso a linha do veículo fica travada, e posição e distância são gravadas juntas.',
      tradeoff: 'Cada posição custa leituras a mais e uma trava curta no veículo. A distância é medida em linha reta entre as posições, o que corta as curvas de uma estrada sinuosa.',
    },
    {
      title: 'Um incidente no lugar de uma enxurrada de alertas',
      problem: 'Com uma linha por detecção, um rastreador sem GPS enchia a lista e escondia todo o resto.',
      decision: 'Cada veículo só pode ter um incidente aberto de cada tipo, e quem garante isso é o banco. A repetição aumenta um contador, a gravidade só sobe, e o incidente se fecha quando a condição termina.',
      tradeoff: 'As ocorrências avulsas ficam atrás do contador. Quem precisa delas consulta o registro bruto de eventos, que é mantido.',
    },
    {
      title: '“Enviado” não quer dizer “aplicado”',
      problem: 'Um comando atravessa a rede de celular até um veículo em movimento, e uma configuração errada pode desligar o rastreador de vez.',
      decision: 'Todo comando tem uma situação visível: pendente, enviado, confirmado, sem resposta ou com falha. A resposta do rastreador é ligada ao comando que a provocou. Os comandos do dia a dia saem de uma lista de sete, com limites validados.',
      alternative: 'Uma fila de comandos para depois. Se o veículo está offline, o comando fica registrado como não enviado e a pessoa sabe na hora.',
      tradeoff: 'Se o veículo está desconectado, alguém precisa mandar o comando de novo. As conexões abertas vivem na memória, então essa parte roda em uma instância só.',
    },
  ],
  reliability: [
    'No canal ao vivo, cada pessoa só entra nas salas dos veículos que pode ver, pela mesma regra da API.',
    'Comandos que podem desconectar um rastreador exigem o administrador da plataforma e uma confirmação explícita.',
    'Um gatilho no banco impede mudanças no registro de auditoria, e as tentativas negadas também ficam anotadas.',
    'As chaves de API são guardadas apenas como hash. Os webhooks enviados são assinados.',
  ],
  failure: [
    'Se uma regra de alerta ou uma cerca virtual quebra, a posição já está gravada e no mapa.',
    'Se só o cálculo da distância falha, um savepoint desfaz apenas essa etapa, e uma tarefa a refaz depois.',
    'Quando um rastreador se reconecta, o fechamento atrasado da conexão antiga não derruba a nova.',
  ],
  evidence: [
    {
      image: 'evidence/fleet-map.webp', width: 1800, height: 1126,
      alt: 'Tela da frota. À esquerda, a lista de veículos. À direita, um mapa liso com veículos em movimento e seus rastros, veículos parados, um offline e três áreas cercadas.',
      caption: 'Dez rastreadores simulados mandam mensagens binárias ao servidor real por TCP. Frota inventada, com o mapa de ruas desligado.',
      notes: [
        { x: 38.6, y: 43.9, text: 'Em movimento, a 48 km/h, com o rastro do caminho.' },
        { x: 74.3, y: 34.8, text: 'Parado, mas ainda comunicando.' },
        { x: 50.7, y: 69.6, text: 'Offline: o marcador fica na última posição conhecida.' },
        { x: 34.9, y: 92.3, text: 'Nove de dez estão no mapa. O décimo comunica, mas está sem sinal de GPS, então fica na lista e não ganha uma posição inventada.' },
      ],
      narrow: { image: 'evidence/fleet-map-narrow.webp', width: 900, height: 750, marks: [{ x: 51.7, y: 49.4 }, { x: 43.7, y: 21.6 }, { x: 65.9, y: 28.3 }, { x: 15.3, y: 82.7 }] },
    },
    {
      image: 'evidence/fleet-commands.webp', width: 676, height: 692,
      alt: 'Lista com os últimos seis comandos enviados a um veículo: três respondidos, um sem resposta, um negado pelo rastreador e um não enviado.',
      caption: 'Os últimos seis comandos para um veículo. O rastreador é simulado, e a lista é a do sistema.',
      notes: [
        { x: 65.5, y: 14.8, text: 'Respondido: o rastreador respondeu.' },
        { x: 63.2, y: 30.2, text: 'Sem resposta: saiu, e nada voltou no prazo.' },
        { x: 67.4, y: 60.8, text: 'O rastreador não aceitou este ajuste.' },
        { x: 96.5, y: 85.2, text: 'Não enviado: o veículo estava offline, então nada saiu.' },
      ],
    },
  ],
  testRun: {
    date: '28 de dezembro de 2026',
    kind: 'Todos os testes automáticos, com um PostgreSQL de verdade.',
    totals: '337 de 346 aprovados',
    failed: 'A rodada não fechou limpa. Um arquivo parou no meio e deixou oito testes sem resultado. Outro teste tem um erro dele mesmo. As duas causas são conhecidas e ainda falta corrigir.',
    stops: [
      { value: '251', label: 'conferem regras sem banco nem rede, e todos passaram' },
      { value: '95', label: 'precisam de um PostgreSQL de verdade, e 86 deles passaram' },
      { value: '16', label: 'são só do protocolo dos rastreadores, e todos passaram' },
    ],
  },
  facts: [
    { value: '237', label: 'endpoints declarados no código da API' },
    { value: '8', label: 'perfis de acesso, do administrador da plataforma ao motorista' },
    { value: '7', label: 'comandos do dia a dia, cada um com limites validados' },
  ],
  limits: [
    'O recebimento dos rastreadores, a API e as tarefas agendadas dividem um processo. O próximo passo já está escrito: três processos que conversam pelo Redis, começando pelo recebimento.',
    'O histórico de posições precisa de partições por mês e de uma regra de quanto tempo guardar.',
    'O canal ao vivo e as cercas virtuais ainda não têm testes automáticos.',
    'Ainda faltam métricas, alarmes e rastreamento de erros.',
  ],
  shows: 'Trabalhar perto do aparelho, com bytes, relógios e redes ruins, e transformar tudo isso em algo que ajuda uma pessoa a agir.',
  exhibit: {
    id: 'tracker-frames',
    title: 'Leia a sequência',
    intro: 'Um modelo simplificado e mais rígido do leitor. Os bytes chegam como a rede entrega: em pedaços, colados, com ruído. Escolha quantos bytes chegam por vez e compare o leitor com a versão antiga, que lia dois a mais.',
    alternative: 'A simulação mostra uma sequência de bytes de um rastreador. O leitor procura o começo de cada mensagem, lê o tamanho e espera quando o fim ainda não chegou. Depois do ruído ele pula para o próximo começo válido, então uma mensagem estragada não leva as outras junto.',
  },
};
