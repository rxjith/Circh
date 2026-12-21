<p align="center">
  <img src="assets/readme-banner.png" alt="Cirche — Cirche anything. Find everything." width="720" />
</p>

# Cirche

ever wanted to circle to search something on your computer? 
say less. CIRCHE whatever you want, whenever you want and know exactly what you want.

## Usage
just hit `Alt + Shift + S` or tap on *Cirche* on the extension bar and go about selecting whatever you want!

## Install (Packed)
1. Download the packaged extension from [releases](https://github.com/rxjith/Circh/releases/latest)
2. Open `chrome://extensions` (or `brave://extensions`), enable **Developer mode**, click **Load unpacked**, extract contents from zip file, select the extracted folder and *BAM* YOU'RE ALL SET!.

## Install (Unpacked)
1. Install dependencies and build:
   ```bash
   npm install
   npm run build
   ```
2. Generate the extension icons (`16`, `32`, `48`, `128`) into `public/icons/` (or `dist/icons/`) before/after building so `manifest.json` resolves them.
3. Open `chrome://extensions` (or `brave://extensions`), enable **Developer mode**, click **Load unpacked**, select the `dist/` folder, and *BAM* YOU'RE ALL SET!.

## Notes
- Just a reminder that *Cirche* only works on Chromium based browsers (tested on chrome & brave), idk about others, support will be rolled out for others depending on demand.
- Check `chrome://extensions/shortcuts` if `Alt+Shift+S` conflicts with another shortcut.
- Browser **Cached images and files** can still grow from standard HTTP/Lens asset caching even after `croppedDataUrl` is removed.

## Disclaimer
Cirche is an independent open-source project and is not affiliated with, endorsed by, sponsored by, or associated with Google LLC in any way. Google, Circle to Search, Google Lens, and Chrome are trademarks of Google LLC. Any visual results are loaded directly through Google's web endpoints and remain subject to Google's terms and policies.
