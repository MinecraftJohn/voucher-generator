/* Light, dark and system themes, plus the accent color picked by the user. */
window.VG = window.VG || {};

(() => {
  const { h, icon, storage } = VG;
  const root = document.documentElement;

  const THEMES = [
    { value: "system", label: "System", icon: "desktop" },
    { value: "light", label: "Light", icon: "sun" },
    { value: "dark", label: "Dark", icon: "moon" },
  ];

  const DEFAULT_ACCENT = "#075dce"; // Its shades are the denim palette at the top of style.css.
  const ACCENTS = [
    { value: DEFAULT_ACCENT, label: "Denim" },
    { value: "#6d3fd8", label: "Violet" },
    { value: "#c42a86", label: "Pink" },
    { value: "#cf2f3a", label: "Red" },
    { value: "#c2500a", label: "Orange" },
    { value: "#1b7f45", label: "Green" },
    { value: "#0b7a80", label: "Teal" },
  ];

  /* ---------- Color math ---------- */

  const toRgb = (hex) => [1, 3, 5].map((start) => parseInt(hex.slice(start, start + 2), 16));
  const toHex = (rgb) => `#${rgb.map((part) => Math.round(part).toString(16).padStart(2, "0")).join("")}`;
  const mix = (from, to, amount) => {
    const target = toRgb(to);
    return toHex(toRgb(from).map((part, i) => part + (target[i] - part) * amount));
  };
  const luminance = (hex) => {
    const [r, g, b] = toRgb(hex).map((part) => {
      const value = part / 255;
      return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrast = (a, b) => {
    const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (light + 0.05) / (dark + 0.05);
  };
  /** White or near black, whichever is easier to read on this color. */
  const labelOn = (fill) => {
    const white = contrast("#ffffff", fill);
    return white >= 4.5 || white > contrast("#14171a", fill) ? "#ffffff" : "#14171a";
  };
  /** Moves a color toward black or white until it stands out enough from the background. */
  const readable = (color, background, wanted, toward) => {
    let result = color;
    for (let step = 1; step <= 20 && contrast(result, background) < wanted; step++) {
      result = mix(color, toward, step / 20);
    }
    return result;
  };

  /** Any color works as an accent, even white or black, because the shades adapt to each theme. */
  const accentShades = (color) => {
    const shades = {};
    const modes = [
      { name: "light", background: "#ffffff", surface: "#ffffff", toward: "#000000" },
      { name: "dark", background: "#1c1e21", surface: "#26282c", toward: "#ffffff" },
    ];
    for (const { name, background, surface, toward } of modes) {
      const fill = readable(color, background, 1.8, toward);
      const onFill = labelOn(fill);
      shades[`--accent-${name}`] = fill;
      // Hovering moves away from the label color, so the label only gets easier to read.
      shades[`--accent-hover-${name}`] = mix(fill, onFill === "#ffffff" ? "#000000" : "#ffffff", 0.14);
      shades[`--on-accent-${name}`] = onFill;
      shades[`--accent-text-${name}`] = readable(color, surface, 4.5, toward);
    }
    return shades;
  };

  /* ---------- Applying and remembering ---------- */

  const currentTheme = () => {
    const saved = storage.local.get("theme");
    return THEMES.some((theme) => theme.value === saved) ? saved : "system";
  };
  const applyTheme = (value) => {
    storage.local.set("theme", value);
    root.dataset.theme = value;
  };

  let accent = DEFAULT_ACCENT;
  const applyAccent = (color) => {
    accent = color;
    const isDefault = color === DEFAULT_ACCENT;
    const shades = accentShades(color);
    for (const [name, value] of Object.entries(shades)) {
      if (isDefault) root.style.removeProperty(name);
      else root.style.setProperty(name, value);
    }
    // The shades are saved too, so app.html can apply them before the page is drawn.
    storage.local.set("accent", JSON.stringify(isDefault ? { color } : { color, shades }));
  };
  const restoreAccent = () => {
    try {
      const { color } = JSON.parse(storage.local.get("accent"));
      if (/^#[0-9a-f]{6}$/i.test(color)) return applyAccent(color.toLowerCase());
    } catch {
      /* Nothing saved yet. */
    }
    applyAccent(DEFAULT_ACCENT);
  };

  /* ---------- The popup ---------- */

  const openPopup = (anchor) => {
    const themeButtons = THEMES.map((theme) =>
      h(
        "button",
        { type: "button", onclick: () => pick(() => applyTheme(theme.value)) },
        icon(theme.icon),
        theme.label,
      ),
    );
    const swatches = ACCENTS.map(({ value, label }) =>
      h(
        "button",
        {
          type: "button",
          class: "accent",
          title: label,
          "aria-label": label,
          style: { "--swatch": value },
          onclick: () => pick(() => applyAccent(value)),
        },
        icon("check"),
      ),
    );
    // The last circle opens the color picker. It takes on the custom color while that's in use.
    const picker = h("input", { type: "color", oninput: () => pick(() => applyAccent(picker.value)) });
    const custom = h(
      "label",
      { class: "accent custom", title: "Custom color" },
      icon("eyedropper"),
      icon("check"),
      picker,
    );

    const pick = (change) => {
      change();
      refresh();
    };
    const refresh = () => {
      themeButtons.forEach((button, i) =>
        button.setAttribute("aria-pressed", String(THEMES[i].value === currentTheme())),
      );
      swatches.forEach((button, i) => button.setAttribute("aria-pressed", String(ACCENTS[i].value === accent)));
      const isCustom = !ACCENTS.some(({ value }) => value === accent);
      custom.classList.toggle("active", isCustom);
      custom.style.setProperty("--swatch", isCustom ? accent : "");
      custom.style.setProperty("--on-swatch", isCustom ? labelOn(accent) : "");
      picker.value = accent;
      picker.setAttribute("aria-label", isCustom ? `Custom accent color, now ${accent}` : "Custom accent color");
    };
    refresh();

    const box = h(
      "div",
      { class: "menu appearance", role: "dialog", "aria-label": "Appearance" },
      h("h2", {}, "Theme"),
      h("div", { class: "segmented", role: "group", "aria-label": "Theme" }, themeButtons),
      h("h2", {}, "Accent color"),
      h("div", { class: "accents", role: "group", "aria-label": "Accent color" }, swatches, custom),
    );
    VG.popup(anchor, box);
  };

  VG.theme = {
    init() {
      applyTheme(currentTheme());
      restoreAccent();
    },
    open: openPopup,
  };
})();
