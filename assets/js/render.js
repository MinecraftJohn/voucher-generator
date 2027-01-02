/* Draws vouchers. The editor, the page preview, the thumbnails and the printer all use this,
   so what you see is what gets printed. Sizes are based on the CSS variable --u (the length of one inch). */
window.VG = window.VG || {};

(() => {
  const { h, SVG_NS, PAPERS, BUILTIN_IMAGES, fontStack, isText, clamp } = VG;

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
    const width = (ruler.measureText(text).width / 100) * el.size;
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

  /**
   * Draws a polygon that fills its box. The points are moved inward by half the outline,
   * so the outline stays inside the box like it does on the other shapes.
   */
  const drawPolygon = (el) => {
    const w = el.w * 72;
    const height = el.h * 72;
    const raw = Array.from({ length: el.sides }, (_, i) => {
      const angle = (i / el.sides) * Math.PI * 2;
      return { x: Math.sin(angle), y: -Math.cos(angle) };
    });
    const scale = (key, size) => {
      const values = raw.map((point) => point[key]);
      const min = Math.min(...values);
      const range = Math.max(...values) - min;
      raw.forEach((point) => (point[key] = ((point[key] - min) / range) * size));
    };
    scale("x", w);
    scale("y", height);

    const around = (list, i) => list[(i + list.length) % list.length];
    // Every side as a line: a point on it, its direction, and the direction that points inside.
    const sides = raw.map((from, i) => {
      const to = around(raw, i + 1);
      const length = Math.hypot(to.x - from.x, to.y - from.y);
      const dx = (to.x - from.x) / length;
      const dy = (to.y - from.y) / length;
      return { x: from.x, y: from.y, dx, dy, nx: -dy, ny: dx };
    });
    const center = {
      x: raw.reduce((sum, point) => sum + point.x, 0) / el.sides,
      y: raw.reduce((sum, point) => sum + point.y, 0) / el.sides,
    };
    const deepest = Math.min(...sides.map((s) => (center.x - s.x) * s.nx + (center.y - s.y) * s.ny));
    const inset = el.stroke ? Math.min(el.strokeWidth / 2, deepest * 0.49) : 0;
    const points = sides.map((side, i) => {
      const before = around(sides, i - 1);
      const ax = before.x + before.nx * inset;
      const ay = before.y + before.ny * inset;
      const bx = side.x + side.nx * inset;
      const by = side.y + side.ny * inset;
      const along = ((bx - ax) * side.dy - (by - ay) * side.dx) / (before.dx * side.dy - before.dy * side.dx);
      return { x: ax + before.dx * along, y: ay + before.dy * along };
    });

    const wanted = Math.max(0, el.radius * 72 - inset);
    const steps = points.map((point, i) => {
      const before = around(sides, i - 1);
      const after = sides[i];
      const previous = around(points, i - 1);
      const next = around(points, i + 1);
      const room =
        Math.min(
          Math.hypot(point.x - previous.x, point.y - previous.y),
          Math.hypot(next.x - point.x, next.y - point.y),
        ) / 2;
      const turn = Math.tan(Math.acos(clamp(before.dx * after.dx + before.dy * after.dy, -1, 1)) / 2);
      const cut = Math.min(wanted * turn, room);
      const start = `${point.x - before.dx * cut} ${point.y - before.dy * cut}`;
      if (!cut) return start;
      const radius = cut / turn;
      return `${start}A${radius} ${radius} 0 0 1 ${point.x + after.dx * cut} ${point.y + after.dy * cut}`;
    });

    const svg = document.createElementNS(SVG_NS, "svg");
    const path = document.createElementNS(SVG_NS, "path");
    svg.setAttribute("viewBox", `0 0 ${w} ${height}`);
    svg.setAttribute("preserveAspectRatio", "none");
    svg.style.overflow = "visible"; // Keeps the corners from being cut off by a pixel.
    path.setAttribute("d", `M${steps.join("L")}Z`);
    path.setAttribute("fill", el.fill || "none");
    if (el.stroke) {
      path.setAttribute("stroke", el.stroke);
      path.setAttribute("stroke-width", inset * 2);
      path.setAttribute("stroke-miterlimit", "100");
    }
    svg.append(path);
    return svg;
  };

  let clipCount = 0;
  /** Draws an ellipse with a part cut out (sweep), a hole in the middle (ratio), or both. */
  const drawArc = (el) => {
    const rx = el.w * 36;
    const ry = el.h * 36;
    const hole = el.ratio / 100;
    const from = (el.start * Math.PI) / 180;
    const length = (el.sweep / 50) * Math.PI;
    const at = (angle, size) => `${rx + rx * size * Math.cos(angle)} ${ry + ry * size * Math.sin(angle)}`;
    // Drawn in two halves, because one SVG arc can't be a full circle.
    const arc = (start, turn, size) =>
      [0.5, 1]
        .map((part) => `A${rx * size} ${ry * size} 0 0 ${turn > 0 ? 1 : 0} ${at(start + turn * part, size)}`)
        .join("");
    const outer = `M${at(from, 1)}${arc(from, length, 1)}`;
    const inner = `${at(from + length, hole)}${arc(from + length, -length, hole)}`;
    let d;
    if (el.sweep === 100) d = `${outer}Z${hole ? `M${inner}Z` : ""}`;
    else d = `${outer}L${hole ? inner : `${rx} ${ry}`}Z`;

    const node = (tag, attributes, ...children) => {
      const result = document.createElementNS(SVG_NS, tag);
      for (const [name, value] of Object.entries(attributes)) result.setAttribute(name, value);
      result.append(...children);
      return result;
    };
    const svg = node("svg", { viewBox: `0 0 ${rx * 2} ${ry * 2}`, preserveAspectRatio: "none" });
    svg.style.overflow = "visible";
    const shape = node("path", { d, fill: el.fill || "none" });
    if (el.stroke) {
      // Twice as thick with the outer half cut off, so the outline stays inside like on the other shapes.
      const id = `arc-${++clipCount}`;
      svg.append(node("clipPath", { id }, node("path", { d })));
      shape.setAttribute("stroke", el.stroke);
      shape.setAttribute("stroke-width", el.strokeWidth * 2);
      shape.setAttribute("clip-path", `url(#${id})`);
    }
    svg.append(shape);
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
      const size = el.type === "text" ? el.size : fittedSize(el, text);
      const css = {
        "font-family": fontStack(el.font),
        "font-size": points(size),
        "font-weight": el.bold ? 700 : 400,
        "font-style": el.italic ? "italic" : "normal",
        "text-decoration": el.underline ? "underline" : "none",
        "text-align": el.align,
        "border-radius": inches(el.radius),
        padding: `0 ${inches(el.pad)}`,
        color: el.color,
        background: el.fill || "transparent",
      };
      for (const [name, value] of Object.entries(css)) box.style.setProperty(name, value);
      box.append(h("span", {}, text));
    } else if (el.type === "image") {
      const css = { "object-fit": el.fit, "border-radius": inches(el.radius) };
      box.append(h("img", { src: assetUrl(el.asset, assets), alt: "", draggable: "false", style: css }));
    } else if (el.type === "shape" && el.kind === "polygon") {
      box.append(drawPolygon(el));
    } else if (el.type === "shape" && VG.isArc(el)) {
      box.append(drawArc(el));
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

  /** Works out where every voucher goes. A page holds as many as fit at their exact size. */
  const pageLayout = (design) => {
    const { page, w, h: height } = design;
    const paper = page.paper === "custom" ? { w: page.customW, h: page.customH } : PAPERS[page.paper];
    const pageW = page.landscape ? paper.h : paper.w;
    const pageH = page.landscape ? paper.w : paper.h;
    const roomW = pageW - page.margin * 2;
    const roomH = pageH - page.margin * 2;
    const fits = (room, size) => Math.max(0, Math.floor((room + page.gap) / (size + page.gap) + 1e-6));
    const cols = fits(roomW, w);
    const rows = fits(roomH, height);
    return {
      pageW,
      pageH,
      cols,
      rows,
      cellW: w,
      cellH: height,
      perPage: cols * rows,
      left: (pageW - cols * w - (cols - 1) * page.gap) / 2,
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
        "--u": "var(--page-u)",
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

  Object.assign(VG, { renderVoucher, renderPages, pageCell, pageLayout, qrContent });
})();
