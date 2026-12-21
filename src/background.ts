import type { CropRect, ExtensionMessage } from './types';

interface FrozenFrame {
  dataUrl: string;
  capturedAt: number;
}

const frozenFrames = new Map<number, FrozenFrame>();
const FROZEN_TTL_MS = 30_000;

async function triggerFrozenOverlay(tab: chrome.tabs.Tab | undefined): Promise<void> {
  if (!tab?.id || tab.windowId === undefined) return;
  const tabId = tab.id;

  let frozenDataUrl: string | undefined;
  try {
    frozenDataUrl = await chrome.tabs.captureVisibleTab(tab.windowId, { format: 'png' });
    frozenFrames.set(tabId, { dataUrl: frozenDataUrl, capturedAt: Date.now() });
  } catch {

  }

  await chrome.scripting.executeScript({
    target: { tabId },
    files: ['content.js'],
  });

  if (frozenDataUrl) {
    const msg: ExtensionMessage = { action: 'FREEZE_FRAME', dataUrl: frozenDataUrl };
    chrome.tabs.sendMessage(tabId, msg).catch(() => {});
  }
}

async function setBadge(tabId: number, text: string, color = '#4285f4'): Promise<void> {
  try {
    await chrome.action.setBadgeText({ tabId, text });
    if (text) {
      await chrome.action.setBadgeBackgroundColor({ tabId, color });
    }
  } catch {

  }
}

chrome.action.onClicked.addListener((tab) => {
  if (tab.id !== undefined) {
    void chrome.sidePanel.open({ tabId: tab.id }).catch(() => {});
  }
  void triggerFrozenOverlay(tab);
});

chrome.commands.onCommand.addListener(async (command) => {
  console.log('Circh command fired:', command);
  if (command === 'start-circle') {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    await triggerFrozenOverlay(tab);
  }
});

chrome.runtime.onMessage.addListener((msg: ExtensionMessage, sender, sendResponse) => {
  if (msg.action === 'CAPTURE_AND_SEARCH' && sender.tab) {
    void handleCapture(msg.rect, sender.tab).finally(() => {
      try {
        sendResponse({ ok: true });
      } catch {

      }
    });
    return true;
  }

  if (msg.action === 'OPEN_SIDEPANEL' && sender.tab?.id !== undefined) {
    const tabId = sender.tab.id;
    void chrome.sidePanel
      .open({ tabId })
      .then(() => {
        void setBadge(tabId, '');
        const dockedMsg: ExtensionMessage = { action: 'HUD_DOCKED' };
        chrome.tabs.sendMessage(tabId, dockedMsg).catch(() => {});
      })
      .catch(() => {});
    return false;
  }

  return false;
});

async function handleCapture(rect: CropRect, tab: chrome.tabs.Tab): Promise<void> {
  if (!tab.id) return;
  const tabId = tab.id;

  try {
    await chrome.storage.local.set({ lensLoading: true });
    await setBadge(tabId, '...', '#8ab4f8');

    const cached = frozenFrames.get(tabId);
    frozenFrames.delete(tabId);

    const isFresh = cached && Date.now() - cached.capturedAt < FROZEN_TTL_MS;
    let dataUrl = isFresh ? cached.dataUrl : '';

    if (!dataUrl) {
      await new Promise((resolve) => setTimeout(resolve, 50));
      dataUrl = await chrome.tabs.captureVisibleTab(tab.windowId, { format: 'png' });
    }

    const showMsg: ExtensionMessage = { action: 'HUD_SHOW' };
    chrome.tabs.sendMessage(tabId, showMsg).catch(() => {});

    const fullBlob = await (await fetch(dataUrl)).blob();
    const bitmap = await createImageBitmap(fullBlob);

    const sx = Math.max(0, Math.round(rect.x * rect.dpr));
    const sy = Math.max(0, Math.round(rect.y * rect.dpr));
    const sw = Math.max(1, Math.round(rect.width * rect.dpr));
    const sh = Math.max(1, Math.round(rect.height * rect.dpr));

    const offscreen = new OffscreenCanvas(sw, sh);
    const ctx = offscreen.getContext('2d');
    if (!ctx) throw new Error('Could not initialize OffscreenCanvas 2D context');

    ctx.drawImage(bitmap, sx, sy, sw, sh, 0, 0, sw, sh);
    bitmap.close();

    if (rect.lasso && rect.lasso.length >= 3) {
      const mask = new OffscreenCanvas(sw, sh);
      const mctx = mask.getContext('2d');
      if (mctx) {
        mctx.save();
        mctx.fillStyle = '#000000';
        mctx.filter = 'blur(6px)';
        mctx.beginPath();
        rect.lasso.forEach((pt, i) => {
          const mx = (pt.x - rect.x) * rect.dpr;
          const my = (pt.y - rect.y) * rect.dpr;
          if (i === 0) mctx.moveTo(mx, my);
          else mctx.lineTo(mx, my);
        });
        mctx.closePath();
        mctx.fill();
        mctx.restore();

        const composited = new OffscreenCanvas(sw, sh);
        const cctx = composited.getContext('2d');
        if (cctx) {
          cctx.fillStyle = '#1d2021';
          cctx.fillRect(0, 0, sw, sh);

          const cutout = new OffscreenCanvas(sw, sh);
          const cutCtx = cutout.getContext('2d');
          if (cutCtx) {
            cutCtx.drawImage(offscreen, 0, 0);
            cutCtx.globalCompositeOperation = 'destination-in';
            cutCtx.drawImage(mask, 0, 0);
            cctx.drawImage(cutout, 0, 0);
          }

          ctx.globalCompositeOperation = 'copy';
          ctx.drawImage(composited, 0, 0);
          ctx.globalCompositeOperation = 'source-over';
        }
      }
    }

    const croppedBlob = await offscreen.convertToBlob({ type: 'image/png' });

    const arrayBuffer = await croppedBlob.arrayBuffer();
    const bytes = new Uint8Array(arrayBuffer);
    let binary = '';
    for (let i = 0; i < bytes.byteLength; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    const croppedDataUrl = `data:image/png;base64,${btoa(binary)}`;

    await chrome.storage.local.set({ croppedDataUrl, lensLoading: false });
    await setBadge(tabId, '1', '#4285f4');

    const updateMsg: ExtensionMessage = { action: 'UPDATE_LENS', dataUrl: croppedDataUrl };
    chrome.runtime.sendMessage(updateMsg).catch(() => {});
  } catch (err) {
    await chrome.storage.local.set({ lensLoading: false }).catch(() => {});
    await setBadge(tabId, '!', '#ea4335');
    chrome.tabs.sendMessage(tabId, { action: 'HUD_SHOW' } as ExtensionMessage).catch(() => {});
    console.error('Circh capture failed:', err);
  }
}
