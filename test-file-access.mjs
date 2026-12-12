import { execSync } from 'child_process';
import fs from 'fs';
import path from 'path';

const edge = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const html = path.resolve('index.html');
const out = path.resolve('screenshots', 'home-desktop.png');

try {
  execSync(`"${edge}" --headless --no-sandbox --disable-gpu --allow-file-access-from-files --virtual-time-budget=3000 --window-size=1280,900 --screenshot="${out}" "file:///${html.replace(/\\/g, '/')}"`, { stdio: 'inherit' });
  console.log('Success! File size:', fs.statSync(out).size);
} catch (e) {
  console.error('Failed:', e.message);
}
