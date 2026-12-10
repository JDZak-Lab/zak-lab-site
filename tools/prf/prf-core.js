/* Zak Lab PRF filler: core (no DOM). Fills the P-Card Requisition Form template
   (xlsx) and builds the email that carries it plus the invoice. Works in the
   browser (window.ZLPRF) and in Node for tests (module.exports). */
(function (root) {
  'use strict';

  const ITEM_FIRST_ROW = 26, ITEM_LAST_ROW = 45; // 20 line-item rows on the form
  const MAX_ITEMS = ITEM_LAST_ROW - ITEM_FIRST_ROW + 1;

  const xmlEsc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const colNum = c => [...c].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0);
  const splitRef = ref => { const m = /^([A-Z]+)(\d+)$/.exec(ref); return [m[1], +m[2]]; };

  function cellXml(ref, style, value) {
    const s = style ? ` s="${style}"` : '';
    if (value === null || value === undefined || value === '') return `<c r="${ref}"${s}/>`;
    if (typeof value === 'number' && isFinite(value)) return `<c r="${ref}"${s}><v>${value}</v></c>`;
    return `<c r="${ref}"${s} t="inlineStr"><is><t xml:space="preserve">${xmlEsc(value)}</t></is></c>`;
  }

  // Set one cell in sheet XML, keeping its existing style.
  function setCell(xml, ref, value) {
    const cellRe = new RegExp(`<c r="${ref}"(?=[ />])([^>]*?)(?:/>|>[\\s\\S]*?</c>)`);
    const m = cellRe.exec(xml);
    if (m) {
      const st = / s="(\d+)"/.exec(m[1]);
      return xml.slice(0, m.index) + cellXml(ref, st && st[1], value) + xml.slice(m.index + m[0].length);
    }
    // Cell missing: insert it into its row in column order.
    const [col, row] = splitRef(ref);
    const rowRe = new RegExp(`(<row r="${row}"[^>]*>)([\\s\\S]*?)(</row>)`);
    const r = rowRe.exec(xml);
    if (!r) throw new Error('Row ' + row + ' not in template');
    const cells = r[2];
    let pos = cells.length;
    const each = /<c r="([A-Z]+)\d+"/g; let c;
    while ((c = each.exec(cells))) if (colNum(c[1]) > colNum(col)) { pos = c.index; break; }
    const nc = cells.slice(0, pos) + cellXml(ref, null, value) + cells.slice(pos);
    return xml.slice(0, r.index) + r[1] + nc + r[3] + xml.slice(r.index + r[0].length);
  }

  const num = v => { if (v === '' || v === null || v === undefined) return null; const n = typeof v === 'number' ? v : parseFloat(String(v).replace(/[$,\s]/g, '')); return isFinite(n) ? Math.round(n * 100) / 100 : null; };
  // The PRF workbook uses the 1904 date system (it was made on a Mac); honour whichever one the template declares.
  const excelDate = (iso, d1904) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || ''); if (!m) return null; return (Date.UTC(+m[1], +m[2] - 1, +m[3]) - (d1904 ? Date.UTC(1904, 0, 1) : Date.UTC(1899, 11, 30))) / 864e5; };

  function lineTotal(it) { const e = num(it.ext); if (e !== null) return e; const q = num(it.qty), u = num(it.unit); return q !== null && u !== null ? Math.round(q * u * 100) / 100 : null; }
  function computeTotal(d) { return Math.round(((d.items || []).reduce((a, it) => a + (lineTotal(it) || 0), 0) + (num(d.shipping) || 0) + (num(d.tax) || 0)) * 100) / 100; }

  // data: see FIELDS in prf.js. Returns Uint8Array of the filled .xlsx.
  async function fillPRF(JSZip, templateBytes, d) {
    const zip = await JSZip.loadAsync(templateBytes);
    let s = await zip.file('xl/worksheets/sheet1.xml').async('string');
    const put = (ref, v) => { s = setCell(s, ref, v); };

    const wb = await zip.file('xl/workbook.xml').async('string');
    put('J2', excelDate(d.orderDate, /date1904="(true|1)"/.test(wb)));
    put('L2', d.orderNumber || '');
    put('H6', d.mailCode || '');
    put('D7', d.room || '');
    put('F7', d.bldg || '');
    put('D10', d.attn || '');
    const vend = (d.vendor || '').split(/\r?\n/).map(x => x.trim()).filter(Boolean).slice(0, 6);
    for (let i = 0; i < 6; i++) put('C' + (13 + i), vend[i] || '');
    put('C21', d.contactName || '');
    put('C22', d.contactPhone || '');
    put('G22', d.desiredBy || '');

    let items = (d.items || []).filter(it => (it.desc || it.catalog || it.ext || it.unit));
    if (items.length > MAX_ITEMS) {
      const rest = items.slice(MAX_ITEMS - 1);
      items = items.slice(0, MAX_ITEMS - 1).concat([{ desc: `${rest.length} more items, see attached invoice`, ext: rest.reduce((a, it) => a + (lineTotal(it) || 0), 0) }]);
    }
    for (let r = ITEM_FIRST_ROW, i = 0; r <= ITEM_LAST_ROW; r++, i++) {
      const it = items[i] || {};
      put('A' + r, items[i] ? i + 1 : '');
      put('B' + r, it.catalog || '');
      put('C' + r, it.desc || '');
      put('I' + r, num(it.qty) ?? (it.qty || ''));
      put('J' + r, it.uom || '');
      put('K' + r, num(it.unit));
      put('L' + r, items[i] ? lineTotal(it) : null);
    }
    const tax = num(d.tax);
    put('D48', tax ? `(tax/other charges: $${tax.toFixed(2)})` : '');
    put('L48', (num(d.shipping) || 0) + (tax || 0) || null);
    put('D50', d.notes || '');
    put('E52', d.funding || '');
    put('G52', d.pi || 'Zak');
    put('L53', num(d.total) ?? computeTotal(d));
    put('I69', d.preparer || '');
    zip.file('xl/worksheets/sheet1.xml', s);

    let dr = await zip.file('xl/drawings/drawing1.xml').async('string');
    const cls = d.classification || 'supplies';
    const marks = { invoice: d.invoiceAttached !== false, forward: d.invoiceAttached === false, supplies: cls === 'supplies', services: cls === 'services', equipment: cls === 'equipment', other: cls === 'other' };
    for (const k in marks) dr = dr.replace(`{{CB_${k}}}`, marks[k] ? 'X' : '');
    zip.file('xl/drawings/drawing1.xml', dr);
    return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
  }

  // ---- email (RFC 5322 / MIME) ----
  function b64(bytes) {
    if (typeof Buffer !== 'undefined') return Buffer.from(bytes).toString('base64');
    let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(s);
  }
  const wrap76 = s => s.replace(/.{1,76}/g, '$&\r\n');
  const utf8 = str => new TextEncoder().encode(str);
  const encWord = s => /^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${b64(utf8(s))}?=`;
  const safeName = s => String(s).replace(/[\\/:*?"<>|\r\n]+/g, ' ').trim();

  // opts: {to, cc, subject, text, attachments:[{name, type, bytes}], draft:bool}
  function buildMime(o) {
    const bd = 'zlprf_' + Math.random().toString(36).slice(2);
    const h = [];
    if (o.draft) h.push('X-Unsent: 1');
    h.push('To: ' + o.to);
    if (o.cc) h.push('Cc: ' + o.cc);
    h.push('Subject: ' + encWord(o.subject), 'MIME-Version: 1.0', `Content-Type: multipart/mixed; boundary="${bd}"`, '');
    const parts = [`--${bd}`, 'Content-Type: text/plain; charset=UTF-8', 'Content-Transfer-Encoding: base64', '', wrap76(b64(utf8(o.text)))];
    for (const a of o.attachments) {
      const n = safeName(a.name);
      parts.push(`--${bd}`, `Content-Type: ${a.type || 'application/octet-stream'}; name="${encWord(n)}"`, `Content-Disposition: attachment; filename="${encWord(n)}"`, 'Content-Transfer-Encoding: base64', '', wrap76(b64(a.bytes)));
    }
    parts.push(`--${bd}--`, '');
    return h.join('\r\n') + '\r\n' + parts.join('\r\n');
  }

  // ---- heuristic invoice reading from PDF text (used when no Claude key) ----
  function parseInvoiceText(text) {
    const lines = text.split(/\n/).map(l => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
    const money = s => num((s || '').replace(/[^\d.,-]/g, ''));
    const find = re => { for (const l of lines) { const m = re.exec(l); if (m) return m; } return null; };
    const findLast = re => { let r = null; for (const l of lines) { const m = re.exec(l); if (m) r = m; } return r; };
    const amt = '\\$?\\s*([\\d,]+\\.\\d{2})';
    const out = { items: [] };
    const inv = find(/\b(?:invoice|order|quote|confirmation)\s*(?:no\.?|number|num|#)\s*[:#.]?\s*([A-Z0-9][A-Z0-9\-\/]{2,})/i);
    if (inv) out.orderNumber = inv[1];
    const tot = findLast(new RegExp('\\b(?:grand total|total due|amount due|balance due|invoice total|order total|total)\\b[^\\d$]*' + amt, 'i'));
    if (tot) out.total = money(tot[1]);
    const ship = find(new RegExp('\\b(?:shipping|freight|s&h|delivery)(?: & handling| and handling)?\\b[^\\d$]*' + amt, 'i'));
    if (ship) out.shipping = money(ship[1]);
    const tax = find(new RegExp('\\b(?:sales )?tax\\b[^\\d$]*' + amt, 'i'));
    if (tax) out.tax = money(tax[1]);
    const ph = find(/(\(?\d{3}\)?[\s.-]\d{3}[\s.-]\d{4})/);
    const head = [];
    for (const l of lines.slice(0, 6)) { if (/invoice|order|quote|page \d|date|bill to|ship to|sold to/i.test(l)) break; head.push(l); }
    if (ph && !head.some(l => l.includes(ph[1]))) head.push(ph[1]);
    out.vendor = head.slice(0, 5).join('\n');
    if (out.total !== undefined) out.items = [{ desc: 'See attached invoice', qty: 1, uom: 'EA', unit: out.total - (out.shipping || 0) - (out.tax || 0), ext: out.total - (out.shipping || 0) - (out.tax || 0) }];
    return out;
  }

  const api = { fillPRF, buildMime, parseInvoiceText, computeTotal, lineTotal, num, setCell, MAX_ITEMS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.ZLPRF = api;
})(typeof window !== 'undefined' ? window : globalThis);
