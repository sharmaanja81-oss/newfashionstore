import fs from 'fs';
import path from 'path';

const hangerDir = 'assets/hanger';
if (!fs.existsSync(hangerDir)) fs.mkdirSync(hangerDir, { recursive: true });

function createHangerSvg(title, garmentColor, garmentType, collarType = 'round') {
  let garmentPath = '';
  if (garmentType === 'shirt') {
    garmentPath = `
      <!-- Shirt Collar -->
      <path d="M 160 170 L 190 220 L 210 180 Z" fill="#ffffff" stroke="#cbd5e1" stroke-width="2"/>
      <path d="M 240 170 L 210 220 L 190 180 Z" fill="#ffffff" stroke="#cbd5e1" stroke-width="2"/>
      <!-- Shirt Body -->
      <path d="M 110 195 L 70 270 L 105 285 L 125 240 L 125 470 L 275 470 L 275 240 L 295 285 L 330 270 L 290 195 L 235 170 L 165 170 Z" 
            fill="${garmentColor}" filter="url(#shadow)" />
      <!-- Button Placket -->
      <path d="M 194 210 L 206 210 L 206 470 L 194 470 Z" fill="rgba(0,0,0,0.06)"/>
      <circle cx="200" cy="245" r="4" fill="#ffffff" stroke="#cbd5e1" stroke-width="1.5"/>
      <circle cx="200" cy="295" r="4" fill="#ffffff" stroke="#cbd5e1" stroke-width="1.5"/>
      <circle cx="200" cy="345" r="4" fill="#ffffff" stroke="#cbd5e1" stroke-width="1.5"/>
      <circle cx="200" cy="395" r="4" fill="#ffffff" stroke="#cbd5e1" stroke-width="1.5"/>
      <circle cx="200" cy="445" r="4" fill="#ffffff" stroke="#cbd5e1" stroke-width="1.5"/>
      <!-- Pocket -->
      <path d="M 140 260 L 175 260 L 175 305 L 157 318 L 140 305 Z" fill="none" stroke="rgba(255,255,255,0.4)" stroke-width="2"/>
    `;
  } else if (garmentType === 'kurti') {
    garmentPath = `
      <!-- Kurti Neck Pattern -->
      <path d="M 165 170 C 180 230 220 230 235 170 Z" fill="#CFE5BB" stroke="#138A3E" stroke-width="2"/>
      <!-- Kurti Body Flare -->
      <path d="M 115 195 L 75 295 L 115 305 L 130 250 L 105 490 L 295 490 L 270 250 L 285 305 L 325 295 L 285 195 L 235 170 L 165 170 Z" 
            fill="${garmentColor}" filter="url(#shadow)" />
      <!-- Slit Accent & Embroidery -->
      <path d="M 200 230 L 200 340" stroke="#138A3E" stroke-width="3" stroke-dasharray="2,3"/>
      <path d="M 105 430 L 115 490 M 295 430 L 285 490" stroke="rgba(255,255,255,0.5)" stroke-width="2"/>
      <circle cx="200" cy="250" r="3" fill="#D9D3FA"/>
      <circle cx="200" cy="275" r="3" fill="#D9D3FA"/>
      <circle cx="200" cy="300" r="3" fill="#D9D3FA"/>
    `;
  } else if (garmentType === 'dress') {
    garmentPath = `
      <!-- Dress Straps / Sleeves -->
      <path d="M 140 180 L 120 240 L 90 490 C 160 515 240 515 310 490 L 280 240 L 260 180 L 230 170 L 170 170 Z" 
            fill="${garmentColor}" filter="url(#shadow)" />
      <!-- Waist Ribbon / Belt -->
      <path d="M 148 290 Q 200 300 252 290 L 254 305 Q 200 315 146 305 Z" fill="#1E2A44" opacity="0.85"/>
      <path d="M 175 195 C 200 215 200 215 225 195" fill="none" stroke="rgba(255,255,255,0.6)" stroke-width="2"/>
    `;
  } else {
    // Jacket
    garmentPath = `
      <!-- Jacket Body -->
      <path d="M 105 195 L 60 300 L 105 315 L 125 245 L 120 480 L 280 480 L 275 245 L 295 315 L 340 300 L 295 195 L 235 170 L 165 170 Z" 
            fill="${garmentColor}" filter="url(#shadow)" />
      <!-- Lapels -->
      <path d="M 165 170 L 140 260 L 195 300 L 195 480 L 205 480 L 205 300 L 260 260 L 235 170 Z" fill="#1E2A44" opacity="0.2"/>
      <path d="M 197 310 L 203 310 M 197 350 L 203 350 M 197 390 L 203 390" stroke="#FFFFFF" stroke-width="3"/>
    `;
  }

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg width="400" height="520" viewBox="0 0 400 520" fill="none" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <filter id="shadow" x="30" y="60" width="340" height="460" filterUnits="userSpaceOnUse" color-interpolation-filters="sRGB">
      <feDropShadow dx="0" dy="16" stdDeviation="18" flood-color="#1E2A44" flood-opacity="0.16"/>
    </filter>
    <linearGradient id="hangerWood" x1="80" y1="160" x2="320" y2="160" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#C68B59" />
      <stop offset="50%" stop-color="#E5B287" />
      <stop offset="100%" stop-color="#A76E3E" />
    </linearGradient>
    <linearGradient id="metalHook" x1="190" y1="70" x2="210" y2="140" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#CBD5E1" />
      <stop offset="50%" stop-color="#64748B" />
      <stop offset="100%" stop-color="#334155" />
    </linearGradient>
  </defs>

  <!-- Metal Hanger Hook -->
  <path d="M 200 135 L 200 115 C 200 95 218 80 218 68 C 218 55 204 45 192 52 C 182 57 180 68 180 72" 
        stroke="url(#metalHook)" stroke-width="5" stroke-linecap="round" fill="none" />
  <circle cx="180" cy="72" r="3.5" fill="#64748B" />

  <!-- Wooden Hanger Body -->
  <g filter="url(#shadow)">
    <path d="M 85 195 C 150 160 180 148 200 148 C 220 148 250 160 315 195 C 318 197 322 195 320 190 C 315 180 250 138 205 138 L 195 138 C 150 138 85 180 80 190 C 78 195 82 197 85 195 Z" 
          fill="url(#hangerWood)" stroke="#8C5528" stroke-width="1"/>
    <!-- Bottom crossbar -->
    <rect x="95" y="196" width="210" height="7" rx="3.5" fill="url(#hangerWood)" opacity="0.8"/>
  </g>

  <!-- Garment -->
  ${garmentPath}

  <!-- Designer Label Tag hanging by thread -->
  <g transform="translate(230, 215) rotate(12)">
    <line x1="10" y1="0" x2="10" y2="16" stroke="#94A3B8" stroke-width="1.5" stroke-dasharray="2,2"/>
    <rect x="0" y="16" width="40" height="24" rx="4" fill="#FFFFFF" stroke="#CBD5E1" stroke-width="1"/>
    <text x="20" y="32" font-family="'Plus Jakarta Sans', sans-serif" font-size="7" font-weight="700" fill="#1E2A44" text-anchor="middle">ANJALI</text>
  </g>
</svg>`;
}

const hangers = [
  { file: 'hanger-shirt-1.svg', title: 'Casual Navy Linen Shirt', color: '#1E2A44', type: 'shirt' },
  { file: 'hanger-shirt-2.svg', title: 'Emerald Green Oxford Shirt', color: '#138A3E', type: 'shirt' },
  { file: 'hanger-kurti-1.svg', title: 'Mint Floral Designer Kurti', color: '#CFE5BB', type: 'kurti' },
  { file: 'hanger-kurti-2.svg', title: 'Blush Handblock Cotton Kurti', color: '#F0A9A1', type: 'kurti' },
  { file: 'hanger-dress-1.svg', title: 'Lavender Evening Maxi Dress', color: '#D9D3FA', type: 'dress' },
  { file: 'hanger-dress-2.svg', title: 'Blush Tiered Summer Dress', color: '#F8B4AC', type: 'dress' },
  { file: 'hanger-jacket-1.svg', title: 'Classic Tailored Navy Blazer', color: '#1E2A44', type: 'jacket' },
  { file: 'hanger-shirt-3.svg', title: 'Warm Rust Casual Shirt', color: '#E07A5F', type: 'shirt' }
];

hangers.forEach(h => {
  const content = createHangerSvg(h.title, h.color, h.type);
  fs.writeFileSync(path.join(hangerDir, h.file), content, 'utf8');
});

console.log(`Generated ${hangers.length} clean hanger placeholder SVG assets.`);
