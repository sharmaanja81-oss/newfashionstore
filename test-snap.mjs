import { execSync } from 'child_process';
import fs from 'fs';
import path from 'path';

const p = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const out = path.resolve('screenshots', 'test.png');

try {
  execSync(`"${p}" --headless --no-sandbox --disable-gpu --screenshot="${out}" "data:text/html,<h1>Hello</h1>"`, { stdio: 'inherit' });
  console.log('Capture succeeded, file size:', fs.statSync(out).size);
} catch (e) {
  console.log('Error:', e.message);
}
