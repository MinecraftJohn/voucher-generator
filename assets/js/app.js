/* Starts the app and connects the top bar, navigation, theme and help window. */
(() => {
  const { h, icon, store, storage, plural, parseCodes } = VG;
  const byId = (id) => document.getElementById(id);

  const fillIcons = () =>
    document.querySelectorAll("[data-icon]").forEach((node) => {
      node.prepend(icon(node.dataset.icon));
      if (VG.icons[`${node.dataset.icon}Filled`]) {
        const filled = icon(`${node.dataset.icon}Filled`);
        filled.classList.add("filled");
        node.prepend(filled);
      }
    });

  /* ---------- Theme ---------- */

  const THEMES = [
    { value: "system", label: "System", icon: "desktop" },
    { value: "light", label: "Light", icon: "sun" },
    { value: "dark", label: "Dark", icon: "moon" },
  ];
  const currentTheme = () => storage.local.get("theme") || "system";
  const applyTheme = (value) => {
    storage.local.set("theme", value);
    document.documentElement.dataset.theme = value;
  };
  const initTheme = () => {
    applyTheme(currentTheme());
    byId("theme-btn").onclick = () =>
      VG.menu(
        byId("theme-btn"),
        THEMES.map((theme) => ({
          ...theme,
          checked: currentTheme() === theme.value,
          run: () => applyTheme(theme.value),
        })),
      );
  };

  /* ---------- Help window ---------- */

  VG.openHelp = () => byId("help").showModal();
  const initHelp = () => {
    const dialog = byId("help");
    byId("help-btn").onclick = VG.openHelp;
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
    name.onkeydown = (event) => event.key === "Enter" && name.blur();

    byId("undo").onclick = store.undo;
    byId("redo").onclick = store.redo;
    main.onclick = () => (store.view === "print" ? VG.printView.printNow() : store.setView("print"));

    const refresh = () => {
      if (!store.design) return;
      if (document.activeElement !== name) name.value = store.design.name;
      byId("undo").disabled = !store.undoStack.length;
      byId("redo").disabled = !store.redoStack.length;
      const count = parseCodes(store.job.codes).length;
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

  const initNavigation = () => {
    const buttons = document.querySelectorAll("[data-view]");
    buttons.forEach((button) => (button.onclick = () => store.setView(button.dataset.view)));
    store.on("view", () => {
      VG.editor.finishTextEdit();
      document.body.dataset.current = store.view;
      buttons.forEach((button) => button.toggleAttribute("aria-current", button.dataset.view === store.view));
    });
  };

  /* ---------- Start ---------- */

  const restoreJob = () => {
    try {
      const saved = JSON.parse(storage.session.get("job"));
      if (saved && typeof saved.codes === "string") Object.assign(store.job, saved);
    } catch {
      /* Start with an empty job. */
    }
  };

  const start = async () => {
    fillIcons();
    initTheme();
    initHelp();
    restoreJob();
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
    store.setView("design");

    addEventListener("pagehide", store.saveNow);
    document.addEventListener("visibilitychange", () => document.hidden && store.saveNow());
  };
  start();
})();
