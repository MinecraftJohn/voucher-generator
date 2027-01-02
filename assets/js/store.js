/* The app's state: the open design, what is selected, undo history and the print job. */
window.VG = window.VG || {};

(() => {
  const { storage, debounce, uid } = VG;
  const HISTORY_LIMIT = 100;
  const UNITS = ["Minute", "Hour", "Day", "Week", "Month"];
  const listeners = {};

  const store = {
    design: null,
    assets: {}, // Every image used since the design was opened, so undo can bring one back.
    selection: [],
    view: "print",
    // Bulk: many codes that share one duration. Custom: every voucher has its own code and duration.
    job: {
      mode: "bulk",
      codes: "",
      amount: 1,
      unit: "Day",
      custom: "",
      vouchers: [{ code: "", amount: 1, unit: "Day", custom: "" }],
      current: 0,
    },
    undoStack: [],
    redoStack: [],
    saveState: "saved",
  };
  let lastKey = null;
  let lastTime = 0;

  store.on = (event, fn) => (listeners[event] = listeners[event] || []).push(fn);
  store.emit = (event) => (listeners[event] || []).forEach((fn) => fn());

  // Images are left out of history snapshots because they are big and never change.
  const snapshot = () => JSON.stringify({ ...store.design, assets: undefined });

  const usedAssets = () => {
    const assets = {};
    for (const el of store.design.elements) {
      if (el.type === "image" && store.assets[el.asset]) assets[el.asset] = store.assets[el.asset];
    }
    return assets;
  };
  /** The full design, with only the images it still uses. This is what gets saved and exported. */
  store.current = () => ({ ...JSON.parse(snapshot()), assets: usedAssets() });

  const setSaveState = (state) => {
    store.saveState = state;
    store.emit("save");
  };
  let saveNumber = 0;
  const saveNow = async () => {
    saveSoon.cancel();
    if (!store.design || store.saveState === "saved") return;
    const number = ++saveNumber;
    try {
      await storage.save(store.current());
      if (number === saveNumber && store.saveState === "saving") setSaveState("saved");
    } catch {
      setSaveState("error");
      VG.toast("Couldn't save. Your browser storage may be full, so export this design to keep it.");
    }
  };
  const saveSoon = debounce(saveNow, 400);
  store.saveNow = saveNow;

  /** Saves the page settings of a built-in template. They don't count as an edit of the template itself. */
  const saveTemplatePage = ({ id, page }) => storage.local.set(`page-${id}`, JSON.stringify(page));

  /** Built-in templates never change. The first edit turns the open one into the user's own copy. */
  const copyTemplate = (template) => {
    const { design } = store;
    const own = { id: uid(), name: template.name.replace("Default", "My") };
    design.id = own.id;
    if (design.name === template.name) design.name = own.name;
    // Undo should go back within the copy, not to the template.
    store.undoStack = store.undoStack.map((step) => JSON.stringify({ ...JSON.parse(step), ...own }));
    store.redoStack = [];
    storage.local.set("last-design", own.id);
    VG.toast("Saved as your own copy, so the template stays the same.");
  };

  const changed = () => {
    if (VG.isTemplate(store.design)) {
      const template = VG.fromTemplate(store.design.id);
      if (store.design.name === template.name && VG.look(store.design) === VG.look(template)) {
        saveTemplatePage(store.design);
        return store.emit("change");
      }
      copyTemplate(template);
    }
    store.design.updated = Date.now();
    saveNumber++;
    setSaveState("saving");
    saveSoon();
    store.emit("change");
  };

  const checkpoint = () => {
    store.undoStack.push(snapshot());
    if (store.undoStack.length > HISTORY_LIMIT) store.undoStack.shift();
    store.redoStack = [];
  };

  /**
   * Every edit goes through here. Edits that share a key and happen close together
   * (typing, dragging, sliding a color) become a single undo step.
   */
  store.update = (fn, key = null) => {
    const now = Date.now();
    if (!key || key !== lastKey || now - lastTime > 900) checkpoint();
    lastKey = key;
    lastTime = now;
    fn(store.design);
    changed();
  };
  /** Ends the current group, so the next edit is its own undo step. */
  store.endGroup = () => (lastKey = null);

  const travel = (from, to) => {
    if (!from.length) return;
    to.push(snapshot());
    store.design = { ...JSON.parse(from.pop()), assets: {} };
    store.selection = store.selection.filter((id) => store.design.elements.some((el) => el.id === id));
    lastKey = null;
    changed();
    store.emit("select");
  };
  store.undo = () => travel(store.undoStack, store.redoStack);
  store.redo = () => travel(store.redoStack, store.undoStack);

  store.select = (ids) => {
    const next = [ids].flat().filter(Boolean);
    if (next.join() === store.selection.join()) return;
    store.selection = next;
    lastKey = null;
    store.emit("select");
  };
  store.selected = () => store.design.elements.filter((el) => store.selection.includes(el.id));

  store.addAsset = (dataUrl) => {
    const existing = Object.keys(store.assets).find((key) => store.assets[key] === dataUrl);
    if (existing) return existing;
    const key = uid();
    store.assets[key] = dataUrl;
    return key;
  };

  store.openDesign = async (design, { isNew = false } = {}) => {
    await saveNow();
    store.design = design;
    store.assets = { ...design.assets };
    store.selection = [];
    store.undoStack = [];
    store.redoStack = [];
    lastKey = null;
    storage.local.set("last-design", design.id);
    store.saveState = "saved";
    if (isNew && !VG.isTemplate(design)) {
      setSaveState("saving");
      await saveNow();
    }
    store.emit("open");
    store.emit("change");
    store.emit("select");
    store.emit("save");
  };

  /** Renames a saved design from the Library. It keeps its place in the list, and undo won't bring the old name back. */
  store.renameDesign = async (design, name) => {
    if (design.id !== store.design.id) return storage.save({ ...design, name });
    const withName = (step) => JSON.stringify({ ...JSON.parse(step), name });
    store.undoStack = store.undoStack.map(withName);
    store.redoStack = store.redoStack.map(withName);
    store.design.name = name;
    setSaveState("saving");
    store.emit("change");
    await saveNow();
  };

  /**
   * Before there were two built-in templates, the "Default" one was saved as a regular design.
   * Removes that copy if it was never edited, and keeps its page settings. Edited ones stay.
   */
  store.removeOldDefault = async (designs) => {
    const template = VG.fromTemplate("template-color");
    const unedited = designs.filter(VG.isOldDefault);
    for (const design of unedited) {
      await storage.remove(design.id);
      if (storage.local.get("last-design") === design.id) storage.local.set("last-design", template.id);
    }
    if (unedited.length) saveTemplatePage({ id: template.id, page: unedited[0].page });
    return designs.filter((design) => !unedited.includes(design));
  };

  store.setView = (view) => {
    store.view = view;
    store.emit("view");
  };

  store.setJob = (changes) => {
    Object.assign(store.job, changes);
    storage.session.set("job", JSON.stringify(store.job));
    store.emit("job");
  };
  /** Brings back the last print job. Both modes keep their vouchers, but the page always opens in Bulk. */
  store.restoreJob = () => {
    try {
      const saved = JSON.parse(storage.session.get("job"));
      if (!saved || typeof saved.codes !== "string") return;
      const { codes, vouchers } = saved;
      Object.assign(store.job, { codes, ...cleanDuration(saved) });
      if (!Array.isArray(vouchers) || !vouchers.length) return;
      store.job.vouchers = vouchers.map((item) => ({ code: String(item.code ?? ""), ...cleanDuration(item) }));
      store.job.current = vouchers[saved.current] ? saved.current : 0;
    } catch {
      /* Start with an empty job. */
    }
  };
  const cleanDuration = ({ amount, unit, custom }) => ({
    amount: amount > 0 ? Number(amount) : 1,
    unit: [...UNITS, "custom"].includes(unit) ? unit : "Day",
    custom: String(custom ?? ""),
  });

  /** The vouchers that are ready to print in the current mode. Custom vouchers without a code are left out. */
  store.items = () => {
    const { mode, codes, vouchers } = store.job;
    if (mode === "custom")
      return vouchers
        .filter((item) => item.code.trim())
        .map((item) => ({ code: item.code.trim(), duration: store.durationText(item) }));
    const duration = store.durationText();
    return VG.parseCodes(codes).map((code) => ({ code, duration }));
  };

  store.durationText = ({ amount, unit, custom } = store.job) => {
    if (unit === "custom") return custom.trim();
    return amount > 0 ? `${amount} ${unit}${amount === 1 ? "" : "s"}` : "";
  };

  Object.assign(VG, { store, UNITS });
})();
