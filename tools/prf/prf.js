/* Zak Lab PRF tool: page UI. Loaded by index.html after the Lab Resources
   passphrase unlocks the page; needs #prf-app, #prf-cfg (template + recipient,
   both inside the encrypted content), prf-core.js and jszip.min.js. */
(function () {
  'use strict';
  const app = document.getElementById('prf-app');
  if (!app || app.dataset.ready) return;
  app.dataset.ready = '1';
  const P = window.ZLPRF;
  const cfg = JSON.parse(document.getElementById('prf-cfg').textContent);
  const FUNDS = ['Zak NIH', 'Zak Startup', 'Zak BSF', 'Zak UChicago'];
  const PDFJS = new URL('pdfjs/', document.currentScript ? document.currentScript.src : location.href).href; // pdf.js 5.7.284, vendored
  const SDK = new URL('anthropic-sdk.min.mjs', document.currentScript ? document.currentScript.src : location.href).href; // @anthropic-ai/sdk 1.19.0, vendored
  const KEY = 'zlprf.settings';
  // Lab-wide defaults can ride inside the encrypted page (cfg.defaults), so every
  // browser that unlocks it gets them; each browser stores only what it changes.
  const DEF = Object.assign({ preparer: 'Joseph Zak', contactName: 'Joseph Zak', contactPhone: '', room: '4104', bldg: 'SEL', mailCode: '', attn: 'Zak', claudeKey: '', gmailClientId: '', testMode: false, testTo: '' }, cfg.defaults || {});
  let S = Object.assign({}, DEF, JSON.parse(localStorage.getItem(KEY) || '{}'));
  const save = () => { const o = {}; for (const k in S) if (S[k] !== DEF[k]) o[k] = S[k]; localStorage.setItem(KEY, JSON.stringify(o)); };
  let invoice = null; // {name, type, bytes}
  // Shared lab relay (Google Apps Script under the lab Gmail): sends the email and
  // reads invoices with the lab's Claude key, so any browser works without setup.
  const relay = cfg.relay && cfg.relay.url ? cfg.relay : null;
  async function callRelay(payload) {
    const r = await fetch(relay.url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(Object.assign({ token: relay.token }, payload)) });
    const j = await r.json().catch(() => ({ ok: false, error: 'Bad response (' + r.status + ')' }));
    if (!j.ok) throw new Error(j.error || 'Relay error');
    return j;
  }
  let relayStatus = null;
  const relayInfo = () => relayStatus || (relayStatus = callRelay({ action: 'status' }).catch(e => { relayStatus = null; throw e; }));

  const css = `
  #prf-app{--g:12px}
  #prf-app .pf-row{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:var(--g);margin:0 0 var(--g)}
  #prf-app label{display:flex;flex-direction:column;gap:4px;font-size:.82rem;color:var(--mute);font-weight:600}
  #prf-app input,#prf-app select,#prf-app textarea{font:inherit;font-size:.95rem;color:var(--ink);background:var(--bg);border:1px solid var(--line);border-radius:8px;padding:8px 10px;font-weight:400}
  #prf-app textarea{min-height:92px;resize:vertical}
  #prf-app .pf-card{border:1px solid var(--line);border-radius:12px;padding:20px;margin:0 0 18px;background:var(--bg)}
  #prf-app .pf-card h3{margin:0 0 12px;font-size:1.05rem}
  #prf-app .pf-btns{display:flex;flex-wrap:wrap;gap:10px;align-items:center}
  #prf-app button{font:inherit;font-weight:600;font-size:.9rem;border:0;border-radius:999px;padding:10px 18px;background:var(--navy);color:#fff;cursor:pointer}
  #prf-app button:hover{background:var(--red)}
  #prf-app button.sec{background:transparent;color:var(--ink);border:1px solid var(--line)}
  #prf-app button.sec:hover{border-color:var(--red);color:var(--redt)}
  #prf-app button:disabled{opacity:.45;cursor:default;background:var(--navy)}
  #prf-app button.warn{background:var(--red)}
  #prf-app .pf-items{width:100%;border-collapse:collapse;font-size:.9rem}
  #prf-app .pf-items th{text-align:left;font-size:.75rem;color:var(--mute);padding:4px;border-bottom:1px solid var(--line)}
  #prf-app .pf-items td{padding:4px}
  #prf-app .pf-items input{width:100%;box-sizing:border-box;padding:6px 8px}
  #prf-app .pf-items td.x button{padding:4px 10px;background:transparent;color:var(--mute);border:1px solid var(--line)}
  #prf-app .pf-items .amt{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
  #prf-app .pf-msg{font-size:.9rem;margin:10px 0 0;color:var(--mute)}
  #prf-app .pf-msg.err{color:var(--redt)} #prf-app .pf-msg.ok{color:light-dark(#11734b,#5fd39b)}
  #prf-app .pf-tot{display:flex;gap:18px;justify-content:flex-end;flex-wrap:wrap;margin:12px 0 0;font-size:.95rem}
  #prf-app .pf-tot b{font-variant-numeric:tabular-nums}
  #prf-app details summary{cursor:pointer;font-weight:600}
  #prf-app .pf-check{flex-direction:row;align-items:center;gap:8px;color:var(--ink);font-weight:400}
  #prf-app .pf-hide{display:none}
  #prf-app .tscroll{overflow-x:auto}`;
  const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);

  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const today = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };
  const fmt = n => n === null || n === undefined || isNaN(n) ? '' : '$' + Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  app.innerHTML = `
  <div class="pf-card">
    <h3>1. Invoice and funding source</h3>
    <div class="pf-row">
      <label>Funding source<select id="pf-fund"><option value="">Choose…</option>${FUNDS.map(f => `<option>${f}</option>`).join('')}</select></label>
      <label>Invoice or order confirmation (PDF or image)<input id="pf-file" type="file" accept="application/pdf,image/png,image/jpeg,image/webp,image/gif"></label>
    </div>
    <div class="pf-btns"><button id="pf-read" disabled>Read invoice</button><button class="sec" id="pf-manual">Fill in by hand</button></div>
    <p class="pf-msg" id="pf-m1"></p>
  </div>
  <div class="pf-card pf-hide" id="pf-review">
    <h3>2. Check the PRF</h3>
    <div class="pf-row">
      <label>Order date<input id="f-orderDate" type="date"></label>
      <label>Order / invoice number<input id="f-orderNumber"></label>
      <label>Classify order<select id="f-classification"><option value="supplies">Supplies</option><option value="services">Services</option><option value="equipment">Equipment</option><option value="other">Other (explain in notes)</option></select></label>
      <label>Funding source<select id="f-funding">${FUNDS.map(f => `<option>${f}</option>`).join('')}</select></label>
    </div>
    <div class="pf-row">
      <label>Vendor name, address and phone (one per line)<textarea id="f-vendor"></textarea></label>
      <label>Additional notes<textarea id="f-notes"></textarea></label>
    </div>
    <div class="tscroll"><table class="pf-items"><thead><tr><th style="width:15%">Catalog no.</th><th>Description</th><th style="width:8%">Qty</th><th style="width:8%">Units</th><th style="width:12%">Unit price</th><th style="width:12%" class="amt">Amount</th><th></th></tr></thead><tbody id="pf-items"></tbody></table></div>
    <div class="pf-btns" style="margin-top:8px"><button class="sec" id="pf-add">Add line</button></div>
    <div class="pf-row" style="margin-top:12px">
      <label>Shipping<input id="f-shipping" inputmode="decimal"></label>
      <label>Tax / other charges<input id="f-tax" inputmode="decimal"></label>
      <label>Total on PRF<input id="f-total" inputmode="decimal"></label>
    </div>
    <div class="pf-tot"><span>Lines + shipping + tax: <b id="pf-sum"></b></span><span id="pf-invtot"></span></div>
    <p class="pf-msg" id="pf-m2"></p>
  </div>
  <div class="pf-card pf-hide" id="pf-send">
    <h3>3. Send to accounting</h3>
    <div class="pf-row">
      <label>To<input id="pf-to" readonly></label>
      <label>Subject<input id="pf-subj"></label>
    </div>
    <label style="margin-bottom:12px">Message<textarea id="pf-body"></textarea></label>
    <div class="pf-btns">
      <button id="pf-relay" class="pf-hide">Send to accounting</button>
      <button id="pf-eml">Open as email draft (.eml)</button>
      <button id="pf-gmail" class="pf-hide">Send with Gmail</button>
      <button class="sec" id="pf-xlsx">Download PRF only (.xlsx)</button>
    </div>
    <p class="pf-msg" id="pf-m3"></p>
  </div>
  <details class="pf-card" id="pf-set"><summary>Settings (saved in this browser only)</summary>
    <div class="pf-row" style="margin-top:12px">
      <label>Preparer (electronic signature)<input data-s="preparer"></label>
      <label>Lab contact<input data-s="contactName"></label>
      <label>Contact phone<input data-s="contactPhone" placeholder="(312) …"></label>
    </div>
    <div class="pf-row">
      <label>Ship to: Attn Biology Dr.<input data-s="attn"></label>
      <label>Room #<input data-s="room"></label>
      <label>Building<input data-s="bldg"></label>
      <label>Mail code<input data-s="mailCode"></label>
    </div>
    <div class="pf-row">
      <label class="pf-check"><input type="checkbox" data-s="testMode"> Test mode: send to my own address instead of accounting</label>
      <label>My address for test sends<input data-s="testTo" type="email"></label>
    </div>
    <div class="pf-row">
      <label>Claude API key (reads invoices; optional)<input data-s="claudeKey" type="password" autocomplete="off" placeholder="sk-ant-…"></label>
      <label>Google OAuth client ID (Gmail sending; optional)<input data-s="gmailClientId" placeholder="…apps.googleusercontent.com"></label>
    </div>
    <p class="pf-msg">With a Claude key the invoice is read as soon as you pick the fund and the file. Without one, the tool pulls the order number, totals and vendor from PDF text, and you fill in the line items. The key and settings never leave this browser except to call the Claude API.</p>
  </details>`;

  const $ = id => document.getElementById(id);
  const msg = (id, t, cls) => { const e = $(id); e.textContent = t || ''; e.className = 'pf-msg' + (cls ? ' ' + cls : ''); };

  // ---- settings ----
  app.querySelectorAll('[data-s]').forEach(inp => {
    const k = inp.dataset.s;
    if (inp.type === 'checkbox') inp.checked = !!S[k]; else inp.value = S[k] || '';
    inp.addEventListener('input', () => { S[k] = inp.type === 'checkbox' ? inp.checked : inp.value.trim(); save(); refreshSend(); });
    inp.addEventListener('change', () => { S[k] = inp.type === 'checkbox' ? inp.checked : inp.value.trim(); save(); refreshSend(); });
  });

  // ---- step 1 ----
  const canRead = () => { $('pf-read').disabled = !($('pf-fund').value && $('pf-file').files.length); };
  // With a Claude key, reading starts as soon as both the fund and the file are chosen.
  const autoRead = () => { canRead(); if ((S.claudeKey || relay) && !$('pf-read').disabled) $('pf-read').click(); };
  $('pf-fund').addEventListener('change', autoRead);
  async function loadFile() { const f = $('pf-file').files[0]; invoice = f ? { name: f.name, type: f.type || 'application/octet-stream', bytes: new Uint8Array(await f.arrayBuffer()) } : null; }
  $('pf-file').addEventListener('change', () => { loadFile(); autoRead(); });
  $('pf-manual').addEventListener('click', async () => { if (!$('pf-fund').value) return msg('pf-m1', 'Choose a funding source first.', 'err'); await loadFile(); showReview({ items: [{}] }); });
  $('pf-read').addEventListener('click', async () => {
    const b = $('pf-read'); b.disabled = true;
    try {
      await loadFile();
      let data;
      if (S.claudeKey || relay) { msg('pf-m1', 'Reading the invoice with Claude…'); data = await readWithClaude(invoice); }
      else if (invoice.type === 'application/pdf') { msg('pf-m1', 'Reading PDF text…'); data = P.parseInvoiceText(await pdfText(invoice.bytes)); data._basic = true; }
      else { data = { items: [{}] }; data._basic = true; }
      showReview(data);
      msg('pf-m1', data._basic ? 'Filled what could be found in the text. Check every field and add the line items; a Claude key in Settings reads full line items.' : 'Invoice read. Check every field before sending.', 'ok');
    } catch (e) { console.error(e); showReview({ items: [{}] }); msg('pf-m1', 'Could not read the invoice (' + (e.message || e) + '). Fill in the form below by hand.', 'err'); }
    b.disabled = false;
  });

  async function pdfText(bytes) {
    const pdfjs = await import(PDFJS + 'pdf.min.mjs');
    pdfjs.GlobalWorkerOptions.workerSrc = PDFJS + 'pdf.worker.min.mjs';
    const doc = await pdfjs.getDocument({ data: bytes.slice() }).promise;
    let out = '';
    for (let p = 1; p <= Math.min(doc.numPages, 10); p++) {
      const tc = await (await doc.getPage(p)).getTextContent();
      let lastY = null;
      for (const it of tc.items) { const y = Math.round(it.transform[5]); out += (lastY !== null && Math.abs(y - lastY) > 2 ? '\n' : ' ') + it.str; lastY = y; }
      out += '\n';
    }
    return out;
  }

  const SCHEMA = {
    type: 'object', additionalProperties: false,
    required: ['vendor_name', 'vendor_address', 'vendor_phone', 'invoice_or_order_number', 'invoice_date', 'items', 'shipping', 'tax_and_other_charges', 'total', 'category'],
    properties: {
      vendor_name: { type: 'string' },
      vendor_address: { type: 'string', description: 'Vendor remit-to or company address, lines separated by \\n. Empty if absent.' },
      vendor_phone: { type: 'string' },
      invoice_or_order_number: { type: 'string' },
      invoice_date: { type: 'string', description: 'YYYY-MM-DD, or empty' },
      items: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['catalog_number', 'description', 'quantity', 'unit_of_measure', 'unit_price', 'extended_amount'], properties: { catalog_number: { type: 'string' }, description: { type: 'string' }, quantity: { type: 'number' }, unit_of_measure: { type: 'string', description: 'e.g. EA, BX, CS, PK; empty if not shown' }, unit_price: { type: 'number' }, extended_amount: { type: 'number' } } } },
      shipping: { type: 'number', description: 'Shipping/freight/handling; 0 if none' },
      tax_and_other_charges: { type: 'number', description: 'Tax, hazmat, dry ice and other fees not in the line items; 0 if none' },
      total: { type: 'number', description: 'Invoice grand total' },
      category: { type: 'string', enum: ['supplies', 'services', 'equipment', 'other'] }
    }
  };

  async function readWithClaude(inv) {
    const b64 = btoa(Array.from(inv.bytes, c => String.fromCharCode(c)).join(''));
    const isPdf = inv.type === 'application/pdf';
    const src = { type: 'base64', media_type: isPdf ? 'application/pdf' : inv.type, data: b64 };
    const body = {
      model: 'claude-opus-5-5', max_tokens: 16000, fallbacks: 'default',
      output_config: { effort: 'low', format: { type: 'json_schema', schema: SCHEMA } },
      messages: [{ role: 'user', content: [
        isPdf ? { type: 'document', source: src } : { type: 'image', source: src },
        { type: 'text', text: 'This is a vendor invoice, quote or order confirmation for a university research lab. Extract the fields for a purchase requisition form. Copy numbers exactly as printed; do not invent values. category: supplies for consumables and reagents, equipment for durable instruments, services for service/software/subscriptions, other otherwise.' }
      ] }]
    };
    let res;
    if (S.claudeKey) {
      const { default: Anthropic } = await import(SDK);
      const client = new Anthropic({ apiKey: S.claudeKey, dangerouslyAllowBrowser: true });
      res = await client.beta.messages.create(Object.assign({ betas: ['server-side-fallback-2026-07-01'] }, body));
    } else {
      res = (await callRelay({ action: 'extract', request: body })).message;
    }
    if (res.stop_reason === 'refusal') throw new Error('Claude declined to read this file');
    const txt = res.content.filter(c => c.type === 'text').map(c => c.text).join('');
    const j = JSON.parse(txt);
    return {
      orderNumber: j.invoice_or_order_number,
      vendor: [j.vendor_name, j.vendor_address, j.vendor_phone].filter(Boolean).join('\n'),
      items: j.items.map(i => ({ catalog: i.catalog_number, desc: i.description, qty: i.quantity, uom: i.unit_of_measure, unit: i.unit_price, ext: i.extended_amount })),
      shipping: j.shipping || '', tax: j.tax_and_other_charges || '', total: j.total, invoiceTotal: j.total, classification: j.category
    };
  }

  // ---- step 2 ----
  let invoiceTotal = null;
  function showReview(d) {
    $('f-orderDate').value = today();
    $('f-orderNumber').value = d.orderNumber || '';
    $('f-classification').value = d.classification || 'supplies';
    $('f-funding').value = $('pf-fund').value;
    $('f-vendor').value = d.vendor || '';
    $('f-notes').value = d.notes || '';
    $('f-shipping').value = d.shipping ?? '';
    $('f-tax').value = d.tax ?? '';
    invoiceTotal = d.total ?? null;
    $('pf-items').innerHTML = '';
    (d.items && d.items.length ? d.items : [{}]).forEach(addItem);
    $('f-total').value = invoiceTotal ?? '';
    $('f-total').dataset.touched = invoiceTotal != null ? '1' : '';
    $('pf-review').classList.remove('pf-hide'); $('pf-send').classList.remove('pf-hide');
    recalc(); refreshSend();
    $('pf-review').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  function addItem(it) {
    it = it || {};
    const tr = document.createElement('tr');
    tr.innerHTML = `<td><input data-k="catalog" value="${esc(it.catalog)}"></td><td><input data-k="desc" value="${esc(it.desc)}"></td><td><input data-k="qty" inputmode="decimal" value="${esc(it.qty)}"></td><td><input data-k="uom" value="${esc(it.uom)}"></td><td><input data-k="unit" inputmode="decimal" value="${esc(it.unit)}"></td><td class="amt" data-ext="${esc(it.ext)}"></td><td class="x"><button title="Remove line">✕</button></td>`;
    tr.querySelector('button').addEventListener('click', () => { tr.remove(); recalc(); });
    tr.querySelectorAll('input').forEach(i => i.addEventListener('input', () => { if (i.dataset.k === 'qty' || i.dataset.k === 'unit') tr.querySelector('.amt').dataset.ext = ''; recalc(); }));
    $('pf-items').appendChild(tr);
  }
  $('pf-add').addEventListener('click', () => { addItem({}); recalc(); });
  const items = () => [...$('pf-items').rows].map(tr => { const o = {}; tr.querySelectorAll('input').forEach(i => o[i.dataset.k] = i.value.trim()); o.ext = tr.querySelector('.amt').dataset.ext; return o; });
  function recalc() {
    [...$('pf-items').rows].forEach((tr, i) => { tr.querySelector('.amt').textContent = fmt(P.lineTotal(items()[i])); });
    const sum = P.computeTotal({ items: items(), shipping: $('f-shipping').value, tax: $('f-tax').value });
    $('pf-sum').textContent = fmt(sum);
    if (!$('f-total').dataset.touched) $('f-total').value = sum.toFixed(2);
    const tot = P.num($('f-total').value);
    $('pf-invtot').innerHTML = invoiceTotal != null ? `Invoice total: <b>${fmt(invoiceTotal)}</b>` : '';
    const warn = [];
    if (tot !== null && Math.abs(tot - sum) > 0.009) warn.push(`The PRF total (${fmt(tot)}) doesn't match the lines plus shipping and tax (${fmt(sum)}).`);
    if (tot !== null && tot > 4999) warn.push('Over the $4,999 P-card limit.');
    if (items().length > P.MAX_ITEMS) warn.push(`The form has ${P.MAX_ITEMS} lines; extra lines are combined into the last one.`);
    msg('pf-m2', warn.join(' '), warn.length ? 'err' : '');
    refreshSend();
  }
  ['f-shipping', 'f-tax'].forEach(id => $(id).addEventListener('input', recalc));
  $('f-total').addEventListener('input', () => { $('f-total').dataset.touched = '1'; recalc(); });
  ['f-orderNumber', 'f-funding', 'f-vendor'].forEach(id => $(id).addEventListener('input', refreshSend));
  $('f-funding').addEventListener('change', refreshSend);

  function formData() {
    return {
      orderDate: $('f-orderDate').value, orderNumber: $('f-orderNumber').value.trim(), classification: $('f-classification').value,
      funding: $('f-funding').value, vendor: $('f-vendor').value, notes: $('f-notes').value.trim(), items: items(),
      shipping: $('f-shipping').value, tax: $('f-tax').value, total: $('f-total').value,
      room: S.room, bldg: S.bldg, mailCode: S.mailCode, attn: S.attn, contactName: S.contactName, contactPhone: S.contactPhone, preparer: S.preparer, pi: 'Zak', invoiceAttached: true
    };
  }
  const vendorName = () => ($('f-vendor').value.split('\n')[0] || 'Vendor').trim();
  const recipient = () => S.testMode ? S.testTo : cfg.to;

  // ---- step 3 ----
  let lastAuto = {};
  function refreshSend() {
    if ($('pf-send').classList.contains('pf-hide')) return;
    if (relay) {
      $('pf-relay').classList.remove('pf-hide'); $('pf-eml').classList.add('sec');
      relayInfo().then(st => { $('pf-to').value = st.live ? st.to : st.to + '  (test mode: set LIVE to yes in the lab script to send to accounting)'; }).catch(e => { $('pf-to').value = 'Lab mail relay unreachable: ' + e.message; });
    } else $('pf-to').value = S.testMode ? (S.testTo ? S.testTo + '  (test mode)' : 'Test mode is on: add your address in Settings') : cfg.to;
    const d = formData(), tot = P.num(d.total);
    const subj = `PRF: ${vendorName()}${d.orderNumber ? ' #' + d.orderNumber : ''} (${d.funding})`;
    const body = `Hello,\n\nAttached are the PRF and the ${invoice ? 'invoice' : 'order details'} for ${vendorName()}${d.orderNumber ? ' order ' + d.orderNumber : ''}${tot !== null ? ', total ' + fmt(tot) : ''}.\nFunding source: ${d.funding}\n\nThank you,\n${S.preparer}`;
    if ($('pf-subj').value === '' || $('pf-subj').value === lastAuto.subj) $('pf-subj').value = subj;
    if ($('pf-body').value === '' || $('pf-body').value === lastAuto.body) $('pf-body').value = body;
    lastAuto = { subj, body };
    $('pf-gmail').classList.toggle('pf-hide', !S.gmailClientId);
    resetGmailBtn();
  }

  const base = () => { const d = formData(); return `PRF_${d.orderDate}_${vendorName().replace(/[^A-Za-z0-9]+/g, '-').slice(0, 30).replace(/^-+|-+$/g, '')}${d.orderNumber ? '_' + d.orderNumber.replace(/[^A-Za-z0-9-]+/g, '') : ''}`; };
  async function makePRF() { return P.fillPRF(window.JSZip, Uint8Array.from(atob(cfg.template), c => c.charCodeAt(0)), formData()); }
  function check() {
    const d = formData();
    if (!d.funding) return 'Choose a funding source.';
    if (!d.vendor.trim()) return 'Add the vendor.';
    if (!d.items.some(i => i.desc)) return 'Add at least one line item.';
    if (P.num(d.total) === null) return 'Add the total.';
    return '';
  }
  function download(bytes, name, type) {
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([bytes], { type })); a.download = name;
    document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }
  const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  async function mime(draft) {
    const prf = await makePRF();
    const att = [{ name: base() + '.xlsx', type: XLSX, bytes: prf }];
    if (invoice) att.push(invoice);
    return P.buildMime({ to: recipient(), subject: $('pf-subj').value, text: $('pf-body').value, attachments: att, draft });
  }
  $('pf-xlsx').addEventListener('click', async () => {
    const e = check(); if (e) return msg('pf-m3', e, 'err');
    download(await makePRF(), base() + '.xlsx', XLSX); msg('pf-m3', 'PRF downloaded.', 'ok');
  });
  $('pf-eml').addEventListener('click', async () => {
    const e = check() || (!recipient() ? 'Test mode is on: add your address in Settings, or turn test mode off.' : ''); if (e) return msg('pf-m3', e, 'err');
    download(await mime(true), base() + '.eml', 'message/rfc822');
    msg('pf-m3', `Draft downloaded. Open it to get a new Outlook message to ${recipient()} with the PRF and invoice attached, then click Send.`, 'ok');
  });

  let rArmed = false;
  $('pf-relay').addEventListener('click', async () => {
    const e = check(); if (e) return msg('pf-m3', e, 'err');
    const b = $('pf-relay');
    let st; try { st = await relayInfo(); } catch (err) { return msg('pf-m3', 'Lab mail relay unreachable: ' + err.message + '. Use the email draft instead.', 'err'); }
    if (!rArmed) { rArmed = true; b.textContent = `Confirm: send to ${st.to}`; b.classList.add('warn'); msg('pf-m3', 'Click again to send now.'); return; }
    b.disabled = true; msg('pf-m3', 'Sending…');
    try {
      const prf = await makePRF();
      const toB64 = u => { let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); };
      const atts = [{ name: base() + '.xlsx', type: XLSX, data: toB64(prf) }];
      if (invoice) atts.push({ name: invoice.name, type: invoice.type, data: toB64(invoice.bytes) });
      const r = await callRelay({ action: 'send', subject: $('pf-subj').value, body: $('pf-body').value, attachments: atts });
      msg('pf-m3', r.live ? `Sent to ${r.to} from the lab Gmail.` : `Test email sent to ${r.to} (marked [TEST]). Nothing went to accounting.`, 'ok');
    } catch (err) { msg('pf-m3', 'Not sent: ' + (err.message || err), 'err'); }
    b.disabled = false; rArmed = false; b.textContent = 'Send to accounting'; b.classList.remove('warn');
  });

  // Gmail: Google Identity Services token in the browser, then the Gmail send API.
  let armed = false;
  function resetGmailBtn() { armed = false; const b = $('pf-gmail'); b.textContent = 'Send with Gmail'; b.classList.remove('warn'); }
  $('pf-gmail').addEventListener('click', async () => {
    const e = check() || (!recipient() ? 'Test mode is on: add your address in Settings, or turn test mode off.' : ''); if (e) return msg('pf-m3', e, 'err');
    const b = $('pf-gmail');
    if (!armed) { armed = true; b.textContent = `Confirm: send to ${recipient()}`; b.classList.add('warn'); msg('pf-m3', 'Click again to send now.'); return; }
    b.disabled = true;
    try {
      const token = await gmailToken();
      const raw = await mime(false);
      const bytes = new TextEncoder().encode(raw);
      let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
      const r = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', { method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: JSON.stringify({ raw: btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') }) });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error?.message || r.status);
      msg('pf-m3', `Sent to ${recipient()} from your Gmail. It's in your Sent folder.`, 'ok');
    } catch (err) { msg('pf-m3', 'Not sent: ' + (err.message || err), 'err'); }
    b.disabled = false; resetGmailBtn();
  });
  let tok = null;
  function gmailToken() {
    if (tok && tok.exp > Date.now()) return Promise.resolve(tok.v);
    return new Promise((res, rej) => {
      const go = () => {
        const c = google.accounts.oauth2.initTokenClient({ client_id: S.gmailClientId, scope: 'https://www.googleapis.com/auth/gmail.send', callback: t => t.error ? rej(new Error(t.error)) : (tok = { v: t.access_token, exp: Date.now() + (t.expires_in - 60) * 1000 }, res(t.access_token)), error_callback: e => rej(new Error(e.message || e.type)) });
        c.requestAccessToken();
      };
      if (window.google?.accounts?.oauth2) return go();
      const sc = document.createElement('script'); sc.src = 'https://accounts.google.com/gsi/client'; sc.onload = go; sc.onerror = () => rej(new Error('Could not load Google sign-in')); document.head.appendChild(sc);
    });
  }
})();
