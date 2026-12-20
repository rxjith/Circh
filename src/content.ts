import type { ExtensionMessage, Point } from './types';

const STORAGE_KEY = 'croppedDataUrl';
const HUD_HOST_ID = 'circh-hud-host';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function ensureHud(): {
  host: HTMLDivElement;
  frame: HTMLIFrameElement;
  statusText: HTMLSpanElement;
  openHud: (loadingText?: string) => void;
  submitDataUrl: (dataUrl: string) => Promise<void>;
} {
  let host = document.getElementById(HUD_HOST_ID) as HTMLDivElement | null;
  if (host && host.shadowRoot) {
    const shadow = host.shadowRoot;
    return {
      host,
      frame: shadow.getElementById('lens-frame') as HTMLIFrameElement,
      statusText: shadow.getElementById('status-text') as HTMLSpanElement,
      openHud: (loadingText) => {
        host!.style.display = 'flex';
        const st = shadow.getElementById('status-text') as HTMLSpanElement;
        if (loadingText) st.textContent = loadingText;
      },
      submitDataUrl: (dataUrl) => postToFrame(shadow, dataUrl),
    };
  }

  host = document.createElement('div');
  host.id = HUD_HOST_ID;
  Object.assign(host.style, {
    position: 'fixed',
    right: '16px',
    bottom: '16px',
    width: '390px',
    maxWidth: 'calc(100vw - 32px)',
    height: '560px',
    maxHeight: 'calc(100vh - 32px)',
    zIndex: '2147483647',
    display: 'none',
    flexDirection: 'column',
    borderRadius: '18px',
    overflow: 'hidden',
    boxShadow: '0 18px 48px rgba(0, 0, 0, 0.55)',
    border: '1px solid rgba(255, 255, 255, 0.12)',
    background: '#1d2021',
  });

  const shadow = host.attachShadow({ mode: 'open' });
  shadow.innerHTML = `
    <style>
      :host { all: initial; font-family: system-ui, -apple-system, sans-serif; color: #ebdbb2; }
      .wrap { display: flex; flex-direction: column; height: 100%; background: #1d2021; }
      .bar {
        display: flex; align-items: center; gap: 8px; padding: 10px 12px;
        background: #282828; border-bottom: 1px solid #3c3836;
      }
      .pill {
        flex: 1; display: flex; align-items: center; gap: 6px;
        background: #1d2021; border: 1px solid #504945; border-radius: 999px;
        padding: 4px 10px;
      }
      .pill input {
        flex: 1; min-width: 0; border: 0; background: transparent;
        color: #ebdbb2; font-size: 13px; outline: none;
      }
      button {
        border: 0; background: #3c3836; color: #ebdbb2; border-radius: 999px;
        padding: 6px 9px; font-size: 12px; cursor: pointer;
      }
      button:hover:not(:disabled) { background: #504945; }
      button.icon { padding: 4px 8px; background: transparent; }
      button.soon {
        opacity: 0.6; cursor: not-allowed; font-size: 10px;
        background: #32302f; color: #a89984; padding: 3px 7px;
      }
      .subbar {
        display: flex; justify-content: space-between; align-items: center;
        padding: 6px 12px; font-size: 11px; color: #a89984; background: #222425;
      }
      iframe { flex: 1; width: 100%; border: 0; background: #141617; }
    </style>
    <div class="wrap">
      <div class="bar">
        <div class="pill">
          <input id="q" type="text" placeholder="Search Google..." autocomplete="off" />
          <button id="mic" class="icon" title="Voice search">Mic</button>
          <button id="song" class="soon" disabled title="Song search coming soon">Song · Soon</button>
        </div>
        <button id="dock" title="Open in Chrome side panel">Dock</button>
        <button id="close" title="Close (Esc)">x</button>
      </div>
      <div class="subbar">
        <span id="status-text">Circh HUD ready</span>
        <a id="open-tab" href="https://lens.google.com" target="_blank" rel="noopener noreferrer" style="color:#8ab4f8;text-decoration:none;">Tab</a>
      </div>
      <iframe id="lens-frame" name="circh-hud-frame"></iframe>
    </div>
  `;
  document.body.appendChild(host);

  const frame = shadow.getElementById('lens-frame') as HTMLIFrameElement;
  const statusText = shadow.getElementById('status-text') as HTMLSpanElement;
  const input = shadow.getElementById('q') as HTMLInputElement;
  const micBtn = shadow.getElementById('mic') as HTMLButtonElement;
  const dockBtn = shadow.getElementById('dock') as HTMLButtonElement;
  const closeBtn = shadow.getElementById('close') as HTMLButtonElement;

  const runTextSearch = (rawQuery: string): void => {
    const trimmed = rawQuery.trim();
    if (!trimmed) return;
    frame.src = `https://www.google.com/search?q=${encodeURIComponent(trimmed)}`;
    statusText.textContent = `Searching "${trimmed}"`;
  };

  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      runTextSearch(input.value);
    }
  });

  micBtn.addEventListener('click', () => {
    const winObj = window as unknown as {
      SpeechRecognition?: SpeechRecognitionCtor;
      webkitSpeechRecognition?: SpeechRecognitionCtor;
    };
    const SpeechRec = winObj.SpeechRecognition || winObj.webkitSpeechRecognition;
    if (!SpeechRec) {
      statusText.textContent = 'Voice search unavailable on this page';
      return;
    }

    const rec = new SpeechRec();
    rec.lang = navigator.language || 'en-US';
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    statusText.textContent = 'Listening...';
    micBtn.textContent = '...';

    rec.onresult = (ev) => {
      const transcript = ev.results[0]?.[0]?.transcript ?? '';
      input.value = transcript;
      runTextSearch(transcript);
    };
    rec.onerror = () => {
      statusText.textContent = 'Mic capture failed';
    };
    rec.onend = () => {
      micBtn.textContent = 'Mic';
    };
    rec.start();
  });

  dockBtn.addEventListener('click', () => {
    const msg: ExtensionMessage = { action: 'OPEN_SIDEPANEL' };
    chrome.runtime.sendMessage(msg).catch(() => {});
  });

  closeBtn.addEventListener('click', () => {
    host!.style.display = 'none';
  });

  return {
    host,
    frame,
    statusText,
    openHud: (loadingText) => {
      host!.style.display = 'flex';
      if (loadingText) statusText.textContent = loadingText;
    },
    submitDataUrl: (dataUrl) => postToFrame(shadow, dataUrl),
  };
}

let lastSubmitted = '';

async function postToFrame(shadow: ShadowRoot, dataUrl: string): Promise<void> {
  if (!dataUrl || dataUrl === lastSubmitted) return;
  lastSubmitted = dataUrl;

  const frame = shadow.getElementById('lens-frame') as HTMLIFrameElement;
  const statusText = shadow.getElementById('status-text') as HTMLSpanElement;
  statusText.textContent = 'Uploading crop to Lens...';

  const blob = await (await fetch(dataUrl)).blob();
  const file = new File([blob], 'capture.png', { type: 'image/png' });

  const dt = new DataTransfer();
  dt.items.add(file);

  const form = document.createElement('form');
  form.method = 'POST';
  form.action = 'https://lens.google.com/v3/upload';
  form.enctype = 'multipart/form-data';
  form.target = frame.name;

  const fileInput = document.createElement('input');
  fileInput.type = 'file';
  fileInput.name = 'encoded_image';
  fileInput.files = dt.files;

  form.appendChild(fileInput);
  document.body.appendChild(form);
  form.submit();
  form.remove();

  statusText.textContent = 'Lens results';
}

const win = window as unknown as { __circhHudBound?: boolean };
if (!win.__circhHudBound) {
  win.__circhHudBound = true;

  chrome.runtime.onMessage.addListener((msg: ExtensionMessage) => {
    if (msg.action === 'UPDATE_LENS' && msg.dataUrl) {
      const hud = ensureHud();
      hud.openHud();
      void hud.submitDataUrl(msg.dataUrl);
    }
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes[STORAGE_KEY]?.newValue) {
      const hud = ensureHud();
      hud.openHud();
      void hud.submitDataUrl(changes[STORAGE_KEY].newValue as string);
    }
  });
}

(() => {
  if (document.getElementById('circh-overlay')) return;

  const canvas: HTMLCanvasElement = document.createElement('canvas');
  canvas.id = 'circh-overlay';
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
  Object.assign(canvas.style, {
    position: 'fixed',
    top: '0',
    left: '0',
    width: '100vw',
    height: '100vh',
    zIndex: '2147483646',
    cursor: 'crosshair',
    backgroundColor: 'rgba(0, 0, 0, 0.25)',
  });
  document.body.appendChild(canvas);

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    canvas.remove();
    return;
  }

  let drawing = false;
  let points: Point[] = [];

  const cleanup = (): void => {
    window.removeEventListener('keydown', onKeyDown);
    canvas.remove();
  };

  const onKeyDown = (e: KeyboardEvent): void => {
    if (e.key === 'Escape') {
      cleanup();
      const host = document.getElementById(HUD_HOST_ID) as HTMLDivElement | null;
      if (host) host.style.display = 'none';
    }
  };

  canvas.addEventListener('mousedown', (e: MouseEvent) => {
    drawing = true;
    points = [{ x: e.clientX, y: e.clientY }];
    ctx.beginPath();
    ctx.moveTo(e.clientX, e.clientY);
    ctx.strokeStyle = '#8ab4f8';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.shadowColor = '#4285f4';
    ctx.shadowBlur = 12;
  });

  canvas.addEventListener('mousemove', (e: MouseEvent) => {
    if (!drawing) return;
    points.push({ x: e.clientX, y: e.clientY });
    ctx.lineTo(e.clientX, e.clientY);
    ctx.stroke();
  });

  canvas.addEventListener('mouseup', () => {
    if (!drawing) return;
    drawing = false;

    const xs = points.map((p) => p.x);
    const ys = points.map((p) => p.y);
    const minX = Math.max(0, Math.min(...xs));
    const minY = Math.max(0, Math.min(...ys));
    const maxX = Math.min(window.innerWidth, Math.max(...xs));
    const maxY = Math.min(window.innerHeight, Math.max(...ys));
    const lasso = points.slice();

    canvas.style.display = 'none';
    cleanup();

    if (maxX - minX < 10 || maxY - minY < 10) return;

    const hud = ensureHud();
    hud.openHud('Capturing selection...');

    const msg: ExtensionMessage = {
      action: 'CAPTURE_AND_SEARCH',
      rect: {
        x: minX,
        y: minY,
        width: maxX - minX,
        height: maxY - minY,
        dpr: window.devicePixelRatio || 1,
        lasso,
      },
    };

    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        chrome.runtime.sendMessage(msg).catch(() => {});
      });
    });
  });

  window.addEventListener('keydown', onKeyDown);
})();
