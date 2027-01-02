/* What a design looks like: defaults, limits, fonts, paper sizes and starter templates.
   All positions and sizes are in inches. Font sizes and line widths are in points. */
window.VG = window.VG || {};

(() => {
  const { clamp, uid } = VG;

  /* Fonts that don't come from Google. "bundled" ones are in assets/fonts, the rest come with the computer.
     The font list only offers the "listed" ones, the others are here for designs that already use them.
     Roboto Extras fills in signs that a font lacks, like ₱. */
  const FONTS = [
    { name: "Arial", stack: "Arial, Helvetica, sans-serif", listed: true },
    { name: "Poppins", stack: '"Poppins", "Roboto Extras", sans-serif', listed: true, bundled: true },
    { name: "Times New Roman", stack: '"Times New Roman", Times, serif', listed: true },
    { name: "Pacifico", stack: '"Pacifico", "Roboto Extras", cursive', listed: true, bundled: true },
    { name: "Gabarito", stack: '"Gabarito", "Roboto Extras", "Segoe UI", system-ui, sans-serif', bundled: true },
    { name: "Roboto Mono", stack: '"Roboto Mono", monospace', bundled: true },
    { name: "Segoe UI", stack: '"Segoe UI", system-ui, sans-serif' },
    { name: "Georgia", stack: "Georgia, serif" },
    { name: "Courier New", stack: '"Courier New", Courier, monospace' },
  ];
  const NEW_TEXT_FONT = "Arial";
  const SAMPLE_CODE = "123456"; // Shown until there are real codes.
  const fontStack = (name) => {
    const known = FONTS.find((font) => font.name === name);
    return known ? known.stack : `"${name}", "Roboto Extras", "Segoe UI", system-ui, sans-serif`;
  };
  /** Font names end up in CSS, so anything that could break out of the quotes is refused. */
  const isFontName = (name) => typeof name === "string" && /^[^"\\;{}<>\p{Cc}]{1,80}$/u.test(name);

  const PAPERS = {
    folio: { label: "Folio / Long (8.5 × 13 in)", w: 8.5, h: 13 },
    letter: { label: "Letter / Short (8.5 × 11 in)", w: 8.5, h: 11 },
    legal: { label: "Legal (8.5 × 14 in)", w: 8.5, h: 14 },
    a4: { label: "A4 (210 × 297 mm)", w: 210 / 25.4, h: 297 / 25.4 },
    a5: { label: "A5 (148 × 210 mm)", w: 148 / 25.4, h: 210 / 25.4 },
    custom: { label: "Custom Size", w: 8.5, h: 11 },
  };

  const BUILTIN_IMAGES = {
    "builtin:logo": "assets/svg/wifi-connect-logo.svg",
    "builtin:logo-black": "assets/svg/wifi-connect-logo-black.svg",
  };

  const LIMITS = { minSize: 0.5, maxSize: 14, minElement: 0.04 };

  const TEXT_TYPES = ["code", "ssid", "duration", "price", "limit", "validity", "text"];
  const isText = (el) => TEXT_TYPES.includes(el.type);

  const TYPE_INFO = {
    code: { label: "Voucher Code", icon: "code" },
    ssid: { label: "Wi-Fi Name", icon: "wifi" },
    duration: { label: "Duration", icon: "clock" },
    price: { label: "Price", icon: "money" },
    limit: { label: "Limit Counts", icon: "people" },
    validity: { label: "Validity", icon: "calendar" },
    text: { label: "Text", icon: "text" },
    image: { label: "Image", icon: "image" },
    shape: { label: "Shape", icon: "shapes" },
    qr: { label: "QR Code", icon: "qr" },
  };
  const SHAPES = {
    rect: { label: "Rectangle", icon: "square" },
    ellipse: { label: "Ellipse", icon: "circle" },
    polygon: { label: "Polygon", icon: "triangle" },
  };
  /** A full ellipse without a hole is drawn in a simpler way. */
  const isArc = (el) => el.kind === "ellipse" && (el.sweep < 100 || el.ratio > 0);
  const layerInfo = (el) => (el.type === "shape" ? SHAPES[el.kind] : TYPE_INFO[el.type]);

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
    name: ["", str(60)], // For the Layers panel. Only text can go without one, it shows its content instead.
  };
  const TEXT = {
    font: ["Gabarito", (v) => (isFontName(v) ? v : undefined)],
    size: [10, num(1, 400)],
    bold: [false, bool],
    italic: [false, bool],
    underline: [false, bool],
    color: ["#111111", color],
    align: ["left", oneOf("left", "center", "right")],
    fill: [null, colorOrNone],
    radius: [0, num(0, 14)],
    pad: [0, num(0, 5)],
  };
  const FIELDS = {
    code: { ...COMMON, ...TEXT },
    ssid: { ...COMMON, ...TEXT },
    duration: { ...COMMON, ...TEXT, style: ["letter", oneOf("full", "short", "letter")] },
    price: { ...COMMON, ...TEXT },
    limit: { ...COMMON, ...TEXT },
    validity: { ...COMMON, ...TEXT },
    text: { ...COMMON, ...TEXT, text: ["Your text", str(2000)] },
    image: {
      ...COMMON,
      asset: ["builtin:logo", str(80)],
      fit: ["contain", oneOf("contain", "cover")],
      radius: [0, num(0, 14)],
    },
    shape: {
      ...COMMON,
      kind: ["rect", oneOf(...Object.keys(SHAPES))],
      sides: [3, (v) => num(3, 12)(Math.round(v))],
      // For ellipses. The start is in degrees, clockwise from the right side. The other two are in percent.
      start: [0, num(0, 360)],
      sweep: [100, num(1, 100)],
      ratio: [0, num(0, 99)],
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

  /* ---------- Layer names ---------- */

  /** Adds a number when the name is taken: Rectangle, Rectangle 2, Rectangle 3. */
  const uniqueName = (name, taken) => {
    if (!taken.has(name)) return name;
    const base = name.replace(/ \d+$/, "").slice(0, 55);
    let number = 2;
    while (taken.has(`${base} ${number}`)) number++;
    return `${base} ${number}`;
  };

  /** What every layer is called, by id. Text without a name shows its first line. */
  const layerNames = (elements) => {
    const names = new Map(elements.filter((el) => el.name).map((el) => [el.id, el.name]));
    const taken = new Set(names.values());
    // Ids end with the time they were made, so the oldest text keeps its name when layers move.
    const age = (el) => el.id.slice(-8) + el.id;
    const unnamed = elements.filter((el) => !el.name).sort((a, b) => (age(a) < age(b) ? -1 : 1));
    for (const el of unnamed) {
      const text =
        el.type === "text" ? el.text.trim().split("\n")[0].slice(0, 40) || "Empty text" : layerInfo(el).label;
      const name = uniqueName(text, taken);
      names.set(el.id, name);
      taken.add(name);
    }
    return names;
  };

  /** Gives new or renamed elements a name that no other layer has. Text stays unnamed until the user names it. */
  const nameElements = (added, existing = []) => {
    const taken = new Set(layerNames(existing).values());
    for (const el of added) {
      if (!el.name && el.type === "text") continue;
      el.name = uniqueName(el.name || layerInfo(el).label, taken);
      taken.add(el.name);
    }
    return added;
  };

  const SAFE_ASSET = /^data:image\/(png|jpeg|gif|webp|svg\+xml);base64,[a-z0-9+/=]+$/i;

  /** All caps used to be a font setting. Text that had it keeps its look, codes go back to how they were typed. */
  const withoutCaps = (el) =>
    el.caps === true && typeof el.text === "string" ? { ...el, text: el.text.toUpperCase() } : el;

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
      .map((el) => makeElement(el.type, withoutCaps(el)))
      .filter((el) => el.type !== "image" || BUILTIN_IMAGES[el.asset] || assets[el.asset]);
    nameElements(elements);
    const page = clean(PAGE, source.page);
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

  /* Built-in templates. They have the size and layout of the voucher from version 1, 60 per long page. */
  const defaultTemplate = (id, name, logo, color) => ({
    id,
    name,
    w: 1.6,
    h: 1,
    elements: [
      { type: "image", asset: logo, x: 0.11, y: 0.21, w: 0.83, h: 0.19 },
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
        fill: color,
        radius: 0.04,
        pad: 0.04,
      },
      { type: "code", x: 0.11, y: 0.5, w: 1.38, h: 0.25, size: 14, bold: true, color },
      { type: "text", name: "Code Label", text: "Voucher Code", x: 0.115, y: 0.75, w: 1, h: 0.1, size: 5 },
    ],
  });
  const TEMPLATES = [
    defaultTemplate("template-black", "Default Template (Black)", "builtin:logo-black", "#111111"),
    defaultTemplate("template-color", "Default Template (Color)", "builtin:logo", "#075dce"),
  ];
  const DEFAULT_TEMPLATE = "template-black";

  const isTemplate = (design) => TEMPLATES.some((template) => template.id === design.id);
  /** A built-in template, with the page settings (paper, margins, cut lines) that were last used with it. */
  const fromTemplate = (id = DEFAULT_TEMPLATE) => {
    const template = TEMPLATES.find((item) => item.id === id);
    let page = {};
    try {
      page = JSON.parse(VG.storage.local.get(`page-${id}`)) || {};
    } catch {
      /* Use the standard page settings. */
    }
    return normalize({ ...template, page });
  };
  /** Everything that makes up the look of a voucher, to tell if two designs are the same. */
  const look = ({ w, h, bg, elements }) => JSON.stringify([w, h, bg, elements.map((el) => ({ ...el, id: undefined }))]);

  /** Tells if a design is the single "Default" template from before there were two, without any edits. */
  const isOldDefault = (design) => {
    const old = normalize(defaultTemplate("", "Default", "builtin:logo", "#111111"));
    const unnamed = ({ elements, ...rest }) => look({ ...rest, elements: elements.map((el) => ({ ...el, name: "" })) });
    return design.name === old.name && unnamed(design) === unnamed(old);
  };

  const blank = () =>
    normalize({
      name: "Untitled design",
      w: 2,
      h: 1.2,
      elements: [
        { type: "code", x: 0.2, y: 0.42, w: 1.6, h: 0.36, font: NEW_TEXT_FONT, size: 18, bold: true, align: "center" },
      ],
    });

  Object.assign(VG, {
    FONTS,
    NEW_TEXT_FONT,
    SAMPLE_CODE,
    fontStack,
    isFontName,
    PAPERS,
    BUILTIN_IMAGES,
    LIMITS,
    TYPE_INFO,
    SHAPES,
    isArc,
    layerInfo,
    layerNames,
    nameElements,
    TEMPLATES,
    isText,
    makeElement,
    normalize,
    isTemplate,
    fromTemplate,
    look,
    blank,
    isOldDefault,
  });
})();
