import { getSettings } from '../data/settings';

/*
 * The standard sounds of Lichess. Lichess may use them but doesn't own them, so
 * they aren't copied into this app: the browser gets them from Lichess's own
 * source code when it first needs one. Without a connection the app is silent.
 */
const SOURCE = 'https://raw.githubusercontent.com/lichess-org/lila/master/public/sound/standard/';

type SoundName = 'Move' | 'Capture' | 'Confirmation' | 'Error';

let context: AudioContext | null = null;
const sounds = new Map<SoundName, Promise<AudioBuffer>>();

function load(audio: AudioContext, name: SoundName) {
  let sound = sounds.get(name);
  if (!sound) {
    sound = fetch(`${SOURCE}${name}.mp3`).then(async response => {
      if (!response.ok) throw new Error(`No sound: ${response.status}`);
      return audio.decodeAudioData(await response.arrayBuffer());
    });
    sound.catch(() => sounds.delete(name)); // try again next time
    sounds.set(name, sound);
  }
  return sound;
}

async function play(name: SoundName) {
  if (!getSettings().sound) return;
  try {
    context ??= new AudioContext();
    if (context.state === 'suspended') void context.resume();
    const asked = performance.now();
    const buffer = await load(context, name);
    if (performance.now() - asked > 600) return; // too late to match the move
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.connect(context.destination);
    source.start();
  } catch {
    // No sound is better than a broken page.
  }
}

/** Like on Lichess, a capture sounds different and a check doesn't. */
export const playMove = (san: string) => void play(san.includes('x') ? 'Capture' : 'Move');
export const playCorrect = () => void play('Confirmation');
export const playWrong = () => void play('Error');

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
