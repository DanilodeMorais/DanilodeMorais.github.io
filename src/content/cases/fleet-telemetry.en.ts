import type { CaseStudy } from '../../contracts.ts';

export const fleetTelemetryEn: CaseStudy & { readonly key: 'fleet-telemetry' } = {
  slug: 'fleet-telemetry',
  key: 'fleet-telemetry',
  title: 'Fleet tracking and telemetry',
  summary: 'It listens to the GPS trackers inside vehicles and turns their raw bytes into a live map and alerts for the people who run a fleet.',
  role: 'Design, architecture and development',
  period: 'Since August 2025',
  status: 'In use and still in development. Last change in December 2026',
  stack: ['Node.js', 'Express', 'TCP', 'Socket.IO', 'PostgreSQL', 'React', 'Leaflet', 'Flutter', 'AWS'],
  concepts: ['Binary protocol over TCP', 'Out-of-order events', 'Row-level locking', 'Database constraints', 'Multi-tenancy', 'Role-based access'],
  mainStack: ['Node.js', 'TCP', 'Socket.IO', 'PostgreSQL', 'React', 'Flutter'],
  problem: [
    'A tracker is a small box with a SIM card. It speaks a binary protocol, loses signal in tunnels and on back roads, then sends everything it saved in one go. Messages arrive glued together, cut in half, repeated or late.',
    'Whoever looks at the map should notice none of that. They need to know where the vehicle is now, what deserves attention, and whether the command they sent took effect.',
  ],
  contribution: [
    'I designed the platform and built the path from the tracker’s socket to the screen: protocol, storage, alerts, live channel, web app and Flutter app.',
    'I modelled access for eight roles, from the platform administrator to the driver, with one rule shared by the API and the live channel.',
  ],
  architecture: {
    intro: 'It is a single Node.js process on purpose. The trackers connect to fixed TCP ports, and commands go back to each vehicle through the connection the vehicle itself opened. A position is stored first and then goes to the live channel. Alerts and geofences run afterwards and separately.',
    diagram: {
      caption: 'From the vehicle to the screen. Everything between the trackers and PostgreSQL lives in one process.',
      nodes: [
        { id: 'tracker', label: 'GPS trackers', note: 'over the mobile network', kind: 'external', column: 0, row: 0 },
        { id: 'listener', label: 'TCP listener', note: 'one message at a time', kind: 'service', column: 1, row: 0 },
        { id: 'decoder', label: 'Protocol decoder', note: 'pure functions', kind: 'service', column: 2, row: 0 },
        { id: 'database', label: 'PostgreSQL', note: 'positions in order', kind: 'store', column: 3, row: 0 },
        { id: 'alerts', label: 'Alerts and geofences', kind: 'service', column: 3, row: 1 },
        { id: 'rooms', label: 'Live channel', note: 'one room per vehicle', kind: 'service', column: 2, row: 1 },
        { id: 'screens', label: 'Web and Flutter apps', kind: 'client', column: 1, row: 1 },
      ],
      edges: [
        { from: 'tracker', to: 'listener', label: 'bytes' },
        { from: 'listener', to: 'decoder' },
        { from: 'decoder', to: 'database', label: 'position' },
        { from: 'database', to: 'alerts' },
        { from: 'decoder', to: 'rooms', label: 'once stored' },
        { from: 'alerts', to: 'rooms', label: 'incidents' },
        { from: 'rooms', to: 'screens', label: 'live' },
        { from: 'screens', to: 'listener', label: 'commands' },
      ],
    },
  },
  decisions: [
    {
      title: 'A decoder that has never seen a network',
      problem: 'TCP delivers a stream of bytes and says nothing about where a message ends. An early version read two bytes too many and lost the message that came next.',
      decision: 'The protocol lives in pure functions, with no socket and no database. They cut the stream into messages, keep an incomplete one for later and find their place again after noise. The case that failed is now one of the tests.',
      tradeoff: 'I maintain the protocol instead of using a ready-made gateway. That gives full control and two-way commands, and every new tracker model is work.',
    },
    {
      title: 'Late and repeated positions have a place',
      problem: 'After an hour without signal, a tracker sends old positions mixed with new ones. Added up as they arrive, they invent a trip that never happened.',
      decision: 'Every position is classified before it counts: valid, duplicate, drift, impossible jump and so on. A late one goes between its neighbours in the vehicle’s history. The vehicle’s row stays locked meanwhile, and position and distance are saved together.',
      tradeoff: 'Every position costs extra reads and a short lock on its vehicle. Distance is measured in straight lines between positions, which cuts the corners of a winding road.',
    },
    {
      title: 'One incident instead of a flood of alerts',
      problem: 'With one line per detection, a tracker without GPS filled the list and hid everything else.',
      decision: 'Each vehicle can have only one open incident of each type, a rule the database enforces. Repetitions raise a counter, severity can only go up, and the incident closes by itself when the condition ends.',
      tradeoff: 'Single occurrences sit behind the counter. Whoever needs them looks in the raw event log, which is kept.',
    },
    {
      title: '“Sent” does not mean “applied”',
      problem: 'A command crosses a mobile network to reach a moving vehicle, and a wrong setting can cut the tracker off for good.',
      decision: 'Every command has a visible state: pending, sent, acknowledged, timed out or failed. The tracker’s answer is matched to the command that caused it. Everyday commands come from a list of seven, with validated limits.',
      alternative: 'Queueing commands for later. If the vehicle is offline, the command is recorded as not sent and the person knows at once.',
      tradeoff: 'If the vehicle is offline, someone has to send the command again. Open connections live in memory, so this part runs as a single instance.',
    },
  ],
  reliability: [
    'On the live channel, a person joins only the rooms of vehicles they are allowed to see, by the same rule the API uses.',
    'Commands that could cut a tracker off need the platform administrator and an explicit confirmation.',
    'A database trigger blocks changes to the audit log, and denied attempts are recorded too.',
    'API keys are stored only as hashes. Outgoing webhooks are signed.',
  ],
  failure: [
    'If an alert rule or a geofence breaks, the position is already stored and on the map.',
    'If only the distance fails, a savepoint undoes that step alone, and a job works it out later.',
    'When a tracker reconnects, the late closing of its old connection cannot remove the new one.',
  ],
  evidence: [
    {
      image: 'evidence/fleet-map.webp', width: 1800, height: 1126,
      alt: 'Fleet screen in Portuguese. On the left, a list of vehicles. On the right, a plain map with moving vehicles and their trails, stopped ones, one offline and three fenced areas.',
      caption: 'Ten simulated trackers send binary messages to the real server over TCP. Invented fleet, with the street map turned off.',
      notes: [
        { x: 38.6, y: 43.9, text: 'Moving, at 48 km/h, with the trail it left behind.' },
        { x: 74.3, y: 34.8, text: 'Stopped, but still reporting.' },
        { x: 50.7, y: 69.6, text: 'Offline: the marker stays at the last known position.' },
        { x: 34.9, y: 92.3, text: 'Nine of ten are on the map. The tenth is talking but has no GPS signal, so it stays in the list and gets no invented position.' },
      ],
      narrow: { image: 'evidence/fleet-map-narrow.webp', width: 900, height: 750, marks: [{ x: 51.7, y: 49.4 }, { x: 43.7, y: 21.6 }, { x: 65.9, y: 28.3 }, { x: 15.3, y: 82.7 }] },
    },
    {
      image: 'evidence/fleet-commands.webp', width: 676, height: 692,
      alt: 'List in Portuguese with the last six commands sent to a vehicle: three answered, one with no answer, one refused and one not sent.',
      caption: 'The last six commands to one vehicle. The tracker is simulated, and the list is the system’s.',
      notes: [
        { x: 65.5, y: 14.8, text: '“Respondido”: the tracker answered.' },
        { x: 63.2, y: 30.2, text: '“Sem resposta”: it was sent and no answer came in time.' },
        { x: 67.4, y: 60.8, text: 'The tracker did not accept this setting.' },
        { x: 96.5, y: 85.2, text: '“Não enviado”: the vehicle was offline, so nothing left.' },
      ],
    },
  ],
  testRun: {
    date: '28 December 2026',
    kind: 'All the automated tests, with a real PostgreSQL.',
    totals: '337 of 346 passed',
    failed: 'The run is not green. One file stopped halfway and left eight tests without a result. Another test has a mistake of its own. Both causes are known and still to be fixed.',
    stops: [
      { value: '251', label: 'check rules with no database or network, and all passed' },
      { value: '95', label: 'need a real PostgreSQL, and 86 of them passed' },
      { value: '16', label: 'are only for the tracker protocol, and all passed' },
    ],
  },
  facts: [
    { value: '237', label: 'endpoints declared in the API code' },
    { value: '8', label: 'access roles, from platform administrator to driver' },
    { value: '7', label: 'everyday commands, each with validated limits' },
  ],
  limits: [
    'Ingestion, the API and scheduled jobs share one process. The next step is already written down: three processes that talk through Redis, with ingestion first.',
    'The position history needs partitions by month and a rule for how long to keep it.',
    'The live channel and the geofences do not have automated tests yet.',
    'It still needs metrics, alarms and error tracking.',
  ],
  shows: 'Working close to the device, with bytes, clocks and bad networks, and turning all that into something a person can act on.',
  exhibit: {
    id: 'tracker-frames',
    title: 'Read the stream',
    intro: 'A simplified and stricter model of the decoder. Bytes arrive the way networks deliver them: in pieces, glued together, with noise. Choose how many bytes come at a time and compare the reader with the early version that took two too many.',
    alternative: 'The simulation shows a stream of bytes from a tracker. The reader looks for the start of each message, reads its length, and waits when the end has not arrived yet. After noise it skips ahead to the next valid start, so one damaged message does not take the others with it.',
  },
};
