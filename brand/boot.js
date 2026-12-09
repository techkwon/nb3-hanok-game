// TechKwon logo intro + full-screen button for the hanok game (game.js awaits window.__hanokBoot, which resolves to the intro promise).
import { playTechkwonIntro, armFullscreenOnFirstTap, createFullscreenButton } from './techkwon-intro.js';

const skip = new URLSearchParams(location.search).has('nointro');
let markReady;
const ready = new Promise((r) => (markReady = r));
window.__hanokReady = () => markReady();
let intro = null;
if (!skip) {
  armFullscreenOnFirstTap(() => true);
  intro = playTechkwonIntro({ logoUrl: new URL('./techkwon-logo.jpg', import.meta.url).href, ready, fullscreen: true });
}
window.__hanokBootResolve?.({ intro }); // wrapped: resolving with a promise would make game.js wait for the intro itself
const fs = createFullscreenButton({ className: 'btn-pill' });
if (fs) document.getElementById('fs-slot')?.replaceWith(fs);
