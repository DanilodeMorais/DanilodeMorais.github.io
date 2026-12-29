/** Every sound is synthesised on the spot; there are no audio files. Silent until the visitor turns it on. */
export interface Sound {
  /** Turns sound on or off and returns the new state. */
  toggle(): boolean;
  resume(): void;
  pause(): void;
  /** Continuous noise: low rumble on the boards, brighter wind in the air. */
  wind(speed: number, grounded: boolean): void;
  play(effect: 'jump' | 'touchdown' | 'ring' | 'flip' | 'crash', strength?: number): void;
  dispose(): void;
}

interface Engine {
  readonly context: AudioContext;
  readonly filter: BiquadFilterNode;
  readonly volume: GainNode;
}

function createEngine(): Engine {
  const context = new AudioContext();
  const noise = context.createBuffer(1, context.sampleRate * 2, context.sampleRate);
  const samples = noise.getChannelData(0);
  for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
  const source = new AudioBufferSourceNode(context, { buffer: noise, loop: true });
  const filter = new BiquadFilterNode(context, { type: 'bandpass', Q: 0.7 });
  const volume = new GainNode(context, { gain: 0 });
  source.connect(filter).connect(volume).connect(context.destination);
  source.start();
  return { context, filter, volume };
}

export function createSound(): Sound {
  let enabled = false;
  let engine: Engine | null = null;

  /** One note that slides from a pitch to another while it fades out. */
  const note = (type: OscillatorType, from: number, to: number, seconds: number, loudness: number, delay = 0): void => {
    if (!engine) return;
    const { context } = engine;
    const start = context.currentTime + delay;
    const oscillator = new OscillatorNode(context, { type });
    const gain = new GainNode(context, { gain: 0 });
    oscillator.frequency.setValueAtTime(from, start);
    oscillator.frequency.exponentialRampToValueAtTime(to, start + seconds);
    gain.gain.setValueAtTime(loudness, start);
    gain.gain.exponentialRampToValueAtTime(0.001, start + seconds);
    oscillator.connect(gain).connect(context.destination);
    oscillator.start(start);
    oscillator.stop(start + seconds);
  };

  return {
    toggle() {
      enabled = !enabled;
      if (!enabled) this.pause();
      return enabled;
    },
    resume() {
      if (!enabled) return;
      engine ??= createEngine();
      void engine.context.resume();
    },
    pause() {
      void engine?.context.suspend();
    },
    wind(speed, grounded) {
      if (!enabled || !engine) return;
      const now = engine.context.currentTime;
      engine.volume.gain.setTargetAtTime(Math.min(0.09, speed * 0.006), now, 0.08);
      engine.filter.frequency.setTargetAtTime((grounded ? 260 : 700) + speed * 70, now, 0.08);
    },
    play(effect, strength = 1) {
      if (!enabled) return;
      switch (effect) {
        case 'jump':
          note('sine', 180, 420, 0.16, 0.08);
          break;
        case 'touchdown':
          note('sine', 130, 42, 0.18, 0.1 + 0.25 * strength);
          break;
        case 'crash':
          note('sawtooth', 160, 38, 0.45, 0.12);
          break;
        case 'ring':
        case 'flip': {
          const pitch = effect === 'flip' ? 1.5 : 1;
          note('triangle', 660 * pitch, 660 * pitch, 0.12, 0.12);
          note('triangle', 990 * pitch, 990 * pitch, 0.28, 0.12, 0.08);
          break;
        }
      }
    },
    dispose() {
      enabled = false;
      void engine?.context.close();
      engine = null;
    },
  };
}
