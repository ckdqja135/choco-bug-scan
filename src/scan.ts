// Canvas renderer for a fake abdominal ultrasound with grubs inside the belly.
// The belly is wider than the screen. From left to right: a normal liver (where the scan starts),
// chocolate lumps with small grubs, the stomach with the big grub, intestines full of grubs.
// Dragging moves the probe across it and zoom magnifies.

export const W = 980;
export const H = 700;
// Canvas width used on portrait screens: crops the empty sides so the scan stays large
export const PORTRAIT_W = 680;

// Convex probe fan: the apex sits above the canvas, the image is the ring between R0 and R1.
const AX = 470;
const AY = -150;
const R0 = 190;
const R1 = 820;
const HALF = (32 * Math.PI) / 180;
const DEPTH_CM = 16;
const CM = (R1 - R0) / DEPTH_CM;
const TOP = AY + R0; // probe surface, depth 0
const BOTTOM = AY + R1; // deepest point

// The scene is drawn at half resolution; upscaling it gives the soft ultrasound blur.
const LO = 0.5;

// Camera: world point (cam.x, cam.y) shows at screen (AX, PY), magnified by cam.z.
// The home camera maps world and screen 1:1.
const PY = 400;
const ZMIN = 1;
const ZMAX = 4;
const XMIN = -1250;
const XMAX = 1370;
const START_X = -1150; // the scan starts on the liver, away from the grubs

type Pt = { x: number; y: number };
type Worm = { x: number; y: number; len: number; r: number; angle: number; speed: number; phase: number; drift: number };
type Egg = { x: number; y: number; rx: number; ry: number; rot: number; phase: number };
export type Cam = { x: number; y: number; z: number };

export const homeCam = (): Cam => ({ x: START_X, y: PY, z: 1 });

function clampCam(c: Cam) {
  c.z = Math.min(ZMAX, Math.max(ZMIN, c.z));
  c.x = Math.min(XMAX, Math.max(XMIN, c.x));
  // depth 0 never drops below the top of the fan and the deepest point never rises above its bottom
  c.y = Math.min(BOTTOM - (BOTTOM - PY) / c.z, Math.max(TOP + (PY - TOP) / c.z, c.y));
}

// Points and deltas are in scene pixels (the canvas at full width W)
export function panBy(c: Cam, dx: number, dy: number) {
  c.x -= dx / c.z;
  c.y -= dy / c.z;
  clampCam(c);
}

export function zoomAt(c: Cam, sx: number, sy: number, f: number) {
  const wx = c.x + (sx - AX) / c.z;
  const wy = c.y + (sy - PY) / c.z;
  c.z = Math.min(ZMAX, Math.max(ZMIN, c.z * f));
  c.x = wx - (sx - AX) / c.z;
  c.y = wy - (sy - PY) / c.z;
  clampCam(c);
}

export const zoomCenter = (c: Cam, f: number) => zoomAt(c, AX, PY, f);

const toScreen = (c: Cam, p: Pt): Pt => ({ x: AX + (p.x - c.x) * c.z, y: PY + (p.y - c.y) * c.z });

const rand = (a: number, b: number) => a + Math.random() * (b - a);
const gray = (v: number, a = 1) => `rgba(${v},${v},${v},${a})`;

function fanPath(g: CanvasRenderingContext2D) {
  g.beginPath();
  g.arc(AX, AY, R1, Math.PI / 2 + HALF, Math.PI / 2 - HALF, true);
  g.arc(AX, AY, R0, Math.PI / 2 - HALF, Math.PI / 2 + HALF);
  g.closePath();
}

function makeNoise(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;
  const img = g.createImageData(w, h);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = 255 * (0.3 + 0.7 * Math.pow(Math.random(), 0.7));
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
    img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return c;
}

// Abdominal wall layers under the probe
const layers = [
  { r: R0 + 6, w: 7, v: 210 },
  { r: R0 + 26, w: 3, v: 170 },
  { r: R0 + 48, w: 12, v: 125 },
  { r: R0 + 70, w: 4, v: 190 },
  { r: R0 + 92, w: 6, v: 140 },
];
// Tissue texture over the whole belly
const blobs = Array.from({ length: 670 }, () => ({
  x: rand(-1700, 1900),
  y: rand(0, H),
  rx: rand(8, 46),
  ry: rand(4, 18),
  rot: rand(-0.4, 0.4),
  v: Math.round(rand(40, 170)),
  a: rand(0.25, 0.6),
}));

// Far left: a normal-looking liver with vessels, no grubs
const LV_X0 = -1700;
const LV_X1 = -700;
const vessels = Array.from({ length: 9 }, () => ({
  x: rand(LV_X0 + 150, LV_X1 - 300),
  y: rand(260, 560),
  rx: rand(8, 26),
  ry: rand(6, 16),
  rot: rand(-0.6, 0.6),
  wall: Math.random() < 0.5, // portal veins have bright walls, hepatic veins do not
}));

// Middle: stomach
const CX = AX;
const CY = 400;
const CRX = 300;
const CRY = 160;
const debris = Array.from({ length: 45 }, () => {
  const a = rand(0, Math.PI * 2);
  const d = Math.sqrt(Math.random()) * 0.85;
  return {
    x: CX + Math.cos(a) * CRX * d,
    y: CY + Math.sin(a) * CRY * d,
    r: rand(1.5, 4.5),
    v: Math.round(rand(60, 150)),
    ph: rand(0, 10),
  };
});
const bigWorm: Worm = { x: AX, y: 425, len: 380, r: 34, angle: -0.08, speed: 1, phase: 0, drift: 1 };
const stomachBaby: Worm = { x: 300, y: 345, len: 110, r: 11, angle: 0.5, speed: 1.4, phase: 2, drift: 1 };
const stomachEggs: Egg[] = [
  { x: 385, y: 300, rx: 30, ry: 22, rot: 0.3, phase: 0 },
  { x: 585, y: 288, rx: 26, ry: 20, rot: -0.4, phase: 1.7 },
];

// Left: fluid pocket with chocolate lumps, a clutch of eggs and grubs
const LX = -330;
const LY = 420;
const LRX = 230;
const LRY = 130;
const lumps = Array.from({ length: 5 }, (_, i) => ({
  x: LX - 120 + i * 60 + rand(-10, 10),
  y: LY + 70 + rand(-15, 10),
  pts: Array.from({ length: 9 }, (_, k) => {
    const a = (k / 9) * Math.PI * 2;
    const r = rand(16, 30);
    return { x: Math.cos(a) * r, y: Math.sin(a) * r * 0.8 };
  }),
}));
const clutch: Egg[] = [
  { x: -420, y: 360, rx: 18, ry: 14, rot: 0.2, phase: 0.5 },
  { x: -380, y: 340, rx: 16, ry: 12, rot: -0.5, phase: 2.1 },
  { x: -300, y: 350, rx: 17, ry: 13, rot: 0.6, phase: 3.3 },
  { x: -250, y: 375, rx: 15, ry: 12, rot: -0.2, phase: 4.2 },
];
const chocoWorms: Worm[] = [
  { x: -330, y: 455, len: 120, r: 12, angle: 0.1, speed: 1.3, phase: 3, drift: 1 },
  { x: -200, y: 400, len: 90, r: 10, angle: -0.6, speed: 1.6, phase: 5, drift: 1 },
];

// Right: intestine loops with grubs crawling inside
const IX0 = 960;
const IX1 = 1580;
const tubes = [
  { y: 290, a: 40, f: 0.012, ph: 0 },
  { y: 430, a: 45, f: 0.01, ph: 2 },
  { y: 570, a: 35, f: 0.013, ph: 4 },
];
const tubeWorms = [
  { tube: 0, x: 1150, len: 90, r: 9, speed: 1.3, phase: 1 },
  { tube: 1, x: 1080, len: 80, r: 8, speed: 1.6, phase: 4 },
  { tube: 1, x: 1380, len: 100, r: 9, speed: 1.2, phase: 2.5 },
  { tube: 2, x: 1300, len: 90, r: 9, speed: 1.5, phase: 6 },
];

// Centre line of an intestine loop, with a slow peristaltic wave
const tubeY = (tb: (typeof tubes)[number], x: number, t: number) =>
  tb.y + tb.a * Math.sin((x - IX0) * tb.f + tb.ph) + 4 * Math.sin(t * 0.8 + x * 0.02 + tb.ph);

function tubeWorm(w: (typeof tubeWorms)[number], t: number): Worm {
  const tb = tubes[w.tube];
  const x = w.x + 60 * Math.sin(t * 0.2 * w.speed + w.phase);
  const y = tubeY(tb, x, t);
  const angle = Math.atan(tubeY(tb, x + 1, t) - y);
  return { x, y, len: w.len, r: w.r, angle, speed: w.speed, phase: w.phase, drift: 0 };
}

function pocketPath(g: CanvasRenderingContext2D, t: number, cx: number, cy: number, rx: number, ry: number, ph: number) {
  g.beginPath();
  for (let k = 0; k <= 72; k++) {
    const a = (k / 72) * Math.PI * 2;
    const f = 1 + 0.035 * Math.sin(3 * a + t * 0.6 + ph) + 0.025 * Math.sin(5 * a - t * 0.9 + ph);
    const x = cx + Math.cos(a) * rx * f;
    const y = cy + Math.sin(a) * ry * f;
    if (k) g.lineTo(x, y);
    else g.moveTo(x, y);
  }
  g.closePath();
}

// Dark fluid with a layered bright wall
function drawPocket(g: CanvasRenderingContext2D, t: number, cx: number, cy: number, rx: number, ry: number, ph: number) {
  // fluid makes the tissue behind it look brighter
  g.fillStyle = gray(255, 0.14);
  g.beginPath();
  g.ellipse(cx, cy + ry + 90, rx * 0.9, 110, 0, 0, Math.PI * 2);
  g.fill();

  pocketPath(g, t, cx, cy, rx, ry, ph);
  g.fillStyle = gray(8);
  g.fill();
  g.strokeStyle = gray(110);
  g.lineWidth = 16;
  g.stroke();
  g.strokeStyle = gray(200);
  g.lineWidth = 5;
  g.stroke();
}

// Grub body: tail first, head last
const PROFILE = [0.5, 0.64, 0.78, 0.88, 0.95, 1, 1, 0.97, 0.9];

function wormBody(w: Worm, t: number) {
  const n = PROFILE.length;
  const base = w.len / (n - 1);
  const s = t * w.speed + w.phase;
  const xs = [0];
  for (let i = 1; i < n; i++) xs.push(xs[i - 1] + base * (1 + 0.2 * Math.sin(s * 3 - i * 0.8)));
  const mid = xs[n - 1] / 2;
  return PROFILE.map((p, i) => ({
    x: xs[i] - mid,
    y: w.r * 0.45 * Math.sin(i * 0.75 - s * 2),
    rx: base * 0.7,
    ry: w.r * p,
  }));
}

// Where the worm is this frame: free worms wander a little, worms in a tube do not
function wormFrame(w: Worm, t: number) {
  return {
    x: w.x + 25 * w.drift * Math.sin(t * 0.25 * w.speed),
    y: w.y + 8 * w.drift * Math.sin(t * 0.6),
    a: w.angle + 0.05 * w.drift * Math.sin(t * 0.35),
  };
}

function drawWorm(g: CanvasRenderingContext2D, w: Worm, t: number) {
  const segs = wormBody(w, t);
  const n = segs.length;
  const s = t * w.speed + w.phase;
  const lw = Math.max(2, w.r * 0.12);
  const f = wormFrame(w, t);

  g.save();
  g.translate(f.x, f.y);
  g.rotate(f.a);
  g.lineCap = 'round';

  // legs
  g.strokeStyle = gray(200);
  g.lineWidth = lw;
  for (let i = 2; i < n; i++) {
    const sg = segs[i];
    const sw = Math.sin(s * 6 + i * 1.3);
    const kx = sg.x + sw * w.r * 0.35;
    const ky = sg.y + sg.ry + w.r * 0.35;
    g.beginPath();
    g.moveTo(sg.x, sg.y + sg.ry * 0.7);
    g.lineTo(kx, ky);
    g.lineTo(kx + w.r * 0.25 + sw * w.r * 0.2, ky + w.r * 0.3);
    g.stroke();
  }

  // segments
  for (let i = 0; i < n; i++) {
    const sg = segs[i];
    const p = segs[Math.max(0, i - 1)];
    const q = segs[Math.min(n - 1, i + 1)];
    g.save();
    g.translate(sg.x, sg.y);
    g.rotate(Math.atan2(q.y - p.y, q.x - p.x));
    const fill = g.createRadialGradient(0, -sg.ry * 0.2, 0, 0, 0, sg.ry);
    fill.addColorStop(0, gray(80));
    fill.addColorStop(1, gray(165));
    g.fillStyle = fill;
    g.strokeStyle = gray(230);
    g.lineWidth = lw;
    g.beginPath();
    g.ellipse(0, 0, sg.rx, sg.ry, 0, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    // bright hump on the back
    g.strokeStyle = gray(255);
    g.lineWidth = Math.max(2, w.r * 0.2);
    g.beginPath();
    g.ellipse(0, 0, sg.rx * 0.8, sg.ry * 0.92, 0, Math.PI * 1.2, Math.PI * 1.8);
    g.stroke();
    g.restore();
  }

  // head: jaws, antenna, eye
  const h = segs[n - 1];
  const fx = h.x + h.rx * 0.85;
  const open = 0.35 + 0.25 * Math.sin(s * 5);
  g.strokeStyle = gray(240);
  g.lineWidth = Math.max(2, w.r * 0.14);
  for (const d of [-1, 1]) {
    g.beginPath();
    g.moveTo(fx - w.r * 0.1, h.y + d * h.ry * 0.3);
    g.quadraticCurveTo(fx + w.r * 0.6, h.y + d * h.ry * (0.3 + open), fx + w.r * 0.55, h.y + d * h.ry * 0.05);
    g.stroke();
  }
  const wig = Math.sin(s * 4);
  g.lineWidth = lw;
  g.beginPath();
  g.moveTo(h.x + h.rx * 0.4, h.y - h.ry * 0.85);
  g.quadraticCurveTo(h.x + h.rx * 0.9, h.y - h.ry * (1.6 + 0.2 * wig), h.x + h.rx * (1.5 + 0.2 * wig), h.y - h.ry * 1.3);
  g.stroke();
  g.fillStyle = gray(15);
  g.beginPath();
  g.arc(h.x + h.rx * 0.35, h.y - h.ry * 0.3, w.r * 0.13, 0, Math.PI * 2);
  g.fill();
  g.restore();
}

// World position of a point given in the worm's local frame (same motion as drawWorm)
function wormToWorld(w: Worm, t: number, by: number, x: number, y: number): Pt {
  const f = wormFrame(w, t);
  return { x: f.x + x * Math.cos(f.a) - y * Math.sin(f.a), y: f.y + by + x * Math.sin(f.a) + y * Math.cos(f.a) };
}

function eggPos(e: Egg, t: number): Pt {
  return { x: e.x, y: e.y + 4 * Math.sin(t * 0.9 + e.phase) };
}

function drawEgg(g: CanvasRenderingContext2D, e: Egg, t: number) {
  const p = eggPos(e, t);
  g.save();
  g.translate(p.x, p.y);
  g.rotate(e.rot);
  g.fillStyle = gray(30);
  g.strokeStyle = gray(225);
  g.lineWidth = Math.max(3, e.ry * 0.22);
  g.beginPath();
  g.ellipse(0, 0, e.rx, e.ry, 0, 0, Math.PI * 2);
  g.fill();
  g.stroke();
  // curled larva inside, twitching
  const k = Math.sin(t * 2.2 + e.phase);
  g.strokeStyle = gray(175);
  g.lineWidth = e.ry * 0.35;
  g.lineCap = 'round';
  g.beginPath();
  g.arc(0, 0, e.ry * 0.42, 0.3 + 0.25 * k, Math.PI * 1.6 + 0.2 * k);
  g.stroke();
  g.restore();
}

function drawLiver(g: CanvasRenderingContext2D, t: number) {
  // organ outline: bright capsule on top, tapering tip on the right
  const top = (x: number) => 200 + 25 * Math.sin(x * 0.004);
  g.beginPath();
  g.moveTo(LV_X0, top(LV_X0));
  for (let x = LV_X0; x <= LV_X1 - 100; x += 20) g.lineTo(x, top(x));
  g.quadraticCurveTo(LV_X1, top(LV_X1) + 150, LV_X1 - 250, 720);
  g.lineTo(LV_X0, 720);
  g.closePath();
  g.fillStyle = gray(150, 0.35);
  g.fill();
  g.strokeStyle = gray(205);
  g.lineWidth = 4;
  g.stroke();
  // vessels pulse gently with the heartbeat
  vessels.forEach((v, i) => {
    const k = 1 + 0.04 * Math.sin(t * 7 + i);
    g.beginPath();
    g.ellipse(v.x, v.y, v.rx * k, v.ry * k, v.rot, 0, Math.PI * 2);
    g.fillStyle = gray(18);
    g.fill();
    if (v.wall) {
      g.strokeStyle = gray(200);
      g.lineWidth = 4;
      g.stroke();
    }
  });
}

function drawStomach(g: CanvasRenderingContext2D, t: number) {
  drawPocket(g, t, CX, CY, CRX, CRY, 0);
  for (const d of debris) {
    g.fillStyle = gray(d.v);
    g.beginPath();
    g.arc(d.x + 6 * Math.sin(t * 0.4 + d.ph), d.y + 4 * Math.cos(t * 0.5 + d.ph), d.r, 0, Math.PI * 2);
    g.fill();
  }
  for (const e of stomachEggs) drawEgg(g, e, t);
  drawWorm(g, stomachBaby, t);
  drawWorm(g, bigWorm, t);
}

const lumpPos = (l: (typeof lumps)[number], t: number): Pt => ({ x: l.x + 2 * Math.sin(t * 0.7 + l.x), y: l.y });

function drawChocolate(g: CanvasRenderingContext2D, t: number) {
  drawPocket(g, t, LX, LY, LRX, LRY, 1.5);
  const at = (l: (typeof lumps)[number]) => lumpPos(l, t);
  // sound cannot pass through the lumps, so a dark shadow falls below each one
  for (const l of lumps) {
    const p = at(l);
    const sh = g.createLinearGradient(0, p.y, 0, p.y + 450);
    sh.addColorStop(0, 'rgba(0,0,0,0.85)');
    sh.addColorStop(1, 'rgba(0,0,0,0.25)');
    g.fillStyle = sh;
    g.fillRect(p.x - 22, p.y, 44, 450);
  }
  g.fillStyle = gray(235);
  g.strokeStyle = gray(255);
  g.lineWidth = 3;
  for (const l of lumps) {
    const p = at(l);
    g.beginPath();
    l.pts.forEach((q, k) => (k ? g.lineTo(p.x + q.x, p.y + q.y) : g.moveTo(p.x + q.x, p.y + q.y)));
    g.closePath();
    g.fill();
    g.stroke();
  }
  for (const e of clutch) drawEgg(g, e, t);
  for (const w of chocoWorms) drawWorm(g, w, t);
}

function drawIntestines(g: CanvasRenderingContext2D, t: number) {
  // outer wall, bright lining, dark inside
  g.lineCap = 'round';
  for (const [w, v] of [
    [66, 115],
    [56, 205],
    [44, 12],
  ]) {
    g.strokeStyle = gray(v);
    g.lineWidth = w;
    for (const tb of tubes) {
      g.beginPath();
      for (let x = IX0; x <= IX1; x += 10) {
        const y = tubeY(tb, x, t);
        if (x === IX0) g.moveTo(x, y);
        else g.lineTo(x, y);
      }
      g.stroke();
    }
  }
  for (const w of tubeWorms) drawWorm(g, tubeWorm(w, t), t);
}

function drawScene(g: CanvasRenderingContext2D, t: number, by: number, c: Cam) {
  g.setTransform(LO, 0, 0, LO, 0, 0);
  g.fillStyle = '#000';
  g.fillRect(0, 0, W, H);

  // depth attenuation: bright near the probe, fading deeper
  const bg = g.createRadialGradient(AX, AY, R0, AX, AY, R1);
  bg.addColorStop(0, gray(175));
  bg.addColorStop(0.08, gray(125));
  bg.addColorStop(0.5, gray(95));
  bg.addColorStop(1, gray(35));
  g.fillStyle = bg;
  fanPath(g);
  g.fill();

  g.save();
  fanPath(g);
  g.clip();

  // abdominal wall layers stay under the probe; they only follow depth (vertical pan and zoom)
  for (const l of layers) {
    const r = PY - AY + (AY + l.r + by - c.y) * c.z;
    if (r < R0 - 20) continue; // above the fan when looking deep
    g.strokeStyle = gray(l.v);
    g.lineWidth = l.w * c.z;
    g.beginPath();
    g.arc(AX, AY, r + 2 * Math.sin(t * 0.7 + l.r), Math.PI / 2 + HALF + 0.1, Math.PI / 2 - HALF - 0.1, true);
    g.stroke();
  }

  g.translate(AX, PY);
  g.scale(c.z, c.z);
  g.translate(-c.x, -c.y + by);

  // skip what lies outside the fan
  const lo = c.x - 440 / c.z;
  const hi = c.x + 440 / c.z;
  const seen = (a: number, b: number) => b > lo && a < hi;
  for (const b of blobs) {
    if (!seen(b.x - b.rx, b.x + b.rx)) continue;
    g.fillStyle = gray(b.v, b.a);
    g.beginPath();
    g.ellipse(b.x, b.y, b.rx, b.ry, b.rot, 0, Math.PI * 2);
    g.fill();
  }
  if (seen(LV_X0, LV_X1)) drawLiver(g, t);
  if (seen(LX - LRX - 50, LX + LRX + 50)) drawChocolate(g, t);
  if (seen(CX - CRX - 30, CX + CRX + 30)) drawStomach(g, t);
  if (seen(IX0 - 50, IX1 + 50)) drawIntestines(g, t);
  g.restore();
}

// Tail end and head tip of a worm, in world coordinates
function wormSpan(w: Worm, t: number, by: number): [Pt, Pt] {
  const segs = wormBody(w, t);
  const h = segs[segs.length - 1];
  return [
    wormToWorld(w, t, by, segs[0].x - segs[0].rx, segs[0].y),
    wormToWorld(w, t, by, h.x + h.rx + w.r * 0.55, h.y),
  ];
}

function eggSpan(e: Egg, t: number, by: number): [Pt, Pt] {
  const p = eggPos(e, t);
  const ex = Math.cos(e.rot) * e.rx;
  const ey = Math.sin(e.rot) * e.rx;
  return [
    { x: p.x - ex, y: p.y - ey + by },
    { x: p.x + ex, y: p.y + ey + by },
  ];
}

function lumpSpan(l: (typeof lumps)[number], t: number, by: number): [Pt, Pt] {
  const p = lumpPos(l, t);
  const xs = l.pts.map((q) => q.x);
  return [
    { x: p.x + Math.min(...xs), y: p.y + by },
    { x: p.x + Math.max(...xs), y: p.y + by },
  ];
}

// What can be found in each area: the worm that gets a box and caliper 1, what caliper 2 measures,
// and the names shown for them
type Finding = {
  names: [string, string];
  x: number;
  worm: (t: number) => Worm;
  second: (t: number, by: number) => [Pt, Pt];
};
const findings: Finding[] = [
  { names: ['설탕벌레', '초콜릿 덩어리'], x: LX, worm: () => chocoWorms[0], second: (t, by) => lumpSpan(lumps[2], t, by) },
  { names: ['초코벌레', '초코벌레 알'], x: CX, worm: () => bigWorm, second: (t, by) => eggSpan(stomachEggs[0], t, by) },
  {
    names: ['과자벌레', '젤리벌레'],
    x: (IX0 + IX1) / 2,
    worm: (t) => tubeWorm(tubeWorms[2], t),
    second: (t, by) => wormSpan(tubeWorm(tubeWorms[0], t), t, by),
  },
];

function cross(g: CanvasRenderingContext2D, p: Pt) {
  g.beginPath();
  g.moveTo(p.x - 7, p.y);
  g.lineTo(p.x + 7, p.y);
  g.moveTo(p.x, p.y - 7);
  g.lineTo(p.x, p.y + 7);
  g.stroke();
}

function caliper(g: CanvasRenderingContext2D, a: Pt, b: Pt, n: string) {
  g.setLineDash([3, 4]);
  g.beginPath();
  g.moveTo(a.x, a.y);
  g.lineTo(b.x, b.y);
  g.stroke();
  g.setLineDash([]);
  cross(g, a);
  cross(g, b);
  g.fillText(n, a.x - 16, a.y - 8);
}

function drawOverlay(g: CanvasRenderingContext2D, t: number, by: number, vx: number, vw: number, c: Cam, found: number[]) {
  g.font = '15px Arial, Helvetica, sans-serif';
  g.lineWidth = 1.5;

  // depth scale follows vertical pan and zoom; labels get denser when zoomed in
  const right = vx + vw;
  const every = c.z >= 2 ? 1 : 5;
  g.fillStyle = '#d8d8d8';
  for (let cm = 0; cm <= DEPTH_CM; cm++) {
    const y = PY + (TOP + cm * CM - c.y) * c.z;
    if (y < TOP - 1 || y > BOTTOM + 1) continue;
    if (cm % every === 0) {
      g.fillRect(right - 50, y - 1, 12, 2);
      g.fillText(String(cm), right - 32, y + 5);
    } else {
      g.fillRect(right - 46, y - 1, 5, 2);
    }
  }
  const fy = PY + 20;
  g.beginPath();
  g.moveTo(right - 54, fy);
  g.lineTo(right - 64, fy - 6);
  g.lineTo(right - 64, fy + 6);
  g.closePath();
  g.fill();
  if (c.z > 1.01) g.fillText(`Zoom x${c.z.toFixed(1)}`, right - 170, 30);

  // probe orientation mark
  g.fillStyle = '#7fb8ff';
  g.beginPath();
  g.arc(AX - 120, 24, 5, 0, Math.PI * 2);
  g.fill();

  // world points on screen; measurements stay in real (world) centimetres
  const S = (p: Pt) => toScreen(c, p);
  const fade = (v: number) => Math.min(1, Math.max(0, v / 0.4));

  // each area's measurements appear one after another once its worm has been found
  // (found = seconds since then, below 0 if not found yet)
  const values = findings.map((f, i) => {
    if (found[i] < 1) return null;
    const a1 = fade(found[i] - 1);
    const a2 = fade(found[i] - 2.5);
    const w = f.worm(t);
    const [tail, tip] = wormSpan(w, t, by);
    const [m0, m1] = f.second(t, by);

    // marks on the image, cut to the fan
    g.save();
    fanPath(g);
    g.clip();
    const pts = wormBody(w, t).flatMap((sg) => [
      S(wormToWorld(w, t, by, sg.x - sg.rx, sg.y - sg.ry * 1.5)),
      S(wormToWorld(w, t, by, sg.x + sg.rx, sg.y + sg.ry + w.r * 0.7)),
    ]);
    pts.push(S(tip));
    const x0 = Math.min(...pts.map((p) => p.x)) - 14;
    const x1 = Math.max(...pts.map((p) => p.x)) + 14;
    const y0 = Math.min(...pts.map((p) => p.y)) - 14;
    const y1 = Math.max(...pts.map((p) => p.y)) + 14;
    g.globalAlpha = a1;
    g.strokeStyle = 'rgba(255,255,255,0.75)';
    g.setLineDash([6, 5]);
    g.strokeRect(x0, y0, x1 - x0, y1 - y0);
    g.setLineDash([]);
    g.fillStyle = '#fff';
    g.fillText(f.names[0], x0 + 2, y0 - 7);
    g.strokeStyle = g.fillStyle = '#ffe14d';
    caliper(g, S(tail), S(tip), '1');
    g.globalAlpha = a2;
    caliper(g, S(m0), S(m1), '2');
    g.restore();

    return {
      a1,
      a2,
      v: [Math.hypot(tip.x - tail.x, tip.y - tail.y) / CM, Math.hypot(m1.x - m0.x, m1.y - m0.y) / CM],
    };
  });

  // measurement box for the area in the middle of the screen (none over the liver)
  let k = 0;
  findings.forEach((f, i) => {
    if (Math.abs(f.x - c.x) < Math.abs(findings[k].x - c.x)) k = i;
  });
  const r = values[k];
  if (!r || Math.abs(findings[k].x - c.x) > 500) return;
  const names = findings[k].names;
  const nameW = Math.max(...names.map((n) => g.measureText(n).width));
  const valX = vx + 44 + nameW + 18;
  const boxW = valX + g.measureText('00.00 cm').width + 12 - (vx + 12);
  g.globalAlpha = r.a1;
  g.fillStyle = 'rgba(20,20,20,0.8)';
  g.fillRect(vx + 12, 12, boxW, r.a2 > 0 ? 58 : 34);
  g.fillStyle = '#ffe14d';
  r.v.forEach((v, i) => {
    const y = 36 + i * 24;
    g.globalAlpha = i ? r.a2 : r.a1;
    g.fillText(String(i + 1), vx + 22, y);
    g.fillText(names[i], vx + 44, y);
    g.fillText(`${v.toFixed(2)} cm`, valX, y);
  });
  g.globalAlpha = 1;
}

export function createScan(canvas: HTMLCanvasElement) {
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  const lo = document.createElement('canvas');
  lo.width = W * LO;
  lo.height = H * LO;
  const g = lo.getContext('2d')!;
  const noise = Array.from({ length: 4 }, () => makeNoise(Math.ceil((W + 60) / 3), Math.ceil((H + 60) / 1.6)));
  const foundAt = findings.map(() => -1); // scan time each area's worm first came near the middle of the screen

  return (t: number, c: Cam) => {
    const by = 5 * Math.sin(t * 0.9); // breathing
    drawScene(g, t, by, c);

    const vw = canvas.width;
    const vx = (W - vw) / 2;
    ctx.setTransform(1, 0, 0, 1, -vx, 0);
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, W, H);
    ctx.save();
    fanPath(ctx);
    ctx.clip();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(lo, 0, 0, W, H);
    // speckle grain
    const f = Math.floor(t * 15);
    ctx.globalCompositeOperation = 'multiply';
    ctx.drawImage(noise[f % noise.length], -30 + ((f * 7) % 5), -30 + by + ((f * 3) % 4), W + 60, H + 60);
    ctx.restore();

    findings.forEach((f, i) => {
      if (foundAt[i] >= 0) return;
      const p = toScreen(c, wormFrame(f.worm(t), t));
      if (Math.abs(p.x - AX) < 260 && p.y > TOP + 40 && p.y < BOTTOM - 40) foundAt[i] = t;
    });
    drawOverlay(
      ctx,
      t,
      by,
      vx,
      vw,
      c,
      foundAt.map((s) => (s < 0 ? -1 : t - s)),
    );
  };
}
