/* Saves designs in the browser with IndexedDB. Nothing ever leaves the user's device. */
window.VG = window.VG || {};

(() => {
  let database = null;
  const memory = new Map(); // Used when the browser blocks storage, such as some private windows.

  const open = () =>
    new Promise((resolve) => {
      let request;
      try {
        request = indexedDB.open("voucher-generator", 1);
      } catch {
        return resolve(false);
      }
      request.onupgradeneeded = () => request.result.createObjectStore("designs", { keyPath: "id" });
      request.onsuccess = () => {
        database = request.result;
        resolve(true);
      };
      request.onerror = () => resolve(false);
      request.onblocked = () => resolve(false);
    });

  const run = (mode, action) =>
    new Promise((resolve, reject) => {
      const transaction = database.transaction("designs", mode);
      const request = action(transaction.objectStore("designs"));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });

  const all = async () => {
    const list = database ? await run("readonly", (store) => store.getAll()) : [...memory.values()];
    return list.map(VG.normalize).sort((a, b) => b.updated - a.updated);
  };
  const save = async (design) => {
    if (database) await run("readwrite", (store) => store.put(design));
    else memory.set(design.id, structuredClone(design));
  };
  const remove = async (id) => {
    if (database) await run("readwrite", (store) => store.delete(id));
    else memory.delete(id);
  };

  /** localStorage and sessionStorage can throw when storage is blocked, so wrap them. */
  const wrap = (getArea) => ({
    get(key) {
      try {
        return getArea().getItem(`vg-${key}`);
      } catch {
        return null;
      }
    },
    set(key, value) {
      try {
        getArea().setItem(`vg-${key}`, value);
      } catch {
        /* Not being able to remember a preference is fine. */
      }
    },
  });

  VG.storage = { open, all, save, remove, local: wrap(() => localStorage), session: wrap(() => sessionStorage) };
})();
