/**
 * Volcano Scope: entry point. Sound-reactive 3D contour maps of 19 Ecuadorian volcanoes.
 *
 *   src/config/    palette, looks, settings (+ migration of old saves)
 *   src/terrain/   height grids (decode + cache) and marching-squares contours
 *   src/audio/     sound ingestion (live input, offline decode/render) and analysis (loudness, beats, drops)
 *   src/scene/     the per-frame simulation (pulse, morph, effects) -> FrameState
 *   src/render/    WebGL2 renderer, camera, GLSL shaders
 *   src/export/    offline frame-exact video export (WebCodecs -> MP4)
 *   src/ui/        Settings drawer, HUD, camera input, export panel
 */
import './styles.css';
import { App } from './app';
import { WebGLUnavailableError } from './render/renderer';
import { byId } from './ui/dom';
import { bindCameraInput } from './ui/camera-input';
import { ExportPanel } from './ui/export-panel';
import { Hud } from './ui/hud';
import { SettingsPanel } from './ui/panel';

async function main(): Promise<void> {
  const msg = byId('msg');
  // the data files sit next to the page (dev: served by the Vite plugin; build: copied into dist/)
  const app = new App(byId<HTMLCanvasElement>('cv'), byId('stage'), byId<HTMLAudioElement>('au'), '');
  try {
    await app.init();
  } catch (e) {
    console.error(e);
    msg.hidden = false;
    msg.textContent =
      e instanceof WebGLUnavailableError
        ? e.message
        : 'Could not load the terrain. Reload the page to try again.';
    return;
  }
  const panel = new SettingsPanel(app);
  const hud = new Hud(app, panel);
  app.ui = hud;
  panel.bind();
  bindCameraInput(app);
  const exportPanel = new ExportPanel(app);
  // keep the export panel's "Audio file" in step with the file playing live
  hud.onSourceChange = () => exportPanel.sync();
  hud.status('No sound: the pulse sweeps on its own.');
  msg.hidden = true;
  app.run();

  // a small handle for automation and debugging (e.g. a headless export script)
  Object.assign(window, { volcanoScope: app });
}

void main();
