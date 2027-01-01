# Wi-Fi Connect Voucher Generator Changelog
All notable changes to this project will be documented in this file. Dates are displayed in UTC +8.


### v2.0.0
> December 25, 2026
- Rebuilt the whole app with a new design, and light, dark and system themes.
- Added a landing page. The app itself now lives at `app.html`.
- The app opens on the Print page. The Library, the appearance settings and the help are in the menu next to the logo.
- Added two ways to print. Bulk gives many codes the same duration. Custom gives each voucher its own code and duration, edited one at a time in the side panel.
- Added a template button on the Print page. Switch templates without losing your codes, or go to the Library to create one.
- Added accent colors. Pick one of eight, or any color you like.
- Added a voucher editor. Move, resize, rotate and layer the code, duration, logo, images, text, shapes and QR codes.
- Added a font picker with every Google Font and the fonts on your computer. Google Fonts load online when you pick them.
- Added a Layers panel that lists everything on the voucher, front to back. Drag to reorder, double click to rename, and right click for more options.
- Added custom voucher sizes in inches, more paper sizes, margins, gaps and cut line styles.
- Every page now fits as many vouchers as it can at their exact size.
- Added saved designs, two default templates (black and color), and design export and import.
- Added zooming with the mouse wheel, a slider or a typed percentage.
- Added code import from CSV, TXT and Excel (.xlsx) files.
- Updated the Omada script so it also looks for the code column by name.
- Fixed blank lines in the codes box printing empty vouchers.
- Switched to the Gabarito font and Fluent UI System Icons, and removed the bundled Segoe fonts.

### v1.0.1
> August 2, 2023
- Fixed bug, print button not working.
- Fixed vouchers being blurry on print mode layout.
- Added a feature when a vouchers is created the main section should scroll to top.
- Optimized CSS codes.

### v1.0.0
> July 26, 2023
- Fully implemented voucher generator for WiFi-Connect.
- Added a feature to instant copy the JavaScript code for scraping the voucher codes at Omada Controller.
- Added a tutorial modal on how to scrape voucher codes.
- Added a feature to customize the voucher layout and styles.
- Added support for small screen sizes.
