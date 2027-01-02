/* Opens vouchers that the Custom Voucher for Omada extension sends from Omada, in a link like app.html#omada=...
   The part after # never leaves the browser. Anyone can make such a link, so everything in it gets checked. */
window.VG = window.VG || {};

(() => {
  const { store, cleanInfo, plural, TYPE_INFO } = VG;
  const PREFIX = "#omada=";
  const MAX_LINK = 2e6;
  const MAX_CODES = 10000;

  const asText = (value, length) =>
    (typeof value === "string" || typeof value === "number" ? String(value) : "")
      .replace(/\p{Cc}+/gu, " ")
      .trim()
      .slice(0, length);
  const pad = (number) => String(number).padStart(2, "0");

  const decode = (link) => {
    const base64 = link.replace(/-/g, "+").replace(/_/g, "/");
    const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  };

  /* ---------- Reading Omada's texts ---------- */

  const UNIT_NAMES = [
    [/^mo(nths?|s)?$/, "Month"],
    [/^w((ee)?ks?)?$/, "Week"],
    [/^d(ays?)?$/, "Day"],
    [/^h((ou)?rs?)?$/, "Hour"],
    [/^m(in(ute)?s?)?$/, "Minute"],
    [/^s(ec(ond)?s?)?$/, "Second"],
  ];
  /** Reads durations like "7day(s)", "1h 30m" and "8h 0m 0s". Anything else is printed as it is. */
  const readDuration = (text) => {
    const asCustom = { unit: "custom", custom: text };
    const parts = [];
    const rest = text
      .toLowerCase()
      .replace(/\(s\)/g, "s")
      .replace(/(\d+)\s*([a-z]+)/g, (_, amount, name) => {
        parts.push({ amount: Number(amount), unit: UNIT_NAMES.find(([pattern]) => pattern.test(name))?.[1] });
        return "";
      });
    const filled = parts.filter((part) => part.amount > 0);
    const units = new Set(filled.map((part) => part.unit));
    const isClear = !/[^\s,]/.test(rest) && filled.every((part) => VG.UNITS.includes(part.unit) && part.amount <= 9999);
    if (!filled.length || !isClear || units.size < filled.length) return asCustom;
    const [{ amount, unit }, ...more] = filled;
    return { amount, unit, more };
  };

  const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
  /** Reads a moment like "Jan 05, 2027 11:59:59 pm". */
  const readMoment = (text) => {
    const match = text.match(/^([a-z]{3})[a-z]* (\d{1,2}), (\d{4}) (\d{1,2}):(\d\d)(?::\d\d)? ?([ap]m)?$/i);
    const month = match ? MONTHS.indexOf(match[1].toLowerCase()) : -1;
    if (month < 0) return null;
    const half = match[6]?.toLowerCase();
    const hour = half ? (Number(match[4]) % 12) + (half === "pm" ? 12 : 0) : Number(match[4]);
    const day = `${match[3]}-${pad(month + 1)}-${pad(match[2])}`;
    return { day, date: new Date(match[3], month, match[2]), time: `${pad(hour)}:${match[5]}` };
  };
  /** Dates only become "Until ..." when that's the whole story: already started, and valid through the last day. */
  const readDates = (text) => {
    const [start, end] = text.split(" - ").map((part) => readMoment(part.trim()));
    const fits = start && end && start.date <= new Date() && end.time === "23:59";
    return fits ? { validity: "until", validUntil: end.day } : null;
  };

  /** Reads schedules like "From 00:00 to 23:59 every day". */
  const readSchedule = (text) => {
    const time = "((?:[01]?\\d|2[0-3]):[0-5]\\d)(?::\\d\\d)?";
    const match = text.match(new RegExp(`^from ${time} to ${time},?(.*)$`, "i"));
    if (!match) return null;
    const days = new Set();
    const rest = match[3]
      .toLowerCase()
      .replace(/\b(every ?day|daily)\b/g, () => {
        VG.WEEK.forEach((day) => days.add(day));
        return "";
      })
      .replace(/\b(mon|tue|wed|thu|fri|sat|sun)(s|nes|rs|ur)?(day)?s?\b/g, (_, day) => {
        days.add(day[0].toUpperCase() + day.slice(1));
        return "";
      })
      .replace(/\b(every|each|on|and|week)\b/g, "");
    if (!days.size || /[^\s,.;&]/.test(rest)) return null;
    return {
      validity: "scheduled",
      validDays: [...days],
      validFrom: match[1].padStart(5, "0"),
      validTo: match[2].padStart(5, "0"),
    };
  };
  const readValidity = ({ type, text }) => {
    if (type === "permanent" || /^permanent$/i.test(text)) return { validity: "permanent" };
    return readSchedule(text) || readDates(text) || { validity: "custom", validText: text };
  };

  /* ---------- Opening ---------- */

  /** Turns the sent data into codes and info. Whatever is missing is left out. */
  const read = (data) => {
    if (!data || data.v !== 1 || !Array.isArray(data.codes)) throw new Error();
    const codes = data.codes
      .slice(0, MAX_CODES)
      .map((code) => asText(code, 64))
      .filter(Boolean);
    if (!codes.length) throw new Error();

    const info = {};
    const duration = asText(data.duration?.text, 200);
    if (duration) Object.assign(info, { more: [], custom: "" }, readDuration(duration));
    const price = asText(data.price?.amount, 20);
    if (price) info.price = price;
    const currency = asText(data.price?.currency, 3).toUpperCase();
    if (currency) info.currency = currency;
    if (["unlimited", "uses", "users"].includes(data.limit?.type)) {
      info.limit = data.limit.type;
      const count = Math.round(data.limit.count);
      if (count > 0) info.limitCount = Math.min(count, 9999);
    }
    const validity = { type: data.validity?.type, text: asText(data.validity?.text, 200) };
    if (validity.text || validity.type === "permanent") Object.assign(info, readValidity(validity));
    const ssid = asText(data.ssid, 64);
    if (ssid) info.ssid = ssid;
    return { codes, info, group: asText(data.group, 60) };
  };

  /** Info that came along but has no place on the open design, so it doesn't get lost quietly. */
  const notShown = (info) => {
    const sent = {
      ssid: info.ssid,
      duration: info.unit,
      price: Number(info.price) > 0,
      limit: info.limit && info.limit !== "unlimited",
      validity: info.validity && info.validity !== "permanent",
    };
    const used = VG.usedInfo(store.design);
    return Object.keys(sent)
      .filter((key) => sent[key] && !used.includes(key))
      .map((key) => TYPE_INFO[key].label);
  };

  /** Checks the address for sent vouchers and puts them on the Print page. */
  const openHandoff = () => {
    if (!location.hash.startsWith(PREFIX)) return;
    const link = location.hash.slice(PREFIX.length);
    // Takes the codes out of the address bar right away.
    history.replaceState(null, "", location.pathname + location.search);
    let sent;
    try {
      if (link.length > MAX_LINK) throw new Error();
      sent = read(decode(link));
    } catch {
      return VG.toast("The vouchers from Omada couldn't be read. Try sending them again.");
    }

    const before = structuredClone(store.job);
    const { codes, info, group } = sent;
    store.setJob({ ...cleanInfo({ ...store.job, ...info }), mode: "bulk", codes: codes.join("\n") });
    store.setView("print");

    const hidden = notShown(info);
    const message =
      `Added ${plural(codes.length, "code")}${group ? ` from "${group}"` : " from Omada"}.` +
      (hidden.length ? ` Not on this design: ${hidden.join(", ")}.` : "");
    const undo = () => {
      store.setJob(before);
      store.setView("print");
    };
    VG.toast(message, before.codes.trim() ? { label: "Undo", run: undo } : undefined);
  };

  Object.assign(VG, { openHandoff });
})();
