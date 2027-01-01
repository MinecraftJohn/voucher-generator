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
    const dialog = byId("help");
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
    dialog.onclick = (event) => event.target === dialog && dialog.close();
    dialog.querySelectorAll("[data-close]").forEach((button) => (button.onclick = () => dialog.close()));
  };

  /* ---------- Template picker ---------- */

  /** Lists the saved designs, plus the Default one if it was deleted or renamed. */
  const openTemplates = async (button) => {
    await store.saveNow();
    const designs = await storage.all().catch(() => []);
    const starters = VG.TEMPLATES.map((_, i) => VG.fromTemplate(i)).filter(
      (starter) => !designs.some((design) => design.name === starter.name),
    );
    const item = (design, isNew) => {
      const current = design.id === store.design.id;
      return {
        icon: current ? "ticketFilled" : "ticket",
        label: design.name,
        hint: `${VG.round(design.w, 2)} × ${VG.round(design.h, 2)} in`,
        current,
        run: () => current || store.openDesign(design, { isNew }),
      };
    };
    const list = [...designs.map((design) => item(design, false)), ...starters.map((design) => item(design, true))];
    VG.menu(button, [
      { list: list.sort((a, b) => a.label.localeCompare(b.label)) },
      { divider: true },
      {
        icon: "add",
        label: "Create template",
        run: async () => {
          await store.openDesign(VG.blank(), { isNew: true });
          store.setView("design");
        },
      },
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
        h("span", {}, !printing ? "Next: print" : count ? `Print ${plural(count, "voucher")}` : "Print"),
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

  const PAGES = [
    { view: "print", label: "Print", icon: "print" },
    { view: "design", label: "Design", icon: "design" },
    { view: "library", label: "Library", icon: "library" },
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

  /* ---------- Start ---------- */

  const start = async () => {
    fillIcons();
    VG.theme.init();
    initHelp();
    store.restoreJob();
    initNavigation();
    initTopBar();
    VG.editor.init(byId("editor"));
    VG.panel.init(byId("design-panel"));
    VG.printView.init(byId("print-panel"), byId("preview"), byId("print-root"));
    VG.library.init(byId("library"));

    const canSave = await storage.open();
    if (!canSave) VG.toast("This browser is blocking storage, so designs won't be saved. Export them to keep them.");
    const designs = await storage.all().catch(() => []);
    const last = designs.find((design) => design.id === storage.local.get("last-design")) || designs[0];
    await store.openDesign(last || VG.fromTemplate(0), { isNew: !last });
    store.setView("print");

    addEventListener("pagehide", store.saveNow);
    document.addEventListener("visibilitychange", () => document.hidden && store.saveNow());
  };
  start();
})();
