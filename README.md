<div align="center">
  <img src="assets/svg/wifi-connect-logo.svg" alt="Wi-Fi Connect Logo" width="300"/>
  <h1>Voucher Generator 2.0</h1>
</div>

### What is this?

Design your own Wi-Fi vouchers and print them in seconds, right in your browser. Put the code, the duration, your logo and anything else wherever you want, paste your codes, and print.

It works with Omada Controller and with any other router that gives you voucher codes. There's no account and no server. Your designs and codes stay in your browser.

**[Open Voucher Generator](https://minecraftjohn.github.io/voucher-generator/)**

<img src="assets/img/readme/editor-dark.png" alt="The voucher editor in dark mode">

### Features

- **Free placement.** Drag, resize, rotate and layer everything on the voucher, with snapping to keep it tidy. Scroll to zoom in on the details.
- **Your branding.** Add your logo, images, text, shapes and QR codes, with your own colors and any Google Font or font on your computer.
- **Any size.** Set the voucher size in inches. Print on long, short, legal, A4, A5 or custom paper.
- **As many as you want.** Every page is filled with as many vouchers as fit at their exact size.
- **Bulk or custom.** Print a whole batch with one duration, or give each voucher its own code and duration.
- **Easy codes.** Paste them, or import a CSV, TXT or Excel (.xlsx) file. Blank lines are skipped and duplicates are flagged.
- **Saved designs.** Keep as many as you like in your browser, and export them to a file to back up or share.
- **Light, dark and system themes,** plus an accent color you can change. Works on phones too.

<img src="assets/img/readme/print-dark.png" alt="The print tab with a page of vouchers">

### Good to know

- Clearing your browser data also deletes your saved designs. Export the ones you want to keep.
- If you add a QR code with your Wi-Fi password, the exported file contains that password.
- Google Fonts load from Google, so those need the internet, both when you pick one and when you print with it. The five in the list don't.
- When printing, keep the scale at 100% so vouchers come out at their real size.

### Running it yourself

There's nothing to install or build. Download the project and open `index.html`, or `app.html` to skip the landing page.

| File | What it does |
| --- | --- |
| `index.html`, `assets/css/landing.css`, `assets/js/landing.js` | The landing page |
| `app.html`, `assets/css/style.css` | The app, plus the colors and basics both pages share |
| `assets/js/model.js` | Defaults, fonts, paper sizes and the built-in templates |
| `assets/js/store.js`, `storage.js` | The open design, undo and saving |
| `assets/js/render.js` | Draws vouchers and pages, on screen and on paper |
| `assets/js/editor.js`, `panel.js` | The canvas and its settings |
| `assets/js/fonts.js`, `google-fonts.js` | Loading and picking fonts, and the list of Google Fonts |
| `assets/js/print.js`, `codes.js` | The print tab and reading voucher codes |
| `assets/js/theme.js` | Light and dark themes and the accent color |
| `assets/js/library.js` | Saved designs and the templates |

### Related

Want to print straight from Omada Controller? Try the [Wi-Fi Connect Print browser extension](https://github.com/MinecraftJohn/wifi-connect-print). If you're looking for the old Word and Excel way, it's [still here](assets/voucher-layout-history/How%20to%20use%20advance%20voucher%20layout.md).

### Credits

- [Fluent UI System Icons](https://github.com/microsoft/fluentui-system-icons) by Microsoft (MIT)
- [Gabarito](https://fonts.google.com/specimen/Gabarito) and the other bundled fonts from Google Fonts (licenses in `assets/fonts/LICENSES.txt`)
- [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) by Kazuhiko Arase (MIT)

### Changelog

See [CHANGELOG.md](CHANGELOG.md) for releases and [dev-CHANGELOG.md](dev-CHANGELOG.md) for older development notes.
