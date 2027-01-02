/* What can be printed on a voucher besides its code: Wi-Fi name, duration, price, limit counts and validity.
   In Bulk all vouchers share these, in Custom every voucher has its own. */
window.VG = window.VG || {};

(() => {
  const { storage } = VG;
  const UNITS = ["Minute", "Hour", "Day", "Week", "Month"];
  /* How a duration is printed. The Duration layer has a setting for this. */
  const DURATION_STYLES = {
    full: {
      label: "Full",
      example: "1 hour 30 minutes",
      write: (amount, unit) => `${amount} ${unit.toLowerCase()}${amount === 1 ? "" : "s"}`,
    },
    short: {
      label: "Short",
      example: "1 hr 30 min",
      write: (amount, unit) => `${amount} ${SHORT_UNITS[unit][amount === 1 ? 0 : 1]}`,
    },
    letter: {
      label: "Letter",
      example: "1h 30m",
      // Months keep two letters, because "m" is for minutes.
      write: (amount, unit) => `${amount}${unit === "Month" ? "mo" : unit[0].toLowerCase()}`,
    },
  };
  /* For one, and for more than one. */
  const SHORT_UNITS = {
    Minute: ["min", "min"],
    Hour: ["hr", "hrs"],
    Day: ["d", "d"],
    Week: ["wk", "wks"],
    Month: ["mo", "mos"],
  };
  const WEEK = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  const INFO = ["ssid", "duration", "price", "limit", "validity"];
  const LOCALE = navigator.language || "en-US";

  /* ---------- Currency ---------- */

  /** The time zone tells where someone is. The language often doesn't, because many people keep US English. */
  const guessCurrency = () => {
    const { timeZone } = Intl.DateTimeFormat().resolvedOptions();
    return Object.keys(VG.currencies).find((code) => VG.currencies[code].split(" ").includes(timeZone)) || "USD";
  };
  const isCurrency = (code) => Object.hasOwn(VG.currencies, String(code));
  const startCurrency = () => {
    const last = storage.local.get("currency");
    return isCurrency(last) ? last : guessCurrency();
  };

  const currencyNames = new Intl.DisplayNames("en", { type: "currency" });
  const currencyOptions = () =>
    Object.keys(VG.currencies).map((code) => ({ value: code, label: `${code} (${currencyNames.of(code)})` }));

  const formatters = new Map();
  /** Writes a price the way people do with that currency: ₱10, $2.50, ¥500. */
  const formatPrice = (price, currency) => {
    if (!formatters.has(currency)) {
      const options = { style: "currency", currency, currencyDisplay: "narrowSymbol", numberingSystem: "latn" };
      formatters.set(currency, new Intl.NumberFormat(LOCALE, { ...options, trailingZeroDisplay: "stripIfInteger" }));
    }
    return formatters.get(currency).format(price);
  };

  /* ---------- Checking and writing ---------- */

  const isPrice = (value) => /^\d{1,12}(\.\d{1,6})?$/.test(value);
  /** Reads a day like 2027-09-24, or returns null when it isn't a real one. */
  const parseDay = (value) => {
    const [year, month, day] = String(value).split("-").map(Number);
    const date = new Date(year, month - 1, day);
    return year >= 1000 && date.getMonth() === month - 1 && date.getDate() === day ? date : null;
  };

  const isTime = (value) => /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
  const text = (value, length) => String(value ?? "").slice(0, length);
  /** The extra parts of a mixed duration, like the 30 minutes in "1 hour 30 minutes". Every unit is used once. */
  const cleanMore = (more, unit) => {
    if (!Array.isArray(more) || unit === "custom") return [];
    const used = new Set([unit]);
    const isNew = (part) =>
      part?.amount > 0 && UNITS.includes(part.unit) && !used.has(part.unit) && used.add(part.unit);
    return more.filter(isNew).map((part) => ({ amount: Number(part.amount), unit: part.unit }));
  };

  /** Turns anything into valid info. Whatever is missing or wrong gets the starting value. */
  const cleanInfo = (source = {}) => ({
    ssid: text(source.ssid, 64),
    amount: source.amount > 0 ? Number(source.amount) : 1,
    unit: [...UNITS, "custom"].includes(source.unit) ? source.unit : "Day",
    custom: text(source.custom, 200),
    more: cleanMore(source.more, [...UNITS, "custom"].includes(source.unit) ? source.unit : "Day"),
    price: isPrice(source.price) ? String(source.price) : "",
    currency: isCurrency(source.currency) ? source.currency : startCurrency(),
    limit: ["unlimited", "uses", "users"].includes(source.limit) ? source.limit : "unlimited",
    limitCount: source.limitCount > 0 ? Number(source.limitCount) : 1,
    validity: ["until", "scheduled", "custom"].includes(source.validity) ? source.validity : "permanent",
    validUntil: parseDay(source.validUntil) ? source.validUntil : "",
    validDays: Array.isArray(source.validDays) ? WEEK.filter((day) => source.validDays.includes(day)) : WEEK,
    validFrom: isTime(source.validFrom) ? source.validFrom : "00:00",
    validTo: isTime(source.validTo) ? source.validTo : "23:59",
    validText: text(source.validText, 200),
  });
  const newInfo = () => cleanInfo({ ssid: storage.local.get("ssid") });

  const counted = (count, word) => `${count.toLocaleString("en-US")} ${word}${count === 1 ? "" : "s"}`;
  /** Writes a duration in one of the styles, with the biggest unit first. Custom text stays as it was typed. */
  const writeDuration = ({ amount, unit, custom, more }, style) => {
    if (unit === "custom") return custom.trim();
    return [{ amount, unit }, ...more]
      .filter((part) => part.amount > 0)
      .sort((a, b) => UNITS.indexOf(b.unit) - UNITS.indexOf(a.unit))
      .map((part) => DURATION_STYLES[style].write(part.amount, part.unit))
      .join(" ");
  };
  /** Writes days of the week: "Every day", "Mon to Fri" or "Mon, Wed, Sun". */
  const writeDays = (days) => {
    if (days.length === 7) return "Every day";
    const first = WEEK.indexOf(days[0]);
    const inARow = days.length > 2 && days.every((day, i) => day === WEEK[first + i]);
    return inARow ? `${days[0]} to ${days.at(-1)}` : days.join(", ");
  };
  const writers = {
    ssid: ({ ssid }) => ssid.trim(),
    duration: (entry) => writeDuration(entry, "letter"),
    price: ({ price, currency }) => (isPrice(price) ? formatPrice(Number(price), currency) : ""),
    limit: ({ limit, limitCount }) =>
      limit === "unlimited" ? "Unlimited" : counted(limitCount, limit === "uses" ? "Use" : "User"),
    validity: ({ validity, validUntil, validDays, validFrom, validTo, validText }) => {
      if (validity === "permanent") return "Permanent";
      if (validity === "custom") return validText.trim();
      if (validity === "scheduled")
        return validDays.length && validFrom && validTo ? `${writeDays(validDays)}, ${validFrom} to ${validTo}` : "";
      const date = parseDay(validUntil);
      return date ? `Until ${date.toLocaleDateString("en-US", { dateStyle: "medium" })}` : "";
    },
  };
  /** The text for each kind of info, as it's printed. Empty when it still has to be filled in. */
  const infoText = (entry) => ({
    ...Object.fromEntries(INFO.map((key) => [key, writers[key](entry)])),
    durations: Object.fromEntries(Object.keys(DURATION_STYLES).map((style) => [style, writeDuration(entry, style)])),
  });

  /** Like infoText, with examples for whatever is still empty. */
  const sampleInfo = (entry) => {
    const currency = entry?.currency || startCurrency();
    const filled = entry && infoText(entry);
    const day = infoText(cleanInfo());
    const samples = {
      ssid: "Wi-Fi Name",
      duration: day.duration,
      price: formatPrice(10, currency),
      limit: "Unlimited",
    };
    return {
      ...Object.fromEntries(INFO.map((key) => [key, filled?.[key] || samples[key] || "Permanent"])),
      durations: filled?.duration ? filled.durations : day.durations,
    };
  };

  /* ---------- Where it's used ---------- */

  /* Text and QR codes can have these too, like "Price: {price}". */
  const TOKENS = { code: "code", number: "number", wifi: "ssid", ...Object.fromEntries(INFO.map((k) => [k, k])) };
  const TOKEN = new RegExp(`\\{(${Object.keys(TOKENS).join("|")})\\}`, "gi");
  const fillTokens = (text, data) => text.replace(TOKEN, (_, name) => data[TOKENS[name.toLowerCase()]] ?? "");

  /** The kinds of info that are on a design, in the order the Print page asks for them. */
  const usedInfo = ({ elements }) => {
    const used = new Set(elements.map((el) => el.type));
    for (const el of elements) {
      const text = el.type === "text" ? el.text : el.type === "qr" && el.mode === "text" ? el.content : "";
      for (const [, name] of text.matchAll(TOKEN)) used.add(TOKENS[name.toLowerCase()]);
    }
    return INFO.filter((key) => used.has(key));
  };

  /** True when the vouchers are only valid until a day that's already over. */
  const isExpired = ({ validity, validUntil }) => {
    const date = validity === "until" && parseDay(validUntil);
    return Boolean(date) && date < new Date().setHours(0, 0, 0, 0);
  };

  Object.assign(VG, {
    UNITS,
    WEEK,
    DURATION_STYLES,
    cleanInfo,
    newInfo,
    infoText,
    sampleInfo,
    usedInfo,
    isExpired,
    fillTokens,
    currencyOptions,
  });
})();
