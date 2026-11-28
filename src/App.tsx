import { useEffect, useRef, useState } from 'react';
import Intro, { type Patient } from './Intro';
import { attachControls } from './controls';
import { createScan, homeCam, PORTRAIT_W, W, zoomCenter } from './scan';

const pad = (n: number) => String(n).padStart(2, '0');
const day = (d: Date) => `${d.getFullYear()}/${pad(d.getMonth() + 1)}/${pad(d.getDate())}`;
const time = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
const ID = `${day(new Date()).replaceAll('/', '')}-0417`;

const PARAMS = [
  ['Frq', '4.5 MHz'],
  ['Gn', '58'],
  ['D', '16.0 cm'],
  ['DR', '72'],
  ['FR', '27 Hz'],
  ['AO', '100 %'],
  ['SRI', '3'],
  ['CRI', '2'],
];

// Fullscreen: Android browsers and iPads have it (older iPads only with the webkit prefix).
// iPhones and some in-app browsers do not, so the button and F key are disabled there.
type WebkitDoc = Document & {
  webkitFullscreenEnabled?: boolean;
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => void;
};
const doc = document as WebkitDoc;
const root = document.documentElement as HTMLElement & { webkitRequestFullscreen?: () => void };
const canFullscreen = doc.fullscreenEnabled === true || doc.webkitFullscreenEnabled === true;
const isFullscreen = () => !!(doc.fullscreenElement ?? doc.webkitFullscreenElement);

function enterFullscreen() {
  // if the browser refuses, the scan just stays in the window
  if (root.requestFullscreen) root.requestFullscreen().catch(() => {});
  else root.webkitRequestFullscreen?.();
}

function toggleFullscreen() {
  if (!canFullscreen) return;
  if (!isFullscreen()) enterFullscreen();
  else if (doc.exitFullscreen) doc.exitFullscreen();
  else doc.webkitExitFullscreen?.();
}

// Opened from the home screen as an app, so there are no browser bars to hide
const standalone = matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches;
// iPadOS Safari reports itself as a Mac, so a Mac with touch is an iPad
const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
const fullscreenHint =
  canFullscreen || standalone
    ? undefined
    : isIOS
      ? "주소창 없이 보려면 Safari에서 공유 버튼을 누르고 '홈 화면에 추가'를 한 뒤, 홈 화면 아이콘으로 열어 주세요."
      : '주소창 없이 보려면 Chrome이나 삼성 인터넷으로 열어 주세요.';

const svg = {
  width: 16,
  height: 16,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
};

export default function App() {
  const [patient, setPatient] = useState<Patient | null>(null);
  const start = (p: Patient) => {
    // the start tap counts as a user gesture, so fullscreen is allowed here
    if (canFullscreen && !isFullscreen()) enterFullscreen();
    setPatient(p);
  };
  return patient ? (
    <Scanner patient={patient} />
  ) : (
    <Intro onStart={start} hint={fullscreenHint} />
  );
}

function Scanner({ patient }: { patient: Patient }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const frozenRef = useRef(false);
  const camRef = useRef(homeCam());
  const dirtyRef = useRef(false); // camera moved since the last draw
  const [now, setNow] = useState(() => new Date());
  const zoom = (f: number) => {
    zoomCenter(camRef.current, f);
    dirtyRef.current = true;
  };

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        e.preventDefault();
        frozenRef.current = !frozenRef.current;
      } else if (e.code === 'KeyF') {
        toggleFullscreen();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current!;
    const cam = camRef.current;
    const draw = createScan(canvas);
    const portrait = matchMedia('(orientation: portrait)');
    const detach = attachControls(canvas, cam, () => {
      dirtyRef.current = true;
    });
    let t = 0;
    let last = performance.now();
    let raf = 0;
    const loop = (ts: number) => {
      if (!frozenRef.current) {
        // the first frame's timestamp can be earlier than `last`, so keep the step non-negative
        t += Math.max(0, Math.min(ts - last, 100)) / 1000;
      }
      // a frozen frame still redraws when the probe moves or zooms
      if (!frozenRef.current || dirtyRef.current) {
        draw(t, cam);
        dirtyRef.current = false;
      }
      last = ts;
      raf = requestAnimationFrame(loop);
    };
    // resizing clears the canvas, so redraw right away (it may be frozen)
    const fit = () => {
      canvas.width = portrait.matches ? PORTRAIT_W : W;
      draw(t, cam);
    };
    fit();
    portrait.addEventListener('change', fit);
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      portrait.removeEventListener('change', fit);
      detach();
    };
  }, []);

  return (
    <div className="screen">
      <header className="top">
        <div>
          <b>{patient.name}</b>
          {patient.dob && <span>DOB {patient.dob}</span>}
          <span>ID {ID}</span>
        </div>
        <div>
          ABDOMEN<span>C5-1</span>
        </div>
        <div>
          MI 0.9<span>TIs 0.4</span>
        </div>
        <div>
          {day(now)}
          <span>{time(now)}</span>
        </div>
      </header>

      <main className="body">
        <aside className="side">
          <div className="mode">B</div>
          {PARAMS.map(([k, v]) => (
            <div className="row" key={k}>
              <span>{k}</span>
              <span>{v}</span>
            </div>
          ))}
          <div className="grayscale" />
        </aside>
        <div className="view">
          <canvas ref={canvasRef} />
        </div>
      </main>

      <footer className="bottom">
        <div className="tools">
          <button onClick={() => zoom(1 / 1.25)} aria-label="Zoom out">
            <svg {...svg}>
              <circle cx="11" cy="11" r="8" />
              <line x1="21" y1="21" x2="16.65" y2="16.65" />
              <line x1="8" y1="11" x2="14" y2="11" />
            </svg>
          </button>
          <button onClick={() => zoom(1.25)} aria-label="Zoom in">
            <svg {...svg}>
              <circle cx="11" cy="11" r="8" />
              <line x1="21" y1="21" x2="16.65" y2="16.65" />
              <line x1="11" y1="8" x2="11" y2="14" />
              <line x1="8" y1="11" x2="14" y2="11" />
            </svg>
          </button>
          {canFullscreen && (
            <button onClick={toggleFullscreen} aria-label="Fullscreen">
              <svg {...svg}>
                <path d="M8 3H5a2 2 0 0 0-2 2v3" />
                <path d="M21 8V5a2 2 0 0 0-2-2h-3" />
                <path d="M3 16v3a2 2 0 0 0 2 2h3" />
                <path d="M16 21h3a2 2 0 0 0 2-2v-3" />
              </svg>
            </button>
          )}
        </div>
      </footer>
    </div>
  );
}
