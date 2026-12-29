import type { CaseStudy } from '../../contracts.ts';

export const offlineFinancePt: CaseStudy & { readonly key: 'offline-finance' } = {
  slug: 'financas-offline',
  key: 'offline-finance',
  title: 'Finanças pessoais que funcionam sem internet',
  summary: 'Um aplicativo para as contas, os cartões e as metas de uma família. Funciona sem internet e põe dois celulares de acordo quando eles se reencontram.',
  role: 'Projeto, arquitetura e desenvolvimento',
  period: 'Outubro a novembro de 2026',
  status: 'Em desenvolvimento, ainda sem uso real. Última alteração em novembro de 2026',
  stack: ['Flutter', 'Dart', 'SQLite', 'TypeScript', 'NestJS', 'PostgreSQL', 'Next.js'],
  concepts: ['Offline-first', 'Operações idempotentes', 'Outbox local', 'Concorrência otimista', 'Resolução de conflitos', 'Consistência eventual', 'Rotação de tokens'],
  mainStack: ['Flutter', 'SQLite', 'TypeScript', 'NestJS', 'PostgreSQL'],
  problem: [
    'As pessoas anotam um gasto na loja, no ônibus ou na rua. Se o aplicativo precisa de conexão naquela hora, o gasto é esquecido e o mês nunca fecha.',
    'Um casal divide as mesmas contas em dois celulares. Os dois podem estar sem internet, os dois podem marcar a mesma conta como paga, e nenhum deveria ver o dinheiro sair duas vezes.',
  ],
  contribution: [
    'Projetei o aplicativo, o protocolo de sincronização e a API, e pus as regras de conflito em um documento que os dois lados seguem.',
    'Construí o aplicativo Flutter, com contas, cartões, parcelas, metas e projeção de saldo, além do servidor e de um pequeno painel de administração.',
  ],
  architecture: {
    intro: 'O aplicativo lê e grava só no banco do próprio celular, então nenhuma tela espera a rede. Cada mudança também entra em uma fila no aparelho. Quando há conexão, o servidor recebe a fila, aplica as regras e devolve o que os outros celulares fizeram.',
    diagram: {
      caption: 'O celular trabalha sozinho. O servidor existe para a cópia de segurança, os outros aparelhos e a família.',
      nodes: [
        { id: 'screens', label: 'Telas em Flutter', kind: 'client', column: 0, row: 0 },
        { id: 'local', label: 'SQLite no celular', note: 'o app lê daqui', kind: 'store', column: 1, row: 0 },
        { id: 'queue', label: 'Fila de mudanças', note: 'resiste a reinício', kind: 'queue', column: 2, row: 0 },
        { id: 'api', label: 'API NestJS', note: 'aplica as regras', kind: 'service', column: 3, row: 0 },
        { id: 'scanner', label: 'Leitor de boletos', note: 'roda no celular', kind: 'service', column: 0, row: 1 },
        { id: 'ledger', label: 'Regras do saldo', note: 'refazem a conta', kind: 'service', column: 1, row: 1 },
        { id: 'other', label: 'Segundo celular', kind: 'client', column: 2, row: 1 },
        { id: 'database', label: 'PostgreSQL', kind: 'store', column: 3, row: 1 },
      ],
      edges: [
        { from: 'screens', to: 'local' },
        { from: 'scanner', to: 'screens' },
        { from: 'local', to: 'ledger' },
        { from: 'local', to: 'queue' },
        { from: 'queue', to: 'api', label: 'envia' },
        { from: 'api', to: 'database' },
        { from: 'api', to: 'other', label: 'devolve' },
      ],
    },
  },
  decisions: [
    {
      title: 'Conflito resolvido pelo significado',
      problem: 'Dois celulares mudam a mesma conta sem internet. Ficar com o que chegar por último poderia reabrir uma conta já paga.',
      decision: 'A regra depende do que o dado significa. Paga vence pendente. O primeiro pagamento de uma conta é o que fica. Uma edição traz de volta o item que o outro celular apagou. No resto, o servidor compara os horários e vale a mudança mais recente. Todo conflito fica registrado.',
      alternative: 'CRDTs, estruturas de dados que se juntam sozinhas. Regras sobre o significado são mais simples, e eu consigo explicá-las a um usuário.',
      tradeoff: 'A última regra compara o relógio do celular com a hora em que o servidor gravou a mudança anterior. Um relógio pode estar errado, e uma edição que esperou demais pode perder.',
    },
    {
      title: 'Saldo se calcula, não se envia',
      problem: 'Se cada celular manda o seu saldo, dois celulares honestos podem discordar e ninguém sabe dizer qual está certo.',
      decision: 'Só viajam os fatos: contas, pagamentos, transferências. Cada lado refaz o saldo a partir deles, com as mesmas regras e em centavos inteiros. Pagar a fatura do cartão é uma transferência, então não conta como um segundo gasto.',
      tradeoff: 'As regras existem duas vezes, em Dart e em TypeScript, e precisam mudar juntas.',
    },
    {
      title: 'A conta que vence no dia 31',
      problem: 'Se cada data é calculada a partir da anterior, o dia 31 vira 28 em fevereiro e nunca mais volta. Dois celulares também podem criar o mesmo mês duas vezes.',
      decision: 'Cada data depende só da regra e da posição na série, então março volta ao dia 31. O banco aceita uma conta por posição, seja qual for o celular que chegou primeiro.',
      alternative: 'Calcular as contas na hora, sem guardar. Guardada, cada uma pode ser editada sozinha e encontrada pelo outro celular.',
      tradeoff: 'O celular que chega depois precisa descartar a própria cópia e adotar a outra.',
    },
    {
      title: 'Boleto lido no próprio celular',
      problem: 'Um boleto tem 47 dígitos, e a foto dele conta muito sobre uma pessoa.',
      decision: 'O texto da câmera é reconhecido no aparelho, sem mandar imagem a nenhum servidor. Depois, regras fixas conferem os dígitos verificadores e tratam o contador de vencimento, que recomeçou em 2025.',
      tradeoff: 'Não há confirmação do banco, então a pessoa precisa conferir o resultado antes de salvar.',
    },
  ],
  reliability: [
    'Se uma chave de sessão antiga é usada pela segunda vez, todas as sessões que vieram dela são encerradas.',
    'O servidor confere se cada mudança pertence mesmo ao espaço que ela informa.',
    'As senhas são guardadas com Argon2id, e o aplicativo pode ser trancado com PIN ou biometria.',
    'A pessoa pode exportar os dados e apagar a conta.',
  ],
  failure: [
    'Se a resposta de uma sincronização se perde, o celular manda a mesma operação de novo e recebe o primeiro resultado.',
    'Se o aplicativo fecha, nada se perde: a mudança e o lugar dela na fila são gravados na mesma transação.',
    'Se uma mudança da fila é inválida, só ela volta, com o motivo. As outras seguem.',
  ],
  evidence: [
    {
      image: 'evidence/finance-two-phones-pt.webp', width: 1700, height: 948,
      alt: 'Quatro telas de uma lista de contas. Sem conexão, o celular A tem a Internet paga por R$ 99,90 e uma conta da academia. O B tem a Internet em aberto por R$ 119,90 e não tem a academia. Depois de reconectar, as duas listas são iguais: Internet paga por R$ 99,90 e academia por R$ 79,00.',
      caption: 'Montagem de telas reais de dois celulares simulados em um computador, com contas inventadas. Os títulos foram acrescentados para esta página.',
      notes: [
        { x: 16.4, y: 62.8, text: 'Sem conexão, o celular A pagou a conta de Internet, R$ 99,90.' },
        { x: 37.9, y: 60, text: 'Sem conexão, o celular B ainda tinha a conta em aberto e mudou o valor para R$ 119,90.' },
        { x: 36.6, y: 72.2, text: 'O celular B também apagou a academia, e o A editou essa conta depois.' },
        { x: 88.7, y: 70.4, text: 'Reconectados, os dois mostram a mesma lista: paga vence, e a conta editada volta.' },
      ],
      narrow: { image: 'evidence/finance-two-phones-pt-narrow.webp', width: 692, height: 1204, marks: [{ x: 66.4, y: 14.8 }, { x: 61.2, y: 44 }, { x: 47.2, y: 56.8 }, { x: 64.7, y: 89.6 }] },
    },
  ],
  testRun: {
    date: '28 de dezembro de 2026',
    kind: 'Todos os testes do aplicativo e da API.',
    totals: '155 de 155 aprovados',
    failed: 'Nada falhou. Nenhum teste rodou ainda em um celular de verdade.',
    stops: [
      { value: '108', label: 'no aplicativo, entre eles datas, dinheiro e boletos' },
      { value: '17', label: 'testes de unidade na API' },
      { value: '30', label: 'percorrem a API inteira, com um PostgreSQL de verdade' },
    ],
  },
  facts: [
    { value: '17', label: 'tabelas no banco que mora no celular' },
    { value: '10', label: 'tipos de registro sincronizados entre celulares' },
    { value: '90', label: 'dias à frente na projeção de saldo mais longa' },
  ],
  limits: [
    'As regras cobrem celulares que estavam sem internet. Duas sincronizações da mesma conta no mesmo instante ainda pedem uma garantia mais forte no banco.',
    'Uma mudança que o servidor nega cinco vezes sai da fila. Ela deveria ser mostrada à pessoa.',
    'Falta um teste registrado do aplicativo com o servidor em celulares reais, e os testes deveriam rodar a cada mudança.',
  ],
  shows: 'Sistemas distribuídos em escala pequena: filas, conflitos e relógios atrás de uma tela que precisa parecer simples.',
  exhibit: {
    id: 'two-phones',
    title: 'Dois celulares, uma conta',
    intro: 'Tire os dois celulares da internet, mude a mesma conta em cada um e conecte de novo. As regras decidem, e o motivo aparece.',
    alternative: 'A simulação mostra dois celulares que dividem uma conta. Sem internet, um marca a conta como paga e o outro edita ou apaga. Quando a conexão volta, cada mudança pode ser enviada mais de uma vez, mas só é aplicada uma vez. Uma regra decide qual fica, e os dois celulares terminam com a mesma conta e o mesmo saldo.',
  },
};
