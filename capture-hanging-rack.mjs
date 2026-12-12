import { execSync, spawn } from 'child_process';
import path from 'path';
import fs from 'fs';

const edgePath = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const screenshotDir = path.resolve('screenshots');

const serverProcess = spawn('node', ['server.mjs'], { stdio: 'pipe' });
await new Promise(r => setTimeout(r, 1200));

// Desktop Hanging Rack
const rackDesk = path.resolve(screenshotDir, 'hanging-rack-desktop.png');
console.log('Capturing Hanging Rack Desktop...');
try {
  execSync(`"${edgePath}" --headless --no-sandbox --disable-gpu --virtual-time-budget=3000 --window-size=1280,750 --screenshot="${rackDesk}" "http://localhost:8080/preview-rack.html"`, { stdio: 'ignore' });
  console.log(`✓ hanging-rack-desktop.png (${fs.statSync(rackDesk).size} bytes)`);
} catch (e) {
  console.error(e.message);
}

// Mobile Hanging Rack
const rackMob = path.resolve(screenshotDir, 'hanging-rack-mobile.png');
console.log('Capturing Hanging Rack Mobile...');
try {
  execSync(`"${edgePath}" --headless --no-sandbox --disable-gpu --virtual-time-budget=3000 --window-size=390,844 --screenshot="${rackMob}" "http://localhost:8080/preview-rack.html"`, { stdio: 'ignore' });
  console.log(`✓ hanging-rack-mobile.png (${fs.statSync(rackMob).size} bytes)`);
} catch (e) {
  console.error(e.message);
}

serverProcess.kill();
process.exit(0);
