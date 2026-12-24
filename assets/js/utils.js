/* Small helpers shared by every other script. */
window.VG = window.VG || {};

(() => {
  const SVG_NS = "http://www.w3.org/2000/svg";

  /**
   * Creates a DOM element. Text is always added as text nodes, never as HTML,
   * so imported designs and pasted codes can't inject markup.
   */
  const h = (tag, props = {}, ...children) => {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(props || {})) {
      if (value === undefined || value === null || value === false) continue;
      if (key.startsWith("on")) node.addEventListener(key.slice(2).toLowerCase(), value);
      else if (key === "class") node.className = value;
      else if (key === "style") {
        for (const [name, val] of Object.entries(value)) node.style.setProperty(name, val);
      } else if (key === "value") node.value = value;
      else node.setAttribute(key, value === true ? "" : value);
    }
    node.append(...children.flat().filter((child) => child !== null && child !== undefined && child !== false));
    return node;
  };

  const icon = (name) => {
    const svg = document.createElementNS(SVG_NS, "svg");
    const path = document.createElementNS(SVG_NS, "path");
    svg.setAttribute("viewBox", "0 0 20 20");
    svg.setAttribute("class", "icon");
    svg.setAttribute("aria-hidden", "true");
    path.setAttribute("d", VG.icons[name] || "");
    svg.append(path);
    return svg;
  };

  const iconButton = (name, label, onClick, className = "") =>
    h(
      "button",
      { type: "button", class: `icon-btn ${className}`, title: label, "aria-label": label, onclick: onClick },
      icon(name),
    );

  const clamp = (value, min, max) => Math.min(Math.max(value, min), max);
  const round = (value, digits = 3) => Number(value.toFixed(digits));
  const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
  const plural = (count, word) => `${count.toLocaleString()} ${word}${count === 1 ? "" : "s"}`;

  const debounce = (fn, delay) => {
    let timer;
    const run = (...args) => {
      clearTimeout(timer);
      timer = setTimeout(() => fn(...args), delay);
    };
    run.cancel = () => clearTimeout(timer);
    return run;
  };

  let toastTimer;
  /** Shows a short message at the bottom of the screen, with an optional action button. */
  const toast = (message, action) => {
    const box = document.getElementById("toast");
    const close = () => box.classList.remove("show");
    box.replaceChildren(h("span", {}, message));
    if (action) {
      const run = () => {
        close();
        action.run();
      };
      box.append(h("button", { type: "button", onclick: run }, action.label));
    }
    box.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(close, action ? 7000 : 3500);
  };

  let closeOpenMenu = null;
  /** Opens a small popup menu next to a button. Items: { icon, label, checked, danger, run } */
  const menu = (anchor, items) => {
    const wasOpenHere = closeOpenMenu && closeOpenMenu.anchor === anchor;
    if (closeOpenMenu) closeOpenMenu();
    if (wasOpenHere) return;

    const box = h("div", { class: "menu", role: "menu" });
    const close = (returnFocus) => {
      box.remove();
      document.removeEventListener("pointerdown", onOutside, true);
      document.removeEventListener("keydown", onKey, true);
      anchor.setAttribute("aria-expanded", "false");
      closeOpenMenu = null;
      if (returnFocus === true) anchor.focus();
    };
    const onOutside = (event) => {
      if (!box.contains(event.target) && !anchor.contains(event.target)) close();
    };
    const onKey = (event) => {
      const buttons = [...box.querySelectorAll("button")];
      const index = buttons.indexOf(document.activeElement);
      if (event.key === "Escape") close(true);
      else if (event.key === "ArrowDown") buttons[(index + 1) % buttons.length].focus();
      else if (event.key === "ArrowUp") buttons[(index - 1 + buttons.length) % buttons.length].focus();
      else if (event.key === "Tab") return close();
      else return;
      event.preventDefault();
      event.stopPropagation();
    };

    for (const item of items) {
      const run = () => {
        close(true);
        item.run();
      };
      const role = item.checked === undefined ? "menuitem" : "menuitemradio";
      const checked = item.checked === undefined ? undefined : String(item.checked);
      box.append(
        h(
          "button",
          { type: "button", role, "aria-checked": checked, class: item.danger ? "danger" : "", onclick: run },
          icon(item.icon),
          h("span", {}, item.label),
          item.checked ? icon("check") : null,
        ),
      );
    }
    document.body.append(box);

    const rect = anchor.getBoundingClientRect();
    const spaceBelow = innerHeight - rect.bottom;
    box.style.left = `${clamp(rect.left, 8, innerWidth - box.offsetWidth - 8)}px`;
    box.style.top =
      spaceBelow > box.offsetHeight + 12 ? `${rect.bottom + 6}px` : `${Math.max(8, rect.top - box.offsetHeight - 6)}px`;
    anchor.setAttribute("aria-expanded", "true");
    document.addEventListener("pointerdown", onOutside, true);
    document.addEventListener("keydown", onKey, true);
    close.anchor = anchor;
    closeOpenMenu = close;
    box.querySelector("button").focus();
  };

  /** Opens the file picker. Resolves with the chosen file, or never if it's cancelled. */
  const pickFile = (accept) =>
    new Promise((resolve) => {
      const input = h("input", { type: "file", accept, class: "visually-hidden" });
      input.onchange = () => {
        input.remove();
        if (input.files[0]) resolve(input.files[0]);
      };
      input.oncancel = () => input.remove();
      document.body.append(input);
      input.click();
    });

  const downloadText = (filename, text) => {
    const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
    h("a", { href: url, download: filename }).click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  };

  Object.assign(VG, {
    h,
    icon,
    iconButton,
    clamp,
    round,
    uid,
    plural,
    debounce,
    toast,
    menu,
    pickFile,
    downloadText,
    SVG_NS,
  });
})();
