/* Reads voucher codes from pasted text, CSV files and Excel files. */
window.VG = window.VG || {};

(() => {
  const parseCodes = (text) =>
    text
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);

  /** Splits CSV or tab separated text into rows, including quoted cells. */
  const parseDelimited = (text) => {
    const firstLine = text.split(/\r?\n/, 1)[0];
    const delimiter = ["\t", ";", ","].find((char) => firstLine.includes(char)) || ",";
    const rows = [];
    let row = [];
    let cell = "";
    let quoted = false;
    for (let i = 0; i < text.length; i++) {
      const char = text[i];
      if (quoted) {
        if (char === '"' && text[i + 1] === '"') {
          cell += '"';
          i++;
        } else if (char === '"') quoted = false;
        else cell += char;
      } else if (char === '"' && cell === "") quoted = true;
      else if (char === delimiter) {
        row.push(cell);
        cell = "";
      } else if (char === "\n") {
        rows.push([...row, cell]);
        row = [];
        cell = "";
      } else if (char !== "\r") cell += char;
    }
    if (cell || row.length) rows.push([...row, cell]);
    return rows.map((cells) => cells.map((value) => value.trim()));
  };

  const CODE_HEADER = /^(voucher\s*)?codes?$|^voucher$/i;
  const LOOKS_LIKE_CODE = /^(?=.*\d|[A-Za-z]{6,}$)[A-Za-z0-9-]{4,32}$/;

  /** Finds the column that holds the codes: by its header first, then by what the cells look like. */
  const codesFromRows = (rows) => {
    for (let r = 0; r < Math.min(rows.length, 20); r++) {
      const column = rows[r].findIndex((cell) => CODE_HEADER.test((cell || "").trim()));
      if (column >= 0) {
        const codes = rows
          .slice(r + 1)
          .map((row) => (row[column] || "").trim())
          .filter((code) => code && !CODE_HEADER.test(code));
        if (codes.length) return codes;
      }
    }
    const width = rows.reduce((max, row) => Math.max(max, row.length), 0);
    let best = [];
    for (let column = 0; column < width; column++) {
      const codes = rows.map((row) => (row[column] || "").trim()).filter((cell) => LOOKS_LIKE_CODE.test(cell));
      if (new Set(codes).size > new Set(best).size) best = codes;
    }
    return best;
  };

  /* --- Excel (.xlsx) ---
     An .xlsx file is a zip with XML files inside. The browser can unzip and read both by itself. */
  const unzip = async (buffer) => {
    const view = new DataView(buffer);
    let end = buffer.byteLength - 22;
    while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--;
    if (end < 0) throw new Error("This file is damaged or isn't a real Excel file.");
    const files = {};
    let offset = view.getUint32(end + 16, true);
    for (let i = 0; i < view.getUint16(end + 10, true); i++) {
      const nameLength = view.getUint16(offset + 28, true);
      const name = new TextDecoder().decode(new Uint8Array(buffer, offset + 46, nameLength));
      const start = view.getUint32(offset + 42, true);
      files[name] = {
        method: view.getUint16(offset + 10, true),
        size: view.getUint32(offset + 20, true),
        data: start + 30 + view.getUint16(start + 26, true) + view.getUint16(start + 28, true),
      };
      offset += 46 + nameLength + view.getUint16(offset + 30, true) + view.getUint16(offset + 32, true);
    }
    return async (name) => {
      const file = files[name];
      if (!file) return null;
      const blob = new Blob([new Uint8Array(buffer, file.data, file.size)]);
      const text =
        file.method === 0
          ? await blob.text()
          : await new Response(blob.stream().pipeThrough(new DecompressionStream("deflate-raw"))).text();
      return new DOMParser().parseFromString(text, "application/xml");
    };
  };

  const byTag = (node, tag) => [...node.getElementsByTagNameNS("*", tag)];
  const columnIndex = (ref) =>
    [...ref.replace(/[^A-Z]/g, "")].reduce((total, letter) => total * 26 + letter.charCodeAt(0) - 64, 0) - 1;

  const rowsFromXlsx = async (buffer) => {
    const read = await unzip(buffer);
    const strings = await read("xl/sharedStrings.xml");
    const textOf = (node) =>
      byTag(node, "t")
        .map((t) => t.textContent)
        .join("");
    const shared = strings ? byTag(strings, "si").map(textOf) : [];

    // Sheets aren't always called sheet1.xml, so follow the workbook's own list.
    const workbook = await read("xl/workbook.xml");
    const links = await read("xl/_rels/workbook.xml.rels");
    const targets = {};
    if (links)
      byTag(links, "Relationship").forEach((link) => (targets[link.getAttribute("Id")] = link.getAttribute("Target")));
    const paths = workbook
      ? byTag(workbook, "sheet")
          .map((sheet) => targets[[...sheet.attributes].find((attr) => attr.localName === "id")?.value])
          .filter(Boolean)
          .map((target) => (target.startsWith("/") ? target.slice(1) : `xl/${target}`))
      : [];

    const rows = [];
    for (const path of paths.length ? paths : ["xl/worksheets/sheet1.xml"]) {
      const sheet = await read(path);
      if (!sheet) continue;
      for (const row of byTag(sheet, "row")) {
        const cells = [];
        byTag(row, "c").forEach((cell, position) => {
          const type = cell.getAttribute("t");
          const value = byTag(cell, "v")[0]?.textContent ?? "";
          const ref = cell.getAttribute("r");
          cells[ref ? columnIndex(ref) : position] =
            type === "s" ? shared[Number(value)] || "" : type === "inlineStr" ? textOf(cell) : value;
        });
        rows.push(Array.from(cells, (cell) => cell || ""));
      }
    }
    return rows;
  };

  const rowsFromHtml = (text) =>
    [...new DOMParser().parseFromString(text, "text/html").querySelectorAll("tr")].map((row) =>
      [...row.cells].map((cell) => cell.textContent.trim()),
    );

  const codesFromText = (text) => {
    if (/^\s*</.test(text)) return codesFromRows(rowsFromHtml(text));
    const rows = parseDelimited(text);
    const hasColumns = rows.some((row) => row.length > 1);
    if (hasColumns || rows.some((row) => CODE_HEADER.test(row[0] || ""))) return codesFromRows(rows);
    return parseCodes(text);
  };

  const codesFromFile = async (file) => {
    const buffer = await file.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    if (bytes[0] === 0x50 && bytes[1] === 0x4b) return codesFromRows(await rowsFromXlsx(buffer));
    if (bytes[0] === 0xd0 && bytes[1] === 0xcf) {
      throw new Error("That's the old .xls format. Open it, save it as .xlsx or .csv, then import it again.");
    }
    const isUtf16 = bytes[0] === 0xff && bytes[1] === 0xfe;
    return codesFromText(new TextDecoder(isUtf16 ? "utf-16le" : "utf-8").decode(buffer));
  };

  /* Backup for controllers without an export button. The user runs this on the Omada page.
     It looks for the code column by name, because Omada's page layout changes between versions. */
  const grabber = () => {
    const found = [];
    const add = (text) => {
      const code = (text || "").trim();
      if (code && !found.includes(code)) found.push(code);
    };
    const search = (doc) => {
      doc.querySelectorAll("[name='code'] .td-content .content").forEach((cell) => add(cell.innerText));
      if (!found.length) {
        const headers = [...doc.querySelectorAll("th, [role='columnheader']")];
        const header = headers.find((cell) => /^(voucher\s*)?code$/i.test(cell.innerText.trim()));
        if (header) {
          const column = [...header.parentElement.children].indexOf(header);
          doc.querySelectorAll("tbody tr, [role='row']").forEach((row) => {
            const cells = row.querySelectorAll("td, [role='cell'], [role='gridcell']");
            if (cells[column]) add(cells[column].innerText);
          });
        }
      }
      doc.querySelectorAll("iframe").forEach((frame) => {
        try {
          if (frame.contentDocument) search(frame.contentDocument);
        } catch (error) {
          // This frame belongs to another site, so the browser blocks it.
        }
      });
    };
    search(document);
    console.log(
      found.length ? found.join("\n") : "No voucher codes found. Open your voucher list first, then try again.",
    );
  };
  const grabberScript = `(${grabber.toString().replace(/\n {2}/g, "\n")})();`;

  Object.assign(VG, { parseCodes, codesFromText, codesFromFile, grabberScript });
})();
