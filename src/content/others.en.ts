import type { OtherSystem } from '../contracts.ts';

export const othersEn: readonly OtherSystem[] = [
  {
    name: 'School management',
    what: 'Classes, enrolment, attendance and grades for a municipal school network.',
    idea: 'Every request asks two questions: what this person may do, and in which schools. The database allows one active enrolment per student per year.',
    stack: 'Node.js, Express, PostgreSQL, Flutter',
    status: 'First version built in May 2026. Its successor is in development.',
  },
  {
    name: 'School transport cost engine',
    what: 'What each kilometre of school transport costs, with contracts and monthly measurements.',
    idea: 'If a query forgets to say which client is asking, row-level security in the database returns nothing. Each calculation keeps its inputs and engine version, so it can be repeated.',
    stack: 'TypeScript, NestJS, Next.js, PostgreSQL',
    status: 'Implemented and tested in November 2026, not in production.',
  },
  {
    name: 'Tools for small businesses',
    what: 'A set of small tools on one account, among them bookings, stock, quotes and pricing.',
    idea: 'Two customers cannot take the same time slot, because a PostgreSQL exclusion constraint refuses the second one.',
    stack: 'TypeScript, NestJS, Next.js, PostgreSQL, Redis',
    status: 'Implemented and tested in September 2026, not in production.',
  },
  {
    name: 'Learning platform for programmers',
    what: 'Exercises in JavaScript, Python, HTML and CSS, graded on the server.',
    idea: 'Each answer in JavaScript or Python runs in a disposable container, with no network and a read-only disk. If the container fails, the student is not marked wrong.',
    stack: 'TypeScript, NestJS, Next.js, PostgreSQL, Docker',
    status: 'In development. Runs only on a development machine.',
  },
  {
    name: 'Event tickets and gate control',
    what: 'Ticket sales, a gate that works offline and the payout to the city that hosts the event.',
    idea: 'Every movement of money is a double entry, and the database refuses one whose two sides differ.',
    stack: 'TypeScript, NestJS, Next.js, PostgreSQL',
    status: 'Prototype from November 2026: 89 tests passed, with a simulated payment provider.',
  },
  {
    name: 'Offline password vault',
    what: 'A password manager for one person, on one Mac, with no cloud.',
    idea: 'Opening the file takes two secrets, the password and a key kept by the system, so a stolen copy is not enough.',
    stack: 'Python, SQLite',
    status: 'Implemented and tested, version 0.1, with no external audit.',
  },
];
