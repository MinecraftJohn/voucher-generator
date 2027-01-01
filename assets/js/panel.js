/* The right side panel of the Design tab. It shows settings for whatever is selected. */
window.VG = window.VG || {};

(() => {
  const { h, icon, iconButton, store, clamp, round, isText, FONTS, LIMITS, TYPE_INFO } = VG;

  /* ---------- Reusable fields ----------
     Each field reads its value with get() and writes with set(). Fields are kept in sync
     while the user drags on the canvas, except the one being typed in. */

  let syncs = [];
  const track = (sync) => {
    syncs.push(sync);
    sync();
  };

  const labelled = (label, control) =>
    h("label", { class: "field" }, h("span", { class: "field-label" }, label), control);

  const numberField = (label, { get, set, min, max, step = 0.01, unit = "", digits = 2 }) => {
    const input = h("input", { type: "number", min, max, step, inputmode: "decimal" });
    const show = () => (input.value = round(get(), digits));
    input.oninput = () => {
      const value = parseFloat(input.value);
      if (Number.isFinite(value) && value >= min && value <= max) set(value);
    };
    input.onblur = () => {
      const value = parseFloat(input.value);
      if (Number.isFinite(value) && (value < min || value > max)) set(clamp(value, min, max));
      show();
    };
    // Braces matter here: returning false from a key handler blocks the key.
    input.onkeydown = (event) => {
      if (event.key === "Enter") input.blur();
    };
    track(() => document.activeElement !== input && show());
    return labelled(label, h("span", { class: "input" }, input, unit && h("span", { class: "unit" }, unit)));
  };

  const textField = (label, { get, set, rows, placeholder, type = "text" }) => {
    const input = rows
      ? h("textarea", { rows, placeholder, class: "input" })
      : h("input", { type, placeholder, class: "input", autocomplete: "off", spellcheck: "false" });
    input.oninput = () => set(input.value);
    track(() => document.activeElement !== input && (input.value = get()));
    return labelled(label, input);
  };

  const selectField = (label, { get, set, options }) => {
    const select = h(
      "select",
      {},
      options.map((option) => h("option", { value: option.value, style: option.style }, option.label)),
    );
    select.onchange = () => set(select.value);
    track(() => (select.value = get()));
    return labelled(label, h("span", { class: "input select" }, select, icon("chevron")));
  };

  /** A color swatch with a hex box. With "optional", the color can also be turned off. */
  const colorField = (label, { get, set, optional, fallback = "#ffffff" }) => {
    const picker = h("input", { type: "color", "aria-label": label });
    const hex = h("input", { type: "text", maxlength: 7, spellcheck: "false", "aria-label": `${label} hex code` });
    const clear = optional && iconButton("close", `Remove ${label.toLowerCase()}`, () => set(null), "small");
    const swatch = h("span", { class: "swatch" }, picker);
    picker.oninput = () => set(picker.value);
    hex.oninput = () => {
      const value = hex.value.trim().replace(/^#?/, "#");
      if (/^#[0-9a-f]{6}$/i.test(value)) set(value.toLowerCase());
    };
    hex.onblur = () => show();
    const show = () => {
      const value = get();
      picker.value = value || fallback;
      swatch.classList.toggle("none", !value);
      swatch.style.setProperty("--swatch", value || "transparent");
      if (document.activeElement !== hex) hex.value = value || "None";
      if (clear) clear.hidden = !value;
    };
    track(show);
    return h(
      "div",
      { class: "field color-field" },
      h("span", { class: "field-label" }, label),
      h("span", { class: "input color" }, swatch, hex, clear),
    );
  };

  const segmented = (label, { get, set, options }) => {
    const buttons = options.map((option) =>
      h(
        "button",
        {
          type: "button",
          title: option.title || option.label,
          "aria-label": option.icon ? option.title : null,
          onclick: () => set(option.value),
        },
        option.icon ? icon(option.icon) : option.label,
      ),
    );
    track(() =>
      buttons.forEach((button, i) => button.setAttribute("aria-pressed", String(options[i].value === get()))),
    );
    return h("div", { class: "segmented", role: "group", "aria-label": label }, buttons);
  };

  const toggles = (label, items) => {
    const buttons = items.map((item) =>
      h(
        "button",
        { type: "button", title: item.label, "aria-label": item.label, onclick: () => item.set(!item.get()) },
        icon(item.icon),
      ),
    );
    track(() => buttons.forEach((button, i) => button.setAttribute("aria-pressed", String(items[i].get()))));
    return h("div", { class: "segmented toggles", role: "group", "aria-label": label }, buttons);
  };

  const section = (title, ...children) => h("section", { class: "section" }, title && h("h2", {}, title), children);
  const row = (...children) => h("div", { class: "row" }, children);
  const pill = (iconName, label, onClick, className = "") =>
    h("button", { type: "button", class: `btn ${className}`, onclick: onClick }, iconName && icon(iconName), label);

  VG.fields = { labelled, numberField, textField, selectField, colorField, segmented, section, row, pill };
  /** Builds a panel with its own set of fields and returns a function that refreshes them. */
  VG.buildFields = (root, build) => {
    const outer = syncs;
    syncs = [];
    root.replaceChildren(...build().filter(Boolean));
    const own = syncs;
    syncs = outer;
    return () => own.forEach((sync) => sync());
  };

  /** Marks a panel once it's scrolled, so its header gets a line and shadow. */
  VG.markScrolled = (root) =>
    root.addEventListener("scroll", () => root.classList.toggle("scrolled", root.scrollTop > 0), { passive: true });

  /* ---------- Settings for the selected element ---------- */

  /** Shortcut for a field that is tied to one property of an element. */
  const bind = (id, key) => ({
    get: () => store.design.elements.find((el) => el.id === id)?.[key],
    set: (value) =>
      store.update((design) => {
        const el = design.elements.find((item) => item.id === id);
        if (el) el[key] = value;
      }, `${id}-${key}`),
  });

  const textSettings = (el) => [
    el.type === "text" &&
      section(
        "Text",
        textField("Content", { ...bind(el.id, "text"), rows: 2 }),
        h("p", { class: "hint" }, "Tip: {code}, {duration} and {number} get filled in on every voucher."),
      ),
    section(
      "Font",
      row(
        selectField("Font", {
          ...bind(el.id, "font"),
          options: FONTS.map((font) => ({ value: font.name, label: font.name, style: { "font-family": font.stack } })),
        }),
        numberField("Size", { ...bind(el.id, "size"), min: 1, max: 400, step: 0.5, digits: 1, unit: "pt" }),
      ),
      row(
        toggles("Text style", [
          { icon: "bold", label: "Bold", ...bind(el.id, "bold") },
          { icon: "italic", label: "Italic", ...bind(el.id, "italic") },
          { icon: "underline", label: "Underline", ...bind(el.id, "underline") },
          { icon: "caps", label: "All caps", ...bind(el.id, "caps") },
        ]),
        segmented("Text alignment", {
          ...bind(el.id, "align"),
          options: [
            { value: "left", icon: "textLeft", title: "Align text left" },
            { value: "center", icon: "textCenter", title: "Center text" },
            { value: "right", icon: "textRight", title: "Align text right" },
          ],
        }),
      ),
      row(
        colorField("Color", bind(el.id, "color")),
        numberField("Letter spacing", { ...bind(el.id, "spacing"), min: -5, max: 50, step: 0.25, unit: "pt" }),
      ),
      el.type !== "text" && h("p", { class: "hint" }, "Long text shrinks to stay inside its box."),
    ),
    section(
      "Background",
      colorField("Fill", { ...bind(el.id, "fill"), optional: true }),
      row(
        numberField("Corners", { ...bind(el.id, "radius"), min: 0, max: 14, unit: "in" }),
        numberField("Side padding", { ...bind(el.id, "pad"), min: 0, max: 5, unit: "in" }),
      ),
    ),
  ];

  const makeBackground = (id) => {
    store.update((design) => {
      const index = design.elements.findIndex((el) => el.id === id);
      const [el] = design.elements.splice(index, 1);
      design.elements.unshift({ ...el, x: 0, y: 0, w: design.w, h: design.h, rot: 0, fit: "cover", radius: 0 });
    });
  };
  const imageSettings = (el) => [
    section(
      "Image",
      row(
        pill("image", "Replace", () => VG.editor.chooseImage(el.id)),
        pill("background", "Fill voucher", () => makeBackground(el.id)),
      ),
      row(
        segmented("Image fit", {
          ...bind(el.id, "fit"),
          options: [
            { value: "contain", label: "Fit", title: "Show the whole image" },
            { value: "cover", label: "Crop", title: "Fill the box and crop the rest" },
          ],
        }),
      ),
      numberField("Corners", { ...bind(el.id, "radius"), min: 0, max: 14, unit: "in" }),
    ),
  ];

  const shapeSettings = (el) => [
    section(
      "Shape",
      colorField("Fill", { ...bind(el.id, "fill"), optional: true }),
      row(
        colorField("Outline", { ...bind(el.id, "stroke"), optional: true, fallback: "#111111" }),
        numberField("Thickness", { ...bind(el.id, "strokeWidth"), min: 0.1, max: 50, step: 0.25, unit: "pt" }),
      ),
      el.kind === "rect" && numberField("Corners", { ...bind(el.id, "radius"), min: 0, max: 14, unit: "in" }),
    ),
  ];

  const qrSettings = (el) => {
    const mode = bind(el.id, "mode");
    return [
      section(
        "QR code",
        segmented("QR type", {
          get: mode.get,
          set: (value) => {
            mode.set(value);
            render();
          },
          options: [
            { value: "wifi", label: "Join Wi-Fi" },
            { value: "text", label: "Link or text" },
          ],
        }),
        ...(el.mode === "wifi"
          ? [
              textField("Network name (SSID)", { ...bind(el.id, "ssid"), placeholder: "My Wi-Fi" }),
              selectField("Security", {
                get: bind(el.id, "security").get,
                set: (value) => {
                  bind(el.id, "security").set(value);
                  render();
                },
                options: [
                  { value: "nopass", label: "Open, no password" },
                  { value: "WPA", label: "WPA / WPA2 / WPA3" },
                  { value: "WEP", label: "WEP" },
                ],
              }),
              el.security !== "nopass" && textField("Wi-Fi password", bind(el.id, "password")),
              h("p", { class: "hint" }, "Scanning this joins the network. Guests still type the voucher code after."),
            ]
          : [
              textField("Link or text", { ...bind(el.id, "content"), rows: 2, placeholder: "https://" }),
              h("p", { class: "hint" }, "You can use {code} here too, so every voucher gets its own QR."),
            ]),
      ),
      section(
        "Colors",
        row(
          colorField("Code", bind(el.id, "color")),
          colorField("Background", { ...bind(el.id, "fill"), optional: true }),
        ),
      ),
    ];
  };

  const alignButtons = () =>
    h(
      "div",
      { class: "button-strip", role: "group", "aria-label": "Position" },
      [
        ["alignLeft", "Align left", "left"],
        ["alignCenter", "Center horizontally", "cx"],
        ["alignRight", "Align right", "right"],
        ["alignTop", "Align top", "top"],
        ["alignMiddle", "Center vertically", "cy"],
        ["alignBottom", "Align bottom", "bottom"],
      ].map(([name, label, side]) => iconButton(name, label, () => VG.editor.align(side))),
    );

  const positionSettings = (el) =>
    section(
      "Position",
      alignButtons(),
      row(
        numberField("X", { ...bind(el.id, "x"), min: -28, max: 28, unit: "in" }),
        numberField("Y", { ...bind(el.id, "y"), min: -28, max: 28, unit: "in" }),
      ),
      row(
        numberField("Width", { ...bind(el.id, "w"), min: 0.01, max: 28, unit: "in" }),
        numberField("Height", { ...bind(el.id, "h"), min: 0.01, max: 28, unit: "in" }),
      ),
      row(
        numberField("Rotation", { ...bind(el.id, "rot"), min: -360, max: 360, step: 1, digits: 0, unit: "°" }),
        numberField("Opacity", {
          get: () => (bind(el.id, "opacity").get() ?? 1) * 100,
          set: (value) => bind(el.id, "opacity").set(value / 100),
          min: 0,
          max: 100,
          step: 5,
          digits: 0,
          unit: "%",
        }),
      ),
    );

  const setLocked = (ids, locked) =>
    store.update((design) => design.elements.forEach((el) => ids.includes(el.id) && (el.locked = locked)));

  const selectionHeader = (title, selected) => {
    const locked = selected.every((el) => el.locked);
    const ids = selected.map((el) => el.id);
    return h(
      "header",
      { class: "panel-head" },
      h("h1", {}, title),
      iconButton("forward", "Bring forward", () => VG.editor.reorder(1)),
      iconButton("backward", "Send backward", () => VG.editor.reorder(-1)),
      iconButton("duplicate", "Duplicate (Ctrl+D)", VG.editor.duplicate),
      iconButton(locked ? "lock" : "unlock", locked ? "Unlock" : "Lock in place", () => {
        setLocked(ids, !locked);
        render();
      }),
      iconButton("delete", locked ? "Unlock it first to delete" : "Delete", VG.editor.removeSelected),
    );
  };

  /* ---------- Settings for the voucher itself ---------- */

  let scaleContent = false;
  const setSize = (key, value) =>
    store.update((design) => {
      const old = { w: design.w, h: design.h };
      design[key] = value;
      if (!scaleContent) return;
      const sx = design.w / old.w;
      const sy = design.h / old.h;
      for (const el of design.elements) {
        const fixedShape = el.type === "qr" || el.type === "image";
        const both = Math.min(sx, sy);
        const w = el.w * (fixedShape ? both : sx);
        const height = el.h * (fixedShape ? both : sy);
        el.x = (el.x + el.w / 2) * sx - w / 2;
        el.y = (el.y + el.h / 2) * sy - height / 2;
        el.w = w;
        el.h = height;
      }
    }, `size-${key}`);

  const layerList = () => {
    const list = h("ul", { class: "layers" });
    track(() => {
      if (list.contains(document.activeElement)) return;
      list.replaceChildren(
        ...[...store.design.elements]
          .reverse()
          .map((el) =>
            h(
              "li",
              {},
              h(
                "button",
                { type: "button", onclick: () => store.select(el.id) },
                icon(TYPE_INFO[el.type].icon),
                h("span", {}, VG.editor.label(el)),
                el.locked && icon("lock"),
              ),
            ),
          ),
      );
    });
    return list;
  };

  const voucherSettings = () => {
    const size = (key) => ({
      get: () => store.design[key],
      set: (value) => setSize(key, value),
      min: LIMITS.minSize,
      max: LIMITS.maxSize,
      step: 0.05,
      unit: "in",
    });
    const presets = [
      ["1.6 × 1", 1.6, 1],
      ["2 × 1.2", 2, 1.2],
      ["2.5 × 1.5", 2.5, 1.5],
      ["3.5 × 2", 3.5, 2],
    ];
    const scaleBox = h("input", { type: "checkbox" });
    scaleBox.checked = scaleContent;
    scaleBox.onchange = () => (scaleContent = scaleBox.checked);
    return [
      h("header", { class: "panel-head" }, h("h1", {}, "Voucher")),
      section(
        "Size",
        row(numberField("Width", size("w")), numberField("Height", size("h"))),
        h(
          "div",
          { class: "chips" },
          presets.map(([label, w, height]) =>
            h(
              "button",
              {
                type: "button",
                class: "chip",
                onclick: () => {
                  setSize("w", w);
                  setSize("h", height);
                },
              },
              label,
            ),
          ),
        ),
        h("label", { class: "check" }, scaleBox, "Stretch the layout when the size changes"),
      ),
      section(
        "Background",
        colorField("Color", {
          get: () => store.design.bg,
          set: (value) => store.update((design) => (design.bg = value), "bg"),
        }),
      ),
      section(
        "Layers",
        layerList(),
        !store.design.elements.length &&
          h("p", { class: "hint" }, "Nothing here yet. Add something from the bar above the voucher."),
      ),
    ];
  };

  /* ---------- Putting it together ---------- */

  let root;
  let refresh = () => {};
  let builtFor = null;

  const render = () => {
    if (!store.design || store.view !== "design") return;
    const selected = store.selected();
    refresh = VG.buildFields(root, () => {
      if (!selected.length) return voucherSettings();
      if (selected.length > 1)
        return [selectionHeader(`${selected.length} selected`, selected), section("Position", alignButtons())];
      const [el] = selected;
      const settings = isText(el)
        ? textSettings(el)
        : { image: imageSettings, shape: shapeSettings, qr: qrSettings }[el.type](el);
      return [selectionHeader(TYPE_INFO[el.type].label, selected), ...settings, positionSettings(el)];
    });
    builtFor = signature();
  };
  /** What decides which fields are shown. Undo can change it without changing the selection. */
  const signature = () => {
    const parts = store.selected().map((el) => [el.id, el.locked, el.mode, el.security]);
    return JSON.stringify([store.design.id, parts, store.design.elements.length === 0]);
  };

  VG.panel = {
    init(node) {
      root = node;
      VG.markScrolled(root);
      store.on("select", () => {
        root.scrollTop = 0;
        render();
      });
      store.on("view", render);
      store.on("open", render);
      store.on("change", () => (store.view === "design" && builtFor !== signature() ? render() : refresh()));
    },
  };
})();
