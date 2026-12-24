// Adapter for the same film.json contract used by the local Remotion template.
import { example } from './editor-online.ts';
import { filmData } from './pages-project.ts';
const project = example();
window.remotion_staticBase = new URL(project.mediaBase, location.href).pathname.replace(/\/$/, '');
export default filmData(project);
