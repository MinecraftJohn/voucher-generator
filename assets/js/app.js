/* Starts the app and connects the top bar, navigation and help window. */
(() => {
  const { h, icon, store, storage, plural } = VG;
  const byId = (id) => document.getElementById(id);

  const fillIcons = () =>
    document.querySelectorAll("[data-icon]").forEach((node) => {
      node.prepend(icon(node.dataset.icon));
    });

  /* ---------- Help window ---------- */

  VG.openHelp = () => byId("help").showModal();
  const initHelp = () => {
    byId("grabber").textContent = VG.grabberScript;
    byId("copy-grabber").onclick = async () => {
      try {
        await navigator.clipboard.writeText(VG.grabberScript);
        byId("copy-grabber").textContent = "Copied";
      } catch {
        getSelection().selectAllChildren(byId("grabber"));
        byId("copy-grabber").textContent = "Press Ctrl+C";
      }
      setTimeout(() => (byId("copy-grabber").textContent = "Copy script"), 2000);
    };
    for (const box of document.querySelectorAll("dialog")) {
      box.onclick = (event) => {
        if (event.target === box) box.close();
      };
      box.querySelectorAll("[data-close]").forEach((button) => (button.onclick = () => box.close()));
    }
  };

  /* ---------- Template picker ---------- */

  /** Lists the built-in templates first, then the user's own designs by name. */
  const openTemplates = async (button) => {
    await store.saveNow();
    const designs = await storage.all().catch(() => []);
    designs.sort((a, b) => a.name.localeCompare(b.name));
    const list = [...VG.TEMPLATES.map(({ id }) => VG.fromTemplate(id)), ...designs].map((design) => {
      const current = design.id === store.design.id;
      return {
        icon: current ? "ticketFilled" : "ticket",
        label: design.name,
        hint: `${VG.round(design.w, 2)} × ${VG.round(design.h, 2)} in`,
        current,
        run: () => current || store.openDesign(design),
      };
    });
    VG.menu(button, [
      { list },
      { divider: true },
      { icon: "library", label: "View templates", run: () => store.setView("library") },
    ]);
  };

  /* ---------- Top bar ---------- */

  const initTopBar = () => {
    const name = byId("design-name");
    const status = byId("save-status");
    const main = byId("main-action");

    name.oninput = () => store.update((design) => (design.name = name.value.slice(0, 80)), "name");
    name.onblur = () => {
      const clean = name.value.trim() || "Untitled design";
      if (clean !== store.design.name) store.update((design) => (design.name = clean), "name");
      name.value = clean;
    };
    name.onkeydown = (event) => {
      if (event.key === "Enter") name.blur();
    };

    // Leaving right after an edit could cut off the save, so finish it first.
    byId("home-link").onclick = async (event) => {
      if (event.ctrlKey || event.metaKey || event.shiftKey) return; // Opens in a new tab or window.
      event.preventDefault();
      VG.editor.finishTextEdit();
      await store.saveNow();
      if (store.saveState !== "error") location.href = byId("home-link").href;
    };

    const template = byId("template-btn");
    template.onclick = () => openTemplates(template);
    byId("undo").onclick = store.undo;
    byId("redo").onclick = store.redo;
    main.onclick = () => (store.view === "print" ? VG.printView.printNow() : store.setView("print"));

    const refresh = () => {
      if (!store.design) return;
      if (document.activeElement !== name) name.value = store.design.name;
      template.querySelector(".template-name").textContent = store.design.name;
      template.setAttribute("aria-label", `Template: ${store.design.name}`);
      byId("undo").disabled = !store.undoStack.length;
      byId("redo").disabled = !store.redoStack.length;
      const count = store.items().length;
      const printing = store.view === "print";
      main.replaceChildren(
        icon(printing ? "print" : "arrowRight"),
        h(
          "span",
          {},
          !printing
            ? ["Next: Print", h("span", { class: "wide" }, " Vouchers")]
            : count
              ? `Print ${plural(count, "voucher")}`
              : "Print",
        ),
      );
      main.disabled = printing && Boolean(VG.printView.findProblem());
      main.title = (printing && VG.printView.findProblem()) || "";
    };
    ["change", "job", "view", "open"].forEach((event) => store.on(event, refresh));
    store.on(
      "save",
      () => (status.textContent = { saved: "Saved", saving: "Saving…", error: "Not saved" }[store.saveState]),
    );
  };

  /* ---------- Navigation ---------- */

  // The Design page isn't here. It opens when someone creates or picks a design.
  const PAGES = [
    { view: "library", label: "Library", icon: "library" },
    { view: "print", label: "Print", icon: "print" },
  ];

  const initNavigation = () => {
    const button = byId("menu-btn");
    button.onclick = () =>
      VG.menu(button, [
        ...PAGES.map(({ view, label, icon: name }) => {
          const current = view === store.view;
          return { icon: current ? `${name}Filled` : name, label, current, run: () => store.setView(view) };
        }),
        { divider: true },
        { icon: "moon", label: "Appearance", run: () => VG.theme.open(button) },
        { icon: "help", label: "Help", run: VG.openHelp },
      ]);
    store.on("view", () => {
      VG.editor.finishTextEdit();
      document.body.dataset.current = store.view;
    });
  };

  /* ---------- Right click ---------- */

  /** Turns off the browser's right click menu, except where people type, so they can still paste with it. */
  const initRightClick = () => {
    const TYPING =
      "textarea, [contenteditable]:not([contenteditable='false']), input:not([type='range'], [type='checkbox'], [type='color'])";
    addEventListener("contextmenu", (event) => {
      if (!event.target.closest?.(TYPING)) event.preventDefault();
    });
  };

  /* ---------- Start ---------- */

  const start = async () => {
    fillIcons();
    initRightClick();
    VG.theme.init();
    initHelp();
    store.restoreJob();
    initNavigation();
    initTopBar();
    VG.editor.init(byId("editor"));
    VG.panel.init(byId("design-panel"), byId("layers-panel"));
    VG.printView.init(byId("print-panel"), byId("preview"), byId("print-root"));
    VG.library.init(byId("library"));

    const canSave = await storage.open();
    if (!canSave) VG.toast("This browser is blocking storage, so designs won't be saved. Export them to keep them.");
    const designs = await storage
      .all()
      .then(store.removeOldDefault)
      .catch(() => []);
    const lastId = storage.local.get("last-design");
    const last = VG.isTemplate({ id: lastId })
      ? VG.fromTemplate(lastId)
      : designs.find((design) => design.id === lastId) || designs[0];
    await store.openDesign(last || VG.fromTemplate());
    store.setView("print");
    VG.openHandoff();
    addEventListener("hashchange", VG.openHandoff);

    addEventListener("pagehide", store.saveNow);
    document.addEventListener("visibilitychange", () => document.hidden && store.saveNow());
  };
  start();
})();
