// Adapter for the same film.json contract used by the local Remotion template.
import { editorData } from './editor-online.ts';
const project = editorData();
const { shots, body, frames, captions, media, tracks, cues, duck, theme, kicker, focus } = project;
window.remotion_staticBase = new URL(project.mediaBase!, location.href).pathname.replace(/\/$/, '');
export default {
  timeline: shots,
  bodyFrames: body,
  totalFrames: frames,
  outroFrames: frames - body,
  captions,
  article: media,
  sound: { tracks, cues, duck },
  theme,
  kicker,
  focus,
};
