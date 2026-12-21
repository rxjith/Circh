import type { ExtensionMessage, Point } from './types';

interface CirchWindowState {
  __circhFreezeBound?: boolean;
  __circhFrozenDataUrl?: string;
  __circhRedrawOverlay?: () => void;
}

const state = window as unknown as CirchWindowState;

if (!state.__circhFreezeBound) {
  state.__circhFreezeBound = true;
  chrome.runtime.onMessage.addListener((msg: ExtensionMessage) => {
    if (msg.action === 'FREEZE_FRAME' && msg.dataUrl) {
      state.__circhFrozenDataUrl = msg.dataUrl;
      state.__circhRedrawOverlay?.();
    }
  });
}

(() => {
  if (document.getElementById('circh-overlay')) return;

  state.__circhFrozenDataUrl = undefined;

  const dpr = window.devicePixelRatio || 1;
  const cssW = window.innerWidth;
  const cssH = window.innerHeight;

  const canvas: HTMLCanvasElement = document.createElement('canvas');
  canvas.id = 'circh-overlay';
  canvas.width = Math.round(cssW * dpr);
  canvas.height = Math.round(cssH * dpr);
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

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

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
    ctx.clearRect(0, 0, cssW, cssH);
    if (frozenImg && frozenImg.complete && frozenImg.naturalWidth > 0) {
      ctx.drawImage(frozenImg, 0, 0, cssW, cssH);
    }
    ctx.fillStyle = 'rgba(0, 0, 0, 0.25)';
    ctx.fillRect(0, 0, cssW, cssH);
    drawStrokePath();
  };

  const syncFrozenImage = (): void => {
    const src = state.__circhFrozenDataUrl;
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

  state.__circhRedrawOverlay = syncFrozenImage;
  renderOverlay();

  const cleanup = (): void => {
    state.__circhRedrawOverlay = undefined;
    window.removeEventListener('keydown', onKeyDown);
    canvas.remove();
  };

  const onKeyDown = (e: KeyboardEvent): void => {
    if (e.key === 'Escape') cleanup();
  };

  canvas.addEventListener('mousedown', (e: MouseEvent) => {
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
    const maxX = Math.min(cssW, Math.max(...xs));
    const maxY = Math.min(cssH, Math.max(...ys));
    const lasso = points.slice();

    canvas.style.display = 'none';
    cleanup();

    if (maxX - minX < 10 || maxY - minY < 10) return;

    const msg: ExtensionMessage = {
      action: 'CAPTURE_AND_SEARCH',
      rect: {
        x: minX,
        y: minY,
        width: maxX - minX,
        height: maxY - minY,
        dpr,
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
