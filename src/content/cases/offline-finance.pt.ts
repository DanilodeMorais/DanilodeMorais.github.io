import type { CaseStudy } from '../../contracts.ts';

export const offlineFinancePt: CaseStudy & { readonly key: 'offline-finance' } = {
  slug: 'financas-offline',
  key: 'offline-finance',
  title: 'Finanças pessoais que funcionam sem internet',
  summary: 'Um aplicativo para as contas, os cartões e as metas de uma família. Funciona sem internet e põe dois celulares de acordo quando eles se reencontram.',
  role: 'Projeto, arquitetura e desenvolvimento',
  period: 'Outubro a novembro de 2026',
  status: 'Em desenvolvimento ativo',
  stack: ['Flutter', 'Dart', 'SQLite', 'TypeScript', 'NestJS', 'PostgreSQL', 'Next.js'],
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
      tradeoff: 'É mais simples que as estruturas que se juntam sozinhas, e eu consigo explicar a um usuário. A última regra compara o relógio do celular com a hora em que o servidor gravou a mudança anterior. Um relógio pode estar errado, e uma edição que esperou demais pode perder.',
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
    'Enviar a mesma mudança de novo devolve o primeiro resultado.',
    'Se uma chave de sessão antiga é usada pela segunda vez, todas as sessões que vieram dela são encerradas.',
    'O servidor confere se cada mudança pertence mesmo ao espaço que ela diz.',
    'A pessoa pode exportar os dados e apagar a conta.',
  ],
  facts: [
    { value: '155', label: 'testes automáticos escritos: 108 no aplicativo, 47 na API' },
    { value: '17', label: 'tabelas no banco que mora no celular' },
    { value: '10', label: 'tipos de registro sincronizados entre celulares' },
    { value: '90', label: 'dias à frente na projeção de saldo mais longa' },
  ],
  limits: [
    'As regras cobrem celulares que estavam sem internet. Duas sincronizações da mesma conta no mesmo instante ainda pedem uma garantia mais forte no banco.',
    'Uma mudança que o servidor nega cinco vezes sai da fila. Ela deveria ser mostrada à pessoa.',
    'Falta um teste registrado do aplicativo com o servidor em celulares reais.',
  ],
  shows: 'Sistemas distribuídos em escala pequena: filas, conflitos e relógios atrás de uma tela que precisa parecer simples.',
  exhibit: {
    id: 'two-phones',
    title: 'Dois celulares, uma conta',
    intro: 'Tire os dois celulares da internet, mude a mesma conta em cada um e conecte de novo. As regras decidem, e o motivo aparece.',
    alternative: 'A simulação mostra dois celulares que dividem uma conta. Sem internet, um marca a conta como paga e o outro edita ou apaga. Quando a conexão volta, cada mudança pode ser enviada mais de uma vez, mas só é aplicada uma vez. Uma regra decide qual fica, e os dois celulares terminam com a mesma conta e o mesmo saldo.',
  },
};
