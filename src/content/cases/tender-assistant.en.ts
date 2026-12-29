import type { CaseStudy } from '../../contracts.ts';

export const tenderAssistantEn: CaseStudy & { readonly key: 'tender-assistant' } = {
  slug: 'tender-assistant',
  key: 'tender-assistant',
  title: 'Bidding assistant for public tenders',
  summary: 'It helps a company sell to the government: it reads tender documents with AI, keeps certificates in one place and bids only on items a person has approved.',
  role: 'Design, architecture and development',
  period: 'Since June 2026',
  status: 'In use and still in development. Last change in November 2026',
  stack: ['Node.js', 'Express', 'PostgreSQL', 'Playwright', 'OpenAI API', 'Flutter'],
  concepts: ['Human in the loop', 'Job queue in PostgreSQL', 'Retries with backoff', 'Database constraints', 'Multi-tenancy', 'Grounded prompts'],
  mainStack: ['Node.js', 'PostgreSQL', 'Playwright', 'OpenAI API', 'Flutter'],
  problem: [
    'To sell to a Brazilian public body, a company reads long tender documents, keeps certificates valid and then sits in front of an auction screen for hours. One expired certificate or one wrong digit can cost the contract.',
    'Automation helps with the hours and adds a new risk. A bid is binding, so a robot that is wrong is worse than a person who is tired.',
  ],
  contribution: [
    'I designed the system around one principle: the assistant acts alone only on items a person has approved.',
    'I built the import of tenders, the AI that reads the documents, the engine that decides on bids, the robot that operates the portal, and the web and Flutter apps.',
  ],
  architecture: {
    intro: 'The part that decides and the part that clicks are separate. The engine receives a picture of the auction and answers with one decision and its reason. It knows nothing about browsers. The robot only carries out a decision, and checks its own typing before confirming. The web and mobile apps use the same core.',
    diagram: {
      caption: 'The engine decides, the robot carries out, and a person can take over at any point.',
      nodes: [
        { id: 'web', label: 'Web app', kind: 'client', column: 0, row: 0 },
        { id: 'mobile', label: 'Flutter app', kind: 'client', column: 0, row: 1 },
        { id: 'core', label: 'Express core', note: 'same rules for both', kind: 'service', column: 1, row: 0 },
        { id: 'database', label: 'PostgreSQL', note: 'limits and attempts', kind: 'store', column: 1, row: 1 },
        { id: 'jobs', label: 'Job queue', note: 'a PostgreSQL table', kind: 'queue', column: 2, row: 0 },
        { id: 'model', label: 'Language model', note: 'reads the document', kind: 'external', column: 3, row: 0 },
        { id: 'engine', label: 'Bid engine', note: '13 steps in order', kind: 'service', column: 2, row: 1 },
        { id: 'robot', label: 'Portal robot', note: 'reads back, then sends', kind: 'service', column: 3, row: 1 },
        { id: 'portal', label: 'Procurement portal', kind: 'external', column: 3, row: 2 },
      ],
      edges: [
        { from: 'web', to: 'core' },
        { from: 'mobile', to: 'core' },
        { from: 'core', to: 'database' },
        { from: 'core', to: 'jobs', label: 'import' },
        { from: 'jobs', to: 'model', label: 'text' },
        { from: 'database', to: 'engine', label: 'limits' },
        { from: 'engine', to: 'robot', label: 'decision' },
        { from: 'robot', to: 'portal', label: 'bid' },
      ],
    },
  },
  decisions: [
    {
      title: 'Thirteen steps before a bid',
      problem: 'A wrong bid binds the company to a price. A missed bid is only a missed chance.',
      decision: 'A separate engine goes through 13 steps in a fixed order, among them the state of the session, the status of the auction, the limit and the time left. It returns one decision, with the reason. A person confirms the limit, and by default an item without a reference price stays manual.',
      tradeoff: 'Some good bids are not sent. I would rather explain a missed chance than a price nobody agreed to.',
    },
    {
      title: 'The robot knows when to call someone',
      problem: 'The portal belongs to someone else. It changes its layout, opens dialogs and asks whether you are human.',
      decision: 'After typing, the robot reads the field back and compares the value again in the confirmation dialog. It never tries to solve a CAPTCHA or a second sign-in factor. It stops, takes a screenshot and asks for a person.',
      tradeoff: 'It cannot be left completely alone, so somebody has to be reachable during an auction.',
    },
    {
      title: 'The database is also the queue',
      problem: 'Importing a tender takes many steps, and the work has to survive a restart.',
      decision: 'Jobs live in a PostgreSQL table. A worker claims a row that nobody else holds. If it fails, it waits 30 seconds, then two minutes, and after a fixed number of attempts the job is set aside as failed. Work abandoned by a dead worker is recovered after 15 minutes.',
      alternative: 'A queue in Redis. It would be one more server to run.',
      tradeoff: 'The worker asks for work every two seconds, which costs the database some load. With more than one worker, a job slower than 15 minutes could run twice.',
    },
    {
      title: 'AI that reads, with a budget and a source',
      problem: 'A tender document can be very long, the model charges by size, and a confident invention about a deadline is expensive.',
      decision: 'The model receives the text of the document, up to a fixed size, and the PDF only when there is no text to extract. It is told to answer from the document alone, to cite the clause and to say when the answer is not there. Drafts of appeals leave marked blanks for a person to fill.',
      tradeoff: 'Very long documents are cut. The instruction to cite is not checked automatically, so a person still opens the clause.',
    },
  ],
  reliability: [
    'Portal credentials and saved browser sessions are encrypted with AES-256-GCM.',
    'Roles decide what each person may do, and every attempt to bid is stored with the answer the portal gave.',
    'A payment notice is confirmed with the provider before it counts.',
  ],
  failure: [
    'If the typed value and the page disagree, the bid is not sent.',
    'If a CAPTCHA appears, sending is blocked until a person takes over. In the practice auction, no bid went out in the 30 seconds that followed.',
    'An analysis that fails is not charged to the customer.',
  ],
  evidence: [
    {
      image: 'evidence/tender-decisions.webp', width: 1800, height: 712,
      alt: 'Table in Portuguese with four auction items and the robot’s decision for each: two blocked by the limit, one in first place and only watched, one waiting for confirmation.',
      caption: 'A practice auction on my own machine, with an automatic rival and invented data. It is not the real portal.',
      notes: [
        { x: 96.6, y: 26.2, text: '“Bloqueado: limite”. The next bid would be R$ 407.94, below the limit of R$ 408.00, so the robot stops.' },
        { x: 93.8, y: 46.2, text: '“Monitorando”. The company is in first place, and the robot does not bid against itself.' },
        { x: 98.4, y: 61.4, text: '“Aguardando confirmação”. This item has no reference price, so it waits for a person.' },
      ],
      narrow: { image: 'evidence/tender-decisions-narrow.webp', width: 742, height: 796, marks: [{ x: 87.7, y: 15.8 }, { x: 80.6, y: 40.6 }, { x: 95.5, y: 56.3 }] },
    },
    {
      image: 'evidence/tender-stopped.webp', width: 1800, height: 482,
      alt: 'Auction page in Portuguese marked as stopped, with a red notice asking a person to take over and the buttons to take over or try again.',
      caption: 'The same practice auction, after its page showed a CAPTCHA. The buyer and the company are invented.',
      notes: [
        { x: 96, y: 49.8, text: 'The robot stopped and calls for a person.' },
        { x: 92.7, y: 72.5, text: 'The reason: the portal asked for a CAPTCHA or a second sign-in factor.' },
        { x: 68.3, y: 88, text: '“Assumir” means take over. The robot went back to bidding only after a person pressed it.' },
      ],
      narrow: { image: 'evidence/tender-stopped-narrow.webp', width: 756, height: 344, marks: [{ x: 92.4, y: 17.6 }, { x: 78.9, y: 57.5 }, { x: 6.5, y: 85.8 }] },
    },
  ],
  testRun: {
    date: '28 December 2026',
    kind: 'Exercises written for this page and run on a copy of the system. They are not part of the project, which has almost no automated tests yet.',
    totals: 'No bid beyond the limit',
    failed: 'The practice auction ran once. It shows the mechanism and does not measure how reliable it is. Only the made-up auctions gave the engine complete data.',
    stops: [
      { value: '200,000', label: 'made-up auctions decided by the engine: 6,821 bids allowed, none beyond the limit' },
      { value: '400', label: 'jobs shared by four workers, each job done exactly once' },
      { value: '18', label: 'bids sent by the real robot in the practice auction, all within the limit' },
    ],
  },
  facts: [
    { value: '13', label: 'steps, in order, before a bid may leave' },
    { value: '15', label: 'minutes until abandoned work is freed' },
    { value: '19', label: 'screens in the Flutter app' },
  ],
  limits: [
    'The tests of the engine and of the queue come first. The engine takes plain data and returns one decision, which makes it easy to test.',
    'In automatic mode the engine does not receive all of its data live yet, so that mode needs a person nearby.',
    'Recurring background jobs still need work, so the monitoring is not continuous yet.',
  ],
  shows: 'Putting AI and automation where a mistake costs money, and deciding first what they are not allowed to do.',
  exhibit: {
    id: 'bid-gate',
    title: 'Will it bid?',
    intro: 'A simplified and stricter model of the engine. Change what the assistant knows about the auction and see which check stops it.',
    alternative: 'The simulation passes one bid through a line of checks: is there a CAPTCHA on the screen, is the room open, did a person approve this item, is the price plausible, is it within the limit, is it the right moment, does the field show what was typed. The first one without a clear yes stops the bid and gives the reason.',
  },
};
