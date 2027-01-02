/* The side panels of the Design page: layers on the left, settings for whatever is selected on the right. */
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

  const textField = (label, { get, set, rows, placeholder, type = "text", ...more }) => {
    const input = rows
      ? h("textarea", { rows, placeholder, class: "input" })
      : h("input", { type, placeholder, class: "input", autocomplete: "off", spellcheck: "false", ...more });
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
  const colorField = (label, { get, set, optional, fallback = "#ffffff", isOff }) => {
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
      // Grayed out instead of hidden, so the fields around it don't move.
      picker.disabled = hex.disabled = Boolean(isOff?.());
      field.classList.toggle("off", picker.disabled);
    };
    const field = h(
      "div",
      { class: "field color-field" },
      h("span", { class: "field-label" }, label),
      h("span", { class: "input color" }, swatch, hex, clear),
    );
    track(show);
    return field;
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
        item.icon ? icon(item.icon) : item.text,
      ),
    );
    track(() => buttons.forEach((button, i) => button.setAttribute("aria-pressed", String(items[i].get()))));
    return h("div", { class: "segmented toggles", role: "group", "aria-label": label }, buttons);
  };

  const section = (title, ...children) => h("section", { class: "section" }, title && h("h2", {}, title), children);
  const row = (...children) => h("div", { class: "row" }, children.filter(Boolean));
  const pill = (iconName, label, onClick, className = "") =>
    h("button", { type: "button", class: `btn ${className}`, onclick: onClick }, iconName && icon(iconName), label);

  VG.fields = { labelled, numberField, textField, selectField, colorField, segmented, toggles, section, row, pill };
  /** What a button or field is called, to find it again after its panel was rebuilt. */
  const nameOf = (control) =>
    control.getAttribute("aria-label") ||
    control.closest("label")?.querySelector(".field-label").textContent ||
    control.textContent;

  /**
   * Builds a panel with its own set of fields and returns a function that refreshes them.
   * Replacing everything would make the panel lose its scroll position and the focus, so both are put back.
   */
  VG.buildFields = (root, build) => {
    const outer = syncs;
    syncs = [];
    const { scrollTop } = root;
    const sameName = (name) =>
      [...root.querySelectorAll("button, input, select, textarea")].filter((control) => nameOf(control) === name);
    const focused = root.contains(document.activeElement) && nameOf(document.activeElement);
    const position = focused && sameName(focused).indexOf(document.activeElement);
    root.replaceChildren(...build().filter(Boolean));
    if (focused) sameName(focused)[position]?.focus({ preventScroll: true });
    root.scrollTop = scrollTop;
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

  /** Looks like a dropdown. It has the ready-to-use fonts, the ones picked from this computer, and two ways to get more. */
  const fontField = (id) => {
    const font = bind(id, "font");
    const name = h("span", { class: "font-name" });
    const button = h(
      "button",
      { type: "button", class: "input font-button", "aria-haspopup": "menu", "aria-expanded": "false" },
      name,
      icon("chevron"),
    );
    button.onclick = () =>
      VG.menu(button, [
        {
          list: [...FONTS.filter((item) => item.listed).map((item) => item.name), ...VG.localFonts()].map((label) => ({
            label,
            style: { "font-family": VG.fontStack(label) },
            current: label === font.get(),
            run: () => font.set(label),
          })),
        },
        { divider: true },
        { icon: "search", label: "Find more on Google Fonts", run: () => VG.openGoogleFonts(font.set) },
        { icon: "desktop", label: "Load local font", run: () => VG.openLocalFonts(font.set) },
      ]);
    track(() => {
      name.textContent = font.get();
      name.style.fontFamily = VG.fontStack(font.get());
      button.setAttribute("aria-label", `Font: ${font.get()}`);
    });
    return h("div", { class: "field" }, h("span", { class: "field-label" }, "Font"), button);
  };

  const textSettings = (el) => [
    el.type === "text" &&
      section(
        "Text",
        textField("Content", { ...bind(el.id, "text"), rows: 2 }),
        h(
          "p",
          { class: "hint" },
          "Tip: {code}, {wifi}, {duration}, {price}, {limit}, {validity} and {number} get filled in on every voucher.",
        ),
      ),
    el.type === "duration" &&
      section(
        "Duration",
        segmented("Duration style", {
          ...bind(el.id, "style"),
          options: Object.entries(VG.DURATION_STYLES).map(([value, { label, example }]) => ({
            value,
            label,
            title: `Like ${example}`,
          })),
        }),
      ),
    section(
      "Font",
      fontField(el.id),
      row(
        toggles("Text style", [
          { icon: "bold", label: "Bold", ...bind(el.id, "bold") },
          { icon: "italic", label: "Italic", ...bind(el.id, "italic") },
          { icon: "underline", label: "Underline", ...bind(el.id, "underline") },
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
        numberField("Size", { ...bind(el.id, "size"), min: 1, max: 400, step: 0.5, digits: 1, unit: "pt" }),
      ),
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

  const shapeSettings = (el) => {
    const sides = bind(el.id, "sides");
    return [
      section(
        "Shape",
        colorField("Fill", { ...bind(el.id, "fill"), optional: true }),
        colorField("Outline", { ...bind(el.id, "stroke"), optional: true, fallback: "#111111" }),
        row(
          numberField("Thickness", { ...bind(el.id, "strokeWidth"), min: 0.1, max: 50, step: 0.25, unit: "pt" }),
          el.kind === "ellipse"
            ? numberField("Ratio", { ...bind(el.id, "ratio"), min: 0, max: 99, step: 1, digits: 1, unit: "%" })
            : numberField("Corners", { ...bind(el.id, "radius"), min: 0, max: 14, unit: "in" }),
        ),
        el.kind === "ellipse" &&
          row(
            numberField("Start", { ...bind(el.id, "start"), min: 0, max: 360, step: 1, digits: 1, unit: "°" }),
            numberField("Sweep", { ...bind(el.id, "sweep"), min: 1, max: 100, step: 1, digits: 1, unit: "%" }),
          ),
        el.kind === "polygon" &&
          numberField("Sides", {
            get: sides.get,
            set: (value) => sides.set(Math.round(value)),
            min: 3,
            max: 12,
            step: 1,
            digits: 0,
          }),
      ),
    ];
  };

  const qrSettings = (el) => {
    const mode = bind(el.id, "mode");
    return [
      section(
        "QR Code",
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
        colorField("Code", bind(el.id, "color")),
        colorField("Background", { ...bind(el.id, "fill"), optional: true }),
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

  const panelHead = (title) => h("header", { class: "panel-head" }, h("h1", {}, title));

  /* ---------- Settings for the voucher itself ---------- */

  const voucherSettings = () => {
    const size = (key) => ({
      get: () => store.design[key],
      set: (value) => store.update((design) => (design[key] = value), `size-${key}`),
      min: LIMITS.minSize,
      max: LIMITS.maxSize,
      step: 0.05,
      unit: "in",
    });
    return [
      h("header", { class: "panel-head" }, h("h1", {}, "Voucher")),
      section("Size", row(numberField("Width", size("w")), numberField("Height", size("h")))),
      section(
        "Background",
        colorField("Color", {
          get: () => store.design.bg,
          set: (value) => store.update((design) => (design.bg = value), "bg"),
        }),
      ),
    ];
  };

  /* ---------- Layers panel ---------- */

  let layersRoot;
  let layersShown = "";
  let renaming = false;

  const layerButton = (id) => layersRoot.querySelector(`.layer[data-id="${id}"]`);

  const renameLayer = (id) => {
    const el = store.design.elements.find((item) => item.id === id);
    const button = layerButton(id);
    if (!el || !button) return;
    const before = VG.layerNames(store.design.elements).get(id);
    const input = h("input", {
      type: "text",
      class: "layer-name",
      maxlength: 60,
      value: before,
      spellcheck: "false",
      autocomplete: "off",
      "aria-label": "Layer name",
    });
    renaming = true;
    const finish = (save) => {
      if (!renaming) return;
      renaming = false;
      const name = input.value.trim();
      // An empty name goes back to the automatic one.
      if (save && name !== before) {
        store.update((design) => {
          const target = design.elements.find((item) => item.id === id);
          if (!target) return;
          target.name = name;
          VG.nameElements(
            [target],
            design.elements.filter((item) => item.id !== id),
          );
        });
      }
      layersShown = "";
      drawLayers();
    };
    input.onblur = () => finish(true);
    input.onkeydown = (event) => {
      if (event.isComposing || (event.key !== "Enter" && event.key !== "Escape")) return;
      event.preventDefault();
      event.stopPropagation();
      finish(event.key === "Enter");
      layerButton(id)?.focus();
    };
    button.replaceWith(h("span", { class: "layer" }, icon(VG.layerInfo(el).icon), input));
    input.focus();
    input.select();
  };

  const toggleLock = () => {
    const ids = [...store.selection];
    const locked = !store.selected().every((el) => el.locked);
    store.update((design) => design.elements.forEach((el) => ids.includes(el.id) && (el.locked = locked)));
  };

  /** The options of a layer, from its "..." button or a right click. They apply to everything that's selected. */
  const openLayerMenu = (id, at) => {
    if (!store.selection.includes(id)) store.select(id);
    const selected = store.selected();
    const locked = selected.every((el) => el.locked);
    const button = layerButton(id);
    VG.menu(
      at ? button : button.parentElement.querySelector(".layer-more"),
      [
        ...(selected.length === 1 ? [{ icon: "rename", label: "Rename", hint: "F2", run: () => renameLayer(id) }] : []),
        { icon: "duplicate", label: "Duplicate", hint: "Ctrl+D", run: VG.editor.duplicate },
        { icon: locked ? "unlock" : "lock", label: locked ? "Unlock" : "Lock", run: toggleLock },
        { divider: true },
        { icon: "forward", label: "Bring forward", run: () => VG.editor.reorder(1) },
        { icon: "backward", label: "Send backward", run: () => VG.editor.reorder(-1) },
        { divider: true },
        { icon: "delete", label: "Delete", hint: "Del", danger: true, run: VG.editor.removeSelected },
      ],
      at,
    );
  };

  /** Lets the mouse drag layers to a new spot. Touch keeps scrolling the list and uses the menu instead. */
  const startLayerDrag = (event, id) => {
    if (event.button !== 0 || event.pointerType === "touch" || renaming) return;
    const list = layersRoot.querySelector(".layers");
    const start = { x: event.clientX, y: event.clientY };
    const sideways = getComputedStyle(list).display === "flex"; // The phone layout is a row.
    const moving = store.selection.includes(id) ? [...store.selection] : [id];
    const rows = [...list.children];
    let dragging = false;
    let spot = null;

    const move = (moveEvent) => {
      if (!dragging) {
        if (Math.hypot(moveEvent.clientX - start.x, moveEvent.clientY - start.y) < 5) return;
        dragging = true;
        list.setPointerCapture(event.pointerId);
        list.classList.add("dragging");
        rows.forEach((row) => row.classList.toggle("moving", moving.includes(row.firstChild.dataset.id)));
      }
      const view = layersRoot.getBoundingClientRect();
      if (moveEvent.clientY > view.bottom - 32) layersRoot.scrollTop += 12;
      else if (moveEvent.clientY < view.top + 108) layersRoot.scrollTop -= 12;
      spot = rows.filter((row) => {
        const box = row.getBoundingClientRect();
        return sideways ? moveEvent.clientX > box.left + box.width / 2 : moveEvent.clientY > box.top + box.height / 2;
      }).length;
      rows.forEach((row, i) => {
        row.classList.toggle("drop-before", i === spot);
        row.classList.toggle("drop-after", i === rows.length - 1 && spot === rows.length);
      });
    };
    const end = (endEvent) => {
      removeEventListener("pointermove", move);
      removeEventListener("pointerup", end);
      removeEventListener("pointercancel", end);
      if (!dragging) return;
      list.classList.remove("dragging");
      rows.forEach((row) => row.classList.remove("moving", "drop-before", "drop-after"));
      if (endEvent.type === "pointercancel") return;
      // The list shows the front first, and the design keeps the front last.
      const order = [...store.design.elements].reverse();
      const isMoving = (el) => moving.includes(el.id);
      const next = [
        ...order.slice(0, spot).filter((el) => !isMoving(el)),
        ...order.filter(isMoving),
        ...order.slice(spot).filter((el) => !isMoving(el)),
      ];
      if (next.some((el, i) => el !== order[i])) store.update((design) => (design.elements = next.reverse()));
      store.select(moving);
    };
    addEventListener("pointermove", move);
    addEventListener("pointerup", end);
    addEventListener("pointercancel", end);
  };

  const layerRow = (layer) => {
    const { id } = layer;
    const onClick = (event) => {
      if (event.detail === 2) return renameLayer(id);
      if (!event.shiftKey) return store.select(id);
      store.select(layer.selected ? store.selection.filter((other) => other !== id) : [...store.selection, id]);
    };
    const more = iconButton("more", `Options for ${layer.label}`, () => openLayerMenu(id), "small layer-more");
    more.setAttribute("aria-haspopup", "menu");
    return h(
      "li",
      {
        class: layer.selected ? "selected" : "",
        oncontextmenu: (event) => {
          if (renaming) return;
          event.preventDefault();
          openLayerMenu(id, { x: event.clientX, y: event.clientY });
        },
      },
      h(
        "button",
        {
          type: "button",
          class: "layer",
          "data-id": id,
          "aria-pressed": String(layer.selected),
          title: "Double click to rename, drag to reorder",
          onclick: onClick,
          onpointerdown: (event) => startLayerDrag(event, id),
        },
        icon(layer.icon),
        h("span", {}, layer.label),
        layer.locked && icon("lock"),
      ),
      more,
    );
  };

  /** Everything on the voucher, front to back. Click one to select it, Shift + click to select several. */
  const drawLayers = () => {
    if (!store.design || store.view !== "design" || renaming) return;
    const names = VG.layerNames(store.design.elements);
    const layers = [...store.design.elements].reverse().map((el) => ({
      id: el.id,
      icon: VG.layerInfo(el).icon,
      label: names.get(el.id),
      locked: el.locked,
      selected: store.selection.includes(el.id),
    }));
    // This runs on every step of a drag, so only redraw when something in the list is different.
    const state = JSON.stringify(layers);
    if (state === layersShown) return;
    layersShown = state;

    const focused = layersRoot.contains(document.activeElement) && document.activeElement.dataset.id;
    layersRoot.replaceChildren(
      panelHead("Layers"),
      layers.length
        ? h("ul", { class: "layers" }, layers.map(layerRow))
        : h("p", { class: "hint" }, "Nothing here yet. Add something from the bar above the voucher."),
    );
    if (focused) layerButton(focused)?.focus({ preventScroll: true });
    layersRoot.querySelector(".selected")?.scrollIntoView({ block: "nearest", inline: "nearest" });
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
      if (selected.length > 1) return [panelHead(`${selected.length} selected`), section("Position", alignButtons())];
      const [el] = selected;
      const settings = isText(el)
        ? textSettings(el)
        : { image: imageSettings, shape: shapeSettings, qr: qrSettings }[el.type](el);
      return [panelHead(el.name || TYPE_INFO[el.type].label), positionSettings(el), ...settings];
    });
    builtFor = signature();
  };
  /** What decides which fields are shown. Undo can change it without changing the selection. */
  const signature = () => {
    const parts = store.selected().map((el) => [el.id, el.name, el.mode, el.security]);
    return JSON.stringify(parts);
  };

  VG.panel = {
    init(node, layersNode) {
      root = node;
      layersRoot = layersNode;
      VG.markScrolled(root);
      VG.markScrolled(layersRoot);
      ["select", "view", "open", "change"].forEach((event) => store.on(event, drawLayers));
      addEventListener("keydown", (event) => {
        if (event.key !== "F2" || store.view !== "design" || store.selection.length !== 1) return;
        if (event.target.closest?.("input, textarea, select, [contenteditable], dialog, .menu")) return;
        event.preventDefault();
        renameLayer(store.selection[0]);
      });
      store.on("select", () => {
        root.scrollTop = 0;
        render();
      });
      store.on("view", render);
      store.on("open", render);
      store.on("change", () => {
        // On other pages the fields can belong to a design that isn't open anymore. They get rebuilt on the way back.
        if (store.view !== "design") return;
        if (builtFor !== signature()) render();
        else refresh();
      });
    },
  };
})();
