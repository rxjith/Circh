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

interface SpeechRecognitionErrorEventLike {
  error?: string;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  abort?: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

interface CirchWindowState {
  __circhHudBound?: boolean;
  __circhHudDocked?: boolean;
  __circhLastSubmitted?: string;
  __circhPendingCaptureTimer?: number;
  __circhFrozenDataUrl?: string;
  __circhRedrawOverlay?: () => void;
}

const hudState = window as unknown as CirchWindowState;

function hideHud(): void {
  const host = document.getElementById(HUD_HOST_ID) as HTMLDivElement | null;
  if (host) host.style.display = 'none';
}

function clearPendingCaptureTimer(): void {
  if (hudState.__circhPendingCaptureTimer !== undefined) {
    window.clearTimeout(hudState.__circhPendingCaptureTimer);
    hudState.__circhPendingCaptureTimer = undefined;
  }
}

function setHudDocked(docked: boolean): void {
  hudState.__circhHudDocked = docked;
  if (docked) {
    clearPendingCaptureTimer();
    hideHud();
  }
}

function startVoiceSearch(opts: {
  input: HTMLInputElement;
  micBtn: HTMLButtonElement;
  statusText: HTMLSpanElement;
  onSearch: (query: string) => void;
  onStopLoading: () => void;
}): void {
  const { input, micBtn, statusText, onSearch, onStopLoading } = opts;
  const winObj = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  const SpeechRec = winObj.SpeechRecognition || winObj.webkitSpeechRecognition;

  if (!SpeechRec) {
    statusText.textContent = 'Voice search not supported here';
    return;
  }

  let retriedAfterPrompt = false;

  const launch = (): void => {
    const rec = new SpeechRec();
    rec.lang = navigator.language || 'en-US';
    rec.interimResults = false;
    rec.maxAlternatives = 1;

    statusText.textContent = 'Listening...';
    micBtn.textContent = '...';

    rec.onresult = (ev) => {
      const transcript = ev.results[0]?.[0]?.transcript?.trim() ?? '';
      input.value = transcript;
      if (transcript) {
        onSearch(transcript);
      } else {
        statusText.textContent = 'Heard nothing — try again';
        onStopLoading();
      }
    };

    rec.onerror = (ev) => {
      const code = ev?.error ?? 'unknown';
      if ((code === 'aborted' || code === 'audio-capture') && !retriedAfterPrompt) {
        retriedAfterPrompt = true;
        window.setTimeout(launch, 250);
        return;
      }

      onStopLoading();
      if (code === 'not-allowed' || code === 'service-not-allowed') {
        statusText.textContent = 'Mic blocked by site — use Dock or Tab';
      } else if (code === 'no-speech') {
        statusText.textContent = 'No speech detected';
      } else {
        statusText.textContent = `Mic error (${code})`;
      }
    };

    rec.onend = () => {
      micBtn.textContent = 'Mic';
    };

    try {
      rec.start();
    } catch {
      micBtn.textContent = 'Mic';
      onStopLoading();
      statusText.textContent = 'Mic could not start';
    }
  };

  if (navigator.mediaDevices?.getUserMedia) {
    void navigator.mediaDevices
      .getUserMedia({ audio: true })
      .then((stream) => {
        stream.getTracks().forEach((t) => t.stop());
        launch();
      })
      .catch(() => {
        launch();
      });
  } else {
    launch();
  }
}

function ensureHud(): {
  host: HTMLDivElement;
  frame: HTMLIFrameElement;
  statusText: HTMLSpanElement;
  openHud: (loadingText?: string) => void;
  setLoading: (active: boolean, message?: string) => void;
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
        if (hudState.__circhHudDocked) return;
        host!.style.display = 'flex';
        const st = shadow.getElementById('status-text') as HTMLSpanElement;
        if (loadingText) st.textContent = loadingText;
      },
      setLoading: (active, message) => toggleLoading(shadow, active, message),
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
      .subbar {
        display: flex; justify-content: space-between; align-items: center;
        padding: 6px 12px; font-size: 11px; color: #a89984; background: #222425;
      }
      .stage {
        position: relative; flex: 1; width: 100%; overflow: hidden; background: #141617;
      }
      iframe { width: 100%; height: 100%; border: 0; background: #141617; display: block; }
      .loader {
        position: absolute; inset: 0; display: none; flex-direction: column;
        align-items: center; justify-content: center; gap: 12px;
        background: #141617; color: #ebdbb2; z-index: 2;
      }
      .loader.active { display: flex; }
      .spinner {
        width: 28px; height: 28px; border-radius: 999px;
        border: 3px solid rgba(138, 180, 248, 0.22);
        border-top-color: #8ab4f8;
        animation: spin 0.8s linear infinite;
      }
      .loader-label { font-size: 12px; color: #d5c4a1; }
      @keyframes spin { to { transform: rotate(360deg); } }
    </style>
    <div class="wrap">
      <div class="bar">
        <div class="pill">
          <input id="q" type="text" placeholder="Search Google..." autocomplete="off" />
          <button id="mic" class="icon" title="Voice search">Mic</button>
        </div>
        <button id="dock" title="Open in Chrome side panel">Dock</button>
        <button id="close" title="Close (Esc)">x</button>
      </div>
      <div class="subbar">
        <span id="status-text">Circh HUD ready</span>
        <a id="open-tab" href="https://lens.google.com" target="_blank" rel="noopener noreferrer" style="color:#8ab4f8;text-decoration:none;">Tab</a>
      </div>
      <div class="stage">
        <div id="loader" class="loader active">
          <div class="spinner"></div>
          <div id="loader-label" class="loader-label">Waiting for selection...</div>
        </div>
        <iframe id="lens-frame" name="circh-hud-frame"></iframe>
      </div>
    </div>
  `;
  document.body.appendChild(host);

  const frame = shadow.getElementById('lens-frame') as HTMLIFrameElement;
  const statusText = shadow.getElementById('status-text') as HTMLSpanElement;
  const input = shadow.getElementById('q') as HTMLInputElement;
  const micBtn = shadow.getElementById('mic') as HTMLButtonElement;
  const dockBtn = shadow.getElementById('dock') as HTMLButtonElement;
  const closeBtn = shadow.getElementById('close') as HTMLButtonElement;

  frame.addEventListener('load', () => {
    if (!frame.src && !hudState.__circhLastSubmitted) return;
    toggleLoading(shadow, false);
    if (statusText.textContent?.includes('Uploading') || statusText.textContent?.includes('Searching')) {
      statusText.textContent = 'Results ready';
    }
  });

  const runTextSearch = (rawQuery: string): void => {
    const trimmed = rawQuery.trim();
    if (!trimmed) return;
    const url = `https://www.google.com/search?q=${encodeURIComponent(trimmed)}`;
    statusText.textContent = `Searching "${trimmed}"`;
    toggleLoading(shadow, true, `Searching "${trimmed}"...`);
    armLoadTimeout(shadow, statusText);
    frame.src = url;
  };

  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      runTextSearch(input.value);
    }
  });

  micBtn.addEventListener('click', () => {
    startVoiceSearch({
      input,
      micBtn,
      statusText,
      onSearch: runTextSearch,
      onStopLoading: () => toggleLoading(shadow, false),
    });
  });

  dockBtn.addEventListener('click', () => {
    setHudDocked(true);
    const msg: ExtensionMessage = { action: 'OPEN_SIDEPANEL' };
    chrome.runtime.sendMessage(msg).catch(() => {});
  });

  closeBtn.addEventListener('click', () => {
    clearPendingCaptureTimer();
    hideHud();
  });

  return {
    host,
    frame,
    statusText,
    openHud: (loadingText) => {
      if (hudState.__circhHudDocked) return;
      host!.style.display = 'flex';
      const st = shadow.getElementById('status-text') as HTMLSpanElement;
      if (loadingText) {
        st.textContent = loadingText;
        toggleLoading(shadow, true, loadingText);
      }
    },
    setLoading: (active, message) => toggleLoading(shadow, active, message),
    submitDataUrl: (dataUrl) => postToFrame(shadow, dataUrl),
  };
}

let loadTimeoutId: number | undefined;

function armLoadTimeout(shadow: ShadowRoot, statusText: HTMLSpanElement): void {
  window.clearTimeout(loadTimeoutId);
  loadTimeoutId = window.setTimeout(() => {
    toggleLoading(shadow, false);
    statusText.textContent = 'Frame slow or blocked — use Tab or Dock';
  }, 12000);
}

function toggleLoading(shadow: ShadowRoot, active: boolean, message?: string): void {
  const loader = shadow.getElementById('loader') as HTMLDivElement | null;
  const label = shadow.getElementById('loader-label') as HTMLDivElement | null;
  if (!active) {
    window.clearTimeout(loadTimeoutId);
  }
  if (label && message) {
    label.textContent = message;
  }
  if (loader) {
    loader.classList.toggle('active', active);
  }
}

async function postToFrame(shadow: ShadowRoot, dataUrl: string): Promise<void> {
  if (!dataUrl || dataUrl === hudState.__circhLastSubmitted) return;
  hudState.__circhLastSubmitted = dataUrl;

  const frame = shadow.getElementById('lens-frame') as HTMLIFrameElement;
  const statusText = shadow.getElementById('status-text') as HTMLSpanElement;
  statusText.textContent = 'Uploading crop to Lens...';
  toggleLoading(shadow, true, 'Getting Google Lens results...');
  armLoadTimeout(shadow, statusText);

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
}

function handleIncomingDataUrl(dataUrl: string): void {
  if (!dataUrl) return;
  clearPendingCaptureTimer();
  const hud = ensureHud();
  if (!hudState.__circhHudDocked) {
    hud.openHud('Getting Google Lens results...');
  }
  void hud.submitDataUrl(dataUrl);
}

if (!hudState.__circhHudBound) {
  hudState.__circhHudBound = true;

  chrome.runtime.onMessage.addListener((msg: ExtensionMessage) => {
    if (msg.action === 'FREEZE_FRAME' && msg.dataUrl) {
      hudState.__circhFrozenDataUrl = msg.dataUrl;
      hudState.__circhRedrawOverlay?.();
    } else if (msg.action === 'HUD_SHOW') {
      clearPendingCaptureTimer();
      if (!hudState.__circhHudDocked) {
        ensureHud().openHud('Getting Google Lens results...');
      }
    } else if (msg.action === 'UPDATE_LENS' && msg.dataUrl) {
      handleIncomingDataUrl(msg.dataUrl);
    } else if (msg.action === 'HUD_DOCKED') {
      setHudDocked(true);
    }
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes[STORAGE_KEY]?.newValue) {
      handleIncomingDataUrl(changes[STORAGE_KEY].newValue as string);
    }
  });
}

(() => {
  if (document.getElementById('circh-overlay')) return;

  clearPendingCaptureTimer();
  hideHud();
  hudState.__circhFrozenDataUrl = undefined;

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
    backgroundColor: '#141617',
  });
  document.body.appendChild(canvas);

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    canvas.remove();
    return;
  }

  let drawing = false;
  let points: Point[] = [];
  let frozenImg: HTMLImageElement | null = null;

  const drawStrokePath = (): void => {
    if (points.length === 0) return;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y);
    for (let i = 1; i < points.length; i++) {
      ctx.lineTo(points[i].x, points[i].y);
    }
    ctx.strokeStyle = '#8ab4f8';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.shadowColor = '#4285f4';
    ctx.shadowBlur = 12;
    ctx.stroke();
    ctx.restore();
  };

  const renderOverlay = (): void => {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (frozenImg && frozenImg.complete && frozenImg.naturalWidth > 0) {
      ctx.drawImage(frozenImg, 0, 0, canvas.width, canvas.height);
    }
    ctx.fillStyle = 'rgba(0, 0, 0, 0.25)';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    drawStrokePath();
  };

  const syncFrozenImage = (): void => {
    const src = hudState.__circhFrozenDataUrl;
    if (!src) {
      renderOverlay();
      return;
    }
    const img = new Image();
    img.onload = () => {
      frozenImg = img;
      renderOverlay();
    };
    img.src = src;
  };

  hudState.__circhRedrawOverlay = syncFrozenImage;
  renderOverlay();

  const cleanup = (): void => {
    hudState.__circhRedrawOverlay = undefined;
    window.removeEventListener('keydown', onKeyDown);
    canvas.remove();
  };

  const onKeyDown = (e: KeyboardEvent): void => {
    if (e.key === 'Escape') {
      cleanup();
      clearPendingCaptureTimer();
      hideHud();
    }
  };

  canvas.addEventListener('mousedown', (e: MouseEvent) => {
    hideHud();
    drawing = true;
    points = [{ x: e.clientX, y: e.clientY }];
    renderOverlay();
  });

  canvas.addEventListener('mousemove', (e: MouseEvent) => {
    if (!drawing) return;
    points.push({ x: e.clientX, y: e.clientY });
    renderOverlay();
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

    setHudDocked(false);
    hideHud();

    hudState.__circhPendingCaptureTimer = window.setTimeout(() => {
      hudState.__circhPendingCaptureTimer = undefined;
      if (!hudState.__circhHudDocked) {
        ensureHud().openHud('Getting Google Lens results...');
      }
    }, 1500);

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
