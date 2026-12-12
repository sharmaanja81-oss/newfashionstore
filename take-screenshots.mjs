import { execSync, spawn } from 'child_process';
import fs from 'fs';
import path from 'path';

const edgePath = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const screenshotDir = path.resolve('screenshots');
if (!fs.existsSync(screenshotDir)) fs.mkdirSync(screenshotDir, { recursive: true });

// Start local server
const serverProcess = spawn('node', ['server.mjs'], { stdio: 'pipe' });
await new Promise(r => setTimeout(r, 1200));

const pages = [
  { name: 'home', url: 'http://localhost:8080/index.html' },
  { name: 'hanging-rack', url: 'http://localhost:8080/index.html?snap=rack' },
  { name: 'shop', url: 'http://localhost:8080/shop.html' },
  { name: 'product', url: 'http://localhost:8080/product.html?id=prod-men-var-shirt' },
  { name: 'cart', url: 'http://localhost:8080/cart.html' },
  { name: 'checkout', url: 'http://localhost:8080/checkout.html' },
  { name: 'admin-dashboard', url: 'http://localhost:8080/admin/index.html?demo=1' }
];

for (const p of pages) {
  // Desktop
  const deskOut = path.resolve(screenshotDir, `${p.name}-desktop.png`);
  console.log(`Capturing Desktop: ${p.name}...`);
  try {
    execSync(`"${edgePath}" --headless --no-sandbox --disable-gpu --virtual-time-budget=3000 --window-size=1280,900 --screenshot="${deskOut}" "${p.url}"`, { stdio: 'ignore' });
    console.log(`✓ ${p.name}-desktop.png (${fs.statSync(deskOut).size} bytes)`);
  } catch (err) {
    console.error(`✕ Failed desktop for ${p.name}:`, err.message);
  }

  // Mobile
  const mobOut = path.resolve(screenshotDir, `${p.name}-mobile.png`);
  console.log(`Capturing Mobile: ${p.name}...`);
  try {
    execSync(`"${edgePath}" --headless --no-sandbox --disable-gpu --virtual-time-budget=3000 --window-size=390,844 --screenshot="${mobOut}" "${p.url}"`, { stdio: 'ignore' });
    console.log(`✓ ${p.name}-mobile.png (${fs.statSync(mobOut).size} bytes)`);
  } catch (err) {
    console.error(`✕ Failed mobile for ${p.name}:`, err.message);
  }
}

serverProcess.kill();
console.log('\nAll desktop and mobile screenshots captured successfully!');
process.exit(0);
