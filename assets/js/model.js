/* What a design looks like: defaults, limits, fonts, paper sizes and starter templates.
   All positions and sizes are in inches. Font sizes and line widths are in points. */
window.VG = window.VG || {};

(() => {
  const { clamp, uid } = VG;

  const FONTS = [
    { name: "Roboto", stack: '"Roboto", "Segoe UI", system-ui, sans-serif' },
    { name: "Montserrat", stack: '"Montserrat", sans-serif' },
    { name: "Poppins", stack: '"Poppins", sans-serif' },
    { name: "Nunito", stack: '"Nunito", sans-serif' },
    { name: "Oswald", stack: '"Oswald", sans-serif' },
    { name: "Bebas Neue", stack: '"Bebas Neue", sans-serif' },
    { name: "Playfair Display", stack: '"Playfair Display", serif' },
    { name: "Roboto Mono", stack: '"Roboto Mono", monospace' },
    { name: "Lobster", stack: '"Lobster", cursive' },
    { name: "Pacifico", stack: '"Pacifico", cursive' },
    { name: "Caveat", stack: '"Caveat", cursive' },
    { name: "Segoe UI", stack: '"Segoe UI", system-ui, sans-serif' },
    { name: "Arial", stack: "Arial, Helvetica, sans-serif" },
    { name: "Georgia", stack: "Georgia, serif" },
    { name: "Times New Roman", stack: '"Times New Roman", Times, serif' },
    { name: "Courier New", stack: '"Courier New", Courier, monospace' },
  ];
  const fontStack = (name) => (FONTS.find((font) => font.name === name) || FONTS[0]).stack;

  const PAPERS = {
    folio: { label: "Folio / long (8.5 × 13 in)", w: 8.5, h: 13 },
    letter: { label: "Letter / short (8.5 × 11 in)", w: 8.5, h: 11 },
    legal: { label: "Legal (8.5 × 14 in)", w: 8.5, h: 14 },
    a4: { label: "A4 (210 × 297 mm)", w: 210 / 25.4, h: 297 / 25.4 },
    a5: { label: "A5 (148 × 210 mm)", w: 148 / 25.4, h: 210 / 25.4 },
    custom: { label: "Custom size", w: 8.5, h: 11 },
  };

  const BUILTIN_IMAGES = {
    "builtin:logo": "assets/svg/wifi-connect-logo.svg",
    "builtin:logo-black": "assets/svg/wifi-connect-logo-black.svg",
  };

  const LIMITS = { minSize: 0.5, maxSize: 14, minElement: 0.04 };

  const TEXT_TYPES = ["code", "duration", "text"];
  const isText = (el) => TEXT_TYPES.includes(el.type);

  const TYPE_INFO = {
    code: { label: "Voucher code", icon: "code" },
    duration: { label: "Duration", icon: "clock" },
    text: { label: "Text", icon: "text" },
    image: { label: "Image", icon: "image" },
    shape: { label: "Shape", icon: "shapes" },
    qr: { label: "QR code", icon: "qr" },
  };

  /* Each field: [default, check]. The check returns a safe value, or undefined to use the default. */
  const num = (min, max) => (v) => (typeof v === "number" && Number.isFinite(v) ? clamp(v, min, max) : undefined);
  const bool = (v) => (typeof v === "boolean" ? v : undefined);
  const str = (max) => (v) => (typeof v === "string" ? v.slice(0, max) : undefined);
  const oneOf =
    (...options) =>
    (v) =>
      options.includes(v) ? v : undefined;
  const color = (v) => (typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : undefined);
  const colorOrNone = (v) => (v === null ? null : color(v));

  const COMMON = {
    x: [0, num(-28, 28)],
    y: [0, num(-28, 28)],
    w: [1, num(LIMITS.minElement / 4, 28)],
    h: [0.25, num(LIMITS.minElement / 4, 28)],
    rot: [0, num(-360, 360)],
    opacity: [1, num(0, 1)],
    locked: [false, bool],
  };
  const TEXT = {
    font: ["Roboto", oneOf(...FONTS.map((font) => font.name))],
    size: [10, num(1, 400)],
    bold: [false, bool],
    italic: [false, bool],
    underline: [false, bool],
    caps: [false, bool],
    color: ["#111111", color],
    align: ["left", oneOf("left", "center", "right")],
    spacing: [0, num(-5, 50)],
    fill: [null, colorOrNone],
    radius: [0, num(0, 14)],
    pad: [0, num(0, 5)],
  };
  const FIELDS = {
    code: { ...COMMON, ...TEXT },
    duration: { ...COMMON, ...TEXT },
    text: { ...COMMON, ...TEXT, text: ["Your text", str(2000)] },
    image: {
      ...COMMON,
      asset: ["builtin:logo", str(80)],
      fit: ["contain", oneOf("contain", "cover")],
      radius: [0, num(0, 14)],
    },
    shape: {
      ...COMMON,
      kind: ["rect", oneOf("rect", "ellipse")],
      fill: ["#075dce", colorOrNone],
      stroke: [null, colorOrNone],
      strokeWidth: [1, num(0.1, 50)],
      radius: [0, num(0, 14)],
    },
    qr: {
      ...COMMON,
      mode: ["wifi", oneOf("wifi", "text")],
      ssid: ["", str(64)],
      password: ["", str(128)],
      security: ["nopass", oneOf("nopass", "WPA", "WEP")],
      content: ["", str(1000)],
      color: ["#000000", color],
      fill: ["#ffffff", colorOrNone],
    },
  };
  const PAGE = {
    paper: ["folio", oneOf(...Object.keys(PAPERS))],
    customW: [8.5, num(1, 60)],
    customH: [11, num(1, 60)],
    landscape: [false, bool],
    margin: [0.2, num(0, 5)],
    gap: [0, num(0, 5)],
    layout: ["actual", oneOf("actual", "grid")],
    cols: [5, num(1, 40)],
    rows: [10, num(1, 40)],
    cut: ["solid", oneOf("none", "solid", "dashed")],
    cutColor: ["#8a8a8a", color],
  };

  const clean = (fields, source = {}) => {
    const result = {};
    for (const [key, [fallback, check]] of Object.entries(fields)) {
      const value = check(source[key]);
      result[key] = value === undefined ? fallback : value;
    }
    return result;
  };

  const makeElement = (type, props) => ({ id: uid(), type, ...clean(FIELDS[type], props) });

  const SAFE_ASSET = /^data:image\/(png|jpeg|gif|webp|svg\+xml);base64,[a-z0-9+/=]+$/i;

  /** Turns anything (a saved design, an imported file) into a valid design. Unknown data is dropped. */
  const normalize = (raw) => {
    const source = raw && typeof raw === "object" ? raw : {};
    const assets = {};
    for (const [key, value] of Object.entries(source.assets || {})) {
      if (/^[a-z0-9]{1,40}$/i.test(key) && typeof value === "string" && SAFE_ASSET.test(value)) assets[key] = value;
    }
    const elements = (Array.isArray(source.elements) ? source.elements : [])
      .slice(0, 200)
      .filter((el) => el && Object.hasOwn(FIELDS, el.type))
      .map((el) => makeElement(el.type, el))
      .filter((el) => el.type !== "image" || BUILTIN_IMAGES[el.asset] || assets[el.asset]);
    const page = clean(PAGE, source.page);
    page.cols = Math.round(page.cols);
    page.rows = Math.round(page.rows);
    return {
      id: typeof source.id === "string" && source.id ? source.id.slice(0, 60) : uid(),
      name: (str(80)(source.name) || "Untitled design").trim() || "Untitled design",
      w: num(LIMITS.minSize, LIMITS.maxSize)(source.w) || 2,
      h: num(LIMITS.minSize, LIMITS.maxSize)(source.h) || 1.25,
      bg: color(source.bg) || "#ffffff",
      elements,
      page,
      assets,
      updated: Number(source.updated) || Date.now(),
    };
  };

  /* Starter templates. "Classic" is the voucher from version 1, same size and same 60 per long page. */
  const TEMPLATES = [
    {
      name: "Classic",
      w: 1.6,
      h: 1,
      elements: [
        { type: "image", asset: "builtin:logo", x: 0.11, y: 0.21, w: 0.83, h: 0.19 },
        {
          type: "duration",
          x: 1.04,
          y: 0.04,
          w: 0.52,
          h: 0.2,
          size: 8,
          bold: true,
          align: "center",
          color: "#ffffff",
          fill: "#111111",
          radius: 0.04,
          pad: 0.04,
        },
        { type: "code", x: 0.11, y: 0.5, w: 1.38, h: 0.25, size: 14, bold: true },
        { type: "text", text: "Voucher Code", x: 0.115, y: 0.75, w: 1, h: 0.1, size: 5 },
      ],
    },
    {
      name: "Clean",
      w: 2,
      h: 1.2,
      elements: [
        { type: "text", text: "Your Business", x: 0.12, y: 0.1, w: 1.15, h: 0.2, size: 9, bold: true },
        {
          type: "duration",
          x: 1.3,
          y: 0.11,
          w: 0.58,
          h: 0.18,
          size: 7,
          bold: true,
          align: "center",
          color: "#075dce",
          fill: "#d5efff",
          radius: 0.09,
          pad: 0.05,
        },
        { type: "code", x: 0.12, y: 0.42, w: 1.76, h: 0.36, size: 20, bold: true, align: "center", spacing: 1 },
        {
          type: "text",
          text: "Connect to our Wi-Fi, then enter this code.",
          x: 0.12,
          y: 0.92,
          w: 1.76,
          h: 0.14,
          size: 6,
          align: "center",
          color: "#6b6f76",
        },
      ],
    },
    {
      name: "Midnight",
      w: 2,
      h: 1.2,
      bg: "#14171c",
      elements: [
        { type: "shape", kind: "ellipse", x: 1.35, y: -0.45, w: 1.1, h: 1.1, fill: "#075dce" },
        {
          type: "text",
          text: "Wi-Fi Pass",
          x: 0.14,
          y: 0.12,
          w: 1.1,
          h: 0.22,
          size: 11,
          bold: true,
          font: "Montserrat",
          color: "#ffffff",
        },
        {
          type: "duration",
          x: 1.42,
          y: 0.12,
          w: 0.5,
          h: 0.2,
          size: 8,
          bold: true,
          font: "Montserrat",
          align: "right",
          color: "#ffffff",
        },
        {
          type: "code",
          x: 0.14,
          y: 0.55,
          w: 1.72,
          h: 0.3,
          size: 18,
          bold: true,
          font: "Roboto Mono",
          color: "#ffffff",
        },
        {
          type: "text",
          text: "Your Business",
          x: 0.14,
          y: 0.93,
          w: 1.7,
          h: 0.14,
          size: 6,
          font: "Montserrat",
          color: "#9aa3af",
        },
      ],
    },
    {
      name: "Café card",
      w: 3.5,
      h: 2,
      bg: "#fbf6ee",
      elements: [
        {
          type: "shape",
          kind: "rect",
          x: 0.1,
          y: 0.1,
          w: 3.3,
          h: 1.8,
          fill: null,
          stroke: "#7a4b2a",
          strokeWidth: 1,
          radius: 0.1,
        },
        {
          type: "text",
          text: "Free Wi-Fi",
          x: 0.3,
          y: 0.24,
          w: 2.9,
          h: 0.42,
          size: 24,
          font: "Lobster",
          align: "center",
          color: "#7a4b2a",
        },
        {
          type: "code",
          x: 0.7,
          y: 0.8,
          w: 2.1,
          h: 0.4,
          size: 20,
          bold: true,
          align: "center",
          color: "#ffffff",
          fill: "#7a4b2a",
          radius: 0.2,
          pad: 0.12,
          spacing: 1.5,
        },
        { type: "duration", x: 0.3, y: 1.27, w: 2.9, h: 0.2, size: 10, bold: true, align: "center", color: "#7a4b2a" },
        {
          type: "text",
          text: "Ask our staff if you need a hand.",
          x: 0.3,
          y: 1.52,
          w: 2.9,
          h: 0.18,
          size: 8,
          align: "center",
          color: "#8d705c",
        },
      ],
      page: { gap: 0.1, margin: 0.3, paper: "letter" },
    },
    {
      name: "QR ticket",
      w: 2.6,
      h: 1.1,
      elements: [
        { type: "shape", kind: "rect", x: 0, y: 0, w: 0.08, h: 1.1, fill: "#075dce" },
        { type: "text", text: "Your Business", x: 0.2, y: 0.1, w: 1.35, h: 0.18, size: 9, bold: true },
        { type: "code", x: 0.2, y: 0.38, w: 1.35, h: 0.28, size: 16, bold: true },
        { type: "duration", x: 0.2, y: 0.74, w: 1.35, h: 0.18, size: 8, color: "#6b6f76" },
        { type: "qr", x: 1.68, y: 0.14, w: 0.82, h: 0.82 },
      ],
    },
  ];

  const fromTemplate = (index) => {
    const template = TEMPLATES[index];
    return normalize({ ...template, id: uid(), updated: Date.now() });
  };
  const blank = () =>
    normalize({
      name: "Untitled design",
      w: 2,
      h: 1.2,
      elements: [{ type: "code", x: 0.2, y: 0.42, w: 1.6, h: 0.36, size: 18, bold: true, align: "center" }],
    });

  Object.assign(VG, {
    FONTS,
    fontStack,
    PAPERS,
    BUILTIN_IMAGES,
    LIMITS,
    TYPE_INFO,
    TEMPLATES,
    isText,
    makeElement,
    normalize,
    fromTemplate,
    blank,
  });
})();
