import type { OtherSystem } from '../contracts.ts';

export const othersPt: readonly OtherSystem[] = [
  {
    name: 'Gestão escolar',
    what: 'Turmas, matrículas, frequência e notas de uma rede municipal de ensino.',
    idea: 'Todo pedido responde a duas perguntas: o que esta pessoa pode fazer e em quais escolas. O banco aceita uma única matrícula ativa por aluno e por ano.',
    stack: 'Node.js, Express, PostgreSQL, Flutter',
    status: 'Primeira versão feita em maio de 2026. A sucessora está em desenvolvimento.',
  },
  {
    name: 'Cálculo de custo do transporte escolar',
    what: 'Quanto custa cada quilômetro do transporte escolar, com contratos e medições mensais.',
    idea: 'Se uma consulta esquece de dizer qual cliente está pedindo, a segurança por linha do banco não devolve nada. Cada cálculo guarda as entradas e a versão do motor, então pode ser repetido.',
    stack: 'TypeScript, NestJS, Next.js, PostgreSQL',
    status: 'Implementado e testado em novembro de 2026, não está em produção.',
  },
  {
    name: 'Ferramentas para pequenos negócios',
    what: 'Um conjunto de ferramentas pequenas em uma conta só, entre elas agenda, estoque, orçamentos e preços.',
    idea: 'Dois clientes não conseguem pegar o mesmo horário, porque uma restrição de exclusão do PostgreSQL barra o segundo.',
    stack: 'TypeScript, NestJS, Next.js, PostgreSQL, Redis',
    status: 'Implementadas e testadas em setembro de 2026, não estão em produção.',
  },
  {
    name: 'Plataforma para aprender a programar',
    what: 'Exercícios de JavaScript, Python, HTML e CSS, corrigidos no servidor.',
    idea: 'Cada resposta em JavaScript ou Python roda em um contêiner descartável, sem rede e com disco só de leitura. Se o contêiner falha, o aluno não leva erro.',
    stack: 'TypeScript, NestJS, Next.js, PostgreSQL, Docker',
    status: 'Em desenvolvimento. Roda só em uma máquina de desenvolvimento.',
  },
  {
    name: 'Ingressos e controle de portaria',
    what: 'Venda de ingressos, portaria que funciona sem internet e repasse à cidade que recebe o evento.',
    idea: 'Todo dinheiro que se move entra em partida dobrada, e o banco não aceita um lançamento com os dois lados diferentes.',
    stack: 'TypeScript, NestJS, Next.js, PostgreSQL',
    status: 'Protótipo de novembro de 2026: 89 testes aprovados, com um provedor de pagamento simulado.',
  },
  {
    name: 'Cofre de senhas offline',
    what: 'Um gerenciador de senhas para uma pessoa, em um Mac, sem nuvem.',
    idea: 'Abrir o arquivo exige dois segredos, a senha e uma chave guardada pelo sistema, então uma cópia roubada não basta.',
    stack: 'Python, SQLite',
    status: 'Implementado e testado, versão 0.1, sem auditoria externa.',
  },
];
