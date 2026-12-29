/** The only control of the game: a finger, the mouse or a key, all as one button that is held or not. */
const HOLD_KEYS = new Set([' ', 'ArrowDown', 'ArrowUp', 's', 'w', 'S', 'W']);

export interface OneButton {
  readonly held: boolean;
  release(): void;
}

/** Takes the gestures of the page only while `isPlaying`; otherwise scrolling and keys work as usual. */
export function listenToOneButton(surface: HTMLElement, isPlaying: () => boolean, signal: AbortSignal): OneButton {
  let held = false;
  const release = (): void => {
    held = false;
  };

  surface.addEventListener('pointerdown', (event) => {
    if (!isPlaying() || event.button !== 0) return;
    event.preventDefault();
    surface.setPointerCapture(event.pointerId);
    held = true;
  }, { signal });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) surface.addEventListener(type, release, { signal });
  // A long press must not open a menu, select text or scroll in the middle of a jump.
  surface.addEventListener('contextmenu', (event) => {
    if (isPlaying()) event.preventDefault();
  }, { signal });
  surface.addEventListener('touchmove', (event) => {
    if (isPlaying()) event.preventDefault();
  }, { passive: false, signal });

  addEventListener('keydown', (event) => {
    if (!isPlaying() || !HOLD_KEYS.has(event.key)) return;
    const onButton = event.target instanceof Element && event.target.closest('button, a') !== null;
    if (onButton && event.key === ' ') return; // the space bar still presses "Sound" and "Quit"
    event.preventDefault();
    held = true;
  }, { signal });
  addEventListener('keyup', (event) => {
    if (HOLD_KEYS.has(event.key)) release();
  }, { signal });
  addEventListener('blur', release, { signal });
  document.addEventListener('visibilitychange', release, { signal });

  return {
    get held() {
      return held;
    },
    release,
  };
}
