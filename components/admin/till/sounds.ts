/**
 * The Till's two sounds, made with the Web Audio API so no file ships: a
 * two-note chime when a sale is confirmed, and a low buzz when a scan finds
 * nothing (the seller is looking at the item, not the screen).
 *
 * Browsers only start audio after a user gesture; every call here follows a
 * keypress or click, and a blocked or missing AudioContext is silently skipped.
 */

let context: AudioContext | null = null;

function audio(): AudioContext | null {
  if (typeof window === "undefined") return null;
  try {
    context ??= new window.AudioContext();
    if (context.state === "suspended") void context.resume();
    return context;
  } catch {
    return null;
  }
}

function tone(
  ctx: AudioContext,
  frequency: number,
  start: number,
  length: number,
  type: OscillatorType,
  volume: number,
) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.value = frequency;
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(volume, start + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
  osc.connect(gain).connect(ctx.destination);
  osc.start(start);
  osc.stop(start + length + 0.02);
}

export function chime() {
  const ctx = audio();
  if (!ctx) return;
  const now = ctx.currentTime;
  tone(ctx, 659.25, now, 0.18, "sine", 0.25); // E5
  tone(ctx, 987.77, now + 0.16, 0.32, "sine", 0.25); // B5
}

export function buzz() {
  const ctx = audio();
  if (!ctx) return;
  const now = ctx.currentTime;
  tone(ctx, 110, now, 0.35, "sawtooth", 0.2);
}
