/* The Print tab: codes, duration, page setup, the page preview and printing. */
window.VG = window.VG || {};

(() => {
  const { h, icon, store, debounce, plural, parseCodes, PAPERS } = VG;
  const { numberField, textField, selectField, colorField, segmented, section, row, pill } = VG.fields;

  let panel, preview, summary, printRoot;
  let refresh = () => {};

  const codes = () => parseCodes(store.job.codes);
  const printable = () => ({ ...store.design, assets: store.assets });

  /* ---------- Printing ---------- */

  const fillPrintRoot = () => {
    const { pageW, pageH } = VG.pageLayout(store.design);
    document.getElementById("page-style").textContent =
      `@page { size: ${pageW.toFixed(4)}in ${pageH.toFixed(4)}in; margin: 0; }`;
    printRoot.replaceChildren(...VG.renderPages(printable(), codes(), store.durationText()));
  };

  const printNow = async () => {
    const problem = findProblem();
    if (problem) return VG.toast(problem);
    await VG.loadFonts(store.design);
    fillPrintRoot();
    // Wait for the images, or the first print can come out without the logo.
    const images = new Map([...printRoot.querySelectorAll("img")].map((img) => [img.src, img]));
    await Promise.allSettled([...images.values()].map((img) => img.decode()));
    print();
  };

  /** The reason printing can't start yet, or null when everything is ready. */
  const findProblem = () => {
    const usesDuration = store.design.elements.some(
      (el) => el.type === "duration" || (el.type === "text" && /\{duration\}/i.test(el.text)),
    );
    if (!codes().length) return "Paste some voucher codes first.";
    if (!VG.pageLayout(store.design).perPage)
      return "The voucher doesn't fit on this page. Pick bigger paper or smaller margins.";
    if (usesDuration && !store.durationText()) return "Set the duration first.";
    return null;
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
    if (elements.some((el) => el.type === "qr" && !VG.qrContent(el, { code: "1", duration: "1", number: "1" })))
      list.push("The QR code isn't set up yet, so it won't be printed.");
    return list;
  };

  /* ---------- Preview ---------- */

  const drawPreview = () => {
    if (!store.design || store.view !== "print") return;
    const real = codes();
    const layout = VG.pageLayout(store.design);
    const sample = !real.length;
    const shown = sample ? ["482915"] : real;
    const width = Math.min(preview.clientWidth - 48, 760);
    preview.style.setProperty("--page-u", `${Math.max(width / layout.pageW, 10)}px`);
    const pages = VG.renderPages(printable(), shown, store.durationText() || "1 Day");
    const scrollTop = preview.scrollTop;
    if (!pages.length) {
      preview.replaceChildren(
        emptyState(
          "The voucher doesn't fit on this page",
          "Pick bigger paper, smaller margins, or let it scale with columns and rows.",
        ),
      );
    } else {
      if (sample && layout.perPage > 1) pages[0].append(addCell(layout));
      preview.replaceChildren(...pages);
      preview.classList.toggle("sample", sample);
    }
    preview.scrollTop = scrollTop;
    drawSummary(layout, real.length);
  };
  /** The empty spot with a plus, shown next to the sample voucher. It leads to the codes box. */
  const addCell = (layout) => {
    const cell = VG.pageCell(store.design, layout, 1);
    const focusCodes = () => panel.querySelector(".codes").focus();
    cell.append(
      h(
        "button",
        {
          type: "button",
          class: "add-voucher",
          title: "Add voucher codes",
          "aria-label": "Add voucher codes",
          onclick: focusCodes,
        },
        icon("add"),
      ),
    );
    return cell;
  };

  const drawPreviewSoon = debounce(drawPreview, 180);

  const emptyState = (title, text) =>
    h("div", { class: "empty" }, icon("warning"), h("h2", {}, title), h("p", {}, text));

  const drawSummary = (layout, count) => {
    const pages = layout.perPage ? Math.ceil(count / layout.perPage) : 0;
    const size = `${layout.cellW.toFixed(2)} × ${layout.cellH.toFixed(2)} in each`;
    summary.replaceChildren(
      h("strong", {}, layout.perPage ? `${layout.perPage} per page` : "Doesn't fit"),
      h("span", {}, layout.perPage ? `${layout.cols} × ${layout.rows}, ${size}` : "Try another paper size"),
      ...(count && pages ? [h("span", {}, `${plural(count, "voucher")} on ${plural(pages, "page")}`)] : []),
      ...warnings().map((text) => h("p", { class: "notice" }, icon("warning"), text)),
    );
  };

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

  const buildPanel = () => {
    const isCustomPaper = store.design.page.paper === "custom";
    const isGrid = store.design.page.layout === "grid";
    const isCustomDuration = store.job.unit === "custom";
    const whole = { step: 1, digits: 0 };
    refresh = VG.buildFields(panel, () => [
      h("header", { class: "panel-head" }, h("h1", {}, "Print")),
      codesPanel,
      section(
        "Duration",
        row(
          isCustomDuration
            ? textField("Text", {
                get: () => store.job.custom,
                set: (custom) => store.setJob({ custom }),
                placeholder: "3 Hours, ₱10",
              })
            : numberField("Amount", {
                get: () => store.job.amount,
                set: (amount) => store.setJob({ amount: Math.round(amount) }),
                min: 1,
                max: 9999,
                ...whole,
              }),
          selectField("Unit", {
            get: () => store.job.unit,
            set: (unit) => {
              store.setJob({ unit });
              buildPanel();
            },
            options: [
              ...["Minute", "Hour", "Day", "Week", "Month"].map((unit) => ({ value: unit, label: `${unit}s` })),
              { value: "custom", label: "Custom text" },
            ],
          }),
        ),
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
      section(
        "Vouchers per page",
        segmented("How to fill the page", {
          ...page("layout", buildPanel),
          options: [
            { value: "actual", label: "Exact size", title: "Keep the voucher's size and fit as many as possible" },
            { value: "grid", label: "Choose how many", title: "Pick columns and rows, and scale vouchers to fit" },
          ],
        }),
        isGrid &&
          row(
            numberField("Columns", { ...page("cols"), min: 1, max: 40, ...whole }),
            numberField("Rows", { ...page("rows"), min: 1, max: 40, ...whole }),
          ),
        summary,
      ),
      section(
        "Cut lines",
        segmented("Cut lines", {
          ...page("cut", buildPanel),
          options: [
            { value: "none", label: "None" },
            { value: "solid", label: "Solid" },
            { value: "dashed", label: "Dashed" },
          ],
        }),
        store.design.page.cut !== "none" && colorField("Line color", page("cutColor")),
      ),
    ]);
  };

  let codesPanel;

  VG.printView = {
    printNow,
    findProblem,
    init(panelNode, previewNode, printNode) {
      panel = panelNode;
      preview = previewNode;
      printRoot = printNode;
      summary = h("div", { class: "summary" });
      codesPanel = codesSection();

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
