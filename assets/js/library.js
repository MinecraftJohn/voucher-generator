/* The Designs tab: saved designs, starter templates, import and export. */
window.VG = window.VG || {};

(() => {
  const { h, icon, iconButton, store, storage, uid, plural } = VG;
  const SAMPLE = { code: VG.SAMPLE_CODE, number: "1", ...VG.sampleInfo() };
  let root;

  const thumbnail = (design) => {
    const draw = () => VG.renderVoucher(design, SAMPLE, { editing: true });
    const frame = h("div", { class: "thumb" }, draw());
    // Codes shrink to fit their box, so measure them again once the right font is there.
    VG.loadFonts(design).then(() => frame.replaceChildren(draw()));
    // 184 × 104 px is the free space inside the card.
    frame.style.setProperty("--u", `${Math.min(184 / design.w, 104 / design.h)}px`);
    return frame;
  };

  const open = async (design, isNew) => {
    await store.openDesign(design, { isNew });
    store.setView("design");
  };

  const exportDesign = (design) => {
    const { id, updated, ...rest } = design;
    const filename = design.name.replace(/[^\p{L}\p{N} _-]/gu, "").trim() || "voucher";
    VG.downloadText(
      `${filename}.voucher.json`,
      JSON.stringify({ app: "voucher-generator", version: 2, ...rest }, null, 2),
    );
    const hasPassword = design.elements.some(
      (el) => el.type === "qr" && el.mode === "wifi" && el.password && el.security !== "nopass",
    );
    VG.toast(
      hasPassword ? "Exported. Heads up: the file includes your Wi-Fi password from the QR code." : "Design exported.",
    );
  };

  const importDesign = async () => {
    const file = await VG.pickFile(".json,application/json");
    try {
      const data = JSON.parse(await file.text());
      if (!data || !Array.isArray(data.elements)) throw new Error();
      await open(VG.normalize({ ...data, id: uid(), updated: Date.now() }), true);
      VG.toast("Design imported.");
    } catch {
      VG.toast("That file isn't a voucher design.");
    }
  };

  const duplicate = async (design) => {
    await storage.save({
      ...structuredClone(design),
      id: uid(),
      name: `${design.name} copy`.slice(0, 80),
      updated: Date.now(),
    });
    render();
  };

  /** Turns the name on the card into a text box. Enter or a click outside saves it, Escape doesn't. */
  const rename = (design, label, more) => {
    const input = h("input", {
      type: "text",
      class: "card-name",
      maxlength: 80,
      value: design.name,
      spellcheck: "false",
      autocomplete: "off",
      "aria-label": "Design name",
    });
    let done = false;
    const finish = async (save) => {
      if (done) return;
      done = true;
      const name = input.value.trim();
      if (!save || !name || name === design.name) return input.replaceWith(label);
      await store.renameDesign(design, name);
      await render();
    };
    input.onblur = () => finish(true);
    input.onkeydown = async (event) => {
      if (event.isComposing || (event.key !== "Enter" && event.key !== "Escape")) return;
      event.preventDefault();
      await finish(event.key === "Enter");
      // The cards were drawn again, so find the button of this one.
      (root.querySelector(`[data-design="${design.id}"] .icon-btn`) || more).focus();
    };
    label.replaceWith(input);
    input.focus();
    input.select();
  };

  const remove = async (design) => {
    await storage.remove(design.id);
    const rest = await storage.all();
    // Something always has to be open, so move on to the next design.
    if (store.design.id === design.id) {
      store.saveState = "saved";
      if (rest.length) await store.openDesign(rest[0]);
      else await store.openDesign(VG.fromTemplate());
    }
    render();
    VG.toast(`Deleted "${design.name}".`, {
      label: "Undo",
      run: async () => {
        await storage.save(design);
        render();
      },
    });
  };

  const designCard = (design) => {
    const label = h("strong", {}, design.name);
    const more = iconButton("more", `Options for ${design.name}`, () =>
      VG.menu(more, [
        { icon: "rename", label: "Rename", run: () => rename(design, label, more) },
        { icon: "duplicate", label: "Duplicate", run: () => duplicate(design) },
        { icon: "download", label: "Export", run: () => exportDesign(design) },
        { icon: "delete", label: "Delete", danger: true, run: () => remove(design) },
      ]),
    );
    return h(
      "li",
      { class: `card ${design.id === store.design.id ? "current" : ""}`, "data-design": design.id },
      h(
        "button",
        { type: "button", class: "card-open", "aria-label": `Open ${design.name}`, onclick: () => open(design) },
        thumbnail(design),
      ),
      h(
        "div",
        { class: "card-info" },
        h("div", {}, label, h("span", {}, `${VG.round(design.w, 2)} × ${VG.round(design.h, 2)} in`)),
        more,
      ),
    );
  };

  const templateCard = ({ id }) => {
    const design = VG.fromTemplate(id);
    return h(
      "li",
      { class: `card ${design.id === store.design.id ? "current" : ""}` },
      h(
        "button",
        {
          type: "button",
          class: "card-open",
          "aria-label": `Open ${design.name}`,
          onclick: () => open(VG.fromTemplate(id)),
        },
        thumbnail(design),
      ),
      h(
        "div",
        { class: "card-info" },
        h("div", {}, h("strong", {}, design.name), h("span", {}, `${design.w} × ${design.h} in`)),
      ),
    );
  };

  const render = async () => {
    if (store.view !== "library") return;
    await store.saveNow();
    const designs = await storage.all();
    if (store.view !== "library") return;
    root.replaceChildren(
      h(
        "header",
        { class: "library-head" },
        h(
          "div",
          {},
          h("h1", {}, "Your designs"),
          h(
            "p",
            { class: "hint" },
            designs.length
              ? `${plural(designs.length, "design")} saved in this browser. Export the ones you'd hate to lose.`
              : "Nothing here yet. Create a template, or open one below and make it yours.",
          ),
        ),
      ),
      h("ul", { class: "cards" }, designs.map(designCard)),
      h("h1", {}, "Templates"),
      h("ul", { class: "cards" }, VG.TEMPLATES.map(templateCard)),
    );
  };

  VG.library = {
    exportDesign,
    init(node) {
      root = node;
      document.getElementById("import-btn").onclick = importDesign;
      document.getElementById("create-btn").onclick = () => open(VG.blank(), true);
      store.on("view", render);
    },
  };
})();
