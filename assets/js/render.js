/* Draws vouchers. The editor, the page preview, the thumbnails and the printer all use this,
   so what you see is what gets printed. Sizes are based on the CSS variable --u (the length of one inch). */
window.VG = window.VG || {};

(() => {
  const { h, SVG_NS, PAPERS, BUILTIN_IMAGES, fontStack, isText } = VG;

  const inches = (value) => `calc(var(--u) * ${value})`;
  const points = (value) => `calc(var(--u) * ${value / 72})`;

  /* Images are shared as blob URLs, so 1,000 vouchers don't mean 1,000 copies of the logo. */
  const blobUrls = new Map();
  const assetUrl = (key, assets) => {
    if (BUILTIN_IMAGES[key]) return BUILTIN_IMAGES[key];
    const dataUrl = assets[key];
    if (!dataUrl) return "";
    if (!blobUrls.has(dataUrl)) {
      const [head, body] = dataUrl.split(",");
      const bytes = Uint8Array.from(atob(body), (char) => char.charCodeAt(0));
      blobUrls.set(dataUrl, URL.createObjectURL(new Blob([bytes], { type: head.slice(5, head.indexOf(";")) })));
    }
    return blobUrls.get(dataUrl);
  };

  const ruler = document.createElement("canvas").getContext("2d");
  /** Codes and durations stay on one line, so shrink the font when the text is wider than its box. */
  const fittedSize = (el, text) => {
    ruler.font = `${el.italic ? "italic" : "normal"} ${el.bold ? 700 : 400} 100px ${fontStack(el.font)}`;
    const width = (ruler.measureText(text).width / 100) * el.size + el.spacing * [...text].length;
    const room = (el.w - el.pad * 2) * 72;
    return width > room && room > 0 ? (el.size * room * 0.99) / width : el.size;
  };

  const textOf = (el, data) => {
    if (el.type === "code") return data.code;
    if (el.type === "duration") return data.duration;
    return fillTokens(el.text, data);
  };
  const fillTokens = (text, data) => text.replace(/\{(code|duration|number)\}/gi, (_, key) => data[key.toLowerCase()]);

  const escapeWifi = (value) => value.replace(/([\\;,:"])/g, "\\$1");
  const qrContent = (el, data) => {
    if (el.mode === "text") return fillTokens(el.content, data).trim();
    if (!el.ssid) return "";
    const password = el.security === "nopass" ? "" : `P:${escapeWifi(el.password)};`;
    return `WIFI:T:${el.security};S:${escapeWifi(el.ssid)};${password};`;
  };

  // Network names can have accents or emoji, so always encode as UTF-8.
  qrcode.stringToBytes = qrcode.stringToBytesFuncs["UTF-8"];
  const qrCache = new Map();
  const qrPath = (content) => {
    if (!qrCache.has(content)) {
      let result = null;
      try {
        const qr = qrcode(0, "M");
        qr.addData(content);
        qr.make();
        const count = qr.getModuleCount();
        let path = "";
        for (let row = 0; row < count; row++) {
          for (let col = 0; col < count; col++) if (qr.isDark(row, col)) path += `M${col} ${row}h1v1h-1z`;
        }
        result = { count, path };
      } catch {
        /* Too much text for one QR code. */
      }
      if (qrCache.size > 3000) qrCache.clear();
      qrCache.set(content, result);
    }
    return qrCache.get(content);
  };

  const drawQr = (el, data, editing) => {
    const content = qrContent(el, data);
    const qr = content && qrPath(content);
    if (!qr) return editing ? h("div", { class: "v-qr-empty" }, content ? "Too long" : "Set up QR") : null;
    const svg = document.createElementNS(SVG_NS, "svg");
    const path = document.createElementNS(SVG_NS, "path");
    // Scanners need some empty space around the code.
    const quiet = el.fill ? 2 : 0;
    svg.setAttribute("viewBox", `${-quiet} ${-quiet} ${qr.count + quiet * 2} ${qr.count + quiet * 2}`);
    svg.setAttribute("shape-rendering", "crispEdges");
    svg.style.background = el.fill || "transparent";
    path.setAttribute("d", qr.path);
    path.setAttribute("fill", el.color);
    svg.append(path);
    return svg;
  };

  const renderElement = (el, data, { assets, editing }) => {
    const box = h("div", {
      class: `v-el v-${el.type}`,
      "data-id": editing ? el.id : null,
      style: {
        left: inches(el.x),
        top: inches(el.y),
        width: inches(el.w),
        height: inches(el.h),
        opacity: el.opacity,
        transform: el.rot ? `rotate(${el.rot}deg)` : "none",
      },
    });

    if (isText(el)) {
      const text = textOf(el, data);
      const shown = el.caps ? text.toUpperCase() : text;
      const size = el.type === "text" ? el.size : fittedSize(el, shown);
      const css = {
        "font-family": fontStack(el.font),
        "font-size": points(size),
        "font-weight": el.bold ? 700 : 400,
        "font-style": el.italic ? "italic" : "normal",
        "text-decoration": el.underline ? "underline" : "none",
        "letter-spacing": points(el.spacing),
        "text-align": el.align,
        "border-radius": inches(el.radius),
        padding: `0 ${inches(el.pad)}`,
        color: el.color,
        background: el.fill || "transparent",
      };
      for (const [name, value] of Object.entries(css)) box.style.setProperty(name, value);
      box.append(h("span", {}, shown));
    } else if (el.type === "image") {
      const css = { "object-fit": el.fit, "border-radius": inches(el.radius) };
      box.append(h("img", { src: assetUrl(el.asset, assets), alt: "", draggable: "false", style: css }));
    } else if (el.type === "shape") {
      box.style.background = el.fill || "transparent";
      box.style.borderRadius = el.kind === "ellipse" ? "50%" : inches(el.radius);
      if (el.stroke) box.style.border = `${points(el.strokeWidth)} solid ${el.stroke}`;
    } else if (el.type === "qr") {
      const qr = drawQr(el, data, editing);
      if (qr) box.append(qr);
    }
    return box;
  };

  const renderVoucher = (design, data, options = {}) =>
    h(
      "div",
      { class: "voucher", style: { width: inches(design.w), height: inches(design.h), background: design.bg } },
      design.elements.map((el) => renderElement(el, data, { assets: design.assets, ...options })),
    );

  /** Works out where every voucher goes on the page. */
  const pageLayout = (design) => {
    const { page, w, h: height } = design;
    const paper = page.paper === "custom" ? { w: page.customW, h: page.customH } : PAPERS[page.paper];
    const pageW = page.landscape ? paper.h : paper.w;
    const pageH = page.landscape ? paper.w : paper.h;
    const roomW = pageW - page.margin * 2;
    const roomH = pageH - page.margin * 2;
    let cols;
    let rows;
    let scale = 1;
    if (page.layout === "grid") {
      cols = page.cols;
      rows = page.rows;
      scale = Math.min((roomW - page.gap * (cols - 1)) / cols / w, (roomH - page.gap * (rows - 1)) / rows / height);
      if (scale <= 0.02) cols = rows = 0;
    } else {
      const fits = (room, size) => Math.max(0, Math.floor((room + page.gap) / (size + page.gap) + 1e-6));
      cols = fits(roomW, w);
      rows = fits(roomH, height);
      if (!cols || !rows) cols = rows = 0;
    }
    const cellW = w * scale;
    const cellH = height * scale;
    return {
      pageW,
      pageH,
      cols,
      rows,
      scale,
      cellW,
      cellH,
      perPage: cols * rows,
      left: (pageW - cols * cellW - (cols - 1) * page.gap) / 2,
      top: page.margin,
      gap: page.gap,
    };
  };

  /** An empty spot on the page, with its cut lines. Spots are counted from the top left. */
  const pageCell = (design, layout, index) => {
    const x = layout.left + (index % layout.cols) * (layout.cellW + layout.gap);
    const y = layout.top + Math.floor(index / layout.cols) * (layout.cellH + layout.gap);
    return h("div", {
      class: `cell cut-${design.page.cut}`,
      style: {
        left: `calc(var(--page-u) * ${x})`,
        top: `calc(var(--page-u) * ${y})`,
        width: `calc(var(--page-u) * ${layout.cellW})`,
        height: `calc(var(--page-u) * ${layout.cellH})`,
        "--u": `calc(var(--page-u) * ${layout.scale})`,
        "--cut-color": design.page.cutColor,
      },
    });
  };

  /** Builds the printable pages for a list of { code, duration } items. Null leaves an empty spot. */
  const renderPages = (design, items) => {
    const layout = pageLayout(design);
    if (!layout.perPage) return [];
    const pages = [];
    for (let first = 0; first < items.length; first += layout.perPage) {
      const sheet = h("div", { class: "sheet", style: { "--sheet-w": layout.pageW, "--sheet-h": layout.pageH } });
      items.slice(first, first + layout.perPage).forEach((item, i) => {
        const cell = pageCell(design, layout, i);
        if (item) cell.append(renderVoucher(design, { number: String(first + i + 1), ...item }));
        sheet.append(cell);
      });
      pages.push(sheet);
    }
    return pages;
  };

  /** Loads the fonts a design uses, so text is measured and printed with the right one. */
  const loadFonts = (design) => {
    const wanted = new Set(
      design.elements
        .filter(isText)
        .map((el) => `${el.italic ? "italic " : ""}${el.bold ? 700 : 400} 16px ${fontStack(el.font)}`),
    );
    return Promise.allSettled([...wanted].map((font) => document.fonts.load(font, "Aa0₱")));
  };

  Object.assign(VG, { renderVoucher, renderPages, pageCell, pageLayout, loadFonts, qrContent });
})();
