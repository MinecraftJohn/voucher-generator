/* The Print tab: bulk and custom vouchers, page setup, the page preview and printing. */
window.VG = window.VG || {};

(() => {
  const { h, icon, iconButton, store, storage, debounce, plural, parseCodes, PAPERS, UNITS, WEEK, infoText } = VG;
  const { SAMPLE_CODE } = VG;
  const { numberField, textField, selectField, colorField, segmented, toggles, section, row, pill } = VG.fields;

  let panel, preview, notices, printRoot;
  let showMore = false;
  let refresh = () => {};

  const codes = () => parseCodes(store.job.codes);
  const isCustom = () => store.job.mode === "custom";
  const printable = () => ({ ...store.design, assets: store.assets });

  /* ---------- Printing ---------- */

  const fillPrintRoot = () => {
    const { pageW, pageH } = VG.pageLayout(store.design);
    document.getElementById("page-style").textContent =
      `@page { size: ${pageW.toFixed(4)}in ${pageH.toFixed(4)}in; margin: 0; }`;
    printRoot.replaceChildren(...VG.renderPages(printable(), store.items()));
  };

  const printNow = async () => {
    const problem = findProblem();
    if (problem) return VG.toast(problem);
    await VG.loadFonts(store.design);
    const missing = VG.missingFonts(store.design);
    if (missing.length) {
      drawNotices();
      return VG.toast(`${missing.join(", ")} isn't loaded, so it prints in another font.`, {
        label: "Print anyway",
        run: startPrint,
      });
    }
    await startPrint();
  };

  const startPrint = async () => {
    fillPrintRoot();
    // Wait for the images, or the first print can come out without the logo.
    const images = new Map([...printRoot.querySelectorAll("img")].map((img) => [img.src, img]));
    await Promise.allSettled([...images.values()].map((img) => img.decode()));
    print();
  };

  const TO_DO = {
    ssid: "Type the Wi-Fi name",
    duration: "Set the duration",
    price: "Set the price",
    validity: "Set the validity",
  };
  /** The reason printing can't start yet, or null when everything is ready. */
  const findProblem = () => {
    if (!store.items().length) return isCustom() ? "Type a voucher code first." : "Paste some voucher codes first.";
    if (!VG.pageLayout(store.design).perPage)
      return "The voucher doesn't fit on this page. Pick bigger paper or smaller margins.";
    const used = VG.usedInfo(store.design);
    const firstEmpty = (entry) => TO_DO[used.find((key) => !infoText(entry)[key])];
    if (!isCustom()) return firstEmpty(store.job) ? `${firstEmpty(store.job)} first.` : null;
    const index = store.job.vouchers.findIndex((item) => item.code.trim() && firstEmpty(item));
    return index < 0 ? null : `${firstEmpty(store.job.vouchers[index])} of voucher ${index + 1}.`;
  };

  /** Things that look off but shouldn't stop anyone from printing. */
  const warnings = () => {
    const { elements } = store.design;
    const list = [];
    const showsCode = elements.some(
      (el) =>
        el.type === "code" ||
        (el.type === "text" && /\{code\}/i.test(el.text)) ||
        (el.type === "qr" && el.mode === "text" && /\{code\}/i.test(el.content)),
    );
    if (!showsCode) list.push("This design has no voucher code on it.");
    if (elements.some((el) => el.type === "qr" && !VG.qrContent(el, { code: "1", number: "1", ...VG.sampleInfo() })))
      list.push("The QR code isn't set up yet, so it won't be printed.");
    for (const name of VG.missingFonts(store.design))
      list.push(
        `${name} isn't available right now, so another font is used. Check your internet, or pick another one.`,
      );
    if (VG.usedInfo(store.design).includes("validity")) {
      const entries = isCustom() ? store.job.vouchers.filter((item) => item.code.trim()) : [store.job];
      if (entries.some(VG.isExpired))
        list.push(isCustom() ? "Some vouchers end on a date that's already over." : "The end date is already over.");
    }
    if (isCustom()) {
      const filled = store.items().map((item) => item.code);
      const empty = store.job.vouchers.length - filled.length;
      const repeated = filled.length - new Set(filled).size;
      if (filled.length && empty) list.push(`${plural(empty, "voucher")} without a code won't be printed.`);
      if (repeated) list.push(`${plural(repeated, "code")} used more than once.`);
    }
    return list;
  };

  /* ---------- Preview ---------- */

  const drawPreview = () => {
    if (!store.design || store.view !== "print") return;
    const layout = VG.pageLayout(store.design);
    const ready = store.items();
    const sample = !isCustom() && !ready.length;
    const width = Math.min(preview.clientWidth - 48, 760);
    preview.style.setProperty("--page-u", `${Math.max(width / layout.pageW, 10)}px`);
    const shown = isCustom() ? customItems() : sample ? [sampleItem(store.job)] : ready;
    const pages = VG.renderPages(printable(), shown);
    const scrollTop = preview.scrollTop;
    if (!pages.length) {
      preview.replaceChildren(
        emptyState("The voucher doesn't fit on this page", "Pick bigger paper or smaller margins in More settings."),
      );
    } else {
      if (isCustom()) makeEditable(pages);
      preview.replaceChildren(...pages);
    }
    preview.classList.toggle("sample", sample);
    preview.scrollTop = scrollTop;
    drawNotices();
  };

  const sampleItem = (entry) => ({ code: SAMPLE_CODE, ...VG.sampleInfo(entry) });

  /** Every custom voucher, plus an empty spot for the add button. Numbers match the ones on paper. */
  const customItems = () => {
    let number = 1;
    const items = store.job.vouchers.map((item) =>
      item.code.trim()
        ? { code: item.code.trim(), ...infoText(item), number: String(number++) }
        : { ...sampleItem(item), number: String(number) },
    );
    return [...items, null];
  };

  /** Turns the vouchers in the preview into buttons that open them in the side panel. */
  const makeEditable = (pages) => {
    const { vouchers } = store.job;
    pages
      .flatMap((sheet) => [...sheet.children])
      .forEach((cell, i) => {
        if (i === vouchers.length) return cell.append(addButton());
        cell.dataset.index = i;
        cell.tabIndex = 0;
        cell.setAttribute("role", "button");
        cell.setAttribute("aria-label", `Edit voucher ${i + 1}`);
        cell.classList.toggle("unfilled", !vouchers[i].code.trim());
      });
    markSelected(pages);
  };
  const markSelected = (pages) =>
    pages.forEach((sheet) =>
      sheet.querySelectorAll("[data-index]").forEach((cell) => {
        const selected = Number(cell.dataset.index) === store.job.current;
        cell.classList.toggle("selected", selected);
        cell.setAttribute("aria-pressed", String(selected));
      }),
    );
  const addButton = () =>
    h(
      "button",
      {
        type: "button",
        class: "add-voucher",
        title: "Add a voucher",
        "aria-label": "Add a voucher",
        onclick: addVoucher,
      },
      icon("add"),
    );

  const drawPreviewSoon = debounce(drawPreview, 180);

  const emptyState = (title, text) =>
    h("div", { class: "empty" }, icon("warning"), h("h2", {}, title), h("p", {}, text));

  const drawNotices = () =>
    notices.replaceChildren(...warnings().map((text) => h("p", { class: "notice" }, icon("warning"), text)));

  /* ---------- Settings ---------- */

  const page = (key, after) => ({
    get: () => store.design.page[key],
    set: (value) => {
      store.update((design) => (design.page[key] = value), `page-${key}`);
      if (after) after();
    },
  });

  const addCodes = (list, source) => {
    if (!list.length) return VG.toast(`No voucher codes found in ${source}.`);
    const existing = codes();
    store.setJob({ codes: [...existing, ...list].join("\n") });
    VG.toast(`Added ${plural(list.length, "code")} from ${source}.`);
  };
  const importFile = async (file) => {
    try {
      addCodes(await VG.codesFromFile(file), file.name);
    } catch (error) {
      VG.toast(error.message || "That file couldn't be read.");
    }
  };

  const codesSection = () => {
    const input = h("textarea", {
      class: "input codes",
      rows: 8,
      placeholder: "One code per line",
      spellcheck: "false",
      autocomplete: "off",
      "aria-label": "Voucher codes",
    });
    const status = h("div", { class: "code-status", "aria-live": "polite" });
    const show = () => {
      const list = codes();
      const repeated = list.length - new Set(list).size;
      if (input.value !== store.job.codes) input.value = store.job.codes;
      status.replaceChildren(
        h("span", {}, plural(list.length, "code")),
        repeated
          ? h(
              "button",
              {
                type: "button",
                class: "link warn",
                onclick: () => store.setJob({ codes: [...new Set(list)].join("\n") }),
              },
              `Remove ${plural(repeated, "duplicate")}`,
            )
          : "",
        list.length ? h("button", { type: "button", class: "link", onclick: () => clearCodes() }, "Clear") : "",
      );
    };
    const clearCodes = () => {
      const before = store.job.codes;
      store.setJob({ codes: "" });
      VG.toast("Codes cleared.", { label: "Undo", run: () => store.setJob({ codes: before }) });
    };
    input.oninput = () => store.setJob({ codes: input.value });
    input.onpaste = (event) => {
      // Rows copied from a table or spreadsheet: keep only the code column.
      const text = event.clipboardData.getData("text/plain");
      if (!text.includes("\t")) return;
      const list = VG.codesFromText(text);
      if (!list.length) return;
      event.preventDefault();
      addCodes(list, "what you pasted");
    };
    input.ondragover = (event) => event.preventDefault();
    input.ondrop = (event) => {
      const file = event.dataTransfer.files[0];
      if (!file) return;
      event.preventDefault();
      importFile(file);
    };
    store.on("job", show);
    show();
    return section(
      "Voucher codes",
      input,
      status,
      row(
        pill("upload", "Import file", async () => importFile(await VG.pickFile(".csv,.txt,.xlsx,.xls,.tsv"))),
        pill("help", "Get codes", () => VG.openHelp()),
      ),
    );
  };

  /** One row per unit, so a duration can be something like 1 hour 30 minutes. */
  const durationFields = (entry, save, count) => {
    const used = [entry.unit, ...entry.more.map((part) => part.unit)];
    const free = UNITS.filter((unit) => !used.includes(unit));
    const units = (current) =>
      UNITS.filter((unit) => unit === current || free.includes(unit)).map((unit) => ({
        value: unit,
        label: `${unit}s`,
      }));
    const change = (changes) => {
      save(changes);
      buildPanel();
    };
    const changePart = (index, changes) => entry.more.map((part, i) => (i === index ? { ...part, ...changes } : part));
    const link = (label, run) => h("button", { type: "button", class: "link", onclick: run }, label);

    const first = row(
      entry.unit === "custom"
        ? textField("Duration", {
            get: () => entry.custom,
            set: (custom) => save({ custom }),
            placeholder: "3 Hours",
            maxlength: 200,
          })
        : numberField("Duration", count("amount")),
      selectField("Unit", {
        get: () => entry.unit,
        set: (unit) => change(unit === "custom" ? { unit, more: [] } : { unit }),
        options: [...units(entry.unit), { value: "custom", label: "Custom text" }],
      }),
    );
    if (entry.unit === "custom") return first;
    const others = entry.more.map((part, i) =>
      row(
        numberField("And", {
          ...count("amount"),
          get: () => entry.more[i]?.amount ?? 1, // Gone for a moment when this row is being removed.
          set: (amount) => save({ more: changePart(i, { amount: Math.round(amount) }) }),
        }),
        selectField("Unit", {
          get: () => entry.more[i]?.unit,
          set: (unit) => change({ more: changePart(i, { unit }) }),
          options: units(part.unit),
        }),
      ),
    );
    // The next smaller unit is the most likely one: hours go with minutes.
    const last = UNITS.indexOf(used.at(-1));
    const next = free.filter((unit) => UNITS.indexOf(unit) < last).at(-1) || free[0];
    return [
      first,
      ...others,
      h(
        "div",
        { class: "unit-links" },
        next && link("Add another unit", () => change({ more: [...entry.more, { amount: 1, unit: next }] })),
        entry.more.length > 0 && link("Remove last", () => change({ more: entry.more.slice(0, -1) })),
      ),
    ];
  };

  /** Fields for the info that's on the design, for the whole batch or for one custom voucher. */
  const infoFields = (entry, save) => {
    const field = (key) => ({ get: () => entry[key], set: (value) => save({ [key]: value }) });
    // For dropdowns that change which fields there are.
    const choice = (key) => ({
      get: () => entry[key],
      set: (value) => {
        save({ [key]: value });
        buildPanel();
      },
    });
    const count = (key) => ({
      get: () => entry[key],
      set: (value) => save({ [key]: Math.round(value) }),
      min: 1,
      max: 9999,
      step: 1,
      digits: 0,
    });
    const fields = {
      ssid: () =>
        textField("Wi-Fi Name", {
          get: () => entry.ssid,
          set: (ssid) => {
            // Custom vouchers that had the same name follow the batch, so it only has to be typed once.
            if (entry === store.job)
              for (const voucher of store.job.vouchers) if (voucher.ssid === entry.ssid) voucher.ssid = ssid;
            save({ ssid });
            storage.local.set("ssid", ssid);
          },
          maxlength: 64,
        }),
      duration: () => durationFields(entry, save, count),
      price: () =>
        row(
          textField("Price", { ...field("price"), type: "number", min: 0, step: "any", inputmode: "decimal" }),
          selectField("Currency", {
            get: () => entry.currency,
            set: (currency) => {
              save({ currency });
              storage.local.set("currency", currency);
              // Vouchers without a price yet follow along.
              for (const other of [store.job, ...store.job.vouchers]) if (!other.price) other.currency = currency;
              store.setJob({});
            },
            options: VG.currencyOptions(),
          }),
        ),
      limit: () =>
        row(
          selectField("Limit Counts", {
            ...choice("limit"),
            options: [
              { value: "unlimited", label: "Unlimited" },
              { value: "uses", label: "Uses" },
              { value: "users", label: "Users" },
            ],
          }),
          entry.limit !== "unlimited" && numberField("Count", count("limitCount")),
        ),
      validity: () =>
        row(
          selectField("Validity", {
            ...choice("validity"),
            options: [
              { value: "permanent", label: "Permanent" },
              { value: "until", label: "Until a date" },
              { value: "scheduled", label: "Scheduled" },
              { value: "custom", label: "Custom text" },
            ],
          }),
          entry.validity === "until" &&
            textField("End date", { ...field("validUntil"), type: "date", max: "9999-12-31" }),
          entry.validity === "custom" && textField("Text", { ...field("validText"), maxlength: 200 }),
        ),
    };
    const schedule = () => [
      toggles(
        "Days",
        WEEK.map((day) => ({
          label: day,
          text: day.slice(0, 2),
          get: () => entry.validDays.includes(day),
          set: (on) =>
            save({ validDays: WEEK.filter((other) => (other === day ? on : entry.validDays.includes(other))) }),
        })),
      ),
      row(
        textField("From", { ...field("validFrom"), type: "time" }),
        textField("To", { ...field("validTo"), type: "time" }),
      ),
    ];
    const shown = VG.usedInfo(store.design).map((key) => [
      fields[key](),
      key === "validity" && entry.validity === "scheduled" && schedule(),
    ]);
    return shown.flat(2);
  };
  const bulkInfoSection = () => {
    const fields = infoFields(store.job, store.setJob);
    return fields.length > 0 && section("Voucher info", ...fields);
  };

  /* ---------- Custom vouchers, one at a time ---------- */

  /** Opens a voucher in the side panel, ready to type its code. */
  const openVoucher = (index) => {
    store.setJob({ current: index });
    buildPanel();
    markSelected([...preview.children]);
    const input = panel.querySelector(".voucher-code input");
    input.focus({ preventScroll: true });
    input.select();
    input.scrollIntoView({ block: "nearest" });
    preview.querySelector(`[data-index="${index}"]`)?.scrollIntoView({ block: "nearest" });
  };
  /** Replaces the whole list, for when vouchers are added or removed. */
  const setVouchers = (vouchers, index) => {
    store.setJob({ vouchers, current: index });
    drawPreview();
    openVoucher(index);
  };
  const addVoucher = () => {
    const { vouchers } = store.job;
    setVouchers([...vouchers, { ...vouchers.at(-1), code: "" }], vouchers.length);
  };
  const removeVouchers = (kept, index, message) => {
    const { vouchers, current } = store.job;
    setVouchers(kept.length ? kept : [{ ...vouchers[current], code: "" }], Math.max(index, 0));
    VG.toast(message, {
      label: "Undo",
      run: () => {
        store.setJob({ mode: "custom" });
        setVouchers(vouchers, current);
      },
    });
  };
  const removeCurrent = () => {
    const { vouchers, current } = store.job;
    const kept = vouchers.filter((_, i) => i !== current);
    removeVouchers(kept, Math.min(current, kept.length - 1), `Voucher ${current + 1} deleted.`);
  };

  const voucherSection = () => {
    const { vouchers, current } = store.job;
    const entry = vouchers[current];
    const save = (changes) => {
      Object.assign(entry, changes);
      store.setJob({});
    };
    const step = (name, label, index) => {
      const button = iconButton(name, label, () => openVoucher(index));
      button.disabled = !vouchers[index];
      return button;
    };

    const code = textField("Code", { get: () => entry.code, set: (value) => save({ code: value }) });
    code.classList.add("voucher-code");
    code.onpaste = (event) => {
      // Several codes at once: each one becomes its own voucher with this info.
      const text = event.clipboardData.getData("text/plain");
      const list = text.includes("\t") ? VG.codesFromText(text) : parseCodes(text);
      if (list.length < 2) return;
      event.preventDefault();
      const added = list.map((item) => ({ ...entry, code: item }));
      const start = entry.code.trim() ? current + 1 : current;
      setVouchers([...vouchers.slice(0, start), ...added, ...vouchers.slice(current + 1)], start + added.length - 1);
      VG.toast(`Added ${plural(list.length, "voucher")}.`);
    };

    const box = section(
      null,
      h(
        "div",
        { class: "voucher-head" },
        h("h2", { "aria-live": "polite" }, `Voucher ${current + 1} of ${vouchers.length}`),
        step("previous", "Previous voucher", current - 1),
        step("next", "Next voucher", current + 1),
        iconButton("delete", "Delete this voucher", removeCurrent),
      ),
      code,
      ...infoFields(entry, save),
      row(
        pill("add", "Add voucher", addVoucher),
        vouchers.length > 1 && pill("delete", "Clear all", () => removeVouchers([], 0, "Vouchers cleared.")),
      ),
    );
    // Enter goes to the next voucher, and adds one after the last.
    box.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" || event.isComposing || event.target.tagName !== "INPUT") return;
      event.preventDefault();
      if (vouchers[current + 1]) openVoucher(current + 1);
      else if (entry.code.trim()) addVoucher();
    });
    return box;
  };

  const setMode = (mode) => {
    if (mode === store.job.mode) return;
    store.setJob({ mode });
    buildPanel();
    preview.scrollTop = 0;
    drawPreview();
  };

  /** Settings most people leave alone. They stay folded away until someone opens them. */
  const moreSettings = (...children) => {
    const content = h("div", { class: "more-content", id: "more-settings" }, children);
    const toggle = h(
      "button",
      { type: "button", class: "more-toggle", "aria-controls": "more-settings" },
      "More settings",
      icon("chevron"),
    );
    const show = () => {
      content.hidden = !showMore;
      toggle.setAttribute("aria-expanded", String(showMore));
    };
    toggle.onclick = () => {
      showMore = !showMore;
      show();
    };
    show();
    return h("div", { class: "more" }, toggle, content);
  };

  const buildPanel = () => {
    const isCustomPaper = store.design.page.paper === "custom";
    refresh = VG.buildFields(panel, () => [
      h("header", { class: "panel-head" }, h("h1", {}, "Print")),
      h(
        "div",
        { class: "mode-switch" },
        segmented("Print mode", {
          get: () => store.job.mode,
          set: setMode,
          options: [
            { value: "bulk", label: "Bulk", title: "Many codes that share the same info" },
            { value: "custom", label: "Custom", title: "A different code and info on each voucher" },
          ],
        }),
      ),
      ...(isCustom() ? [voucherSection()] : [codesPanel, bulkInfoSection()]),
      notices,
      moreSettings(
        section(
          "Cutting guide lines",
          segmented("Cutting guide lines", {
            ...page("cut"),
            options: [
              { value: "none", label: "None" },
              { value: "solid", label: "Solid" },
              { value: "dashed", label: "Dashed" },
            ],
          }),
          colorField("Line color", { ...page("cutColor"), isOff: () => store.design.page.cut === "none" }),
        ),
        section(
          "Page",
          selectField("Paper", {
            ...page("paper", buildPanel),
            options: Object.entries(PAPERS).map(([value, paper]) => ({ value, label: paper.label })),
          }),
          isCustomPaper &&
            row(
              numberField("Width", { ...page("customW"), min: 1, max: 60, unit: "in" }),
              numberField("Height", { ...page("customH"), min: 1, max: 60, unit: "in" }),
            ),
          segmented("Orientation", {
            ...page("landscape"),
            options: [
              { value: false, label: "Portrait" },
              { value: true, label: "Landscape" },
            ],
          }),
          row(
            numberField("Margin", { ...page("margin"), min: 0, max: 5, step: 0.05, unit: "in" }),
            numberField("Gap", { ...page("gap"), min: 0, max: 5, step: 0.05, unit: "in" }),
          ),
        ),
      ),
    ]);
  };

  let codesPanel;

  VG.printView = {
    printNow,
    findProblem,
    init(panelNode, previewNode, printNode) {
      panel = panelNode;
      VG.markScrolled(panel);
      preview = previewNode;
      printRoot = printNode;
      notices = h("div", { class: "notices", "aria-live": "polite" });
      codesPanel = codesSection();

      const cellOf = (event) => event.target.closest("[data-index]");
      preview.addEventListener("click", (event) => {
        const cell = cellOf(event);
        if (cell) openVoucher(Number(cell.dataset.index));
      });
      preview.addEventListener("keydown", (event) => {
        const cell = cellOf(event);
        if (!cell || (event.key !== "Enter" && event.key !== " ")) return;
        event.preventDefault();
        openVoucher(Number(cell.dataset.index));
      });

      const show = () => {
        if (store.view !== "print") return;
        buildPanel();
        VG.loadFonts(store.design).then(drawPreview);
      };
      store.on("view", show);
      store.on("open", show);
      store.on("change", () => {
        if (store.view !== "print") return;
        refresh();
        drawPreviewSoon();
      });
      store.on("job", () => {
        refresh();
        drawPreviewSoon();
      });
      document.fonts.addEventListener("loadingdone", drawPreviewSoon);

      let lastWidth = 0;
      new ResizeObserver(() => {
        if (preview.clientWidth === lastWidth) return;
        lastWidth = preview.clientWidth;
        drawPreviewSoon();
      }).observe(preview);

      // Covers Ctrl+P and the browser's own print menu.
      addEventListener("beforeprint", () => store.design && fillPrintRoot());
      addEventListener("afterprint", () => printRoot.replaceChildren());
    },
  };
})();
