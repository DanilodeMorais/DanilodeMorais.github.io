import type { CaseStudy } from '../../contracts.ts';

export const offlineFinanceEn: CaseStudy & { readonly key: 'offline-finance' } = {
  slug: 'offline-finance',
  key: 'offline-finance',
  title: 'Personal finance that works offline',
  summary: 'A mobile app for a family’s bills, cards and goals. It works without internet and keeps two phones in agreement when they meet again.',
  role: 'Design, architecture and development',
  period: 'October to November 2026',
  status: 'In development, not in use yet. Last change in November 2026',
  stack: ['Flutter', 'Dart', 'SQLite', 'TypeScript', 'NestJS', 'PostgreSQL', 'Next.js'],
  concepts: ['Offline-first', 'Idempotent operations', 'Local outbox', 'Optimistic concurrency', 'Conflict resolution', 'Eventual consistency', 'Refresh token rotation'],
  mainStack: ['Flutter', 'SQLite', 'TypeScript', 'NestJS', 'PostgreSQL'],
  problem: [
    'People record an expense in a shop, on a bus or in the street. If the app needs a connection at that moment, the expense is forgotten and the month never adds up.',
    'A couple shares the same bills on two phones. Both can be offline, both can mark the same bill as paid, and neither should see the money leave twice.',
  ],
  contribution: [
    'I designed the app, the sync protocol and the API, and wrote the conflict rules down as a document both sides follow.',
    'I built the Flutter app, with accounts, cards, instalments, goals and a balance projection, plus the server and a small admin panel.',
  ],
  architecture: {
    intro: 'The app reads and writes only in the phone’s own database, so no screen waits for the network. Every change also enters a queue on the device. When there is a connection, the server receives the queue, applies the rules and returns what the other phones did.',
    diagram: {
      caption: 'The phone works alone. The server exists for backup, for other devices and for the family.',
      nodes: [
        { id: 'screens', label: 'Flutter screens', kind: 'client', column: 0, row: 0 },
        { id: 'local', label: 'SQLite on the phone', note: 'the app reads from here', kind: 'store', column: 1, row: 0 },
        { id: 'queue', label: 'Outgoing changes', note: 'survives a restart', kind: 'queue', column: 2, row: 0 },
        { id: 'api', label: 'NestJS API', note: 'applies conflict rules', kind: 'service', column: 3, row: 0 },
        { id: 'scanner', label: 'Bill scanner', note: 'runs on the phone', kind: 'service', column: 0, row: 1 },
        { id: 'ledger', label: 'Ledger rules', note: 'rebuild the balance', kind: 'service', column: 1, row: 1 },
        { id: 'other', label: 'Second phone', kind: 'client', column: 2, row: 1 },
        { id: 'database', label: 'PostgreSQL', kind: 'store', column: 3, row: 1 },
      ],
      edges: [
        { from: 'screens', to: 'local' },
        { from: 'scanner', to: 'screens' },
        { from: 'local', to: 'ledger' },
        { from: 'local', to: 'queue' },
        { from: 'queue', to: 'api', label: 'push' },
        { from: 'api', to: 'database' },
        { from: 'api', to: 'other', label: 'pull' },
      ],
    },
  },
  decisions: [
    {
      title: 'Conflicts settled by meaning',
      problem: 'Two phones change the same bill while offline. Keeping whichever arrives last could turn a paid bill back into an open one.',
      decision: 'The rule depends on what the data means. Paid beats pending. The first payment of a bill stays. An edit brings back an item the other phone deleted. For everything else, the server compares times and the later change wins. Every conflict is recorded.',
      alternative: 'CRDTs, data structures that merge by themselves. Rules about meaning are simpler, and I can explain them to a user.',
      tradeoff: 'The last rule compares the phone’s clock with the time the server saved the previous change. A clock can be wrong, and an edit that waited too long can lose.',
    },
    {
      title: 'Balances are worked out, never sent',
      problem: 'If each phone sends its balance, two honest phones can disagree and nobody can say which one is right.',
      decision: 'Only the facts travel: bills, payments, transfers. The balance is rebuilt from them on each side with the same rules, in whole cents. Paying a card bill is a transfer, so it does not count as a second expense.',
      tradeoff: 'The rules exist twice, in Dart and in TypeScript, and both have to change together.',
    },
    {
      title: 'A bill due on the 31st',
      problem: 'If each date is calculated from the previous one, the 31st becomes the 28th in February and stays there. Two phones can also create the same month twice.',
      decision: 'Each date depends only on the rule and its position in the series, so March goes back to the 31st. The database accepts one bill per position, whichever phone gets there first.',
      alternative: 'Working out the bills on the fly, without storing them. Stored, each one can be edited alone and matched between phones.',
      tradeoff: 'The phone that arrives second has to discard its copy and adopt the other one.',
    },
    {
      title: 'Payment slips read on the phone',
      problem: 'A Brazilian boleto carries 47 digits, and a photo of it says a lot about a person.',
      decision: 'The camera text is recognised on the device, with no image sent to a server. A fixed set of rules then checks the verification digits, and also handles the due-date counter that restarted in 2025.',
      tradeoff: 'There is no confirmation from the bank, so the user has to check the result before saving.',
    },
  ],
  reliability: [
    'If an old session token is used a second time, every session that came from it is closed.',
    'The server checks that a change belongs to the workspace it claims to belong to.',
    'Passwords are stored with Argon2id, and the app can be locked with a PIN or biometrics.',
    'Users can export their data and delete their account.',
  ],
  failure: [
    'If the answer to a sync is lost, the phone sends the same operation again and receives the first result.',
    'If the app closes, nothing is lost: a change and its place in the queue are saved in the same transaction.',
    'If one change in the queue is invalid, only that one comes back with a reason. The others go through.',
  ],
  evidence: [
    {
      image: 'evidence/finance-two-phones-en.webp', width: 1700, height: 948,
      alt: 'Four screens of a bills list in Portuguese. Offline, phone A has Internet paid at R$ 99.90 and a gym bill. Phone B has Internet open at R$ 119.90 and no gym bill. After reconnecting, both lists are the same: Internet paid at R$ 99.90 and the gym bill at R$ 79.00.',
      caption: 'Montage of real screens from two simulated phones on one computer, with invented bills. The titles were added for this page.',
      notes: [
        { x: 16.4, y: 62.8, text: 'Offline, phone A paid the Internet bill, R$ 99.90.' },
        { x: 37.9, y: 60, text: 'Offline, phone B still had it open and changed the price to R$ 119.90.' },
        { x: 36.6, y: 72.2, text: 'Phone B also deleted the gym bill, and phone A edited it later.' },
        { x: 88.7, y: 70.4, text: 'Reconnected, both show the same list: paid wins, and the edited bill comes back.' },
      ],
      narrow: { image: 'evidence/finance-two-phones-en-narrow.webp', width: 692, height: 1204, marks: [{ x: 66.4, y: 14.8 }, { x: 61.2, y: 44 }, { x: 47.2, y: 56.8 }, { x: 64.7, y: 89.6 }] },
    },
  ],
  testRun: {
    date: '28 December 2026',
    kind: 'Every test of the app and of the API.',
    totals: '155 of 155 passed',
    failed: 'Nothing failed. No test has run on a real phone yet.',
    stops: [
      { value: '108', label: 'in the app, among them dates, money and payment slips' },
      { value: '17', label: 'unit tests in the API' },
      { value: '30', label: 'from end to end through the API, with a real PostgreSQL' },
    ],
  },
  facts: [
    { value: '17', label: 'tables in the database that lives on the phone' },
    { value: '10', label: 'kinds of record kept in sync between phones' },
    { value: '90', label: 'days ahead in the longest balance projection' },
  ],
  limits: [
    'The rules cover phones that were offline. Two syncs of the same bill in the same instant still need a stronger guarantee in the database.',
    'A change that the server refuses five times leaves the queue. It should be shown to the user instead.',
    'The app and the server still need a recorded test together on real phones, and the tests should run on every change.',
  ],
  shows: 'Distributed systems on a small scale: queues, conflicts and clocks behind a screen that has to look simple.',
  exhibit: {
    id: 'two-phones',
    title: 'Two phones, one bill',
    intro: 'Take both phones offline, change the same bill on each one and connect them again. The rules decide, and the reason is shown.',
    alternative: 'The simulation shows two phones that share a bill. Offline, one marks it as paid and the other edits it or deletes it. When the connection returns, each change may be sent more than once but is applied only once. A rule decides which one stays, and both phones end with the same bill and the same balance.',
  },
};
