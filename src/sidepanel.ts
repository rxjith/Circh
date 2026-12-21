import type { ExtensionMessage } from './types';

const frame = document.getElementById('lens-frame') as HTMLIFrameElement | null;
const statusEl = document.getElementById('status');

let lastSubmittedDataUrl: string | undefined;
let submitting = false;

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
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function clearBadge(): void {
  chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
    const tabId = tabs[0]?.id;
    if (tabId !== undefined) {
      void chrome.action.setBadgeText({ tabId, text: '' }).catch(() => {});
    }
  });
}

function renderHeader(label: string): void {
  if (!statusEl) return;
  statusEl.style.height = 'auto';
  statusEl.style.padding = '8px 12px';
  statusEl.style.display = 'flex';
  statusEl.style.justifyContent = 'space-between';
  statusEl.style.alignItems = 'center';
  statusEl.style.borderBottom = '1px solid #3c3836';
  statusEl.innerHTML = `<span style="font-size:12px;color:#ebdbb2;">${label}</span>`;
}

export async function startSidepanelVoiceSearch(
  onTranscript: (text: string) => void,
  onStatus: (msg: string) => void,
): Promise<void> {
  const winObj = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  const SpeechRec = winObj.SpeechRecognition || winObj.webkitSpeechRecognition;
  if (!SpeechRec) {
    onStatus('Voice search not supported in this panel');
    return;
  }

  let retried = false;
  const run = (): void => {
    const rec = new SpeechRec();
    rec.lang = navigator.language || 'en-US';
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    onStatus('Listening...');

    rec.onresult = (ev) => {
      const text = ev.results[0]?.[0]?.transcript?.trim() ?? '';
      if (text) onTranscript(text);
      else onStatus('No speech heard');
    };

    rec.onerror = (ev) => {
      const code = ev?.error ?? 'unknown';
      if ((code === 'aborted' || code === 'audio-capture') && !retried) {
        retried = true;
        window.setTimeout(run, 250);
        return;
      }
      onStatus(code === 'not-allowed' ? 'Mic permission denied' : `Mic error (${code})`);
    };

    rec.start();
  };

  if (navigator.mediaDevices?.getUserMedia) {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getTracks().forEach((t) => t.stop());
    } catch {

    }
  }
  run();
}

export function searchTextInPanel(query: string): void {
  const trimmed = query.trim();
  if (!trimmed || !frame) return;

  renderHeader(`Search: ${trimmed}`);
  frame.style.display = 'block';
  frame.style.height = 'calc(100% - 34px)';
  frame.src = `https://www.google.com/search?q=${encodeURIComponent(trimmed)}`;
}

async function submitImageToFrame(dataUrl: string | undefined): Promise<void> {
  if (!dataUrl || !frame || !statusEl) return;
  if (dataUrl === lastSubmittedDataUrl || submitting) return;

  submitting = true;
  lastSubmittedDataUrl = dataUrl;

  try {
    renderHeader('Google Lens');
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
  } finally {
    submitting = false;
  }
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
  } else if (msg.action === 'SEARCH_TEXT' && msg.query) {
    searchTextInPanel(msg.query);
  }
});
