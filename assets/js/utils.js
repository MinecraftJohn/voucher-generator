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
    toastTimer = setTimeout(close, action || message.length > 60 ? 7000 : 3500);
  };

  let closeOpenPopup = null;
  /**
   * Shows a box next to a button. It closes with Escape, a click outside, or a second click on the button.
   * With "at" ({ x, y }) it opens at the mouse instead, like a right-click menu.
   */
  const popup = (anchor, box, onKeyInside, at) => {
    const wasOpenHere = closeOpenPopup && closeOpenPopup.anchor === anchor;
    if (closeOpenPopup) closeOpenPopup();
    if (wasOpenHere && !at) return null;

    const close = (returnFocus) => {
      box.remove();
      document.removeEventListener("pointerdown", onOutside, true);
      document.removeEventListener("keydown", onKey, true);
      anchor.setAttribute("aria-expanded", "false");
      closeOpenPopup = null;
      if (returnFocus === true) anchor.focus();
    };
    const onOutside = (event) => {
      if (!box.contains(event.target) && (at || !anchor.contains(event.target))) close();
    };
    const onKey = (event) => {
      if (event.key === "Escape") close(true);
      else if (!onKeyInside || !onKeyInside(event, close)) return;
      event.preventDefault();
      event.stopPropagation();
    };

    document.body.append(box);
    const rect = at ? { left: at.x, top: at.y, bottom: at.y } : anchor.getBoundingClientRect();
    const spaceBelow = innerHeight - rect.bottom;
    box.style.left = `${clamp(rect.left, 8, innerWidth - box.offsetWidth - 8)}px`;
    box.style.top =
      spaceBelow > box.offsetHeight + 12 ? `${rect.bottom + 6}px` : `${Math.max(8, rect.top - box.offsetHeight - 6)}px`;
    anchor.setAttribute("aria-expanded", "true");
    document.addEventListener("pointerdown", onOutside, true);
    document.addEventListener("keydown", onKey, true);
    close.anchor = anchor;
    closeOpenPopup = close;
    box.querySelector("button").focus();
    return close;
  };

  /** Opens a small menu next to a button. Items: { icon, label, style, hint, current, danger, run },
   * { divider }, or { list } for items that scroll when there are many. */
  const menu = (anchor, items, at) => {
    const box = h("div", { class: "menu", role: "menu" });
    let close = null;
    const add = (parent, item) => {
      if (item.divider) return parent.append(h("hr"));
      if (item.list) {
        const list = h("div", { class: "menu-list" });
        item.list.forEach((child) => add(list, child));
        return parent.append(list);
      }
      const run = () => {
        close(true);
        item.run();
      };
      const props = {
        type: "button",
        role: "menuitem",
        class: item.danger ? "danger" : "",
        "aria-current": item.current ? "true" : null,
        onclick: run,
      };
      parent.append(
        h(
          "button",
          props,
          item.icon ? icon(item.icon) : null,
          h("span", { style: item.style || {} }, item.label),
          item.hint ? h("small", {}, item.hint) : null,
        ),
      );
    };
    items.forEach((item) => add(box, item));
    /** Arrow keys move through the menu. Returns true when the key was used. */
    const onKeyInside = (event, closeMenu) => {
      const buttons = [...box.querySelectorAll("button")];
      const index = buttons.indexOf(document.activeElement);
      if (event.key === "ArrowDown") buttons[(index + 1) % buttons.length].focus();
      else if (event.key === "ArrowUp") buttons[(index - 1 + buttons.length) % buttons.length].focus();
      else {
        if (event.key === "Tab") closeMenu();
        return false;
      }
      return true;
    };
    if (anchor.classList.contains("input")) box.style.width = `${anchor.offsetWidth}px`; // Lines up with its field.
    close = popup(anchor, box, onKeyInside, at);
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
    popup,
    menu,
    pickFile,
    downloadText,
    SVG_NS,
  });
})();
