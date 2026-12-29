import type { CaseStudy } from '../../contracts.ts';

export const fleetTelemetryPt: CaseStudy & { readonly key: 'fleet-telemetry' } = {
  slug: 'telemetria-de-frotas',
  key: 'fleet-telemetry',
  title: 'Rastreamento e telemetria de frotas',
  summary: 'Escuta os rastreadores GPS instalados nos veículos e transforma os bytes em mapa ao vivo e alertas para quem cuida de uma frota.',
  role: 'Projeto, arquitetura e desenvolvimento',
  period: 'Agosto de 2025 a dezembro de 2026',
  status: 'Em desenvolvimento ativo',
  stack: ['Node.js', 'Express', 'TCP', 'Socket.IO', 'PostgreSQL', 'React', 'Leaflet', 'Flutter', 'AWS'],
  mainStack: ['Node.js', 'TCP', 'Socket.IO', 'PostgreSQL', 'React', 'Flutter'],
  problem: [
    'Um rastreador é uma caixinha com um chip de celular. Ele fala um protocolo binário, perde o sinal em túnel e em estrada de terra, e depois manda de uma vez tudo o que guardou. As mensagens chegam coladas, cortadas ao meio, repetidas ou atrasadas.',
    'Quem olha o mapa não deveria notar nada disso. A pessoa quer saber onde o veículo está agora, o que merece atenção e se o comando que ela mandou fez efeito.',
  ],
  contribution: [
    'Projetei a plataforma e construí o caminho da conexão do rastreador até a tela: protocolo, armazenamento, alertas, canal ao vivo, sistema web e aplicativo Flutter.',
    'Modelei o acesso de oito papéis, do administrador da plataforma ao motorista, com uma regra só, usada pela API e pelo canal ao vivo.',
  ],
  architecture: {
    intro: 'É um único processo Node.js, de propósito. Os rastreadores se conectam a portas TCP fixas, e os comandos voltam para cada veículo pela conexão que o próprio veículo abriu. Primeiro a posição é gravada, e em seguida vai para o canal ao vivo. Alertas e cercas rodam depois, à parte, para que uma falha ali não perca a posição.',
    diagram: {
      caption: 'Do veículo até a tela. Tudo o que fica entre os rastreadores e o PostgreSQL vive em um processo só.',
      nodes: [
        { id: 'tracker', label: 'Rastreadores GPS', note: 'pela rede de celular', kind: 'external', column: 0, row: 0 },
        { id: 'listener', label: 'Receptor TCP', note: 'uma mensagem por vez', kind: 'service', column: 1, row: 0 },
        { id: 'decoder', label: 'Leitor do protocolo', note: 'funções puras', kind: 'service', column: 2, row: 0 },
        { id: 'database', label: 'PostgreSQL', note: 'posições em ordem', kind: 'store', column: 3, row: 0 },
        { id: 'alerts', label: 'Alertas e cercas', kind: 'service', column: 3, row: 1 },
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
      decision: 'O protocolo vive em funções puras, sem conexão e sem banco. Elas cortam a sequência em mensagens, guardam a incompleta para depois e acham de novo o começo certo quando há ruído no meio. O caso que falhava hoje é um dos testes.',
      tradeoff: 'Eu mantenho o protocolo em vez de usar um programa pronto. Isso dá controle total e comandos nos dois sentidos, e cada modelo novo de rastreador dá trabalho.',
    },
    {
      title: 'Posição atrasada ou repetida tem lugar certo',
      problem: 'Depois de uma hora sem sinal, o rastreador manda posições antigas misturadas com novas. Somadas na ordem de chegada, elas inventam uma viagem que não existiu.',
      decision: 'Toda posição é classificada antes de contar: válida, repetida, oscilação do GPS, salto impossível e assim por diante. A atrasada entra entre as vizinhas no histórico do veículo. Enquanto isso a linha do veículo fica travada, e posição e distância são gravadas juntas. Se só a distância falha, a posição fica e a distância é calculada depois.',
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
      tradeoff: 'Não há fila para veículo desconectado: o comando fica registrado como falha e alguém manda de novo. As conexões abertas vivem na memória, então essa parte roda em uma instância só.',
    },
  ],
  reliability: [
    'No canal ao vivo, cada pessoa só entra nas salas dos veículos que pode ver, pela mesma regra da API.',
    'Um gatilho no banco impede mudanças no registro de auditoria, e as tentativas negadas também ficam anotadas.',
    'As chaves de API são guardadas apenas como hash. Os webhooks enviados são assinados.',
    'Índices grandes são criados sem parar as gravações, e um índice inválido é detectado e refeito.',
  ],
  facts: [
    { value: '346', label: 'testes automáticos escritos, 97 deles contra um PostgreSQL de verdade' },
    { value: '16', label: 'desses testes só para o protocolo dos rastreadores' },
    { value: '237', label: 'endpoints declarados no código da API' },
    { value: '8', label: 'papéis, do administrador da plataforma ao motorista' },
  ],
  limits: [
    'Recepção, API e tarefas agendadas dividem um processo. A recepção é a primeira parte que eu separaria com o aumento do volume.',
    'O canal ao vivo e as cercas no mapa ainda não têm testes automáticos.',
  ],
  shows: 'Trabalhar perto do aparelho, com bytes, relógios e redes ruins, e transformar tudo isso em algo que ajuda uma pessoa a agir.',
  exhibit: {
    id: 'tracker-frames',
    title: 'Leia a sequência',
    intro: 'Um modelo simplificado e mais rígido do leitor. Os bytes chegam como a rede entrega: em pedaços, colados, com ruído. Escolha quantos bytes chegam por vez e compare o leitor com a versão antiga, que lia dois a mais.',
    alternative: 'A simulação mostra uma sequência de bytes de um rastreador. O leitor procura o começo de cada mensagem, lê o tamanho e espera quando o fim ainda não chegou. Depois do ruído ele pula para o próximo começo válido, então uma mensagem estragada não leva as outras junto.',
  },
};
