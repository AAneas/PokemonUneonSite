/**
 * The sounds of the site, made by the browser (Web Audio API) without any file, in a retro style that recalls the
 * games without copying their recordings (decision of the author, 25/12/2026). Without Web Audio (old browser,
 * tests), they are simply not played.
 */

let context: AudioContext | null = null;

function audio(): AudioContext | null {
  try {
    const Context = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Context) return null;
    context ??= new Context();
    // A browser keeps the sound asleep until the user has clicked: the sounds follow a click, which wakes it.
    if (context.state === "suspended") void context.resume();
    return context;
  } catch {
    return null;
  }
}

/** Plays square notes one after the other: [frequency in Hz, length in seconds]. */
function notes(sequence: ReadonlyArray<readonly [number, number]>, volume = 0.08): void {
  const sound = audio();
  if (!sound) return;
  let start = sound.currentTime;
  for (const [frequency, length] of sequence) {
    const oscillator = sound.createOscillator();
    const gain = sound.createGain();
    oscillator.type = "square";
    oscillator.frequency.setValueAtTime(frequency, start);
    gain.gain.setValueAtTime(volume, start);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
    oscillator.connect(gain).connect(sound.destination);
    oscillator.start(start);
    oscillator.stop(start + length);
    start += length;
  }
}

/** Something is refused: two low notes, falling (a required field left empty). */
export function playNegative(): void {
  notes([[220, 0.12], [147, 0.22]]);
}

/** Something is done: three short notes, rising. */
export function playPositive(): void {
  notes([[523, 0.08], [659, 0.08], [784, 0.16]]);
}
