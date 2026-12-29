/** The control bench: buttons, counters, log and spoken results of the simulation. It knows nothing about the drawing. */
import type { Pipeline, PipelineCounters, PipelineLogEntry } from '../contracts.ts';
import { createPipeline } from '../sim/pipeline.ts';
import { all, one, write } from './dom.ts';
import type { HomeCopy } from './home.ts';
import { fill } from './words.ts';

const SEED = 715;
/** The buses were already running when the visitor arrived: the first picture has something on every stretch of line. */
const HEAD_START = 9;
const BURST = 9;
const LOG_LINES = 12;
/** Screen readers get one sentence after an action and one when the dust has settled, never the whole traffic. */
const SETTLE_SECONDS = 5;

export interface Bench {
  readonly pipeline: Pipeline;
  readonly words: HomeCopy['controls'];
  /** Advances the simulation and shows the result. */
  step(dt: number): void;
  /** Whether an outage is still being worked off, which is worth watching to the end. */
  readonly recovering: boolean;
  /** Runs after the visitor pressed something. */
  onAct(callback: () => void): void;
}

export function mountBench(panel: HTMLElement, words: HomeCopy['controls']): Bench {
  const pipeline = createPipeline({ seed: SEED });
  pipeline.step(HEAD_START);

  const counters = all('[data-count]', panel).map((element) => [element.dataset['count'] as keyof PipelineCounters, element] as const);
  const [balance, log, live] = [one('[data-invariant]', panel), one('[data-log]', panel), one('[data-live]', panel)];
  const buttons = new Map(all<HTMLButtonElement>('[data-act]', panel).map((button) => [button.dataset['act'], button]));
  const callbacks: (() => void)[] = [];

  let shownCounters: PipelineCounters | null = null;
  let shownLog: readonly PipelineLogEntry[] | null = null;
  /** Seconds until the summary is due; null when there is nothing to say. */
  let summary: number | null = null;
  /** The end of a recovery is said once. */
  let recovered = false;

  function show(): void {
    const now = pipeline.counters();
    if (now !== shownCounters) {
      shownCounters = now;
      for (const [key, element] of counters) write(element, String(now[key]));
      balance.hidden = now.accepted !== now.stored + now.pending;
    }
    showRecovery();
    const entries = pipeline.log();
    if (entries !== shownLog) {
      shownLog = entries;
      showLog(entries);
    }
    label('worker', pipeline.workerRunning ? words.stopWorker : words.startWorker, !pipeline.workerRunning);
    label('ledger', pipeline.ledgerRunning ? words.stopLedger : words.startLedger, !pipeline.ledgerRunning);
  }

  /** Waiting never reaches zero, because the buses keep reporting. So the outage gets an end of its own. */
  function showRecovery(): void {
    const now = pipeline.recovery();
    const sentence = !now ? words.nothingLost : now.done ? words.recovered : words.recovering;
    write(balance, now ? fill(sentence ?? words.nothingLost, { waited: now.waited, stored: now.stored, seconds: Math.round(now.seconds) }) : words.nothingLost);
    balance.style.setProperty('--done', String(now && !now.done ? now.stored / now.waited : 1));
    balance.toggleAttribute('data-recovering', now !== null && !now.done);
    if (now?.done && !recovered) {
      write(live, balance.textContent ?? '');
      summary = null;
    }
    recovered = now?.done ?? false;
  }

  function label(act: string, text: string, stopped: boolean): void {
    const button = buttons.get(act);
    if (!button) return;
    write(button, text);
    button.toggleAttribute('data-stopped', stopped);
  }

  /** Newest first. */
  function showLog(entries: readonly PipelineLogEntry[]): void {
    const lines = entries.slice(-LOG_LINES).reverse().map(sentence);
    while (log.children.length > lines.length) log.lastElementChild?.remove();
    while (log.children.length < lines.length) log.append(document.createElement('li'));
    lines.forEach((line, index) => write(log.children[index] as HTMLElement, line));
  }

  const sentence = ({ code, event, attempt, wait }: PipelineLogEntry): string => fill(words.log[code], { event, attempt, wait });

  /* ---------- what each button does ---------- */

  const acts: Readonly<Record<string, () => void>> = {
    send: () => pipeline.send(),
    duplicate: () => pipeline.resendLast(),
    late: () => pipeline.sendLate(),
    burst: () => pipeline.burst(BURST),
    worker: () => pipeline.setWorker(!pipeline.workerRunning),
    ledger: () => pipeline.setLedger(!pipeline.ledgerRunning),
    reset: () => pipeline.reset(),
  };

  for (const [act, button] of buttons) {
    const run = acts[act ?? ''];
    if (!run) continue;
    button.addEventListener('click', () => {
      run();
      const last = pipeline.log().at(-1);
      write(live, (act === 'worker' || act === 'ledger') && last ? sentence(last) : '');
      summary = SETTLE_SECONDS;
      show();
      for (const callback of callbacks) callback();
    });
  }

  function speak(dt: number): void {
    if (summary === null || (summary -= dt) > 0) return;
    const now = pipeline.counters();
    const totals = (['accepted', 'stored', 'pending'] as const).map((key) => `${words.counters[key]}: ${now[key]}`).join(', ');
    write(live, `${totals}. ${now.accepted === now.stored + now.pending ? words.nothingLost : ''}`);
    summary = null;
  }

  show();
  return {
    pipeline,
    words,
    get recovering() { return pipeline.recovery()?.done === false; },
    step(dt) {
      pipeline.step(dt);
      show();
      speak(dt);
    },
    onAct: (callback) => void callbacks.push(callback),
  };
}
