import type { CaseStudy } from '../../contracts.ts';

export const schoolTransportEn: CaseStudy & { readonly key: 'school-transport' } = {
  slug: 'school-transport',
  key: 'school-transport',
  title: 'School transport platform',
  summary: 'It tells a city which students are entitled to the bus, where each one gets on and how many vehicles the routes need.',
  role: 'Design, architecture and development',
  period: 'November 2025 to December 2026',
  status: 'In active development',
  stack: ['Node.js', 'Express', 'PostgreSQL', 'PostGIS', 'Socket.IO', 'Flutter', 'Google Maps APIs'],
  mainStack: ['Node.js', 'Express', 'PostgreSQL', 'PostGIS', 'Flutter'],
  problem: [
    'A city education department has to answer the same questions every year. Who lives too far to walk? Which stop serves each child? How many vehicles, on which shift? In what condition are the road and the bus?',
    'The answers change while the school year is running, and a wrong one leaves a child at home. The people who give them are office staff, transport companies, drivers and road inspectors, and each sees only a part.',
  ],
  contribution: [
    'I designed the data model, the API, the office pages and the two mobile apps: one for road inspections, which works offline, and one for drivers’ shifts and vehicle checks.',
    'I built the rules that decide who is entitled to transport, the choice of the nearest stop by walking distance, and the planning of fleet and routes with heuristics that show a preview before students change route.',
    'In May 2026 the platform also held a first version of school management, with classes, enrolment and attendance. It was later separated.',
  ],
  architecture: {
    intro: 'One Node.js application serves the API and the pages. Before a request reaches any business code it passes through sign-in, role, city and school year. The search for the stops nearest to a home runs inside PostgreSQL, with PostGIS.',
    diagram: {
      caption: 'Everything passes through one API. The walking area of each school is computed once with the maps service and stored.',
      nodes: [
        { id: 'office', label: 'Office pages', kind: 'client', column: 0, row: 0 },
        { id: 'field', label: 'Field apps', note: 'inspections work offline', kind: 'client', column: 0, row: 1 },
        { id: 'family', label: 'Family portal', kind: 'client', column: 0, row: 2 },
        { id: 'api', label: 'Express API', note: 'role, city, school year', kind: 'service', column: 1, row: 1 },
        { id: 'maps', label: 'Google Maps APIs', kind: 'external', column: 2, row: 0 },
        { id: 'database', label: 'PostgreSQL + PostGIS', note: 'rules and geography', kind: 'store', column: 2, row: 1 },
        { id: 'enrolment', label: 'Enrolment system', note: 'owned by the network', kind: 'external', column: 2, row: 2 },
      ],
      edges: [
        { from: 'office', to: 'api' },
        { from: 'field', to: 'api', label: 'sync' },
        { from: 'family', to: 'api' },
        { from: 'api', to: 'maps', label: 'walks' },
        { from: 'api', to: 'database' },
        { from: 'enrolment', to: 'api', label: 'import' },
      ],
    },
  },
  decisions: [
    {
      title: 'Measure the walk, not the radius',
      problem: 'The right to transport depends on walking distance. A 2 km circle on the map ignores rivers, highways and how the streets are laid out, and the maps service does not return a walking area.',
      decision: 'The system asks for walking routes to 192 points in three rings around the school, cuts each path at the exact distance, and keeps the farthest place reached in each 5-degree sector. The outline is stored, so checking a home only means asking whether it falls inside. If the routes cannot be obtained, the calculation fails with an error instead of drawing a circle.',
      tradeoff: 'Up to about 282 calls to the maps service per school, made once and stored. The outline keeps one point per direction, so a home that needs a detour can fall inside it and be refused by mistake. A school with no outline yet uses the straight line. Two kilometres or more that way is certainly enough, because no walk is shorter. Below that a refusal can be wrong, so the department checks it.',
    },
    {
      title: 'Two school years open at the same time',
      problem: 'Next year’s routes are planned while this year’s buses are still running, on a database first designed for a single year.',
      decision: 'Each year has its own status, and the database allows only one current year per city. Triggers fill in the year for older screens, which did not have to be rewritten. Turning the year is one locked transaction, and the administrator has to type the year to confirm.',
      tradeoff: 'Some state is held twice and the triggers are harder to read than plain code. In return, there was no need to change every screen in one release.',
    },
    {
      title: 'A rehearsal that is the real import',
      problem: 'A bad enrolment file can move students to the wrong school and take away their transport without anyone noticing.',
      decision: 'The rehearsal runs the same transaction as the real import and then undoes it. The summary lists who would lose transport, which schools were not found and which students were left alone.',
      tradeoff: 'A rehearsal costs as much as the import and keeps a transaction open while it runs.',
    },
    {
      title: 'Inspections without signal',
      problem: 'Rural roads have no coverage, and a phone that tries again must not create a second inspection.',
      decision: 'The phone’s own database is the source of truth until the data arrives. Each inspection is born with an identifier made on the phone, and the server returns the existing record when it sees that identifier again.',
      tradeoff: 'Two identical requests in the same instant give one success and one error. There is never a second inspection, but the app has to try again.',
    },
  ],
  reliability: [
    'After a change of password, role or account status, the API stops accepting sessions opened before it.',
    'Turning the year and approving requests lock the rows they change.',
    'Writes to the API leave an audit entry, with sensitive fields removed.',
    'Public statistics hide counts from 1 to 4, so that nobody can be identified by a small number.',
  ],
  facts: [
    { value: '192', label: 'points around each school whose distance is measured on foot' },
    { value: '2', label: 'mobile apps, one of which works offline' },
    { value: '396', label: 'endpoints declared in the API code' },
    { value: '88', label: 'unit tests written for the business rules' },
  ],
  limits: [
    'The tests cover the rules. The API and the full path through the screens do not have automated tests yet.',
    'Fleet and route planning are heuristics. The plan can be explained, with no promise that it is the best one.',
    'It does not follow buses live. That belongs to the fleet platform, in the next case.',
  ],
  shows: 'Turning a public rule into geometry a computer can check, and moving an old schema forward in small steps instead of one big rewrite.',
  exhibit: {
    id: 'walking-area',
    title: 'The circle and the walk',
    intro: 'A made-up town with a river and a highway. Move the home, close the bridge and compare what the circle says with what the streets say.',
    alternative: 'The simulation compares two ways of deciding who gets the bus. A circle around the school counts the homes across the river as near. The area actually reached on foot leaves them out, because the walk has to go round by the bridge.',
  },
};
