const STORAGE_KEY = 'traytag_v5';
let state = { trays: [], current: null };
let pendingImport = null;
let saveTimer = null;

// Load from server (file on disk) — falls back to localStorage
async function loadState() {
  try {
    const resp = await fetch('/api/trays');
    const trays = await resp.json();
    if (Array.isArray(trays) && trays.length) {
      state.trays = trays;
      state.current = trays[0].id;
      render();
      return;
    }
  } catch(e) {}

  // Fallback: localStorage
  try {
    const s = localStorage.getItem(STORAGE_KEY);
    if (s) { const d = JSON.parse(s); state.trays = d.trays || []; }
  } catch(e) {}

  if (!state.trays.length) {
    addTray('Airway Bag', [
      { item: 'Laryngoscope handle', qty: '1', exp: '' },
      { item: 'Size 3 blade', qty: '2', exp: '' },
      { item: 'ET tube 7.5mm', qty: '2', exp: '' },
      { item: '10ml syringe', qty: '1', exp: '' }
    ]);
    addTray('IV Access Tray', [
      { item: '18G cannula', qty: '4', exp: '' },
      { item: '20G cannula', qty: '4', exp: '' },
      { item: 'IV giving set', qty: '2', exp: '' },
      { item: 'Tegaderm dressing', qty: '4', exp: '' }
    ]);
  }
  if (!state.current && state.trays.length) state.current = state.trays[0].id;
  render();
}

// Debounced save — writes to disk via server
function saveState() {
  // Immediate localStorage backup
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch(e) {}
  // Debounced server save
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    fetch('/api/trays', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(state.trays)
    }).catch(e => console.warn('Save failed:', e));
  }, 500);
}

function uid() { return Math.random().toString(36).slice(2, 9); }

function addTray(name, items) {
  const tray = { id: uid(), name: name || 'New Tray', items: (items||[]).map(i => ({ id: uid(), ...i })) };
  state.trays.push(tray);
  state.current = tray.id;
  saveState();
  return tray;
}

function currentTray() { return state.trays.find(t => t.id === state.current) || null; }
function esc(s) { return String(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }

// ── Compact QR text ──────────────────────────────────────────────────
// Format: first line = tray name, then one line per item: qty x item (exp)
// Keep each item to max 25 chars to stay within QR capacity
function buildQRText(tray) {
  const lines = [tray.name.substring(0, 40)];
  tray.items.forEach(i => {
    const qty = (i.qty || '1').trim();
    const item = (i.item || '').trim().substring(0, 25);
    const exp = (i.exp || '').trim();
    lines.push(qty + 'x ' + item + (exp ? ' ' + exp : ''));
  });
  return lines.join('\n');
}

// ── QR render ────────────────────────────────────────────────────────
function renderQR(tray) {
  const qrDiv = document.getElementById('qrcode');
  const qrMsg = document.getElementById('qr-msg');
  qrDiv.innerHTML = '';

  const text = buildQRText(tray);

  try {
    new QRCode(qrDiv, {
      text: text,
      width: 180,
      height: 180,
      colorDark: '#000000',
      colorLight: '#ffffff',
      correctLevel: QRCode.CorrectLevel.L
    });
    qrMsg.innerHTML = text.length > 250
      ? '<span style="color:#e67e22">⚠ Dense QR — scan in good light. Consider splitting long lists.</span>'
      : '<span style="color:#1e7e34">✓ Offline — works without internet or app</span>';
  } catch(e) {
    qrMsg.innerHTML = '<span style="color:#c0392b">⚠ Too many items. Split this tray into two.</span>';
  }

  document.getElementById('qr-tray-name').textContent = tray.name;
}

// ── Render ───────────────────────────────────────────────────────────
function render() { renderSidebar(); renderEditor(); }

function renderSidebar() {
  const trayList = document.getElementById('tray-list');
  trayList.innerHTML = state.trays.map(t =>
    '<li class="' + (t.id === state.current ? 'active' : '') + '" data-id="' + t.id + '">' + esc(t.name) + '</li>'
  ).join('');
  trayList.querySelectorAll('li').forEach(li =>
    li.addEventListener('click', () => { state.current = li.dataset.id; render(); })
  );
}

function renderEditor() {
  const tray = currentTray();
  if (!tray) {
    document.getElementById('empty-state').style.display = 'flex';
    document.getElementById('editor').style.display = 'none';
    return;
  }
  document.getElementById('empty-state').style.display = 'none';
  document.getElementById('editor').style.display = 'flex';
  document.getElementById('tray-name-input').value = tray.name;
  renderItems(tray);
  renderQR(tray);
}

function renderItems(tray) {
  const itemsList = document.getElementById('items-list');
  itemsList.innerHTML = tray.items.map(it =>
    '<div class="item-row" data-id="' + it.id + '">' +
    '<input class="f-item" type="text" placeholder="Item description…" value="' + esc(it.item) + '" data-field="item" />' +
    '<input class="f-qty" type="text" placeholder="1" value="' + esc(it.qty) + '" data-field="qty" />' +
    '<input class="f-exp" type="text" placeholder="MM/YY" value="' + esc(it.exp) + '" data-field="exp" />' +
    '<button class="row-del" title="Remove">&#10005;</button>' +
    '</div>'
  ).join('');

  itemsList.querySelectorAll('.item-row').forEach(row => {
    const id = row.dataset.id;
    row.querySelectorAll('input').forEach(inp => {
      inp.addEventListener('input', () => {
        const it = currentTray().items.find(i => i.id === id);
        if (it) { it[inp.dataset.field] = inp.value; saveState(); renderSidebar(); renderQR(currentTray()); }
      });
    });
    row.querySelector('.row-del').addEventListener('click', () => {
      const t = currentTray();
      t.items = t.items.filter(i => i.id !== id);
      saveState(); renderItems(t); renderQR(t);
    });
  });
}

// ── Events ───────────────────────────────────────────────────────────
document.getElementById('add-tray-btn').addEventListener('click', () => { addTray(); saveState(); render(); });

document.getElementById('tray-name-input').addEventListener('input', () => {
  const t = currentTray(); if (!t) return;
  t.name = document.getElementById('tray-name-input').value;
  saveState(); renderSidebar(); renderQR(t);
});

document.getElementById('delete-btn').addEventListener('click', () => {
  const t = currentTray(); if (!t) return;
  if (!confirm('Delete "' + t.name + '"?')) return;
  state.trays = state.trays.filter(x => x.id !== t.id);
  state.current = state.trays.length ? state.trays[0].id : null;
  saveState(); render();
});

document.getElementById('add-item-btn').addEventListener('click', () => {
  const t = currentTray(); if (!t) return;
  t.items.push({ id: uid(), item: '', qty: '1', exp: '' });
  saveState(); renderItems(t); renderQR(t);
  const rows = document.getElementById('items-list').querySelectorAll('.item-row');
  if (rows.length) rows[rows.length-1].querySelector('input').focus();
});

document.getElementById('download-html-btn').addEventListener('click', () => {
  const t = currentTray(); if (!t) return;
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([buildContentsPage(t)], {type:'text/html'}));
  a.download = t.name.replace(/\s+/g,'_').replace(/[^a-zA-Z0-9_-]/g,'') + '_contents.html';
  a.click();
});

document.getElementById('download-qr-btn').addEventListener('click', () => {
  const canvas = document.getElementById('qrcode').querySelector('canvas');
  if (!canvas) { alert('QR code not yet generated'); return; }
  const t = currentTray();
  const a = document.createElement('a');
  a.href = canvas.toDataURL('image/png');
  a.download = (t ? t.name.replace(/\s+/g,'_') : 'tray') + '_QR.png';
  a.click();
});

document.getElementById('print-btn').addEventListener('click', () => window.print());

// ── HTML contents page ───────────────────────────────────────────────
function buildContentsPage(tray) {
  const rows = tray.items.map(i =>
    '<tr><td>' + esc(i.item||'—') + '</td><td class="c">' + esc(i.qty||'—') + '</td><td class="c g">' + esc(i.exp||'') + '</td></tr>'
  ).join('');
  return '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/><title>' + esc(tray.name) + '</title><style>*{box-sizing:border-box;margin:0;padding:0}body{font-family:system-ui,sans-serif;max-width:600px;margin:2rem auto;padding:1rem;color:#111}h1{font-size:1.4rem;font-weight:700;margin-bottom:4px}p.sub{color:#555;font-size:.85rem;margin-bottom:1.5rem}table{width:100%;border-collapse:collapse;font-size:.9rem}th{text-align:left;padding:8px 6px;border-bottom:2px solid #111;font-size:.75rem;text-transform:uppercase;letter-spacing:.06em;color:#333}td{padding:9px 6px;border-bottom:1px solid #ddd}.c{text-align:center;width:70px}.g{color:#666}footer{margin-top:2rem;font-size:.72rem;color:#aaa;border-top:1px solid #ddd;padding-top:10px}</style></head><body><h1>' + esc(tray.name) + '</h1><p class="sub">Contents checklist — verify all items before use</p><table><thead><tr><th>Item</th><th class="c">Qty</th><th class="c">Expiry</th></tr></thead><tbody>' + rows + '</tbody></table><footer>TrayTag · ' + new Date().toLocaleDateString('en-GB',{day:'numeric',month:'long',year:'numeric'}) + '</footer></body></html>';
}

// ── PDF import ───────────────────────────────────────────────────────
function parsePdfText(text, filename) {
  const lines = text.split('\n').map(l => l.trim()).filter(l => l.length > 1);
  const name = filename.replace(/\.pdf$/i, '').replace(/[_-]/g, ' ').trim();
  const skip = /^(page|date|ref|batch|checked|signed|approved|total|contents|item|qty|quantity|description|expiry|expires|stock|list|equipment|checklist)/i;
  const expPat = /\b(\d{2}[\/\-]\d{2,4}|\d{4}[\/\-]\d{2}|[A-Z][a-z]{2,8}\s*\d{4})\b/;
  const items = [];
  for (const line of lines) {
    if (skip.test(line) || line.length < 3 || line.length > 120 || /^\d+$/.test(line)) continue;
    let item = line, qty = '1', exp = '';
    const expM = item.match(expPat);
    if (expM) { exp = expM[1]; item = item.replace(expM[0], '').trim(); }
    const m1 = item.match(/^(\d+)\s+x?\s+(.+)/i);
    const m2 = item.match(/^(.+?)\s+[x×]\s*(\d+)$/i);
    const m3 = item.match(/^(.+?)\s{2,}(\d+)\s*$/);
    if (m1) { qty = m1[1]; item = m1[2]; }
    else if (m2) { qty = m2[2]; item = m2[1]; }
    else if (m3) { qty = m3[2]; item = m3[1]; }
    item = item.replace(/^[*\-–—]\s*/, '').trim();
    if (item.length < 2) continue;
    items.push({ item, qty, exp });
  }
  return { name, items: items.length ? items : [{ item: 'Add items manually', qty: '1', exp: '' }] };
}

const dropZone = document.getElementById('drop-zone');
const pdfInput = document.getElementById('pdf-input');
const pdfStatus = document.getElementById('pdf-status');

dropZone.addEventListener('dragover', e => { e.preventDefault(); dropZone.classList.add('over'); });
dropZone.addEventListener('dragleave', () => dropZone.classList.remove('over'));
dropZone.addEventListener('drop', e => {
  e.preventDefault(); dropZone.classList.remove('over');
  const f = e.dataTransfer.files[0];
  if (f && f.type === 'application/pdf') handlePDF(f);
});
pdfInput.addEventListener('change', () => { if (pdfInput.files[0]) handlePDF(pdfInput.files[0]); pdfInput.value = ''; });

async function handlePDF(file) {
  pdfStatus.innerHTML = '<div class="status-loading"><div class="spinner"></div> Reading PDF…</div>';
  try {
    const base64 = await new Promise((res, rej) => {
      const r = new FileReader(); r.onload = () => res(r.result.split(',')[1]); r.onerror = rej; r.readAsDataURL(file);
    });
    const resp = await fetch('/api/parse-pdf', {
      method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({ data: base64 })
    });
    const result = await resp.json();
    if (!result.text) throw new Error(result.error || 'No text found in PDF');
    pendingImport = parsePdfText(result.text, file.name);
    showImportModal(pendingImport);
    pdfStatus.innerHTML = '';
  } catch(err) {
    pdfStatus.innerHTML = '<div class="status-error">Error: ' + err.message + '</div>';
    setTimeout(() => { pdfStatus.innerHTML = ''; }, 6000);
  }
}

function showImportModal(parsed) {
  document.getElementById('import-modal-title').textContent = 'Imported: ' + parsed.name;
  document.getElementById('import-preview').innerHTML =
    '<table class="import-table"><thead><tr><th>Item</th><th>Qty</th><th>Expiry</th></tr></thead><tbody>' +
    parsed.items.map(i => '<tr><td>' + esc(i.item) + '</td><td>' + esc(i.qty) + '</td><td>' + esc(i.exp) + '</td></tr>').join('') +
    '</tbody></table><p style="margin-top:12px;font-size:12px;color:#666">You can edit items after importing.</p>';
  document.getElementById('import-modal').style.display = 'flex';
}

document.getElementById('import-cancel').addEventListener('click', () => {
  document.getElementById('import-modal').style.display = 'none'; pendingImport = null;
});
document.getElementById('import-confirm').addEventListener('click', () => {
  if (!pendingImport) return;
  addTray(pendingImport.name, pendingImport.items);
  saveState(); render();
  document.getElementById('import-modal').style.display = 'none';
  pendingImport = null;
  pdfStatus.innerHTML = '<div class="status-success">✓ Tray imported</div>';
  setTimeout(() => { pdfStatus.innerHTML = ''; }, 4000);
});

loadState();

// ── Netlify Export ────────────────────────────────────────────────────
document.getElementById('export-btn').addEventListener('click', async () => {
  try {
    const resp = await fetch('/api/export', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ trays: state.trays })
    });
    const result = await resp.json();
    if (!result.ok) throw new Error(result.error);
    document.getElementById('export-modal').style.display = 'flex';
    const savedUrl = localStorage.getItem('traytag_netlify_url');
    if (savedUrl) document.getElementById('netlify-url').value = savedUrl;
  } catch(e) {
    alert('Export failed: ' + e.message);
  }
});

document.getElementById('export-close').addEventListener('click', () => {
  document.getElementById('export-modal').style.display = 'none';
});

document.getElementById('generate-netlify-qr').addEventListener('click', () => {
  const baseUrl = document.getElementById('netlify-url').value.trim().replace(/\/$/, '');
  if (!baseUrl) { alert('Please paste your Netlify URL first'); return; }
  localStorage.setItem('traytag_netlify_url', baseUrl);

  const results = document.getElementById('netlify-qr-results');
  results.innerHTML = '<p style="font-size:12px;color:#555;margin-bottom:12px">Your permanent QR codes — download and print these for each bag/tray.</p>';

  state.trays.forEach(tray => {
    const slug = tray.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    const url = baseUrl + '/trays/' + slug + '.html';
    const qrId = 'nqr-' + uid();

    const div = document.createElement('div');
    div.className = 'netlify-qr-item';
    div.innerHTML =
      '<div class="netlify-qr-name">' + esc(tray.name) + '</div>' +
      '<div class="netlify-qr-url"><a href="' + url + '" target="_blank">' + url + '</a></div>' +
      '<div id="' + qrId + '" style="display:inline-block;margin-bottom:8px"></div><br>' +
      '<button class="btn btn-outline" onclick="downloadQRById(\'' + qrId + '\',\'' + tray.name + '\')">Download QR</button>';
    results.appendChild(div);

    setTimeout(() => {
      const el = document.getElementById(qrId);
      if (el) new QRCode(el, {
        text: url, width: 150, height: 150,
        colorDark: '#000000', colorLight: '#ffffff',
        correctLevel: QRCode.CorrectLevel.M
      });
    }, 100);

    // Update sidebar QR if this is the current tray
    if (state.current === tray.id) {
      setTimeout(() => {
        const qrDiv = document.getElementById('qrcode');
        const qrMsg = document.getElementById('qr-msg');
        const qrNote = document.getElementById('qr-note');
        qrDiv.innerHTML = '';
        new QRCode(qrDiv, { text: url, width: 180, height: 180, colorDark: '#000', colorLight: '#fff', correctLevel: QRCode.CorrectLevel.M });
        qrMsg.innerHTML = '<span style="color:#1e7e34">✓ Permanent — works anywhere, no app needed</span>';
        qrNote.innerHTML = '<a href="' + url + '" target="_blank" style="color:#1a56a0;font-size:10px;word-break:break-all">' + url + '</a>';
      }, 200);
    }
  });
});

function downloadQRById(qrId, name) {
  const canvas = document.getElementById(qrId) && document.getElementById(qrId).querySelector('canvas');
  if (!canvas) { alert('QR not ready yet'); return; }
  const a = document.createElement('a');
  a.href = canvas.toDataURL('image/png');
  a.download = name.replace(/\s+/g, '_') + '_QR.png';
  a.click();
}
