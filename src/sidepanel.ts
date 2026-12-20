import type { ExtensionMessage } from './types';

const frame = document.getElementById('lens-frame') as HTMLIFrameElement | null;
const statusEl = document.getElementById('status');

let lastSubmittedDataUrl: string | undefined;

function clearBadge(): void {
  chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
    const tabId = tabs[0]?.id;
    if (tabId !== undefined) {
      void chrome.action.setBadgeText({ tabId, text: '' });
    }
  });
}

async function submitImageToFrame(dataUrl: string | undefined): Promise<void> {
  if (!dataUrl || !frame || !statusEl) return;
  if (dataUrl === lastSubmittedDataUrl) return;
  lastSubmittedDataUrl = dataUrl;

  statusEl.style.height = 'auto';
  statusEl.style.padding = '8px 12px';
  statusEl.style.display = 'flex';
  statusEl.style.justifyContent = 'space-between';
  statusEl.style.alignItems = 'center';
  statusEl.style.borderBottom = '1px solid #3c3836';
  statusEl.innerHTML = `<span style="font-size:12px;">Google Lens</span>`;

  frame.style.display = 'block';
  frame.style.height = 'calc(100% - 34px)';

  const blob = await (await fetch(dataUrl)).blob();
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

  clearBadge();
}

chrome.storage.local.get('croppedDataUrl', (result: { croppedDataUrl?: string }) => {
  void submitImageToFrame(result.croppedDataUrl);
});

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName === 'local' && changes.croppedDataUrl?.newValue) {
    void submitImageToFrame(changes.croppedDataUrl.newValue as string);
  }
});

chrome.runtime.onMessage.addListener((msg: ExtensionMessage) => {
  if (msg.action === 'UPDATE_LENS') {
    void submitImageToFrame(msg.dataUrl);
  }
});
