/* What can be printed on a voucher besides its code: Wi-Fi name, duration, price, limit counts and validity.
   In Bulk all vouchers share these, in Custom every voucher has its own. */
window.VG = window.VG || {};

(() => {
  const { storage } = VG;
  const UNITS = ["Minute", "Hour", "Day", "Week", "Month"];
  /* How the units are printed: for one, and for more than one. */
  const SHORT_UNITS = {
    Minute: ["min", "min"],
    Hour: ["hr", "hrs"],
    Day: ["d", "d"],
    Week: ["wk", "wks"],
    Month: ["mo", "mos"],
  };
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

  /** Turns anything into valid info. Whatever is missing or wrong gets the starting value. */
  const cleanInfo = (source = {}) => ({
    ssid: String(source.ssid ?? "").slice(0, 64),
    amount: source.amount > 0 ? Number(source.amount) : 1,
    unit: [...UNITS, "custom"].includes(source.unit) ? source.unit : "Day",
    custom: String(source.custom ?? ""),
    price: isPrice(source.price) ? String(source.price) : "",
    currency: isCurrency(source.currency) ? source.currency : startCurrency(),
    limit: ["unlimited", "uses", "users"].includes(source.limit) ? source.limit : "unlimited",
    limitCount: source.limitCount > 0 ? Number(source.limitCount) : 1,
    validity: source.validity === "until" ? "until" : "permanent",
    validUntil: parseDay(source.validUntil) ? source.validUntil : "",
  });
  const newInfo = () => cleanInfo({ ssid: storage.local.get("ssid") });

  const counted = (count, word) => `${count.toLocaleString("en-US")} ${word}${count === 1 ? "" : "s"}`;
  const writers = {
    ssid: ({ ssid }) => ssid.trim(),
    duration: ({ amount, unit, custom }) => {
      if (unit === "custom") return custom.trim();
      return amount > 0 ? `${amount} ${SHORT_UNITS[unit][amount === 1 ? 0 : 1]}` : "";
    },
    price: ({ price, currency }) => (isPrice(price) ? formatPrice(Number(price), currency) : ""),
    limit: ({ limit, limitCount }) =>
      limit === "unlimited" ? "Unlimited" : counted(limitCount, limit === "uses" ? "Use" : "User"),
    validity: ({ validity, validUntil }) => {
      if (validity === "permanent") return "Permanent";
      const date = parseDay(validUntil);
      return date ? `Until ${date.toLocaleDateString("en-US", { dateStyle: "medium" })}` : "";
    },
  };
  /** The text for each kind of info, as it's printed. Empty when it still has to be filled in. */
  const infoText = (entry) => Object.fromEntries(INFO.map((key) => [key, writers[key](entry)]));

  /** Like infoText, with examples for whatever is still empty. */
  const sampleInfo = (entry) => {
    const currency = entry?.currency || startCurrency();
    const samples = { ssid: "Wi-Fi Name", duration: "1 d", price: formatPrice(10, currency), limit: "Unlimited" };
    const text = entry ? infoText(entry) : {};
    return Object.fromEntries(INFO.map((key) => [key, text[key] || samples[key] || "Permanent"]));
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
