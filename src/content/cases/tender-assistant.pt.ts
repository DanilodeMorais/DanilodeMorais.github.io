import type { CaseStudy } from '../../contracts.ts';

export const tenderAssistantPt: CaseStudy & { readonly key: 'tender-assistant' } = {
  slug: 'assistente-de-licitacoes',
  key: 'tender-assistant',
  title: 'Assistente para quem disputa licitações',
  summary: 'Ajuda uma empresa a vender para o governo. Lê o edital com IA, guarda as certidões em um só lugar e só dá lances nos itens que uma pessoa liberou.',
  role: 'Projeto, arquitetura e desenvolvimento',
  period: 'Desde junho de 2026',
  status: 'Em uso e ainda em desenvolvimento. Última alteração em novembro de 2026',
  stack: ['Node.js', 'Express', 'PostgreSQL', 'Playwright', 'API da OpenAI', 'Flutter'],
  concepts: ['Supervisão humana', 'Fila no PostgreSQL', 'Novas tentativas com espera crescente', 'Restrições no banco', 'Multi-tenancy', 'Respostas presas ao edital'],
  mainStack: ['Node.js', 'PostgreSQL', 'Playwright', 'API da OpenAI', 'Flutter'],
  problem: [
    'Para vender a um órgão público, uma empresa lê editais longos, mantém certidões em dia e depois passa horas na frente da tela de disputa. Uma certidão vencida ou um dígito errado pode custar o contrato.',
    'A automação ajuda com as horas e traz um risco novo. Lance é compromisso, então um robô errado é pior que uma pessoa cansada.',
  ],
  contribution: [
    'Projetei o sistema em torno de um princípio: o assistente só age sozinho nos itens que uma pessoa liberou.',
    'Construí a importação de licitações, a leitura de editais com IA, o motor que decide os lances, o robô que opera o portal, o sistema web e o aplicativo Flutter.',
  ],
  architecture: {
    intro: 'Quem decide e quem clica são partes separadas. O motor recebe um retrato da disputa e devolve uma decisão com o motivo, sem saber nada de navegador. O robô só executa a decisão, e confere o que digitou antes de confirmar. Web e celular usam o mesmo núcleo.',
    diagram: {
      caption: 'O motor decide, o robô executa, e uma pessoa pode assumir em qualquer ponto.',
      nodes: [
        { id: 'web', label: 'Sistema web', kind: 'client', column: 0, row: 0 },
        { id: 'mobile', label: 'Aplicativo Flutter', kind: 'client', column: 0, row: 1 },
        { id: 'core', label: 'Núcleo Express', note: 'as mesmas regras', kind: 'service', column: 1, row: 0 },
        { id: 'database', label: 'PostgreSQL', note: 'limites e tentativas', kind: 'store', column: 1, row: 1 },
        { id: 'jobs', label: 'Fila de tarefas', note: 'tabela no PostgreSQL', kind: 'queue', column: 2, row: 0 },
        { id: 'model', label: 'Modelo de linguagem', note: 'lê o edital', kind: 'external', column: 3, row: 0 },
        { id: 'engine', label: 'Motor de lances', note: '13 etapas em ordem', kind: 'service', column: 2, row: 1 },
        { id: 'robot', label: 'Robô do portal', note: 'confere, depois envia', kind: 'service', column: 3, row: 1 },
        { id: 'portal', label: 'Portal de compras', kind: 'external', column: 3, row: 2 },
      ],
      edges: [
        { from: 'web', to: 'core' },
        { from: 'mobile', to: 'core' },
        { from: 'core', to: 'database' },
        { from: 'core', to: 'jobs', label: 'importação' },
        { from: 'jobs', to: 'model', label: 'texto' },
        { from: 'database', to: 'engine', label: 'limites' },
        { from: 'engine', to: 'robot', label: 'decisão' },
        { from: 'robot', to: 'portal', label: 'lance' },
      ],
    },
  },
  decisions: [
    {
      title: 'Treze etapas antes de um lance',
      problem: 'Um lance errado prende a empresa a um preço. Um lance não dado é só uma chance perdida.',
      decision: 'Um motor separado passa por 13 etapas em ordem fixa, entre elas o estado da sessão, a situação da disputa, o limite e o tempo que resta. Ele devolve uma decisão, com o motivo. Quem confirma o limite é uma pessoa e, por padrão, um item sem preço de referência fica manual.',
      tradeoff: 'Alguns lances bons deixam de sair. Prefiro explicar uma chance perdida a um preço que ninguém autorizou.',
    },
    {
      title: 'O robô sabe quando chamar alguém',
      problem: 'O portal é de outra empresa. Ele muda o layout, abre janelas e pergunta se você é humano.',
      decision: 'Depois de digitar, o robô lê o campo de volta e compara o valor outra vez na janela de confirmação. Ele nunca tenta resolver um CAPTCHA nem um segundo fator de login. Para, guarda uma imagem da tela e chama uma pessoa.',
      tradeoff: 'Não dá para deixá-lo totalmente sozinho: alguém precisa estar ao alcance durante a disputa.',
    },
    {
      title: 'O banco também é a fila',
      problem: 'Importar uma licitação leva muitas etapas, e o trabalho precisa sobreviver a um reinício.',
      decision: 'As tarefas ficam em uma tabela do PostgreSQL. Um processo reserva uma linha que ninguém mais segura. Se falha, espera 30 segundos, depois 2 minutos, e após um número fixo de tentativas a tarefa é separada como falha. O trabalho largado por um processo que caiu é recuperado em 15 minutos.',
      alternative: 'Uma fila no Redis. Seria mais um servidor para manter.',
      tradeoff: 'O processo pergunta por trabalho a cada dois segundos, o que custa alguma carga ao banco. Com mais de um processo, uma tarefa que passe de 15 minutos poderia rodar duas vezes.',
    },
    {
      title: 'IA que lê, com orçamento e com fonte',
      problem: 'Um edital pode ser enorme, o modelo cobra por tamanho, e uma invenção dita com segurança sobre um prazo sai cara.',
      decision: 'O modelo recebe o texto do documento, até um tamanho fixo, e o PDF só quando não há texto para extrair. A instrução é responder apenas com base no edital, citar a cláusula e avisar quando a resposta não está lá. Minutas de recurso saem com lacunas marcadas para uma pessoa preencher.',
      tradeoff: 'Editais muito longos são cortados. Nada confere a citação automaticamente, então uma pessoa ainda precisa abrir a cláusula.',
    },
  ],
  reliability: [
    'As credenciais do portal e as sessões de navegador salvas são cifradas com AES-256-GCM.',
    'O perfil de cada pessoa define o que ela pode fazer, e toda tentativa de lance fica gravada com a resposta que o portal deu.',
    'Um aviso de pagamento só vale depois de confirmado com o provedor.',
  ],
  failure: [
    'Se o valor digitado e o da página não batem, o lance não é enviado.',
    'Se aparece um CAPTCHA, os envios ficam travados até alguém assumir. No leilão de treino, nenhum lance saiu nos 30 segundos seguintes.',
    'Análise que falha não é cobrada do cliente.',
  ],
  evidence: [
    {
      image: 'evidence/tender-decisions.webp', width: 1800, height: 712,
      alt: 'Tabela com quatro itens e a decisão do robô em cada um: dois bloqueados pelo limite, um em primeiro lugar e só monitorado, um aguardando confirmação.',
      caption: 'Um leilão de treino na minha máquina, com um concorrente automático e dados inventados. Não é o portal de verdade.',
      notes: [
        { x: 96.6, y: 26.2, text: 'Bloqueado: limite. O próximo lance seria de R$ 407,94, abaixo do limite de R$ 408,00, então o robô para.' },
        { x: 93.8, y: 46.2, text: 'Monitorando. A empresa está em primeiro lugar, e o robô não dá lance contra si mesmo.' },
        { x: 98.4, y: 61.4, text: 'Aguardando confirmação. Este item não tem preço de referência, então espera uma pessoa.' },
      ],
      narrow: { image: 'evidence/tender-decisions-narrow.webp', width: 742, height: 796, marks: [{ x: 87.7, y: 15.8 }, { x: 80.6, y: 40.6 }, { x: 95.5, y: 56.3 }] },
    },
    {
      image: 'evidence/tender-stopped.webp', width: 1800, height: 482,
      alt: 'Página do pregão marcada como parada, com um aviso vermelho que pede uma pessoa e os botões para assumir ou tentar de novo.',
      caption: 'O mesmo leilão de treino, depois que a página mostrou um CAPTCHA. O órgão e a empresa são inventados.',
      notes: [
        { x: 96, y: 49.8, text: 'O robô parou e chama uma pessoa.' },
        { x: 92.7, y: 72.5, text: 'O motivo: o portal pediu um CAPTCHA ou um segundo fator de login.' },
        { x: 68.3, y: 88, text: 'O robô só voltou a dar lances depois que uma pessoa apertou Assumir.' },
      ],
      narrow: { image: 'evidence/tender-stopped-narrow.webp', width: 756, height: 344, marks: [{ x: 92.4, y: 17.6 }, { x: 78.9, y: 57.5 }, { x: 6.5, y: 85.8 }] },
    },
  ],
  testRun: {
    date: '28 de dezembro de 2026',
    kind: 'Exercícios escritos para esta página e rodados em uma cópia do sistema. Eles não fazem parte do projeto, que quase não tem testes automáticos ainda.',
    totals: 'Nenhum lance além do limite',
    failed: 'O leilão de treino rodou uma vez só. Ele mostra o mecanismo e não mede o quanto se pode confiar nele. Só as disputas inventadas deram ao motor os dados completos.',
    stops: [
      { value: '200.000', label: 'disputas inventadas decididas pelo motor: 6.821 lances liberados, nenhum além do limite' },
      { value: '400', label: 'tarefas divididas entre quatro processos, cada uma feita uma única vez' },
      { value: '18', label: 'lances enviados pelo robô de verdade no leilão de treino, todos dentro do limite' },
    ],
  },
  facts: [
    { value: '13', label: 'etapas, em ordem, antes de um lance poder sair' },
    { value: '15', label: 'minutos até o trabalho abandonado ser liberado' },
    { value: '19', label: 'telas no aplicativo Flutter' },
  ],
  limits: [
    'Os testes do motor e da fila vêm primeiro. O motor recebe dados simples e devolve uma decisão, o que facilita testar.',
    'No modo automático, o motor ainda não recebe todos os dados ao vivo, então esse modo pede uma pessoa por perto.',
    'As tarefas recorrentes em segundo plano ainda precisam de trabalho, então o acompanhamento ainda não é contínuo.',
  ],
  shows: 'Colocar IA e automação onde um erro custa dinheiro, e decidir primeiro o que elas não podem fazer.',
  exhibit: {
    id: 'bid-gate',
    title: 'Ele dá o lance?',
    intro: 'Um modelo simplificado e mais rígido do motor. Mude o que o assistente sabe sobre a disputa e veja qual verificação o faz parar.',
    alternative: 'A simulação passa um lance por uma sequência de verificações: há um CAPTCHA na tela, a sala está aberta, uma pessoa liberou este item, o preço é plausível, está dentro do limite, é a hora certa, o campo mostra o que foi digitado. A primeira que não recebe um sim claro interrompe o lance e dá o motivo.',
  },
};
