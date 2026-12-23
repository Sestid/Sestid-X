import { profile } from './profile.ts';
// One spoken phrase, three caption cues. Keep the brand spelling out of the TTS input.
export const signoffId = 'SestidSignoff';
export const signoffParts = [
  { text: '我是' + profile.host + '，', speak: '我是' + profile.pronunciation + '，' },
  { text: profile.motto, speak: profile.motto },
  { text: profile.goodbye, speak: profile.goodbye },
];
export const signoffText = signoffParts.map((part) => part.text).join('');
export const signoffSpeech = signoffParts.map((part) => part.speak).join('');

// One hook may span two captions. Use the display text, even for numbers read aloud.
export function openingEndMs(text: string, captions: { text: string; endMs: number }[]) {
  let prefix = '';
  for (const cue of captions) {
    prefix += cue.text;
    if (prefix === text) return cue.endMs;
    if (!text.startsWith(prefix)) break;
  }
  throw Error('无法从字幕定位开场句，请核对首句和时码');
}
