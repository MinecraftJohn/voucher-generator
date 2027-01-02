/* The voucher canvas: selecting, dragging, resizing, rotating, snapping and zooming. */
window.VG = window.VG || {};

(() => {
  const { h, icon, store, clamp, round, isText, makeElement, uid, LIMITS, SHAPES, TYPE_INFO, SAMPLE_CODE } = VG;
  const CLIPBOARD_MARK = "Copied from Voucher Generator for Omada";
  const ACTUAL_SIZE = 96; // pixels per inch at 100%
  const MIN_ZOOM = 25; // in percent
  const MAX_ZOOM = 1000;
  const SNAP_DISTANCE = 6; // in screen pixels

  const editor = {};
  let stage, board, overlay, guideLayer, zoomBar;
  let scale = 200; // pixels per inch
  let zoom = null; // null means "fit to the screen"
  let drag = null;
  let editingId = null;
  let clipboard = [];

  const sampleData = () => {
    const [first] = store.items();
    const { mode, vouchers } = store.job;
    const entry = mode === "custom" ? vouchers.find((item) => item.code.trim()) || vouchers[0] : store.job;
    return { code: first ? first.code : SAMPLE_CODE, number: "1", ...VG.sampleInfo(entry) };
  };

  const percent = (value) => (value / 100) * ACTUAL_SIZE;

  const fitScale = () => {
    const { w, h: height } = store.design;
    const inner = getComputedStyle(stage.firstChild);
    const roomW = stage.clientWidth - parseFloat(inner.paddingLeft) - parseFloat(inner.paddingRight);
    const roomH = stage.clientHeight - parseFloat(inner.paddingTop) - parseFloat(inner.paddingBottom);
    return clamp(Math.min(roomW / w, roomH / height) * 0.96, percent(MIN_ZOOM), 700);
  };

  /* ---------- Drawing ---------- */

  const draw = () => {
    if (!store.design || store.view !== "design" || editingId) return;
    if (!drag || drag.mode !== "board") scale = zoom || fitScale();
    const { w, h: height } = store.design;
    const voucher = VG.renderVoucher({ ...store.design, assets: store.assets }, sampleData(), { editing: true });
    board.style.setProperty("--u", `${scale}px`);
    board.style.width = `${w * scale}px`;
    board.style.height = `${height * scale}px`;
    board.querySelector(".voucher")?.remove();
    board.prepend(voucher);
    zoomBar.show();
    drawOverlay();
  };

  const HANDLES = ["nw", "n", "ne", "e", "se", "s", "sw", "w"];

  /**
   * The dots inside an ellipse, for cutting a part out and making a hole. They stay away from the
   * resize dots on the edge, and are left out when the ellipse is too small on the screen for both.
   */
  const arcHandles = (el) => {
    const rx = (el.w * scale) / 2;
    const ry = (el.h * scale) / 2;
    if (el.type !== "shape" || el.kind !== "ellipse" || Math.min(rx, ry) < 40) return [];
    const furthest = 1 - 20 / Math.min(rx, ry);
    const middle = Math.min((1 + el.ratio / 100) / 2, furthest);
    const end = el.start + el.sweep * 3.6;
    const dot = (name, title, angle, size) => {
      const radians = (angle * Math.PI) / 180;
      const left = `${rx + rx * size * Math.cos(radians)}px`;
      const top = `${ry + ry * size * Math.sin(radians)}px`;
      return h("i", { class: "handle handle-arc", "data-handle": name, title, style: { left, top } });
    };
    // A full ellipse only needs one dot, and its center stays free for moving it.
    const dots = [];
    if (VG.isArc(el)) dots.push(dot("ratio", "Ratio", (el.start + end) / 2, Math.min(el.ratio / 100, furthest)));
    if (el.sweep < 100) dots.push(dot("start", "Start", el.start, middle));
    return [...dots, dot("sweep", "Sweep", end, middle)];
  };

  const drawOverlay = () => {
    overlay.replaceChildren();
    const selected = store.selected();
    for (const el of selected) {
      const box = h("div", {
        class: `sel ${el.locked ? "locked" : ""}`,
        style: {
          left: `${el.x * scale}px`,
          top: `${el.y * scale}px`,
          width: `${el.w * scale}px`,
          height: `${el.h * scale}px`,
          transform: `rotate(${el.rot}deg)`,
        },
      });
      if (selected.length === 1 && !el.locked) {
        const tiny = el.w * scale < 36 || el.h * scale < 36;
        for (const handle of HANDLES) {
          if (tiny && handle.length === 1) {
            const across = handle === "n" || handle === "s" ? el.w : el.h;
            if (across * scale < 36) continue;
          }
          box.append(h("i", { class: `handle handle-${handle}`, "data-handle": handle }));
        }
        box.append(...arcHandles(el));
        box.append(h("i", { class: "handle-rotate", "data-handle": "rotate", title: "Rotate" }));
      }
      overlay.append(box);
    }
    if (!selected.length) {
      for (const handle of ["e", "s", "se"]) {
        overlay.append(
          h("i", { class: `board-handle board-${handle}`, "data-board": handle, title: "Drag to resize the voucher" }),
        );
      }
      overlay.append(
        h("span", { class: "board-size" }, `${round(store.design.w, 2)} × ${round(store.design.h, 2)} in`),
      );
    }
  };

  const showGuides = (guides) => {
    guideLayer.replaceChildren(
      ...guides.map(({ axis, at }) =>
        h("i", { class: `guide guide-${axis}`, style: { [axis === "x" ? "left" : "top"]: `${at * scale}px` } }),
      ),
    );
  };

  /* ---------- Geometry ---------- */

  /** The upright box around an element, also when it's rotated. */
  const bounds = (el) => {
    const angle = (el.rot * Math.PI) / 180;
    const w = Math.abs(el.w * Math.cos(angle)) + Math.abs(el.h * Math.sin(angle));
    const height = Math.abs(el.w * Math.sin(angle)) + Math.abs(el.h * Math.cos(angle));
    const cx = el.x + el.w / 2;
    const cy = el.y + el.h / 2;
    return { left: cx - w / 2, right: cx + w / 2, top: cy - height / 2, bottom: cy + height / 2, cx, cy };
  };
  const groupBounds = (elements) => {
    const all = elements.map(bounds);
    const box = {
      left: Math.min(...all.map((b) => b.left)),
      right: Math.max(...all.map((b) => b.right)),
      top: Math.min(...all.map((b) => b.top)),
      bottom: Math.max(...all.map((b) => b.bottom)),
    };
    return { ...box, cx: (box.left + box.right) / 2, cy: (box.top + box.bottom) / 2 };
  };

  const snapTargets = (ignoreIds) => {
    const { w, h: height, elements } = store.design;
    const targets = { x: [0, w / 2, w], y: [0, height / 2, height] };
    for (const el of elements) {
      if (ignoreIds.includes(el.id)) continue;
      const box = bounds(el);
      targets.x.push(box.left, box.cx, box.right);
      targets.y.push(box.top, box.cy, box.bottom);
    }
    return targets;
  };
  /** Finds the smallest nudge that lines one of the edges up with a target. */
  const snap = (edges, targets) => {
    let best = null;
    for (const edge of edges) {
      for (const at of targets) {
        const distance = at - edge;
        if (Math.abs(distance) * scale <= SNAP_DISTANCE && (!best || Math.abs(distance) < Math.abs(best.distance))) {
          best = { distance, at };
        }
      }
    }
    return best;
  };

  const keepReachable = (el) => {
    const edge = 0.08;
    el.x = round(clamp(el.x, edge - el.w, store.design.w - edge), 4);
    el.y = round(clamp(el.y, edge - el.h, store.design.h - edge), 4);
  };

  /* ---------- Pointer actions ---------- */

  const onPointerDown = (event) => {
    if (event.button !== 0) return;
    const target = event.target;
    if (editingId) {
      if (target.closest(".v-el")?.dataset.id === editingId) return;
      finishTextEdit();
    }
    // Fields save when they lose focus, and dragging would otherwise keep them focused.
    if (document.activeElement !== document.body) document.activeElement.blur();

    const point = { x: event.clientX, y: event.clientY };
    const handle = target.dataset.handle;
    const boardHandle = target.dataset.board;
    const id = target.closest(".v-el")?.dataset.id;

    if (boardHandle) {
      drag = { mode: "board", handle: boardHandle, point, start: { w: store.design.w, h: store.design.h } };
    } else if (handle) {
      const el = store.selected()[0];
      const rect = overlay.querySelector(".sel").getBoundingClientRect();
      const center = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
      const mode = { rotate: "rotate", start: "arc", sweep: "arc", ratio: "arc" }[handle] || "resize";
      drag = { mode, handle, point, center, start: { ...el } };
    } else if (id) {
      const isSelected = store.selection.includes(id);
      if (event.shiftKey) {
        store.select(isSelected ? store.selection.filter((other) => other !== id) : [...store.selection, id]);
        if (isSelected) return;
      } else if (!isSelected) store.select(id);
      const moving = store.selected().filter((el) => !el.locked);
      if (!moving.length) return;
      drag = {
        mode: "move",
        point,
        start: moving.map((el) => ({ ...el })),
        box: groupBounds(moving),
        clickedId: id,
        wasSelected: isSelected,
      };
    } else {
      store.select([]);
      if (event.pointerType !== "mouse") return; // Touch screens already scroll by dragging.
      const canScroll = stage.scrollWidth > stage.clientWidth || stage.scrollHeight > stage.clientHeight;
      if (!canScroll) return;
      drag = { mode: "pan", point, start: { left: stage.scrollLeft, top: stage.scrollTop } };
      stage.classList.add("panning");
    }
    drag.key = `drag-${uid()}`;
    drag.pointerId = event.pointerId;
    event.preventDefault();
    addEventListener("pointermove", onPointerMove);
    addEventListener("pointerup", onPointerUp);
    addEventListener("pointercancel", onPointerUp);
  };

  const onPointerMove = (event) => {
    if (!drag || event.pointerId !== drag.pointerId) return;
    const px = { x: event.clientX - drag.point.x, y: event.clientY - drag.point.y };
    if (!drag.moved && Math.hypot(px.x, px.y) < 3) return;
    drag.moved = true;
    if (drag.mode === "pan") {
      stage.scrollTo(drag.start.left - px.x, drag.start.top - px.y);
      return;
    }
    const delta = { x: px.x / scale, y: px.y / scale };
    const free = event.altKey; // Hold Alt to turn off snapping.
    if (drag.mode === "move") moveBy(delta, free, event.shiftKey);
    else if (drag.mode === "resize") resizeBy(delta, free, event.shiftKey);
    else if (drag.mode === "rotate") rotateTo(event, free);
    else if (drag.mode === "arc") arcTo(event);
    else resizeBoard(delta);
  };

  const onPointerUp = (event) => {
    if (!drag || event.pointerId !== drag.pointerId) return;
    removeEventListener("pointermove", onPointerMove);
    removeEventListener("pointerup", onPointerUp);
    removeEventListener("pointercancel", onPointerUp);
    const done = drag;
    drag = null;
    showGuides([]);
    store.endGroup();
    // A plain click on one item of a group selects just that item.
    if (done.mode === "move" && !done.moved && done.wasSelected && !event.shiftKey) store.select(done.clickedId);
    stage.classList.remove("panning");
    if (done.moved && done.mode !== "pan") draw();
  };

  const moveBy = (delta, free, straight) => {
    if (straight) delta = Math.abs(delta.x) > Math.abs(delta.y) ? { x: delta.x, y: 0 } : { x: 0, y: delta.y };
    const { box, start } = drag;
    const guides = [];
    if (!free) {
      const targets = snapTargets(start.map((el) => el.id));
      const snapX = snap(
        [box.left, box.cx, box.right].map((edge) => edge + delta.x),
        targets.x,
      );
      const snapY = snap(
        [box.top, box.cy, box.bottom].map((edge) => edge + delta.y),
        targets.y,
      );
      if (snapX && !(straight && !delta.x)) {
        delta.x += snapX.distance;
        guides.push({ axis: "x", at: snapX.at });
      }
      if (snapY && !(straight && !delta.y)) {
        delta.y += snapY.distance;
        guides.push({ axis: "y", at: snapY.at });
      }
    }
    store.update((design) => {
      for (const from of start) {
        const el = design.elements.find((item) => item.id === from.id);
        el.x = from.x + delta.x;
        el.y = from.y + delta.y;
        keepReachable(el);
      }
    }, drag.key);
    showGuides(guides);
  };

  const resizeBy = (delta, free, shift) => {
    const { start, handle } = drag;
    const angle = (start.rot * Math.PI) / 180;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const guides = [];
    const corner = handle.length === 2;
    const directionX = handle.includes("e") ? 1 : handle.includes("w") ? -1 : 0;
    const directionY = handle.includes("s") ? 1 : handle.includes("n") ? -1 : 0;
    // Corners keep the proportions of text, images and QR codes. Shift does the opposite.
    const keepRatio = corner && (start.type === "qr" || (start.type !== "shape") !== shift);

    if (!free && !start.rot) {
      const targets = snapTargets([start.id]);
      if (directionX) {
        const edge = (directionX > 0 ? start.x + start.w : start.x) + delta.x;
        const hit = snap([edge], targets.x);
        if (hit) {
          delta.x += hit.distance;
          guides.push({ axis: "x", at: hit.at });
        }
      }
      if (directionY && !keepRatio) {
        const edge = (directionY > 0 ? start.y + start.h : start.y) + delta.y;
        const hit = snap([edge], targets.y);
        if (hit) {
          delta.y += hit.distance;
          guides.push({ axis: "y", at: hit.at });
        }
      }
    }

    // Turn the pointer movement into the element's own rotated axes.
    const localX = delta.x * cos + delta.y * sin;
    const localY = -delta.x * sin + delta.y * cos;
    let w = Math.max(LIMITS.minElement, start.w + localX * directionX);
    let height = Math.max(LIMITS.minElement, start.h + localY * directionY);
    if (keepRatio) {
      const smallest = LIMITS.minElement / Math.min(start.w, start.h);
      const byWidth = !free && !start.rot && guides.length > 0;
      const ratio = Math.max(byWidth ? w / start.w : (w / start.w + height / start.h) / 2, smallest);
      w = start.w * ratio;
      height = start.h * ratio;
    }

    // Keep the opposite side where it was.
    const shiftX = ((w - start.w) / 2) * directionX;
    const shiftY = ((height - start.h) / 2) * directionY;
    const cx = start.x + start.w / 2 + shiftX * cos - shiftY * sin;
    const cy = start.y + start.h / 2 + shiftX * sin + shiftY * cos;

    store.update((design) => {
      const el = design.elements.find((item) => item.id === start.id);
      Object.assign(el, { w: round(w, 4), h: round(height, 4), x: round(cx - w / 2, 4), y: round(cy - height / 2, 4) });
      if (keepRatio && isText(el)) el.size = clamp(round((start.size * w) / start.w, 1), 1, 400);
    }, drag.key);
    showGuides(guides);
  };

  const rotateTo = (event, free) => {
    const { center, start } = drag;
    let angle = (Math.atan2(event.clientY - center.y, event.clientX - center.x) * 180) / Math.PI + 90;
    angle = ((((angle + 180) % 360) + 360) % 360) - 180;
    const step = event.shiftKey ? 15 : 45;
    const nearest = Math.round(angle / step) * step;
    if (event.shiftKey || (!free && Math.abs(nearest - angle) < 4)) angle = nearest;
    store.update((design) => (design.elements.find((el) => el.id === start.id).rot = Math.round(angle)), drag.key);
  };

  /** Moves one of the dots inside an ellipse. Shift moves in bigger steps. */
  const arcTo = (event) => {
    const { center, start, handle } = drag;
    const turned = (-start.rot * Math.PI) / 180;
    const dx = event.clientX - center.x;
    const dy = event.clientY - center.y;
    // Where the mouse is, as if the ellipse was an unrotated circle with a radius of 1.
    const x = (dx * Math.cos(turned) - dy * Math.sin(turned)) / ((start.w * scale) / 2);
    const y = (dx * Math.sin(turned) + dy * Math.cos(turned)) / ((start.h * scale) / 2);
    const angle = ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
    const snapTo = (value, step) => Math.round(value / step) * step;

    let value;
    if (handle === "start") value = snapTo(angle, event.shiftKey ? 15 : 1) % 360;
    else if (handle === "sweep") {
      const swept = ((angle - start.start + 360) % 360) / 3.6;
      value = snapTo(swept, event.shiftKey ? 12.5 : 1) || 100; // Back at the start means a full ellipse.
    } else {
      value = clamp(snapTo(Math.hypot(x, y) * 100, event.shiftKey ? 10 : 1), 0, 99);
      if (value < 4) value = 0;
    }
    store.update((design) => (design.elements.find((el) => el.id === start.id)[handle] = value), drag.key);
  };

  const resizeBoard = (delta) => {
    const { start, handle } = drag;
    const size = (from, change) => clamp(Math.round((from + change * 2) * 20) / 20, LIMITS.minSize, LIMITS.maxSize);
    // The voucher stays centered, so each side moves half as far as the size changes.
    store.update((design) => {
      if (handle.includes("e")) design.w = size(start.w, delta.x);
      if (handle.includes("s")) design.h = size(start.h, delta.y);
    }, drag.key);
  };

  /* ---------- Typing directly on the voucher ---------- */

  const startTextEdit = (id) => {
    const el = store.design.elements.find((item) => item.id === id);
    if (!el || el.type !== "text" || el.locked) return;
    store.select(id);
    const span = board.querySelector(`[data-id="${id}"] span`);
    editingId = id;
    overlay.hidden = true;
    span.textContent = el.text;
    try {
      span.contentEditable = "plaintext-only";
    } catch {
      span.contentEditable = "true"; // Older Firefox
    }
    span.focus();
    getSelection().selectAllChildren(span);
    span.onkeydown = (event) => {
      event.stopPropagation();
      if (event.key === "Escape") finishTextEdit();
    };
    span.onblur = () => finishTextEdit();
    span.onpaste = (event) => {
      event.preventDefault();
      document.execCommand("insertText", false, event.clipboardData.getData("text/plain"));
    };
  };

  const finishTextEdit = () => {
    if (!editingId) return;
    const id = editingId;
    const span = board.querySelector(`[data-id="${id}"] span`);
    const text = span.innerText.replace(/\n$/, "").slice(0, 2000);
    editingId = null;
    overlay.hidden = false;
    span.onblur = null;
    const el = store.design.elements.find((item) => item.id === id);
    if (el && el.text !== text) store.update(() => (el.text = text));
    else draw();
  };

  /* ---------- Editing commands ---------- */

  const add = (type, props = {}) => {
    const { w, h: height } = store.design;
    const info = { h: 0.22, size: 10, bold: true, align: "center" };
    const sizes = {
      code: { w: w * 0.8, h: 0.35, size: 18, bold: true, align: "center" },
      ssid: { w: Math.min(1.2, w * 0.8), ...info },
      duration: { w: Math.min(0.9, w * 0.8), ...info },
      price: { w: Math.min(0.9, w * 0.8), ...info },
      limit: { w: Math.min(0.9, w * 0.8), ...info },
      validity: { w: Math.min(1.3, w * 0.8), ...info },
      text: { w: Math.min(1.2, w * 0.8), h: 0.22, size: 10, align: "center" },
      image: { w: Math.min(1, w * 0.6), h: 0.3 },
      shape: { w: w * 0.4, h: height * 0.3 },
      qr: { w: Math.min(w, height) * 0.6, h: Math.min(w, height) * 0.6 },
    };
    // New text matches the text that's already there.
    const font = store.design.elements.find(isText)?.font || VG.NEW_TEXT_FONT;
    const el = makeElement(type, { font, ...sizes[type], ...props });
    if (props.x === undefined) el.x = round((w - el.w) / 2);
    if (props.y === undefined) el.y = round((height - el.h) / 2);
    VG.nameElements([el], store.design.elements);
    store.update((design) => design.elements.push(el));
    store.select(el.id);
    return el;
  };

  const readAsDataUrl = (blob) =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });

  /** Reads an image file. Very large photos are made smaller, so designs stay light. */
  const loadImage = async (file) => {
    if (!/^image\/(png|jpeg|gif|webp|svg\+xml)$/.test(file.type))
      throw new Error("Use a PNG, JPG, WebP, GIF or SVG image.");
    if (file.size > 25e6) throw new Error("That image is over 25 MB. Try a smaller one.");
    let dataUrl = await readAsDataUrl(file);
    const img = new Image();
    img.src = dataUrl;
    await img.decode().catch(() => {
      throw new Error("That image couldn't be opened. It may be damaged.");
    });
    const width = img.naturalWidth || 300;
    const height = img.naturalHeight || 300;
    const shrink = 1600 / Math.max(width, height);
    if (file.type !== "image/svg+xml" && shrink < 1) {
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(width * shrink));
      canvas.height = Math.max(1, Math.round(height * shrink));
      canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
      dataUrl = canvas.toDataURL(file.type === "image/jpeg" ? "image/jpeg" : "image/png", 0.92);
    }
    return { asset: store.addAsset(dataUrl), ratio: width / height };
  };

  const addImageFile = async (file, replaceId) => {
    try {
      const { asset, ratio } = await loadImage(file);
      if (replaceId) {
        store.update((design) => {
          const el = design.elements.find((item) => item.id === replaceId);
          if (el) el.asset = asset;
        });
        return;
      }
      const maxW = store.design.w * 0.6;
      const maxH = store.design.h * 0.6;
      const w = Math.min(maxW, maxH * ratio);
      add("image", { asset, w, h: w / ratio });
    } catch (error) {
      VG.toast(error.message);
    }
  };
  const chooseImage = async (replaceId) =>
    addImageFile(await VG.pickFile("image/png,image/jpeg,image/webp,image/gif,image/svg+xml"), replaceId);

  const removeSelected = () => {
    const ids = store
      .selected()
      .filter((el) => !el.locked)
      .map((el) => el.id);
    if (!ids.length) return store.selection.length && VG.toast("It's locked. Unlock it first to delete it.");
    store.update((design) => (design.elements = design.elements.filter((el) => !ids.includes(el.id))));
    store.select(store.selection.filter((id) => !ids.includes(id)));
  };

  const insertCopies = (elements) => {
    if (!elements.length) return;
    const copies = elements.map((el) => ({ ...el, id: uid(), locked: false, x: el.x + 0.08, y: el.y + 0.08 }));
    copies.forEach(keepReachable);
    VG.nameElements(copies, store.design.elements);
    store.update((design) => design.elements.push(...copies));
    store.select(copies.map((el) => el.id));
  };
  const duplicate = () => insertCopies(store.selected());
  const copy = () => (clipboard = store.selected().map((el) => ({ ...el })));
  const paste = () => {
    const usable = clipboard.filter(
      (el) => el.type !== "image" || VG.BUILTIN_IMAGES[el.asset] || store.assets[el.asset],
    );
    insertCopies(usable);
    clipboard = usable.map((el) => ({ ...el, x: el.x + 0.08, y: el.y + 0.08 }));
  };

  const nudge = (x, y) =>
    store.update(() => {
      for (const el of store.selected()) {
        if (el.locked) continue;
        el.x += x;
        el.y += y;
        keepReachable(el);
      }
    }, `nudge-${store.selection.join()}`);

  /** Moves the selected elements one step up or down in the stack. */
  const reorder = (direction) =>
    store.update((design) => {
      const list = design.elements;
      const chosen = (el) => store.selection.includes(el.id);
      const order = list.map((_, i) => i);
      if (direction > 0) order.reverse();
      for (const i of order) {
        const next = i + direction;
        if (chosen(list[i]) && list[next] && !chosen(list[next])) [list[i], list[next]] = [list[next], list[i]];
      }
    });

  /** Lines up one element with the voucher, or several with each other. */
  const align = (side) => {
    const selected = store.selected().filter((el) => !el.locked);
    if (!selected.length) return;
    const { w, h: height } = store.design;
    const area =
      selected.length > 1
        ? groupBounds(selected)
        : { left: 0, right: w, top: 0, bottom: height, cx: w / 2, cy: height / 2 };
    store.update(() => {
      for (const el of selected) {
        const box = bounds(el);
        if (side === "left" || side === "right" || side === "cx") el.x = round(el.x + area[side] - box[side], 4);
        else el.y = round(el.y + area[side] - box[side], 4);
      }
    });
  };

  /**
   * Changes the zoom, in pixels per inch. Without a value it fits the voucher to the screen.
   * The point under the mouse stays where it is, so scrolling zooms into what you're looking at.
   */
  const setZoom = (value, pointer) => {
    const before = board.getBoundingClientRect();
    const view = stage.getBoundingClientRect();
    const at = pointer || { x: view.left + view.width / 2, y: view.top + view.height / 2 };
    const spot = { x: (at.x - before.left) / before.width, y: (at.y - before.top) / before.height };
    zoom = value ? clamp(value, percent(MIN_ZOOM), percent(MAX_ZOOM)) : null;
    draw();
    const after = board.getBoundingClientRect();
    stage.scrollLeft += after.left + spot.x * after.width - at.x;
    stage.scrollTop += after.top + spot.y * after.height - at.y;
  };

  const onWheel = (event) => {
    if (event.shiftKey) return; // Shift + scroll moves sideways, like everywhere else.
    event.preventDefault();
    if (drag || editingId) return;
    const lines = event.deltaMode === 1 ? 33 : 1; // Firefox can count in lines instead of pixels.
    const distance = clamp(event.deltaY * lines, -150, 150);
    // Pinching on a touchpad sends small steps with Ctrl pressed.
    setZoom(scale * Math.exp(-distance * (event.ctrlKey ? 0.008 : 0.0015)), { x: event.clientX, y: event.clientY });
  };

  /** Fit button, a percent you can type, and a slider. */
  const buildZoomBar = () => {
    const input = h("input", { type: "text", inputmode: "numeric", "aria-label": "Zoom percent", autocomplete: "off" });
    // Zoom feels even when every step multiplies, so the slider runs on a logarithmic scale.
    const slider = h("input", {
      type: "range",
      min: Math.log(MIN_ZOOM),
      max: Math.log(MAX_ZOOM),
      step: "any",
      "aria-label": "Zoom",
    });
    const presets = h(
      "button",
      { type: "button", "aria-label": "Zoom presets", "aria-expanded": "false" },
      icon("chevron"),
    );

    const apply = () => {
      const typed = parseFloat(input.value.replace(",", "."));
      if (typed > 0 && Math.round(typed) !== current()) setZoom(percent(typed));
      show(true);
    };
    const current = () => Math.round((scale / ACTUAL_SIZE) * 100);
    const show = (force) => {
      if (force || document.activeElement !== input) input.value = `${current()}%`;
      const position = Math.log((scale / ACTUAL_SIZE) * 100);
      slider.value = position;
      slider.setAttribute("aria-valuetext", `${current()}%`);
      const filled = (position - Math.log(MIN_ZOOM)) / (Math.log(MAX_ZOOM) - Math.log(MIN_ZOOM));
      slider.style.setProperty("--filled", clamp(filled, 0, 1));
    };

    input.onfocus = () => input.select();
    input.onblur = apply;
    input.onkeydown = (event) => {
      if (event.key === "Enter") {
        apply();
        input.select();
      } else if (event.key === "Escape") {
        show(true);
        input.blur();
      }
    };
    slider.oninput = () => setZoom(percent(Math.exp(slider.value)));
    presets.onclick = () =>
      VG.menu(presets, [
        { icon: "fit", label: "Fit to screen", run: () => setZoom(null) },
        ...[50, 100, 200, 400, 800].map((value) => ({ label: `${value}%`, run: () => setZoom(percent(value)) })),
      ]);

    const bar = h(
      "div",
      { class: "zoom-bar", role: "group", "aria-label": "Zoom" },
      VG.iconButton("fit", "Fit to screen", () => setZoom(null)),
      h("div", { class: "zoom-value" }, input, presets),
      VG.iconButton("zoomOut", "Zoom out", () => setZoom(scale / 1.2)),
      slider,
      VG.iconButton("zoomIn", "Zoom in", () => setZoom(scale * 1.2)),
    );
    bar.show = show;
    return bar;
  };

  /* ---------- Setup ---------- */

  const onKeyDown = (event) => {
    if (store.view !== "design" || event.defaultPrevented) return;
    if (event.target.closest?.("input, textarea, select, [contenteditable], dialog, .menu")) return;
    const command = event.ctrlKey || event.metaKey;
    const key = event.key.toLowerCase();
    const step = event.shiftKey ? 0.1 : 0.01;
    const hasSelection = store.selection.length > 0;
    const actions = {
      delete: () => hasSelection && removeSelected(),
      backspace: () => hasSelection && removeSelected(),
      escape: () => store.select([]),
      arrowleft: () => hasSelection && nudge(-step, 0),
      arrowright: () => hasSelection && nudge(step, 0),
      arrowup: () => hasSelection && nudge(0, -step),
      arrowdown: () => hasSelection && nudge(0, step),
    };
    const commands = {
      z: () => (event.shiftKey ? store.redo() : store.undo()),
      y: () => store.redo(),
      d: () => duplicate(),
      a: () => store.select(store.design.elements.map((el) => el.id)),
      "=": () => setZoom(scale * 1.2),
      "+": () => setZoom(scale * 1.2),
      "-": () => setZoom(scale / 1.2),
      0: () => setZoom(null),
    };
    const action = command ? commands[key] : actions[key];
    if (!action) return;
    event.preventDefault();
    action();
  };

  const inEditor = (event) =>
    store.view === "design" &&
    !event.target.closest?.("input, textarea, [contenteditable], dialog") &&
    !getSelection().toString();

  editor.init = (root) => {
    board = h("div", { class: "board" });
    guideLayer = h("div", { class: "guides" });
    overlay = h("div", { class: "overlay" });
    board.append(guideLayer, overlay);
    stage = h("div", { class: "stage" }, h("div", { class: "stage-inner" }, board));

    const shapeMenu = (event) =>
      VG.menu(event.currentTarget, [
        { ...SHAPES.rect, run: () => add("shape", { kind: "rect" }) },
        { ...SHAPES.ellipse, run: () => add("shape", { kind: "ellipse", w: 0.4, h: 0.4 }) },
        { ...SHAPES.polygon, run: () => add("shape", { kind: "polygon", w: 0.4, h: 0.4 }) },
      ]);
    const voucherMenu = (event) =>
      VG.menu(
        event.currentTarget,
        ["code", "ssid", "duration", "price", "limit", "validity"].map((type) => ({
          ...TYPE_INFO[type],
          run: () => add(type),
        })),
      );
    const tool = (name, label, run, hasMenu) =>
      h(
        "button",
        {
          type: "button",
          class: "tool",
          title: `Add ${label}`,
          "aria-haspopup": hasMenu && "menu",
          "aria-expanded": hasMenu && "false",
          onclick: run,
        },
        icon(name),
        h("span", {}, label),
        hasMenu && icon("chevron"),
      );
    const tools = h(
      "div",
      { class: "tools", role: "toolbar", "aria-label": "Add to voucher" },
      tool("shapes", "Shape", shapeMenu, true),
      tool("text", "Text", () => add("text")),
      tool("imageAdd", "Image", () => chooseImage()),
      tool("qr", "QR Code", () => add("qr")),
      tool("ticket", "Voucher Info", voucherMenu, true),
    );

    zoomBar = buildZoomBar();
    root.append(tools, stage, zoomBar);

    stage.addEventListener("pointerdown", onPointerDown);
    stage.addEventListener("dblclick", (event) => {
      const target = document.elementFromPoint(event.clientX, event.clientY);
      const id = target?.closest(".v-el")?.dataset.id;
      if (id) startTextEdit(id);
    });
    stage.addEventListener("wheel", onWheel, { passive: false });
    stage.addEventListener("dragover", (event) => event.preventDefault());
    stage.addEventListener("drop", (event) => {
      event.preventDefault();
      const file = event.dataTransfer.files[0];
      if (file) addImageFile(file);
    });

    addEventListener("keydown", onKeyDown);
    addEventListener("copy", (event) => {
      if (!inEditor(event) || !store.selection.length) return;
      copy();
      event.clipboardData.setData("text/plain", CLIPBOARD_MARK);
      event.preventDefault();
    });
    addEventListener("cut", (event) => {
      if (!inEditor(event) || !store.selection.length) return;
      copy();
      event.clipboardData.setData("text/plain", CLIPBOARD_MARK);
      event.preventDefault();
      removeSelected();
    });
    addEventListener("paste", (event) => {
      if (!inEditor(event)) return;
      const file = [...event.clipboardData.files].find((item) => item.type.startsWith("image/"));
      if (file) addImageFile(file);
      else if (event.clipboardData.getData("text/plain") === CLIPBOARD_MARK) paste();
    });
    new ResizeObserver(draw).observe(stage);

    document.fonts.addEventListener("loadingdone", draw);

    store.on("change", draw);
    store.on("job", draw);
    store.on("view", draw);
    store.on("select", () => !editingId && store.view === "design" && drawOverlay());
    store.on("open", () => {
      zoom = null;
      VG.loadFonts(store.design).then(draw);
    });
  };

  Object.assign(editor, {
    add,
    chooseImage,
    removeSelected,
    duplicate,
    reorder,
    align,
    draw,
    finishTextEdit,
  });
  VG.editor = editor;
})();
