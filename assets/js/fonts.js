/* Loads fonts from Google or from the user's computer, and the window for picking one. */
window.VG = window.VG || {};

(() => {
  const { h, icon, isText, fontStack, FONTS } = VG;
  const CATEGORIES = { sans: "Sans", serif: "Serif", display: "Display", handwriting: "Handwriting", mono: "Mono" };
  const PAGE_SIZE = 40;
  const TIMEOUT = 10000;

  const catalog = Object.entries(VG.googleFonts)
    .flatMap(([category, names]) => names.split(",").map((name) => ({ name: name.trim(), category })))
    .sort((a, b) => a.name.localeCompare(b.name));
  const googleNames = new Set(catalog.map((font) => font.name));
  const bundled = new Set(FONTS.filter((font) => font.bundled).map((font) => font.name));

  /* ---------- Loading ---------- */

  const cssUrl = (name, extra = "") => {
    const weights = VG.googleFontWeights[name] || "400,700,400italic,700italic";
    return `https://fonts.googleapis.com/css?family=${encodeURIComponent(name)}:${weights}${extra}`;
  };

  const sheets = new Map(); // Font name to a promise, so every font is only asked for once.
  const addSheet = (name) => {
    if (!sheets.has(name)) {
      const loading = new Promise((resolve) => {
        const link = h("link", { rel: "stylesheet", href: cssUrl(name, "&display=swap") });
        const fail = () => {
          // Forget it, so it can be tried again when the internet is back.
          sheets.delete(name);
          link.remove();
          resolve(false);
        };
        const timer = setTimeout(fail, TIMEOUT);
        link.onload = () => {
          clearTimeout(timer);
          resolve(true);
        };
        link.onerror = () => {
          clearTimeout(timer);
          fail();
        };
        document.head.append(link);
      });
      sheets.set(name, loading);
    }
    return sheets.get(name);
  };

  const ready = new Set(); // Google fonts that are loaded and safe to print.
  const loadFont = async (name, { bold = false, italic = false, text = "" } = {}) => {
    const fromGoogle = googleNames.has(name) && !bundled.has(name);
    if (fromGoogle && !(await addSheet(name))) return false;
    const css = `${italic ? "italic " : ""}${bold ? 700 : 400} 16px ${fontStack(name)}`;
    const timeout = new Promise((resolve) => setTimeout(resolve, TIMEOUT, []));
    const faces = await Promise.race([document.fonts.load(css, `Aa0₱${text}`), timeout]).catch(() => []);
    if (!fromGoogle) return true;
    const loaded = faces.some((face) => face.family.replace(/["']/g, "") === name);
    if (loaded) ready.add(name);
    return loaded;
  };

  /** Loads the fonts a design uses, so text is measured and printed with the right one. */
  const loadFonts = (design) =>
    Promise.allSettled(design.elements.filter(isText).map((el) => loadFont(el.font, { ...el, text: el.text })));

  const ruler = document.createElement("canvas").getContext("2d");
  /** Browsers don't say if a font exists, but text gets a different width when it does. */
  const isInstalled = (name) =>
    ["monospace", "serif"].some((fallback) => {
      const width = (family) => {
        ruler.font = `72px ${family}`;
        return ruler.measureText("mmmmmlli10WQ@").width;
      };
      return width(`"${name}", ${fallback}`) !== width(fallback);
    });

  /** The fonts of a design that aren't available right now, so it would show and print with another one. */
  const missingFonts = (design) =>
    [...new Set(design.elements.filter(isText).map((el) => el.font))].filter(
      (name) => !bundled.has(name) && !ready.has(name) && !isInstalled(name),
    );

  /* ---------- Picked fonts from this computer ---------- */

  const pickedFonts = () => {
    try {
      return JSON.parse(VG.storage.local.get("local-fonts")).filter(VG.isFontName);
    } catch {
      return [];
    }
  };
  const rememberFont = (name) =>
    VG.storage.local.set("local-fonts", JSON.stringify([...new Set([...pickedFonts(), name])]));

  /** Every local font that was picked before or that the open design uses, as long as it's still installed. */
  const localFonts = () => {
    const inDesign = VG.store.design.elements.filter(isText).map((el) => el.font);
    const local = inDesign.filter((name) => !googleNames.has(name));
    const names = [...new Set([...pickedFonts(), ...local])];
    return names.filter((name) => !FONTS.some((font) => font.name === name) && isInstalled(name));
  };

  /* ---------- Previews ---------- */

  /** Gets only the letters in the font's own name, which is a few KB instead of the whole font. */
  const previews = new Map();
  const loadPreview = (name) => {
    if (!previews.has(name)) {
      const load = async () => {
        const response = await fetch(cssUrl(name, `&text=${encodeURIComponent(name)}`));
        const url = (await response.text()).match(/url\((https:\/\/fonts\.gstatic\.com\/[^)]+)\)/);
        const face = await new FontFace(`Preview ${name}`, `url(${url[1]})`).load();
        document.fonts.add(face);
      };
      previews.set(
        name,
        load().catch(() => previews.delete(name)),
      );
    }
    return previews.get(name);
  };

  /* ---------- The window ---------- */

  const dialog = () => document.getElementById("fonts");

  const openDialog = (title, ...content) => {
    dialog().querySelector("h1").textContent = title;
    dialog()
      .querySelector(".font-picker")
      .replaceChildren(...content);
    if (!dialog().open) dialog().showModal();
    dialog().querySelector("input").focus();
  };

  /** A search box with a long list under it. More rows get added while scrolling. */
  const fontList = ({ fonts, categories, preview, onPick }) => {
    let category = "all";
    let matches = [];
    let shown = 0;
    const list = h("ul", { class: "font-list" });
    const end = h("div", { class: "font-list-end" });
    const scroller = h("div", { class: "font-scroller" }, list, end);
    const empty = h("p", { class: "hint", hidden: true }, "No font with that name.");
    const search = h("input", {
      type: "search",
      placeholder: "Search fonts",
      "aria-label": "Search fonts",
      autocomplete: "off",
      spellcheck: "false",
    });

    const rowFor = (font) => {
      const button = h(
        "button",
        { type: "button", onclick: () => onPick(font.name, button) },
        h("span", {}, font.name),
        font.category && h("small", {}, CATEGORIES[font.category]),
      );
      const row = h("li", {}, button);
      row.font = font;
      return row;
    };
    const seen = new IntersectionObserver(
      (entries) =>
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          seen.unobserve(entry.target);
          preview(entry.target.font.name, entry.target.querySelector("span"));
        }),
      { root: scroller, rootMargin: "100px" },
    );
    const showMore = () => {
      const rows = matches.slice(shown, shown + PAGE_SIZE).map(rowFor);
      shown += rows.length;
      list.append(...rows);
      rows.forEach((row) => seen.observe(row));
    };
    new IntersectionObserver(
      (entries) => {
        if (!entries[0].isIntersecting || shown >= matches.length) return;
        showMore();
      },
      { root: scroller, rootMargin: "400px" },
    ).observe(end);

    const update = () => {
      const words = search.value.trim().toLowerCase().split(/\s+/);
      matches = fonts.filter(
        (font) =>
          (category === "all" || font.category === category) &&
          words.every((word) => font.name.toLowerCase().includes(word)),
      );
      seen.disconnect();
      shown = 0;
      list.replaceChildren();
      scroller.scrollTop = 0;
      empty.hidden = matches.length > 0;
      showMore();
    };
    search.oninput = update;

    const filters = categories && h("div", { class: "font-filters", role: "group", "aria-label": "Category" });
    if (filters) {
      const options = Object.entries({ all: "All", ...CATEGORIES });
      const buttons = options.map(([value, label]) =>
        h(
          "button",
          {
            type: "button",
            "aria-pressed": String(value === category),
            onclick: () => {
              category = value;
              buttons.forEach((button, i) => button.setAttribute("aria-pressed", String(options[i][0] === value)));
              update();
            },
          },
          label,
        ),
      );
      filters.append(...buttons);
    }
    update();
    return [h("label", { class: "font-search" }, icon("search"), search), filters, empty, scroller].filter(Boolean);
  };

  /** Lets the user pick any Google Font. Calls onPick with its name once it's loaded. */
  const openGoogleFonts = (onPick) => {
    let latest = null;
    const pick = async (name, button) => {
      latest = name;
      button.setAttribute("aria-busy", "true");
      const loaded = await loadFont(name);
      button.removeAttribute("aria-busy");
      // Only the last click counts, and closing the window cancels it.
      if (latest !== name || !dialog().open) return;
      if (!loaded) return VG.toast(`Couldn't load ${name}. Check your internet and try again.`);
      dialog().close();
      onPick(name);
    };
    const preview = async (name, label) => {
      await loadPreview(name);
      label.style.fontFamily = `"Preview ${name}", sans-serif`;
    };
    openDialog("Google Fonts", ...fontList({ fonts: catalog, categories: true, preview, onPick: pick }));
  };

  /** For browsers that can't list installed fonts, or when the user said no. They can still be used by name. */
  const askForName = (message, onPick) => {
    const input = h("input", { type: "text", class: "input", maxlength: 80, autocomplete: "off", spellcheck: "false" });
    const problem = h("p", { class: "notice", role: "alert", hidden: true });
    const submit = (event) => {
      event.preventDefault();
      const name = input.value.trim();
      if (!name) return;
      if (VG.isFontName(name) && isInstalled(name)) {
        dialog().close();
        return onPick(name);
      }
      problem.replaceChildren(
        icon("warning"),
        `This browser can't find "${name}". Check the spelling, or if it's really installed.`,
      );
      problem.hidden = false;
    };
    openDialog(
      "Load local font",
      h(
        "form",
        { class: "font-form", onsubmit: submit },
        h("p", {}, message),
        h("label", { class: "field" }, h("span", { class: "field-label" }, "Font name"), input),
        problem,
        h("button", { type: "submit", class: "btn primary" }, "Use font"),
      ),
    );
  };

  /** Lets the user pick a font that's installed on their computer. */
  const openLocalFonts = async (apply) => {
    const onPick = (name) => {
      rememberFont(name);
      apply(name);
    };
    if (!window.queryLocalFonts)
      return askForName(
        "This browser can't show a list of your fonts. Chrome and Edge on a computer can. Here, type the font's name the way it shows in other apps.",
        onPick,
      );
    const found = await window.queryLocalFonts().catch(() => []);
    const names = [...new Set(found.map((font) => font.family))].filter(VG.isFontName);
    if (!names.length)
      return askForName(
        "The browser didn't share your fonts. You can allow it from the icon next to the web address, or type the font's name here.",
        onPick,
      );
    const fonts = names.sort((a, b) => a.localeCompare(b)).map((name) => ({ name }));
    const preview = (name, label) => (label.style.fontFamily = `"${name}", sans-serif`);
    const pick = (name) => {
      dialog().close();
      onPick(name);
    };
    openDialog("Your fonts", ...fontList({ fonts, preview, onPick: pick }));
  };

  Object.assign(VG, { loadFonts, missingFonts, localFonts, openGoogleFonts, openLocalFonts });
})();
