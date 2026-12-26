/* The app's state: the open design, what is selected, undo history and the print job. */
window.VG = window.VG || {};

(() => {
  const { storage, debounce, uid } = VG;
  const HISTORY_LIMIT = 100;
  const listeners = {};

  const store = {
    design: null,
    assets: {}, // Every image used since the design was opened, so undo can bring one back.
    selection: [],
    view: "design",
    job: { codes: "", amount: 1, unit: "Day", custom: "" },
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

  const changed = () => {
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
    if (isNew) {
      setSaveState("saving");
      await saveNow();
    }
    store.emit("open");
    store.emit("change");
    store.emit("select");
    store.emit("save");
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
  store.durationText = () => {
    const { amount, unit, custom } = store.job;
    if (unit === "custom") return custom.trim();
    return amount > 0 ? `${amount} ${unit}${amount === 1 ? "" : "s"}` : "";
  };

  VG.store = store;
})();
