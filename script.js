/**
 * ============================================================
 * DrainWatch PLC — Main JavaScript
 * Smart City Drainage Monitoring System
 * All data is simulated (dummy) for demonstration purposes
 * ============================================================
 */

// ============================================================
// CONSTANTS & THRESHOLDS
// ============================================================
const THRESHOLDS = {
  waterLevel: { warning: 65, danger: 85 },   // %
  flowRate:   { warning: 70, danger: 90 },    // L/min
  blockage:   { warning: 50, danger: 30 }     // % capacity remaining
};

// ============================================================
// SIMULATION STATE — Live sensor data object
// ============================================================
let state = {
  waterLevel: 42,       // %
  flowRate: 35,         // L/min
  blockagePct: 95,      // % of flow capacity remaining (lower = more blocked)
  pumpRunning: false,
  pumpSpeed: 0,         // RPM
  pumpRuntime: 14.3,    // hrs
  pumpLoad: 0,          // %
  temperature: 28,      // °C
  rainfall: 0,          // mm/hr
  power: 0,             // kW
  waterLevelHistory: [], // Rolling history for sparkline
  updateCount: 0
};

// History arrays for analytics charts
const analyticsData = {
  hourlyLabels: [],
  waterTrend:   [],
  flowHourly:   [],
  pumpHrs:      []
};

// Alert log storage
const alertLog = [];

// ============================================================
// PAGE NAVIGATION
// ============================================================

/** Navigate to a page by ID */
function goToPage(pageId) {
  // Hide all pages
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  document.querySelectorAll('.nav-link').forEach(a => a.classList.remove('active'));

  // Show target page
  const target = document.getElementById(pageId);
  if (target) target.classList.add('active');

  // Activate nav link
  document.querySelectorAll(`[data-page="${pageId}"], [data-goto="${pageId}"]`).forEach(el => {
    if (el.classList.contains('nav-link')) el.classList.add('active');
  });

  // Special page init actions
  if (pageId === 'analytics') initAnalyticsCharts();
  if (pageId === 'alerts')    renderAlertList();
  if (pageId === 'dashboard') initSparkline();

  // Scroll to top
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

// Bind navigation links
document.addEventListener('DOMContentLoaded', () => {
  // All anchor-style nav links
  document.querySelectorAll('.nav-link, [data-goto]').forEach(link => {
    link.addEventListener('click', e => {
      e.preventDefault();
      const page = link.dataset.page || link.dataset.goto;
      if (page) goToPage(page);

      // Close mobile nav
      document.getElementById('navLinks').classList.remove('open');
    });
  });

  // Hamburger toggle
  document.getElementById('navToggle').addEventListener('click', () => {
    document.getElementById('navLinks').classList.toggle('open');
  });

  // Nav brand → home
  document.querySelector('.nav-brand').addEventListener('click', () => goToPage('home'));

  // Start simulation
  initSparkline();
  startSimulation();
  renderAlertList();
  initAnalyticsCharts();
  generateAnalyticsData();

  // Navbar scroll shadow
  window.addEventListener('scroll', () => {
    document.getElementById('navbar').classList.toggle('scrolled', window.scrollY > 10);
  });
});

// ============================================================
// MAIN SIMULATION LOOP — runs every 3 seconds
// ============================================================

function startSimulation() {
  updateAll(); // Immediate first update
  setInterval(updateAll, 3000); // Then every 3s
}

/** Master update function: generate new data and push to UI */
function updateAll() {
  simulateData();
  updateDashboard();
  updateHeroStats();
  updateSensorsLive();
  checkAlerts();
  state.updateCount++;

  // Record history for sparkline (keep last 20 readings)
  state.waterLevelHistory.push(state.waterLevel);
  if (state.waterLevelHistory.length > 20) state.waterLevelHistory.shift();
  drawSparkline();

  // Update last update time
  const now = new Date();
  const ts = `${now.getHours().toString().padStart(2,'0')}:${now.getMinutes().toString().padStart(2,'0')}:${now.getSeconds().toString().padStart(2,'0')}`;
  setEl('lastUpdate', ts);
}

/** Simulate realistic sensor data with gradual drift and occasional spikes */
function simulateData() {
  const t = Date.now() / 1000;

  // Water level: sinusoidal base + random noise + occasional spike
  const spike = (state.updateCount % 25 === 0) ? 25 : 0; // Occasional flood spike
  state.waterLevel = clamp(
    45 + 20 * Math.sin(t / 30) + randomRange(-3, 3) + spike,
    5, 98
  );

  // Flow rate: inversely correlated with blockage, positively with water level
  state.flowRate = clamp(
    (state.waterLevel / 100) * 75 * (state.blockagePct / 100) + randomRange(-5, 5),
    2, 100
  );

  // Blockage: slow drift with rare blockage events
  if (state.updateCount % 40 === 0) {
    state.blockagePct = clamp(state.blockagePct - randomRange(10, 30), 10, 100);
  } else {
    state.blockagePct = clamp(state.blockagePct + randomRange(-1, 2), 10, 100);
  }

  // Pump: activates when water level is high
  state.pumpRunning = state.waterLevel > 50;
  if (state.pumpRunning) {
    state.pumpSpeed = Math.round(1000 + (state.waterLevel / 100) * 2000 + randomRange(-100, 100));
    state.pumpLoad  = Math.round((state.waterLevel / 100) * 85 + randomRange(-5, 5));
    state.pumpRuntime += 3 / 3600; // Increment by 3 seconds
    state.power = +(state.pumpLoad * 0.022 + randomRange(-0.1, 0.1)).toFixed(1);
  } else {
    state.pumpSpeed  = 0;
    state.pumpLoad   = 0;
    state.power      = 0;
  }

  // Environmental
  state.temperature = clamp(state.temperature + randomRange(-0.3, 0.3), 20, 40);
  state.rainfall    = clamp(10 * Math.max(0, Math.sin(t / 50)) + randomRange(-1, 1), 0, 30);
}

// ============================================================
// DASHBOARD UPDATE FUNCTIONS
// ============================================================

/** Update all dashboard metric cards */
function updateDashboard() {
  updateWaterLevel();
  updateFlowRate();
  updateBlockage();
  updatePump();
  updateSecondaryMetrics();
}

function updateWaterLevel() {
  const val = Math.round(state.waterLevel);
  setEl('waterVal', val);

  // Progress bar + gauge arc
  setBar('waterBar', val, 100);
  setGaugeArc('waterArc', val, 100);

  // Status classification
  const { status, cls } = getStatus(val, THRESHOLDS.waterLevel.warning, THRESHOLDS.waterLevel.danger, false);
  applyCardStatus('waterCard', 'waterStatus', status, cls);

  // Alert banner
  const banner = document.getElementById('alertBanner');
  if (val >= THRESHOLDS.waterLevel.danger) {
    banner.style.display = 'flex';
    document.getElementById('alertBannerText').textContent =
      `⚠ CRITICAL: Water level at ${val}% — exceeds danger threshold (${THRESHOLDS.waterLevel.danger}%). Flood risk!`;
  } else if (val >= THRESHOLDS.waterLevel.warning) {
    banner.style.display = 'flex';
    document.getElementById('alertBannerText').textContent =
      `WARNING: Water level at ${val}% — approaching danger threshold. Monitor closely.`;
    banner.style.background = 'linear-gradient(135deg, rgba(245,158,11,0.15), rgba(245,158,11,0.08))';
    banner.style.borderColor = 'rgba(245,158,11,0.5)';
    banner.style.color = '#fde68a';
  } else {
    banner.style.display = 'none';
  }

  // SVG hero level bar update
  const svgLevel = document.getElementById('svgLevel');
  if (svgLevel) {
    const maxH = 60, minY = 120;
    const h = (val / 100) * maxH;
    svgLevel.setAttribute('height', Math.max(2, h));
    svgLevel.setAttribute('y', minY + (maxH - h));
    // Change color based on level
    svgLevel.setAttribute('fill', val >= THRESHOLDS.waterLevel.danger ? '#ef4444' :
                                  val >= THRESHOLDS.waterLevel.warning ? '#f59e0b' : '#00e5ff');
  }

  // SVG alert indicator
  const svgAlert = document.getElementById('svgAlert');
  const svgAlertTxt = document.getElementById('svgAlertTxt');
  if (svgAlert && svgAlertTxt) {
    svgAlert.style.opacity = val >= THRESHOLDS.waterLevel.warning ? '1' : '0';
    svgAlertTxt.style.opacity = val >= THRESHOLDS.waterLevel.warning ? '1' : '0';
    svgAlert.setAttribute('stroke', val >= THRESHOLDS.waterLevel.danger ? '#ef4444' : '#f59e0b');
    svgAlertTxt.setAttribute('fill', val >= THRESHOLDS.waterLevel.danger ? '#ef4444' : '#f59e0b');
  }
}

function updateFlowRate() {
  const val = Math.round(state.flowRate);
  setEl('flowVal', val);
  setBar('flowBar', val, 100);
  setGaugeArc('flowArc', val, 100);

  const { status, cls } = getStatus(val, THRESHOLDS.flowRate.warning, THRESHOLDS.flowRate.danger, false);
  applyCardStatus('flowCard', 'flowStatus', status, cls);
}

function updateBlockage() {
  const cap = Math.round(state.blockagePct); // % capacity remaining
  setEl('blockPct', `${cap}% capacity`);

  // Status is inverted: low capacity = high blockage = danger
  const blockLevel = 100 - cap; // how blocked it is
  let status, cls, icon, txt, sub;

  if (blockLevel >= 70) { // Less than 30% capacity → danger
    status = 'BLOCKED'; cls = 'danger';
    icon = 'fas fa-times-circle'; txt = 'Blocked'; sub = 'Severe obstruction detected!';
  } else if (blockLevel >= 40) { // 40–70% blocked → warning
    status = 'PARTIAL'; cls = 'warning';
    icon = 'fas fa-exclamation-circle'; txt = 'Partial Block'; sub = 'Partial obstruction — monitor';
  } else {
    status = 'CLEAR'; cls = '';
    icon = 'fas fa-check-circle'; txt = 'Clear'; sub = 'No obstruction detected';
  }

  applyCardStatus('blockCard', 'blockStatus', status, cls);
  document.getElementById('blockCircle').className = `status-circle ${cls}`;
  document.getElementById('blockIcon').className = icon;
  setEl('blockText', txt);
  setEl('blockSub', sub);

  // Blockage bar segments — color segments red from right as flow capacity decreases
  for (let i = 1; i <= 4; i++) {
    const seg = document.getElementById(`seg${i}`);
    const segThreshold = i * 25; // 25, 50, 75, 100
    seg.className = `block-segment ${cap < segThreshold ? 'blocked' : ''}`;
  }
}

function updatePump() {
  const running = state.pumpRunning;
  const speed   = state.pumpSpeed;
  const load    = Math.round(state.pumpLoad);

  setEl('pumpSpeed', running ? speed.toLocaleString() : '0');
  setEl('pumpRuntime', state.pumpRuntime.toFixed(1));
  setEl('pumpLoad', `${load}%`);
  setBar('pumpBar', load, 100);

  const fan = document.getElementById('pumpFan');
  if (running) {
    setEl('pumpState', 'Running');
    applyCardStatus('pumpCard', 'pumpStatus', 'ACTIVE', '');
    fan.className = 'fas fa-fan pump-fan spinning';
    document.getElementById('pumpVisual').style.borderColor = 'rgba(0,229,255,0.5)';
    document.getElementById('pumpVisual').style.background  = 'rgba(0,229,255,0.08)';
    fan.style.color = 'var(--cyan)';
  } else {
    setEl('pumpState', 'Standby');
    applyCardStatus('pumpCard', 'pumpStatus', 'STANDBY', '');
    fan.className = 'fas fa-fan pump-fan';
    document.getElementById('pumpVisual').style.borderColor = '';
    document.getElementById('pumpVisual').style.background  = '';
    fan.style.color = '';
  }
}

function updateSecondaryMetrics() {
  setEl('tempVal', `${state.temperature.toFixed(1)}°C`);
  setEl('rainVal', `${state.rainfall.toFixed(1)} mm/hr`);
  setEl('powerVal', `${state.power.toFixed(2)} kW`);
}

/** Update hero page live stats */
function updateHeroStats() {
  setEl('heroLevel', Math.round(state.waterLevel) + '%');
  setEl('heroFlow', Math.round(state.flowRate));
  const statusTxt = state.waterLevel >= THRESHOLDS.waterLevel.danger ? '⚠ DANGER' :
                    state.waterLevel >= THRESHOLDS.waterLevel.warning ? '⚠ WARN' : '✓ OK';
  setEl('heroStatus', statusTxt);
}

/** Update sensor page live readings */
function updateSensorsLive() {
  const distance = Math.round(200 - (state.waterLevel / 100) * 150); // cm from sensor to water
  setEl('sensorWaterLive', `${distance} cm`);
  setEl('sensorFlowLive',  `${state.flowRate.toFixed(1)} L/min`);
  setEl('sensorGasLive',   `${(Math.random() * 5).toFixed(1)} ppm`);
}

// ============================================================
// ALERTS SYSTEM
// ============================================================

/**
 * Static alert definitions — updated dynamically based on sensor state
 * Each alert has: id, title, desc, icon, level (normal/warning/danger)
 */
const ALERT_DEFS = [
  {
    id: 'water-level',
    title: 'Water Level',
    icon: 'fas fa-water',
    getValue: () => `${Math.round(state.waterLevel)}%`,
    getLevel: () => {
      if (state.waterLevel >= THRESHOLDS.waterLevel.danger) return 'danger';
      if (state.waterLevel >= THRESHOLDS.waterLevel.warning) return 'warning';
      return 'normal';
    },
    getDesc: () => {
      const v = Math.round(state.waterLevel);
      if (v >= THRESHOLDS.waterLevel.danger) return `CRITICAL: ${v}% — Immediate action required`;
      if (v >= THRESHOLDS.waterLevel.warning) return `WARNING: ${v}% — Above safe threshold (${THRESHOLDS.waterLevel.warning}%)`;
      return `Normal: ${v}% — Within safe operating range`;
    }
  },
  {
    id: 'drain-blockage',
    title: 'Drain Blockage',
    icon: 'fas fa-ban',
    getValue: () => `${Math.round(100 - state.blockagePct)}% blocked`,
    getLevel: () => {
      const b = 100 - state.blockagePct;
      if (b >= 70) return 'danger';
      if (b >= 40) return 'warning';
      return 'normal';
    },
    getDesc: () => {
      const b = Math.round(100 - state.blockagePct);
      if (b >= 70) return `CRITICAL: Drain is ${b}% blocked — Maintenance required immediately`;
      if (b >= 40) return `WARNING: Drain is ${b}% blocked — Schedule inspection`;
      return `Normal: Drain clear (${100 - b}% flow capacity)`;
    }
  },
  {
    id: 'pump-status',
    title: 'Pump Status',
    icon: 'fas fa-fan',
    getValue: () => state.pumpRunning ? 'Running' : 'Standby',
    getLevel: () => {
      if (!state.pumpRunning && state.waterLevel > 70) return 'danger';
      return 'normal';
    },
    getDesc: () => {
      if (!state.pumpRunning && state.waterLevel > 70) return `FAILURE: Pump not running despite high water level (${Math.round(state.waterLevel)}%)`;
      return `Normal: Pump ${state.pumpRunning ? 'active' : 'on standby'} — ${state.pumpSpeed} RPM`;
    }
  },
  {
    id: 'flow-rate',
    title: 'Flow Rate',
    icon: 'fas fa-tint',
    getValue: () => `${Math.round(state.flowRate)} L/min`,
    getLevel: () => {
      if (state.flowRate >= THRESHOLDS.flowRate.danger) return 'danger';
      if (state.flowRate >= THRESHOLDS.flowRate.warning) return 'warning';
      return 'normal';
    },
    getDesc: () => {
      const v = Math.round(state.flowRate);
      if (v >= THRESHOLDS.flowRate.danger) return `CRITICAL: Flow at ${v} L/min — Overflow risk`;
      if (v >= THRESHOLDS.flowRate.warning) return `WARNING: Flow at ${v} L/min — Above normal`;
      return `Normal: Flow at ${v} L/min`;
    }
  }
];

/** Render current alert list */
function renderAlertList() {
  const container = document.getElementById('alertList');
  if (!container) return;

  container.innerHTML = '';
  let normalCount = 0, warnCount = 0, dangerCount = 0;
  const now = new Date();
  const ts  = `${now.getHours().toString().padStart(2,'0')}:${now.getMinutes().toString().padStart(2,'0')}`;

  ALERT_DEFS.forEach(def => {
    const level = def.getLevel();
    if (level === 'normal') normalCount++;
    else if (level === 'warning') warnCount++;
    else dangerCount++;

    const item = document.createElement('div');
    item.className = `alert-item ${level}`;
    item.innerHTML = `
      <div class="alert-item-icon"><i class="${def.icon}"></i></div>
      <div class="alert-item-body">
        <div class="alert-item-title">${def.title} — ${def.getValue()}</div>
        <div class="alert-item-desc">${def.getDesc()}</div>
      </div>
      <span class="alert-item-time">${ts}</span>
      <span class="alert-badge">${level.toUpperCase()}</span>
    `;
    container.appendChild(item);
  });

  // Update stat counters
  setEl('alertNormalCount', normalCount);
  setEl('alertWarnCount',   warnCount);
  setEl('alertDangerCount', dangerCount);
}

/** Check alerts every cycle and push to event log */
function checkAlerts() {
  const timestamp = new Date().toLocaleTimeString();

  ALERT_DEFS.forEach(def => {
    const level = def.getLevel();
    if (level !== 'normal') {
      // Avoid log spam: only log when level changes or every 10 updates
      if (state.updateCount % 10 === 0 || level === 'danger') {
        addLogEntry(timestamp, level === 'danger' ? 'crit' : 'warn', `${def.title}: ${def.getDesc()}`);
      }
    }
  });

  // Add info entries occasionally
  if (state.updateCount % 8 === 0) {
    addLogEntry(timestamp, 'info', `System poll #${state.updateCount} completed — all sensors OK`);
  }

  // Update alert list if on alerts page
  if (document.getElementById('alertList')) renderAlertList();
}

/** Add entry to the event log */
function addLogEntry(ts, level, message) {
  const container = document.getElementById('logEntries');
  if (!container) return;

  const entry = document.createElement('div');
  entry.className = 'log-entry';
  entry.innerHTML = `
    <span class="log-ts">${ts}</span>
    <span class="log-level ${level}">${level.toUpperCase()}</span>
    <span>${message}</span>
  `;

  container.insertBefore(entry, container.firstChild);

  // Keep max 50 log entries to prevent memory bloat
  while (container.children.length > 50) {
    container.removeChild(container.lastChild);
  }
}

// Clear log button
document.addEventListener('DOMContentLoaded', () => {
  document.getElementById('clearLog')?.addEventListener('click', () => {
    const container = document.getElementById('logEntries');
    if (container) container.innerHTML = '';
  });
});

// ============================================================
// SPARKLINE CHART (Dashboard)
// ============================================================

let sparkCtx, sparkChart;

function initSparkline() {
  const canvas = document.getElementById('levelChart');
  if (!canvas || sparkChart) return;

  // Initialize with zeros if no history yet
  if (state.waterLevelHistory.length === 0) {
    for (let i = 0; i < 20; i++) state.waterLevelHistory.push(0);
  }

  sparkCtx = canvas.getContext('2d');
  sparkChart = {
    draw: () => drawSparkline()
  };
  drawSparkline();
}

function drawSparkline() {
  const canvas = document.getElementById('levelChart');
  if (!canvas) return;

  const ctx    = canvas.getContext('2d');
  const data   = state.waterLevelHistory;
  const W      = canvas.offsetWidth || 800;
  const H      = canvas.height;

  // HiDPI
  canvas.width  = W;
  canvas.style.width = '100%';

  ctx.clearRect(0, 0, W, H);

  if (data.length < 2) return;

  const pad = 10;
  const plotW = W - pad * 2;
  const plotH = H - pad * 2;

  // Draw threshold lines
  const drawThresholdLine = (pct, color, label) => {
    const y = pad + plotH - (pct / 100) * plotH;
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    ctx.globalAlpha = 0.5;
    ctx.beginPath(); ctx.moveTo(pad, y); ctx.lineTo(W - pad, y); ctx.stroke();
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;
    ctx.fillStyle = color;
    ctx.font = '10px Space Mono, monospace';
    ctx.fillText(label, W - pad - 30, y - 3);
  };
  drawThresholdLine(THRESHOLDS.waterLevel.warning, '#f59e0b', 'WARN');
  drawThresholdLine(THRESHOLDS.waterLevel.danger,  '#ef4444', 'CRIT');

  // Build path
  const xs = data.map((_, i) => pad + (i / (data.length - 1)) * plotW);
  const ys = data.map(v => pad + plotH - (v / 100) * plotH);

  // Gradient fill
  const gradient = ctx.createLinearGradient(0, pad, 0, H);
  gradient.addColorStop(0, 'rgba(0,180,216,0.3)');
  gradient.addColorStop(1, 'rgba(0,180,216,0.0)');

  ctx.beginPath();
  ctx.moveTo(xs[0], ys[0]);
  for (let i = 1; i < xs.length; i++) {
    // Smooth cubic bezier
    const cpx1 = (xs[i - 1] + xs[i]) / 2;
    ctx.bezierCurveTo(cpx1, ys[i - 1], cpx1, ys[i], xs[i], ys[i]);
  }
  ctx.lineTo(xs[xs.length - 1], H - pad);
  ctx.lineTo(xs[0], H - pad);
  ctx.closePath();
  ctx.fillStyle = gradient;
  ctx.fill();

  // Line
  ctx.beginPath();
  ctx.moveTo(xs[0], ys[0]);
  for (let i = 1; i < xs.length; i++) {
    const cpx1 = (xs[i - 1] + xs[i]) / 2;
    ctx.bezierCurveTo(cpx1, ys[i - 1], cpx1, ys[i], xs[i], ys[i]);
  }

  // Color line based on latest value
  const latest = data[data.length - 1];
  const lineColor = latest >= THRESHOLDS.waterLevel.danger  ? '#ef4444' :
                    latest >= THRESHOLDS.waterLevel.warning ? '#f59e0b' : '#00b4d8';

  ctx.strokeStyle = lineColor;
  ctx.lineWidth   = 2.5;
  ctx.lineJoin    = 'round';
  ctx.stroke();

  // Latest value dot
  const lx = xs[xs.length - 1];
  const ly = ys[ys.length - 1];
  ctx.beginPath();
  ctx.arc(lx, ly, 5, 0, Math.PI * 2);
  ctx.fillStyle   = lineColor;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(lx, ly, 9, 0, Math.PI * 2);
  ctx.fillStyle = lineColor.replace(')', ',0.2)').replace('rgb', 'rgba');
  ctx.fill();
}

// ============================================================
// ANALYTICS CHARTS
// ============================================================

let analyticsInitialized = false;
let trendCtx, flowCtx, pumpCtx;

function generateAnalyticsData() {
  // Generate 24 hours of simulated data
  const hours = Array.from({ length: 24 }, (_, i) => `${i.toString().padStart(2,'0')}:00`);
  const water = hours.map((_, i) =>
    Math.round(30 + 35 * Math.sin((i - 6) * Math.PI / 12) + randomRange(-5, 5))
  );
  const flow  = hours.map((_, i) =>
    Math.round(20 + 40 * Math.max(0, Math.sin((i - 8) * Math.PI / 10)) + randomRange(-3, 3))
  );
  const pump  = hours.map((_, i) =>
    Math.round(Math.max(0, (water[i] - 50) / 100 * 0.8 * 1 + randomRange(0, 0.2)) * 10) / 10
  );

  analyticsData.hourlyLabels = hours;
  analyticsData.waterTrend   = water;
  analyticsData.flowHourly   = flow;
  analyticsData.pumpHrs      = pump;

  // Stats
  setEl('peakLevel',      `${Math.max(...water)}%`);
  setEl('avgFlow',        `${Math.round(flow.reduce((a,b)=>a+b,0)/flow.length)} L/min`);
  setEl('totalAlerts',    '14 events');
  setEl('pumpEfficiency', '87.3%');
}

function initAnalyticsCharts() {
  if (analyticsInitialized) return;
  analyticsInitialized = true;

  setTimeout(() => {
    drawTrendChart();
    drawFlowChart();
    drawPumpChart();
  }, 100);
}

/** Draw water level trend line chart */
function drawTrendChart() {
  const canvas = document.getElementById('trendChart');
  if (!canvas) return;

  const ctx = canvas.getContext('2d');
  const W   = canvas.offsetWidth || 800;
  const H   = canvas.height;
  canvas.width  = W;
  canvas.style.width = '100%';

  ctx.clearRect(0, 0, W, H);

  const data   = analyticsData.waterTrend;
  const labels = analyticsData.hourlyLabels;
  if (!data.length) return;

  const padL = 40, padR = 20, padT = 20, padB = 30;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  // Y axis grid lines
  [0, 25, 50, 65, 85, 100].forEach(v => {
    const y = padT + plotH - (v / 100) * plotH;
    ctx.setLineDash([3, 5]);
    ctx.strokeStyle = 'rgba(0,180,216,0.1)';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(W - padR, y); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(126,207,218,0.5)';
    ctx.font = '9px Space Mono, monospace';
    ctx.fillText(v + '%', 2, y + 3);
  });

  // Threshold bands
  const y65 = padT + plotH - (THRESHOLDS.waterLevel.warning / 100) * plotH;
  const y85 = padT + plotH - (THRESHOLDS.waterLevel.danger  / 100) * plotH;
  ctx.fillStyle = 'rgba(245,158,11,0.05)';
  ctx.fillRect(padL, y85, plotW, y65 - y85);
  ctx.fillStyle = 'rgba(239,68,68,0.05)';
  ctx.fillRect(padL, padT, plotW, y85 - padT);

  // Data points
  const xs = data.map((_, i) => padL + (i / (data.length - 1)) * plotW);
  const ys = data.map(v => padT + plotH - (v / 100) * plotH);

  // Gradient fill
  const gradient = ctx.createLinearGradient(0, padT, 0, padT + plotH);
  gradient.addColorStop(0, 'rgba(0,180,216,0.3)');
  gradient.addColorStop(1, 'rgba(0,180,216,0.0)');

  ctx.beginPath();
  ctx.moveTo(xs[0], ys[0]);
  for (let i = 1; i < xs.length; i++) {
    const cpx = (xs[i-1] + xs[i]) / 2;
    ctx.bezierCurveTo(cpx, ys[i-1], cpx, ys[i], xs[i], ys[i]);
  }
  ctx.lineTo(xs[xs.length-1], padT + plotH);
  ctx.lineTo(padL, padT + plotH);
  ctx.closePath();
  ctx.fillStyle = gradient;
  ctx.fill();

  // Colored line segments (green below warn, yellow below danger, red above)
  for (let i = 1; i < xs.length; i++) {
    const v = data[i];
    const color = v >= THRESHOLDS.waterLevel.danger  ? '#ef4444' :
                  v >= THRESHOLDS.waterLevel.warning ? '#f59e0b' : '#00b4d8';
    ctx.beginPath();
    ctx.moveTo(xs[i-1], ys[i-1]);
    ctx.lineTo(xs[i], ys[i]);
    ctx.strokeStyle = color;
    ctx.lineWidth   = 2.5;
    ctx.stroke();
  }

  // X axis labels (every 6 hours)
  ctx.fillStyle = 'rgba(126,207,218,0.6)';
  ctx.font = '9px Space Mono, monospace';
  ctx.textAlign = 'center';
  [0, 6, 12, 18, 23].forEach(i => {
    ctx.fillText(labels[i], xs[i], H - 5);
  });
  ctx.textAlign = 'left';
}

/** Draw hourly flow rate bar chart */
function drawFlowChart() {
  const canvas = document.getElementById('flowChart');
  if (!canvas) return;

  const ctx  = canvas.getContext('2d');
  const W    = canvas.offsetWidth || 400;
  const H    = canvas.height;
  canvas.width = W; canvas.style.width = '100%';
  ctx.clearRect(0, 0, W, H);

  const data = analyticsData.flowHourly;
  const max  = Math.max(...data, 1);
  const barW = (W / data.length) * 0.7;
  const padB = 20;

  data.forEach((v, i) => {
    const x = (i / data.length) * W + (W / data.length) * 0.15;
    const h = ((v / max) * (H - padB));
    const y = H - padB - h;

    const gradient = ctx.createLinearGradient(0, y, 0, H - padB);
    gradient.addColorStop(0, v > 70 ? 'rgba(239,68,68,0.8)' : 'rgba(0,200,150,0.7)');
    gradient.addColorStop(1, v > 70 ? 'rgba(239,68,68,0.2)' : 'rgba(0,200,150,0.2)');

    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.roundRect(x, y, barW, h, 3);
    ctx.fill();
  });

  // X labels (every 6 hrs)
  ctx.fillStyle = 'rgba(126,207,218,0.5)';
  ctx.font = '9px Space Mono, monospace';
  ctx.textAlign = 'center';
  [0, 6, 12, 18].forEach(i => {
    const x = (i / data.length) * W + (W / data.length) * 0.5;
    ctx.fillText(`${i}h`, x, H - 5);
  });
  ctx.textAlign = 'left';
}

/** Draw pump runtime bar chart */
function drawPumpChart() {
  const canvas = document.getElementById('pumpChart');
  if (!canvas) return;

  const ctx  = canvas.getContext('2d');
  const W    = canvas.offsetWidth || 400;
  const H    = canvas.height;
  canvas.width = W; canvas.style.width = '100%';
  ctx.clearRect(0, 0, W, H);

  // 7 days of pump runtime data
  const days  = ['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
  const hours = [3.2, 5.8, 1.5, 8.4, 2.1, 6.9, 4.7];
  const max   = 10;
  const barW  = (W / days.length) * 0.65;
  const padB  = 22;

  days.forEach((d, i) => {
    const v = hours[i];
    const x = (i / days.length) * W + (W / days.length) * 0.17;
    const h = (v / max) * (H - padB);
    const y = H - padB - h;

    const gradient = ctx.createLinearGradient(0, y, 0, H - padB);
    gradient.addColorStop(0, 'rgba(0,119,182,0.9)');
    gradient.addColorStop(1, 'rgba(0,119,182,0.2)');
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.roundRect(x, y, barW, h, 3);
    ctx.fill();

    ctx.fillStyle = 'rgba(126,207,218,0.5)';
    ctx.font = '9px Space Mono, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(d, x + barW / 2, H - 5);
  });
  ctx.textAlign = 'left';
}

// ============================================================
// CONTACT FORM
// ============================================================
function submitContact() {
  const name    = document.getElementById('contactName')?.value.trim();
  const email   = document.getElementById('contactEmail')?.value.trim();
  const msg     = document.getElementById('contactMsg')?.value.trim();
  const success = document.getElementById('formSuccess');
  const btn     = document.getElementById('sendBtn');

  if (!name || !email) {
    alert('Please fill in your name and email address.');
    return;
  }

  // Simulate sending
  btn.textContent = 'Sending…';
  btn.disabled = true;

  setTimeout(() => {
    if (success) success.style.display = 'flex';
    btn.textContent = '✓ Sent';
    // Reset form after 3s
    setTimeout(() => {
      document.getElementById('contactName').value  = '';
      document.getElementById('contactEmail').value = '';
      document.getElementById('contactMsg').value   = '';
      success.style.display = 'none';
      btn.innerHTML = '<i class="fas fa-paper-plane"></i> Send Message';
      btn.disabled  = false;
    }, 3000);
  }, 1200);
}

// ============================================================
// UTILITY HELPERS
// ============================================================

/** Set inner text of element by ID */
function setEl(id, value) {
  const el = document.getElementById(id);
  if (el) el.textContent = value;
}

/** Update a progress bar width */
function setBar(id, value, max) {
  const el = document.getElementById(id);
  if (el) el.style.width = `${clamp((value / max) * 100, 0, 100)}%`;
}

/** Update SVG circular gauge arc (stroke-dasharray) */
function setGaugeArc(id, value, max) {
  const el = document.getElementById(id);
  if (!el) return;
  const circumference = 2 * Math.PI * 50; // r=50
  const filled = (value / max) * circumference * 0.75; // 75% of circle used
  el.style.strokeDasharray = `${filled} ${circumference}`;
}

/** Determine status label and CSS class from threshold comparison */
function getStatus(val, warnThresh, dangerThresh, inverted = false) {
  let level;
  if (!inverted) {
    level = val >= dangerThresh ? 'danger' : val >= warnThresh ? 'warning' : 'normal';
  } else {
    level = val <= dangerThresh ? 'danger' : val <= warnThresh ? 'warning' : 'normal';
  }

  const labels = { normal: 'NORMAL', warning: 'WARNING', danger: 'DANGER' };
  return { status: labels[level], cls: level === 'normal' ? '' : level };
}

/** Apply status to a metric card and its status badge */
function applyCardStatus(cardId, statusId, label, cls) {
  const card   = document.getElementById(cardId);
  const badge  = document.getElementById(statusId);
  if (card) {
    card.classList.remove('warning', 'danger');
    if (cls) card.classList.add(cls);
  }
  if (badge) {
    badge.textContent = label;
    badge.className   = `metric-status ${cls}`;
  }
}

/** Clamp a number between min and max */
function clamp(val, min, max) { return Math.min(Math.max(val, min), max); }

/** Return a random number in [min, max] */
function randomRange(min, max) { return Math.random() * (max - min) + min; }
