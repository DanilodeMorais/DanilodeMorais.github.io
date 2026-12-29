/**
 * Contracts between the independent parts of the site.
 * sim/ decides what happens, world/ draws it, client/ wires both to the page, templates/ render content/.
 * No part imports another part's internals: everything shared is declared here.
 */

export type Lang = 'en' | 'pt';
export type Localized<T = string> = Record<Lang, T>;
/** The resumes for a specific role, by their names in resume-config.json. */
export type ResumeVersion = 'backend' | 'full-stack' | 'cloud' | 'ai-automation';

/* ---------- routing (sim/routing.ts) ---------- */

/** Index of a street in STREETS. */
export type StreetId = number;
/** Index of a junction in JUNCTIONS. */
export type JunctionId = number;

export interface Route {
  /** Every junction the bus drives through, in order. */
  readonly path: readonly JunctionId[];
  /** Depot, stops in visiting order, school. */
  readonly order: readonly JunctionId[];
  readonly km: number;
  readonly minutes: number;
  /** How many stop orders were compared to find this one. */
  readonly compared: number;
}

/* ---------- the event pipeline (sim/pipeline.ts) ---------- */

export type Room = 'street' | 'gate' | 'queue' | 'worker' | 'ledger';

/** Stretches of line a capsule can travel. */
export type Segment =
  | 'street>gate'
  | 'gate>out' // duplicate recognised, answered and dropped
  | 'gate>queue'
  | 'queue>worker'
  | 'worker>queue' // attempt failed, waits for its back-off
  | 'worker>ledger'
  | 'ledger>street'; // the decision goes back up

export interface CapsuleView {
  readonly id: number;
  /** Where it is resting, or null while it travels. */
  readonly room: Room | null;
  readonly segment: Segment | null;
  /** Progress along the segment, 0 to 1. */
  readonly progress: number;
  /** Position in the queue when waiting there (0 = next). */
  readonly slot: number;
  readonly kind: 'position' | 'duplicate' | 'late' | 'decision';
  readonly attempt: number;
}

export interface PipelineCounters {
  /** Messages that left a bus, retries by the device included. */
  readonly sent: number;
  readonly accepted: number;
  readonly duplicates: number;
  readonly late: number;
  readonly retries: number;
  readonly stored: number;
  /** Accepted but not stored yet. Invariant: accepted === stored + pending. */
  readonly pending: number;
}

export interface PipelineLogEntry {
  readonly at: number;
  readonly code: 'accepted' | 'duplicate' | 'late' | 'claimed' | 'failed' | 'backoff' | 'stored' | 'worker-down' | 'worker-up' | 'ledger-down' | 'ledger-up';
  readonly event?: number;
  readonly attempt?: number;
  /** Seconds, for 'backoff'. */
  readonly wait?: number;
}

/** How the reports that waited during an outage are being worked off, from the moment both machines run again. */
export interface Recovery {
  readonly waited: number;
  readonly stored: number;
  /** Since the restart; it stops when the last one is stored. */
  readonly seconds: number;
  readonly done: boolean;
}

export interface Pipeline {
  /** Null while a machine is stopped, and until the first outage is over. */
  recovery?(): Recovery | null;
  /** Advances simulated time. Deterministic for a given seed and sequence of calls. */
  step(dt: number): void;
  capsules(): readonly CapsuleView[];
  counters(): PipelineCounters;
  log(): readonly PipelineLogEntry[];
  /** A bus reports its position. */
  send(): void;
  /** The device did not hear the answer and sends the last message again. */
  resendLast(): void;
  /** A message that spent time without signal arrives out of order. */
  sendLate(): void;
  burst(count: number): void;
  setWorker(running: boolean): void;
  setLedger(running: boolean): void;
  readonly workerRunning: boolean;
  readonly ledgerRunning: boolean;
  reset(): void;
}

/* ---------- the drawn world (world/index.ts) ---------- */

export interface WorldOptions {
  /** 'section': the town and the rooms below it. 'town': only the town. */
  readonly mode: 'section' | 'town';
  readonly reducedMotion: boolean;
  /** Called when the WebGL context is lost for good, so the page can show its still image. */
  readonly onLost?: () => void;
}

export interface World {
  /**
   * 0 street, 1 gate, 2 queue, 3 worker, 4 ledger, 5 the whole section at once. Fractions in between.
   * `drop` moves the last picture down by that share of the canvas, so that it arrives together with the window it is seen through.
   */
  setDepth(depth: number, drop?: number): void;
  setRoute(route: Route, closed: ReadonlySet<StreetId>): void;
  setCapsules(capsules: readonly CapsuleView[]): void;
  setMachines(state: { workerRunning: boolean; ledgerRunning: boolean; stored: number }): void;
  /** Street under a point given in CSS pixels relative to the canvas, or null. */
  streetAt(x: number, y: number): StreetId | null;
  highlight(street: StreetId | null): void;
  /**
   * Position of a place in CSS pixels relative to the canvas; null when out of view.
   * 'room' is where a capsule rests in it, 'sign' the top left corner of the room, where its name goes.
   */
  locate(place: { room: Room } | { junction: JunctionId } | { sign: Exclude<Room, 'street'> }): { x: number; y: number } | null;
  /** Runs every frame before drawing, only while visible. */
  onFrame(callback: (dt: number) => void): void;
  /** Stops the clock of the drawing or starts it again. Stopped, it behaves as with reduced motion: it only draws what changed. */
  setStill?(still: boolean): void;
  /** Draws one frame now (used for stills and reduced motion). */
  render(): void;
  dispose(): void;
}

export type CreateWorld = (canvas: HTMLCanvasElement, options: WorldOptions) => World | null;

/* ---------- exhibits: one small, honest simulation per case study ---------- */

export type ExhibitId = 'walking-area' | 'tracker-frames' | 'auction-referee' | 'bid-gate' | 'two-phones';

export interface ExhibitContext {
  readonly lang: Lang;
  readonly reducedMotion: boolean;
}

/** Fills `host` and returns the clean-up. `host` already holds a static text alternative to replace. */
export type MountExhibit = (host: HTMLElement, context: ExhibitContext) => () => void;

/* ---------- content ---------- */

export interface DiagramNode {
  readonly id: string;
  readonly label: string;
  readonly note?: string;
  readonly kind: 'client' | 'service' | 'queue' | 'store' | 'external';
  /** Grid position, from 0. */
  readonly column: number;
  readonly row: number;
}

export interface Diagram {
  readonly caption: string;
  readonly nodes: readonly DiagramNode[];
  readonly edges: readonly { readonly from: string; readonly to: string; readonly label?: string }[];
}

export interface Decision {
  readonly title: string;
  readonly problem: string;
  readonly decision: string;
  /** What was considered and left out. Only where a comment, a document or the code itself records it. */
  readonly alternative?: string;
  readonly tradeoff: string;
}

/** A picture in src/assets/img, with its size in pixels. */
export interface Picture {
  readonly image: string;
  readonly width: number;
  readonly height: number;
}

/** A point of a picture, in percent of its width and height. */
export interface Mark {
  readonly x: number;
  readonly y: number;
}

/** What one thing in the picture means. Its letter comes from its place in the list: a, b, c, d. */
export interface EvidenceNote extends Mark {
  readonly text: string;
}

/** A real screen, run with invented data. The picture itself is always in Portuguese, like the systems. */
export interface EvidenceScreen extends Picture {
  readonly alt: string;
  /** What it is, with which data and what was simulated. */
  readonly caption: string;
  /** At most four. */
  readonly notes: readonly EvidenceNote[];
  /** A closer crop for narrow screens, with one mark per note, in the same order. */
  readonly narrow?: Picture & { readonly marks: readonly Mark[] };
}

/** One recorded run, told as stops along the line. */
export interface TestRun {
  readonly date: string;
  /** What was run and against what, in plain words. */
  readonly kind: string;
  /** The result as a headline, such as "88 of 88 passed". */
  readonly totals: string;
  /** What failed and why, or what a green run does not prove. */
  readonly failed: string;
  readonly stops: readonly { readonly value: string; readonly label: string }[];
}

export interface CaseStudy {
  /** URL segment, already localized. */
  readonly slug: string;
  /** Same for both languages; links the translations. */
  readonly key: 'school-transport' | 'fleet-telemetry' | 'public-auction' | 'tender-assistant' | 'offline-finance';
  readonly title: string;
  /** One sentence that a recruiter understands. */
  readonly summary: string;
  readonly role: string;
  readonly period: string;
  /** Honest state: in development, built and tested but not deployed, … */
  readonly status: string;
  readonly stack: readonly string[];
  /** Engineering terms that are proven in the code of this system. */
  readonly concepts: readonly string[];
  /** The few names shown on the home page. */
  readonly mainStack: readonly string[];
  readonly problem: readonly string[];
  readonly contribution: readonly string[];
  readonly architecture: { readonly intro: string; readonly diagram: Diagram };
  readonly decisions: readonly Decision[];
  /** Who can reach the data, and what protects it. */
  readonly reliability: readonly string[];
  /** What happens when a part of it breaks. */
  readonly failure: readonly string[];
  /** One or two real screens. */
  readonly evidence: readonly EvidenceScreen[];
  readonly testRun: TestRun;
  readonly facts: readonly { readonly value: string; readonly label: string }[];
  /** What is not done or not proven, and what real use would ask for. */
  readonly limits: readonly string[];
  readonly shows: string;
  readonly exhibit: { readonly id: ExhibitId; readonly title: string; readonly intro: string; readonly alternative: string };
}

export interface OtherSystem {
  readonly name: string;
  readonly what: string;
  readonly idea: string;
  readonly stack: string;
  readonly status: string;
}

/**
 * How the route lab names a street, so that it can be found on the map without coordinates.
 * A finished name is `block` or `cross`, then a comma and the places it touches, or one of the bridges alone.
 */
export interface StreetNames {
  /** The streets along the rows of the town, from the school down to the depot. They carry their article where the language needs one. */
  readonly row: readonly string[];
  /** One block of a row. {street}: its name in `row`. {n}: its number from the west, starting at 1. */
  readonly block: string;
  /** Beside a child's house, in the order of `stopNames`. */
  readonly near: readonly string[];
  readonly bySchool: string;
  readonly byDepot: string;
  readonly westBridge: string;
  readonly eastBridge: string;
  /** A street between two rows. {n}: its column from the west, starting at 1. {from} and {to}: names in `row`. */
  readonly cross: string;
}

export interface Fact {
  readonly term: string;
  readonly details: readonly string[];
}

/** Words of the home page and of the shared frame. Exported by content/index.ts as `site`. */
export interface SiteCopy {
  readonly meta: { readonly title: string; readonly description: string };
  readonly nav: {
    readonly label: string;
    readonly work: string;
    readonly engineering: string;
    readonly lab: string;
    readonly about: string;
    readonly contact: string;
    readonly otherLanguage: string;
    readonly skip: string;
  };
  readonly hero: {
    readonly role: string;
    readonly line: string;
    readonly descriptor: string;
    /** Main tools and where he works from, in one line. */
    readonly stack: string;
    readonly toWork: string;
    readonly toContact: string;
    readonly townAlternative: string;
  };
  readonly section: {
    readonly title: string;
    readonly intro: string;
    /** One text per level, in the order street, gate, queue, worker, ledger. */
    readonly levels: Readonly<Record<Room, { readonly name: string; readonly title: string; readonly text: string }>>;
    readonly controls: {
      readonly title: string;
      readonly intro: string;
      readonly send: string;
      readonly duplicate: string;
      readonly late: string;
      readonly burst: string;
      readonly stopWorker: string;
      readonly startWorker: string;
      readonly stopLedger: string;
      readonly startLedger: string;
      readonly reset: string;
      readonly counters: Readonly<Record<keyof PipelineCounters, string>>;
      /** Shown while accepted === stored + pending. */
      readonly nothingLost: string;
      /** While the backlog of an outage is worked off. {stored} of {waited}. */
      readonly recovering?: string;
      /** When it is gone. {seconds}: since the restart. */
      readonly recovered?: string;
      readonly log: Readonly<Record<PipelineLogEntry['code'], string>>;
      readonly logTitle: string;
    };
    readonly honesty: string;
    readonly alternative: string;
    readonly skip: string;
    /** Second shortcut, for whoever wants the simulation at once. */
    readonly toControls: string;
    /** In place of the controls when scripts are off. */
    readonly noScript: string;
  };
  readonly work: {
    readonly title: string;
    readonly intro: string;
    /** Follows the intro and links to the source of this site. */
    readonly sourceNote: string;
    readonly open: string;
    readonly othersTitle: string;
    readonly othersIntro: string;
  };
  readonly habits: { readonly title: string; readonly intro: string; readonly items: readonly { readonly title: string; readonly text: string; readonly where: string }[] };
  readonly lab: {
    readonly title: string;
    readonly route: {
      readonly title: string; readonly intro: string; readonly closeStreet: string; readonly reopen: string; readonly stopsTitle: string; readonly streetsTitle: string;
      readonly arrival: string; readonly distance: string; readonly duration: string; readonly compared: string; readonly nearestFirst: string; readonly best: string;
      readonly onlyWayOut: string; readonly unchanged: string; readonly longer: string; readonly shorter: string; readonly alternative: string; readonly method: string;
      readonly stopNames: readonly string[]; readonly school: string;
      /** {n}: minutes between the two orders. */
      readonly saved: string;
      /** Both orders take the same time. */
      readonly tie: string;
      /** {street}: a name built from `streetNames`. */
      readonly streetClosed: string; readonly streetOpened: string;
      /** {name}: one of `stopNames`. */
      readonly staysHome: string; readonly takesBus: string;
      readonly allOpen: string;
      readonly streetsHint: string;
      readonly streetNames: StreetNames;
    };
    readonly creative: { readonly title: string; readonly text: string; readonly open: string };
  };
  readonly about: {
    readonly title: string;
    readonly paragraphs: readonly string[];
    readonly photoAlternative: string;
    readonly facts: readonly Fact[];
  };
  readonly contact: { readonly title: string; readonly text: string; readonly email: string; readonly whatsapp: string; readonly whatsappMessage: string };
  /** Name of the button that stops the moving drawings, and of the one that starts them again. */
  readonly motion?: { readonly stop: string; readonly start: string };
  /** The title block of the drawing: the foot of every page, and all that a recruiter needs in one place. */
  readonly titleBlock: {
    /** The link in the header that leads to it. */
    readonly open: string;
    /** What each file is called where nobody presses it, such as the structured data. */
    readonly resume: Localized;
    /** The two buttons. Each one speaks the language of its file, on every page: whoever landed on the wrong language still finds theirs. */
    readonly download: Localized;
    /** The same two resumes to be edited, and the ones for a specific role in the language of the page. Quiet links under the buttons. */
    readonly word: { readonly label: string } & Localized;
    readonly versions: { readonly label: string; readonly names: Readonly<Record<ResumeVersion, string>> };
    readonly systems: string;
    /** Labelled cells, such as the main tools and the languages he speaks. */
    readonly facts: readonly Fact[];
    readonly contact: string;
  };
  readonly footer: { readonly note: string; readonly source: string };
  readonly caseLabels: {
    readonly back: string;
    /** Invitation at the end of a case; opens an email. */
    readonly write: string;
    readonly role: string;
    readonly period: string;
    readonly status: string;
    readonly stack: string;
    readonly problem: string;
    readonly contribution: string;
    readonly architecture: string;
    readonly decisions: string;
    readonly decisionProblem: string;
    readonly decisionMade: string;
    readonly decisionCost: string;
    readonly decisionAlternative: string;
    readonly concepts: string;
    readonly reliability: string;
    readonly failure: string;
    readonly evidence: string;
    /** Said once, above the pictures. */
    readonly evidenceIntro: string;
    /** The picture is a link to itself, at full size. */
    readonly evidenceOpen: string;
    readonly testRun: string;
    /** Said once, beside the run. */
    readonly testRunNote: string;
    readonly facts: string;
    readonly limits: string;
    readonly shows: string;
    readonly exhibit: string;
    readonly next: string;
  };
  readonly creative: {
    readonly slug: string;
    readonly meta: { readonly title: string; readonly description: string };
    readonly title: string;
    readonly intro: string;
    readonly gameTitle: string;
    readonly gameText: string;
    readonly evolutionTitle: string;
    readonly evolutionText: string;
    readonly first: string;
    readonly final: string;
    readonly drag: string;
    readonly engineering: readonly { readonly title: string; readonly text: string }[];
  };
  readonly notFound: { readonly title: string; readonly text: string; readonly home: string };
}
