import { getSettings } from '../data/settings';

/*
 * The sounds are made here with the browser's audio tools, so there are no
 * recordings to download or license. A piece on wood is a very short burst of
 * noise (the click) over a low tone that drops quickly (the thud).
 */
let context: AudioContext | null = null;
let noise: AudioBuffer | null = null;

function tap(audio: AudioContext, delay: number, options: { pitch: number; volume: number; bright: number }) {
  const start = audio.currentTime + delay;
  if (!noise) {
    noise = audio.createBuffer(1, audio.sampleRate * 0.1, audio.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  const click = audio.createBufferSource();
  click.buffer = noise;
  const filter = audio.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = options.bright;
  filter.Q.value = 1.2;
  const clickVolume = audio.createGain();
  clickVolume.gain.setValueAtTime(options.volume, start);
  clickVolume.gain.exponentialRampToValueAtTime(0.001, start + 0.045);
  click.connect(filter).connect(clickVolume).connect(audio.destination);
  click.start(start);
  click.stop(start + 0.06);

  const thud = audio.createOscillator();
  thud.frequency.setValueAtTime(options.pitch, start);
  thud.frequency.exponentialRampToValueAtTime(options.pitch * 0.55, start + 0.08);
  const thudVolume = audio.createGain();
  thudVolume.gain.setValueAtTime(options.volume * 0.8, start);
  thudVolume.gain.exponentialRampToValueAtTime(0.001, start + 0.1);
  thud.connect(thudVolume).connect(audio.destination);
  thud.start(start);
  thud.stop(start + 0.12);
}

function note(audio: AudioContext, delay: number, pitch: number, length: number, volume = 0.12) {
  const start = audio.currentTime + delay;
  const tone = audio.createOscillator();
  tone.type = 'triangle';
  tone.frequency.value = pitch;
  const gain = audio.createGain();
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(volume, start + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.001, start + length);
  tone.connect(gain).connect(audio.destination);
  tone.start(start);
  tone.stop(start + length + 0.02);
}

const MOVE = { pitch: 210, volume: 0.5, bright: 1900 };
const CAPTURE = { pitch: 260, volume: 0.75, bright: 3000 };

function play(make: (audio: AudioContext) => void) {
  if (!getSettings().sound) return;
  try {
    context ??= new AudioContext();
    if (context.state === 'suspended') void context.resume();
    make(context);
  } catch {
    // No sound is better than a broken page.
  }
}

/** The sound of a move, chosen from its notation: "Nxf7+" is a capture with check. */
export function playMove(san: string) {
  play(audio => {
    const isCapture = san.includes('x');
    tap(audio, 0, isCapture ? CAPTURE : MOVE);
    if (isCapture) tap(audio, 0.045, { ...MOVE, volume: 0.35 });
    if (san.startsWith('O-O')) tap(audio, 0.13, MOVE);
    if (san.includes('=')) [523, 659, 784].forEach((pitch, i) => note(audio, 0.05 + i * 0.07, pitch, 0.18));
    if (san.endsWith('+')) note(audio, 0.03, 880, 0.16);
    if (san.endsWith('#')) [392, 523, 659].forEach((pitch, i) => note(audio, 0.08 + i * 0.11, pitch, 0.35));
  });
}

export const playCorrect = () => play(audio => [659, 880].forEach((pitch, i) => note(audio, 0.05 + i * 0.09, pitch, 0.22)));
export const playWrong = () => play(audio => [233, 185].forEach((pitch, i) => note(audio, 0.05 + i * 0.12, pitch, 0.24)));

/** Reads the coach's words aloud, when that setting is on. */
export function speak(text: string) {
  if (!('speechSynthesis' in window)) return;
  speechSynthesis.cancel();
  if (!getSettings().voice || !text) return;
  // Say "knight f3" instead of spelling "N f 3".
  const names: Record<string, string> = { N: 'knight ', B: 'bishop ', R: 'rook ', Q: 'queen ', K: 'king ' };
  const spoken = text
    .replace(/O-O-O/g, 'castling long')
    .replace(/O-O/g, 'castling')
    .replace(/\b([NBRQK])(?=[a-h1-8x])/g, (_, piece: string) => names[piece]!)
    .replace(/([a-h1-8 ])x(?=[a-h][1-8])/g, '$1 takes ')
    .replace(/[+#]/g, '');
  const speech = new SpeechSynthesisUtterance(spoken);
  speech.lang = 'en-GB';
  speechSynthesis.speak(speech);
}
