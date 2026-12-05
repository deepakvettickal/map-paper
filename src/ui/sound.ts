/**
 * A "thocky" mechanical-keyboard keypress, synthesised with Web Audio so there is no
 * sound file to ship. A keypress is two parts: a short bright click from the switch,
 * and a low, quickly damped body from the keycap and case. The low body is the "thock".
 */
let ctx: AudioContext | null = null;

function audio(): AudioContext | null {
  try {
    ctx ??= new AudioContext();
    // Browsers start the context suspended until a user gesture; this runs inside one.
    if (ctx.state === "suspended") void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

function noiseBuffer(a: AudioContext, seconds: number) {
  const buf = a.createBuffer(1, Math.ceil(a.sampleRate * seconds), a.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  return buf;
}

/** One keystroke at time `t`. `pitch` shifts the body; `level` scales the loudness. */
function key(a: AudioContext, t: number, pitch: number, level: number) {
  const out = a.createGain();
  out.gain.value = level;
  out.connect(a.destination);

  // Body: a low sine that drops in pitch and dies fast, like a cap bottoming out.
  const body = a.createOscillator();
  const bodyGain = a.createGain();
  body.type = "sine";
  body.frequency.setValueAtTime(190 * pitch, t);
  body.frequency.exponentialRampToValueAtTime(95 * pitch, t + 0.07);
  bodyGain.gain.setValueAtTime(0.0001, t);
  bodyGain.gain.exponentialRampToValueAtTime(0.9, t + 0.004);
  bodyGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.11);
  body.connect(bodyGain).connect(out);
  body.start(t);
  body.stop(t + 0.12);

  // Case resonance: band-passed noise gives the hollow, woody "thock" colour.
  const thud = a.createBufferSource();
  thud.buffer = noiseBuffer(a, 0.08);
  const thudBand = a.createBiquadFilter();
  thudBand.type = "bandpass";
  thudBand.frequency.value = 420 * pitch;
  thudBand.Q.value = 3;
  const thudGain = a.createGain();
  thudGain.gain.setValueAtTime(0.7, t);
  thudGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.06);
  thud.connect(thudBand).connect(thudGain).connect(out);
  thud.start(t);

  // Switch click: a few milliseconds of bright noise on the attack.
  const click = a.createBufferSource();
  click.buffer = noiseBuffer(a, 0.015);
  const clickHi = a.createBiquadFilter();
  clickHi.type = "highpass";
  clickHi.frequency.value = 2500;
  const clickGain = a.createGain();
  clickGain.gain.setValueAtTime(0.25, t);
  clickGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.012);
  click.connect(clickHi).connect(clickGain).connect(out);
  click.start(t);
}

/** A single deep thock, for Download. */
export function playThock() {
  const a = audio();
  if (!a) return;
  key(a, a.currentTime, 1, 0.55);
}

/** Two quick, slightly higher keystrokes, for Surprise me. */
export function playClack() {
  const a = audio();
  if (!a) return;
  const t = a.currentTime;
  key(a, t, 1.25, 0.4);
  key(a, t + 0.075, 1.1, 0.45);
}
