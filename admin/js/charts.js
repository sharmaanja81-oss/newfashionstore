/* ==========================================================================
   ANJALI CREATIVE COLLECTION - ADMIN CANVAS CHARTS (Plain HTML5 Canvas)
   Zero external dependencies. High-DPI crisp rendering.
   ========================================================================== */

export function renderSalesLineChart(canvasId = 'salesChart', trend = []) {
  const canvas = document.getElementById(canvasId);
  if (!canvas) return;
  const ctx = canvas.getContext('2d');

  // Handle High-DPI screens
  const dpr = window.devicePixelRatio || 1;
  const rect = canvas.getBoundingClientRect();
  canvas.width = rect.width * dpr;
  canvas.height = rect.height * dpr;
  ctx.scale(dpr, dpr);

  const w = rect.width;
  const h = rect.height;

  // Real 7-day revenue from orders (cancelled / refunded excluded)
  const labels = trend.map((d) => d.label);
  const values = trend.map((d) => d.revenue);
  if (values.length < 2) { labels.push('', ''); values.push(0, 0); }

  const paddingLeft = 60;
  const paddingRight = 20;
  const paddingTop = 30;
  const paddingBottom = 40;

  const chartW = w - paddingLeft - paddingRight;
  const chartH = h - paddingTop - paddingBottom;

  const maxVal = (Math.max(...values) || 1000) * 1.2;
  const minVal = 0;

  ctx.clearRect(0, 0, w, h);

  // Draw Horizontal Gridlines & Y-labels
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 1;
  ctx.fillStyle = '#64748B';
  ctx.font = '11px sans-serif';
  ctx.textAlign = 'right';

  const gridSteps = 4;
  for (let i = 0; i <= gridSteps; i++) {
    const yVal = Math.round(minVal + (maxVal - minVal) * (i / gridSteps));
    const y = paddingTop + chartH - (i / gridSteps) * chartH;

    ctx.beginPath();
    ctx.moveTo(paddingLeft, y);
    ctx.lineTo(w - paddingRight, y);
    ctx.stroke();

    ctx.fillText(`Rs.${yVal.toLocaleString('en-IN')}`, paddingLeft - 10, y + 4);
  }

  // Calculate points
  const points = values.map((val, idx) => {
    const x = paddingLeft + (idx / (values.length - 1)) * chartW;
    const y = paddingTop + chartH - ((val - minVal) / (maxVal - minVal)) * chartH;
    return { x, y, val, label: labels[idx] };
  });

  // Draw Gradient Fill beneath curve
  const fillGrad = ctx.createLinearGradient(0, paddingTop, 0, paddingTop + chartH);
  fillGrad.addColorStop(0, 'rgba(207, 229, 187, 0.65)');
  fillGrad.addColorStop(1, 'rgba(217, 211, 250, 0.02)');

  ctx.beginPath();
  ctx.moveTo(points[0].x, paddingTop + chartH);
  ctx.lineTo(points[0].x, points[0].y);

  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i];
    const p1 = points[i + 1];
    const midX = (p0.x + p1.x) / 2;
    ctx.bezierCurveTo(midX, p0.y, midX, p1.y, p1.x, p1.y);
  }

  ctx.lineTo(points[points.length - 1].x, paddingTop + chartH);
  ctx.closePath();
  ctx.fillStyle = fillGrad;
  ctx.fill();

  // Draw Smooth Stroke Line
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i];
    const p1 = points[i + 1];
    const midX = (p0.x + p1.x) / 2;
    ctx.bezierCurveTo(midX, p0.y, midX, p1.y, p1.x, p1.y);
  }
  ctx.strokeStyle = '#1E2A44';
  ctx.lineWidth = 3;
  ctx.stroke();

  // Draw Dots & X-Labels
  ctx.textAlign = 'center';
  points.forEach((p) => {
    // Circle
    ctx.beginPath();
    ctx.arc(p.x, p.y, 5, 0, Math.PI * 2);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = '#138A3E';
    ctx.stroke();

    if (p.val > 0) { ctx.fillStyle = '#1E2A44'; ctx.font = 'bold 11px sans-serif'; ctx.fillText(`Rs.${Math.round(p.val).toLocaleString('en-IN')}`, p.x, p.y - 12); ctx.font = '11px sans-serif'; }
    // X-label
    ctx.fillStyle = '#64748B';
    ctx.fillText(p.label, p.x, h - 14);
  });
}

export function renderOrderStatusDoughnut(canvasId = 'ordersDoughnut', statusCounts = {}) {
  const canvas = document.getElementById(canvasId);
  if (!canvas) return;
  const ctx = canvas.getContext('2d');

  const dpr = window.devicePixelRatio || 1;
  const rect = canvas.getBoundingClientRect();
  canvas.width = rect.width * dpr;
  canvas.height = rect.height * dpr;
  ctx.scale(dpr, dpr);

  const w = rect.width;
  const h = rect.height;
  const centerX = w / 2;
  const centerY = h / 2 - 10;
  const radius = Math.min(centerX, centerY) - 20;
  const innerRadius = radius * 0.62;

  const data = [
    { label: 'Pending', count: statusCounts.pending || 0, color: '#A78BFA' },
    { label: 'Processing', count: statusCounts.processing || 0, color: '#F59E0B' },
    { label: 'Shipped', count: statusCounts.shipped || 0, color: '#60A5FA' },
    { label: 'Delivered', count: statusCounts.delivered || 0, color: '#138A3E' },
    { label: 'Cancelled', count: statusCounts.cancelled || 0, color: '#F87171' }
  ];

  const realTotal = data.reduce((s, d) => s + d.count, 0);
  const total = realTotal || 1;
  const legend = document.getElementById('orders-legend');
  if (legend) legend.innerHTML = data.map((d) => `<span><i style="background:${d.color}"></i>${d.label} (${d.count})</span>`).join('');
  if (!realTotal) data.push({ label: 'None', count: 1, color: '#E2E8F0' });

  ctx.clearRect(0, 0, w, h);

  let startAngle = -Math.PI / 2;

  data.forEach((slice) => {
    const sliceAngle = (slice.count / total) * (Math.PI * 2);
    ctx.beginPath();
    ctx.arc(centerX, centerY, radius, startAngle, startAngle + sliceAngle);
    ctx.arc(centerX, centerY, innerRadius, startAngle + sliceAngle, startAngle, true);
    ctx.closePath();
    ctx.fillStyle = slice.color;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#FFFFFF';
    ctx.stroke();

    startAngle += sliceAngle;
  });

  // Center text
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#1E2A44';
  ctx.font = 'bold 22px sans-serif';
  ctx.fillText(realTotal, centerX, centerY - 4);
  ctx.font = '11px sans-serif';
  ctx.fillStyle = '#64748B';
  ctx.fillText('TOTAL ORDERS', centerX, centerY + 16);
}
