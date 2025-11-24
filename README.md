# URL Detox

URL Detox is a browser extension that cleans URLs by removing tracking parameters and unshortens link shorteners. It works locally in your browser and does not collect or transmit any user data.

![Demo](public/url-detox.gif)

## Features
- Removes tracking parameters from URLs using ClearURLs rules
- Unshortens links from hundreds of known shortener domains
- Works in Chrome and Firefox (and their derivatives)
- Fast, privacy-respecting, and open source

## Installation
1. Download or clone this repository.
2. Build the extension:
   ```bash
   BROWSER=chrome pnpm run build   // For Chrome
   BROWSER=chromium pnpm run build // For Chromium
   BROWSER=firefox pnpm run build  // For Firefox
   ```
3. Load the unpacked extension from `dist/chrome/`, `dist/chromium/`, or `dist/firefox/` in your browser.

## Usage
- The extension automatically cleans URLs and unshortens links as you browse.
- No configuration required.

## Privacy
URL Detox does not collect, store, or transmit any personal data or browsing information. All processing is done locally in your browser.

## Attributions
- Tracking parameter rules from [ClearURLs](https://github.com/ClearURLs/Rules) (LGPL-3.0)
- Shortener domains from [PeterDaveHello/url-shorteners](https://github.com/PeterDaveHello/url-shorteners) (MIT)

## License
This project is licensed under the terms of the GNU Lesser General Public License v3.0 (LGPL-3.0). See LICENSE.md for details and third-party attributions.