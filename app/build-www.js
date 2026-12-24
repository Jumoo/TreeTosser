// Copies the game from the repo root into www, and adds the scripts only the app needs.
// www is thrown away and rebuilt each time: change the game in the repo root, never in here.
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

const app = import.meta.dirname, root = dirname(app), www = join(app, 'www');
const GAME = ['levels.js', 'scene3d.js', 'models3d.js', 'vendor/three/three.min.js', 'vendor/three/LICENSE', 'LICENSE'];
const APP = {
  'capacitor.js': 'node_modules/@capacitor/core/dist/capacitor.js',
  'app.js': 'node_modules/@capacitor/app/dist/plugin.js',
  'share.js': 'node_modules/@capacitor/share/dist/plugin.js',
  'native.js': 'native.js',
};

rmSync(www, { recursive: true, force: true });
mkdirSync(join(www, 'app'), { recursive: true });
for (const f of GAME) cpSync(join(root, f), join(www, f));
for (const [to, from] of Object.entries(APP)) cpSync(join(app, from), join(www, 'app', to));

const html = readFileSync(join(root, 'index.html'), 'utf8');
const end = html.lastIndexOf('</body>');
if (end < 0) throw new Error('No </body> in index.html to put the app scripts before');
const tags = Object.keys(APP).map(f => `<script src="app/${f}"></script>\n`).join('');
writeFileSync(join(www, 'index.html'),
  (html.slice(0, end) + tags + html.slice(end)).replace(/<link rel="(manifest|apple-touch-icon)".*\r?\n/g, ''));
