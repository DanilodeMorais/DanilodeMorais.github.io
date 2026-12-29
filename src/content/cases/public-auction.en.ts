import type { CaseStudy } from '../../contracts.ts';

export const publicAuctionEn: CaseStudy & { readonly key: 'public-auction' } = {
  slug: 'public-auction',
  key: 'public-auction',
  title: 'Public procurement with a live auction',
  summary: 'It runs a public purchase from the first request to the result: sealed proposals, then a live auction in which the lowest price wins.',
  role: 'Design, architecture and development',
  period: 'September 2026',
  status: 'Implemented and tested, not in production',
  stack: ['TypeScript', 'NestJS', 'Next.js', 'PostgreSQL', 'Prisma', 'Redis', 'BullMQ', 'Socket.IO', 'Playwright'],
  concepts: ['Transactional outbox', 'Pessimistic locking', 'Idempotency keys', 'Retries with backoff', 'Client-side encryption', 'Threat modelling', 'Architecture decision records'],
  mainStack: ['TypeScript', 'NestJS', 'Next.js', 'PostgreSQL', 'Redis'],
  problem: [
    'In a Brazilian reverse auction, suppliers lower their prices live, and many wait for the last seconds. Two bids can land in the same instant, and each new one can extend the deadline. Whoever loses may appeal, so the order of events has to hold up afterwards.',
    'Before that stage there is another promise to keep: nobody at the agency may see a proposal before the opening time, administrators included.',
  ],
  contribution: [
    'I designed the domain for the whole process, from the internal request to judgment and appeals, modelled on Brazilian procurement law.',
    'I built the bidding engine, the sealed proposals and the live auction room, and recorded each architecture decision in writing, with its reasons and consequences.',
  ],
  architecture: {
    intro: 'Commands and screens follow separate paths. A bid is an HTTP request that ends in one database transaction. The same transaction writes an event, a worker picks it up, and the screens are updated from there.',
    diagram: {
      caption: 'Everything up to the outbox decides. From the worker onwards, the system only tells people what was decided.',
      nodes: [
        { id: 'supplier', label: 'Supplier’s browser', note: 'encrypts the proposal', kind: 'client', column: 0, row: 0 },
        { id: 'api', label: 'NestJS API', note: 'cannot read proposals', kind: 'service', column: 1, row: 0 },
        { id: 'database', label: 'PostgreSQL', note: 'locks, clock, rules', kind: 'store', column: 2, row: 0 },
        { id: 'outbox', label: 'Outbox', note: 'saved with the bid', kind: 'queue', column: 3, row: 0 },
        { id: 'worker', label: 'Worker', note: 'publishes the event', kind: 'service', column: 3, row: 1 },
        { id: 'redis', label: 'Redis', note: 'carries, never decides', kind: 'queue', column: 2, row: 1 },
        { id: 'gateway', label: 'WebSocket gateway', kind: 'service', column: 1, row: 1 },
        { id: 'room', label: 'Auction room', note: 'suppliers and agency', kind: 'client', column: 0, row: 1 },
      ],
      edges: [
        { from: 'supplier', to: 'api', label: 'bid' },
        { from: 'api', to: 'database', label: 'transaction' },
        { from: 'database', to: 'outbox' },
        { from: 'outbox', to: 'worker', label: 'event' },
        { from: 'worker', to: 'redis' },
        { from: 'redis', to: 'gateway' },
        { from: 'gateway', to: 'room', label: 'state' },
      ],
    },
  },
  decisions: [
    {
      title: 'PostgreSQL is the referee of every bid',
      problem: 'With bids arriving at the last second, order, deadline and extension must have a single answer, whatever server each request reaches.',
      decision: 'Each bid is one transaction. It locks the item in dispute and only then reads the clock, which is the database’s own. Inside the lock it checks the rules, numbers the bid, stores it and extends the deadline.',
      alternative: 'Keeping the state of the auction in Redis. It would stop being durable, and one wrong command could erase an auction.',
      tradeoff: 'Bids for the same item wait in line, so there is a limit to how many fit in a second. I accepted slower bidding on each item in exchange for an order that can be defended. The time that counts is when the bid gets the lock, not when it arrives, so one that waits past the end is refused. The rule is the same for everyone and it is recorded.',
    },
    {
      title: 'Proposals the API cannot open',
      problem: 'A rule saying “do not look” is weak when administrators have access to the database.',
      decision: 'The proposal is encrypted in the supplier’s browser. The key that opens the vault is held only by a separate worker, which waits for the deadline on the database clock. If the API finds that key in its own settings, it refuses to start. The supplier leaves with a signed receipt.',
      tradeoff: 'Whoever controls the worker’s machine could still break the secrecy, and the project says so in writing. The encryption code also comes from the platform’s own web server, so whoever can change that page could read new proposals. Attachments can only be scanned for viruses after they are opened.',
    },
    {
      title: 'History the application cannot edit',
      problem: 'A table is not append-only because the team agreed on it. In PostgreSQL, whoever owns a table can switch off its protections.',
      decision: 'The application connects with a role that does not own the tables. Fourteen of them only accept new rows from it. Triggers also refuse an edit by the owner, who would have to switch them off first.',
      tradeoff: 'A correction is always a new record. Permissions have to be applied again after every migration, which is one more step to get right. Someone with the owner’s password could still switch the triggers off, so that password stays out of the application.',
    },
    {
      title: 'The live screen shows, and never decides',
      problem: 'A live connection drops, repeats and arrives out of order, in exactly the minutes when people are nervous.',
      decision: 'Each change carries a version number created inside the bid’s transaction. The browser compares versions: it applies the next one, ignores an old one and reloads when one is missing.',
      alternative: 'Sending bids through the live connection. It would be a second way to write, outside the transaction that decides.',
      tradeoff: 'Live delivery is best effort, so every screen needs a second way to fetch the current state.',
    },
  ],
  reliability: [
    'A written threat model lists what the secrecy of proposals covers and what it does not.',
    'Suppliers and agency staff sign in through separate systems, and neither session is valid on the other side.',
    'A browser joins the live room with a ticket that works once and expires in 30 seconds. The server keeps only its hash.',
    'Repeating a request with the same key does not repeat its effect.',
  ],
  failure: [
    'If the worker stops or Redis is empty, bids are still accepted and ordered, and events wait in the outbox. Without the worker, closing items and opening proposals wait too.',
    'An event that fails is tried again with a longer wait each time. When the attempts run out, it is kept for analysis.',
    'An event’s effect in the database and the mark that it was processed are saved together, so a retry does not apply it twice.',
  ],
  evidence: [
    {
      image: 'evidence/auction-same-price.webp', width: 1700, height: 770,
      alt: 'Supplier’s auction screen in Portuguese. The best price is R$ 2,750, the new bid field also holds 2,750, and a red notice refuses it.',
      caption: 'Two suppliers sent the same price at the same moment, from separate browsers. This is the screen of the one who came second. Invented companies.',
      notes: [
        { x: 15.9, y: 58.9, text: 'The best price so far, R$ 2,750, came from the other supplier.' },
        { x: 19.3, y: 86.1, text: 'This supplier sent the same price.' },
        { x: 54.8, y: 68.9, text: 'The answer: a bid with this price already exists, send a better one. Only one of the two was recorded.' },
      ],
      narrow: { image: 'evidence/auction-same-price-narrow.webp', width: 1010, height: 406, marks: [{ x: 26.5, y: 13.8 }, { x: 40.7, y: 73.4 }, { x: 88.6, y: 54.9 }] },
    },
    {
      image: 'evidence/auction-no-live.webp', width: 1700, height: 770,
      alt: 'Auction screen in Portuguese. An orange dot says that live updates are unavailable. Below, a green notice confirms a bid received at 23:45:13.',
      caption: 'The same auction with live updates down. I caused the outage on purpose.',
      notes: [
        { x: 68.2, y: 28.6, text: 'The screen says that live updates are unavailable for now.' },
        { x: 52.6, y: 69.2, text: 'The bid still gets in at 23:45:13 and extends the deadline. It is number 9 because the three opening proposals count too.' },
      ],
      narrow: { image: 'evidence/auction-no-live-narrow.webp', width: 972, height: 658, marks: [{ x: 92.7, y: 12.5 }, { x: 92.7, y: 50.2 }] },
    },
  ],
  testRun: {
    date: '28 December 2026',
    kind: 'Every test of the system, with a real PostgreSQL, a real Redis and a real Chrome.',
    totals: '1,092 of 1,094 passed',
    failed: 'Two tests failed. Both belong to the tie-break stage, which is still being built: a new permission breaks the naming rule, and a screen changed its wording before its test did.',
    stops: [
      { value: '8', label: 'make bids and closings compete for the same item, and all passed' },
      { value: '65', label: 'of 66 passed in a real browser, against the real API' },
      { value: '1,000', label: 'bids from 50 suppliers in a separate stress test, all recorded, in an unbroken order for each item' },
    ],
  },
  facts: [
    { value: '51', label: 'architecture decisions recorded with their reasons' },
    { value: '14', label: 'tables that only accept new rows' },
    { value: '8', label: 'attempts to deliver an event before it is set aside' },
  ],
  limits: [
    'It has not run a real purchase, is not connected to government systems and still needs a legal review before real use.',
    'Managed key storage, virus scanning and a second sign-in factor for suppliers are on the project’s own list of conditions for production.',
    'Each agency’s data is separated by the application. PostgreSQL row-level security is still to come.',
    'The stress test ran on a development machine, and when that machine was overloaded some bids were refused. A load test on production-like servers is still missing.',
  ],
  shows: 'Concurrency, cryptography and law in one design, with the weak points written down next to the strong ones.',
  exhibit: {
    id: 'auction-referee',
    title: 'The last second',
    intro: 'Three suppliers press the button around the deadline. Compare a server that checks and then writes with a database that locks first.',
    alternative: 'The simulation runs the same bids in two ways. On one side, a server reads the best price, checks its own clock and writes a moment later, so two bids can both believe they are winning. On the other, each bid locks the item before looking at the clock and the price, and the result has one order and one winner.',
  },
};
