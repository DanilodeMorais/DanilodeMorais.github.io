import type { CaseStudy } from '../../contracts.ts';

export const fleetTelemetryEn: CaseStudy & { readonly key: 'fleet-telemetry' } = {
  slug: 'fleet-telemetry',
  key: 'fleet-telemetry',
  title: 'Fleet tracking and telemetry',
  summary: 'It listens to the GPS trackers inside vehicles and turns their raw bytes into a live map and alerts for the people who run a fleet.',
  role: 'Design, architecture and development',
  period: 'August 2025 to December 2026',
  status: 'In active development',
  stack: ['Node.js', 'Express', 'TCP', 'Socket.IO', 'PostgreSQL', 'React', 'Leaflet', 'Flutter', 'AWS'],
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
    intro: 'It is a single Node.js process on purpose. The trackers connect to fixed TCP ports, and commands go back to each vehicle through the connection the vehicle itself opened. A position is stored first and then goes to the live channel. Alerts and fences run afterwards, apart, so a failure there cannot lose it.',
    diagram: {
      caption: 'From the vehicle to the screen. Everything between the trackers and PostgreSQL lives in one process.',
      nodes: [
        { id: 'tracker', label: 'GPS trackers', note: 'over the mobile network', kind: 'external', column: 0, row: 0 },
        { id: 'listener', label: 'TCP listener', note: 'one message at a time', kind: 'service', column: 1, row: 0 },
        { id: 'decoder', label: 'Protocol decoder', note: 'pure functions', kind: 'service', column: 2, row: 0 },
        { id: 'database', label: 'PostgreSQL', note: 'positions in order', kind: 'store', column: 3, row: 0 },
        { id: 'alerts', label: 'Alerts and fences', kind: 'service', column: 3, row: 1 },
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
      decision: 'Every position is classified before it counts: valid, duplicate, drift, impossible jump and so on. A late one goes between its neighbours in the vehicle’s history. The vehicle’s row stays locked meanwhile, and position and distance are saved together. If only the distance fails, the position stays and the distance is worked out later.',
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
      tradeoff: 'There is no queue for a vehicle that is offline: the command is recorded as failed and someone sends it again. Open connections live in memory, so this part runs as a single instance.',
    },
  ],
  reliability: [
    'On the live channel, a person joins only the rooms of vehicles they are allowed to see, by the same rule the API uses.',
    'A database trigger blocks changes to the audit log, and denied attempts are recorded too.',
    'API keys are stored only as hashes. Outgoing webhooks are signed.',
    'Large indexes are built without stopping writes, and an invalid one is detected and rebuilt.',
  ],
  facts: [
    { value: '346', label: 'automated tests written, 97 of them against a real PostgreSQL' },
    { value: '16', label: 'of those tests only for the tracker protocol' },
    { value: '237', label: 'endpoints declared in the API code' },
    { value: '8', label: 'roles, from platform administrator to driver' },
  ],
  limits: [
    'Reception, API and scheduled jobs share one process. Reception is the first part I would separate as volume grows.',
    'The live channel and the map fences do not have automated tests yet.',
  ],
  shows: 'Working close to the device, with bytes, clocks and bad networks, and turning all that into something a person can act on.',
  exhibit: {
    id: 'tracker-frames',
    title: 'Read the stream',
    intro: 'A simplified and stricter model of the decoder. Bytes arrive the way networks deliver them: in pieces, glued together, with noise. Choose how many bytes come at a time and compare the reader with the early version that took two too many.',
    alternative: 'The simulation shows a stream of bytes from a tracker. The reader looks for the start of each message, reads its length, and waits when the end has not arrived yet. After noise it skips ahead to the next valid start, so one damaged message does not take the others with it.',
  },
};
