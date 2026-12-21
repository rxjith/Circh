import type { ExtensionMessage } from './types';

const frame = document.getElementById('lens-frame') as HTMLIFrameElement | null;
const statusEl = document.getElementById('status');

let lastSubmittedDataUrl: string | undefined;
let submitting = false;

function clearBadge(): void {
  chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
    const tabId = tabs[0]?.id;
    if (tabId !== undefined) {
      chrome.action.setBadgeText({ tabId, text: '' }, () => {
        void chrome.runtime.lastError;
      });
    }
  });
}

function clearStoredCrop(): void {
  chrome.storage.local.remove('croppedDataUrl', () => {
    void chrome.runtime.lastError;
  });
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function renderHeader(label: string, externalUrl?: string): void {
  if (!statusEl) return;
  statusEl.style.height = 'auto';
  statusEl.style.padding = '8px 12px';
  statusEl.style.display = 'flex';
  statusEl.style.justifyContent = 'space-between';
  statusEl.style.alignItems = 'center';
  statusEl.style.borderBottom = '1px solid #3c3836';

  const safeLabel = escapeHtml(label);
  const linkHtml = externalUrl
    ? `<a href="${escapeHtml(externalUrl)}" target="_blank" rel="noopener noreferrer" style="font-size:11px;color:#8ab4f8;text-decoration:none;">Tab</a>`
    : '';
  statusEl.innerHTML = `<span style="font-size:12px;color:#ebdbb2;">${safeLabel}</span>${linkHtml}`;
}

export function searchTextInPanel(query: string): void {
  const trimmed = query.trim();
  if (!trimmed || !frame) return;

  const url = `https://www.google.com/search?q=${encodeURIComponent(trimmed)}`;
  renderHeader(`Search: ${trimmed}`, url);
  frame.style.display = 'block';
  frame.style.height = 'calc(100% - 36px)';
  frame.src = url;
}

async function submitImageToFrame(dataUrl: string | undefined): Promise<void> {
  if (!dataUrl || !frame || !statusEl) return;
  if (dataUrl === lastSubmittedDataUrl || submitting) return;

  submitting = true;

  try {
    renderHeader('Google Lens', 'https://lens.google.com');
    frame.style.display = 'block';
    frame.style.height = 'calc(100% - 36px)';

    const response = await fetch(dataUrl);
    if (!response.ok) {
      throw new Error(`Failed to read capture data URL: ${response.status}`);
    }

    const blob = await response.blob();
    const file = new File([blob], 'capture.png', { type: 'image/png' });

    const dt = new DataTransfer();
    dt.items.add(file);

    const form = document.createElement('form');
    form.method = 'POST';
    form.action = 'https://lens.google.com/v3/upload';
    form.enctype = 'multipart/form-data';
    form.target = frame.name;

    const input = document.createElement('input');
    input.type = 'file';
    input.name = 'encoded_image';
    input.files = dt.files;

    form.appendChild(input);
    document.body.appendChild(form);
    form.submit();
    form.remove();

    lastSubmittedDataUrl = dataUrl;
    clearStoredCrop();
    clearBadge();
  } catch (err) {
    console.warn('[Circh] Lens upload failed:', err);
    renderHeader('Lens upload failed', 'https://lens.google.com');
  } finally {
    submitting = false;
  }
}

window.addEventListener('pagehide', () => {
  lastSubmittedDataUrl = undefined;
});

chrome.storage.local.get('croppedDataUrl', (result: { croppedDataUrl?: string }) => {
  if (chrome.runtime.lastError) return;
  void submitImageToFrame(result.croppedDataUrl);
});

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName === 'local' && typeof changes.croppedDataUrl?.newValue === 'string') {
    void submitImageToFrame(changes.croppedDataUrl.newValue);
  }
});

chrome.runtime.onMessage.addListener((msg: ExtensionMessage) => {
  if (msg.action === 'UPDATE_LENS') {
    void submitImageToFrame(msg.dataUrl);
  } else if (msg.action === 'SEARCH_TEXT' && msg.query) {
    searchTextInPanel(msg.query);
  }
});
