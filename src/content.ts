import type { ExtensionMessage, Point } from './types';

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
    zIndex: '2147483647',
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
    if (e.key === 'Escape') cleanup();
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
