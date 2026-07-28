const express = require('express');
const path = require('path');
const fs = require('fs');
const pdfParse = require('pdf-parse');

const app = express();
app.use(express.static(path.join(__dirname, 'public')));
app.use(express.json({ limit: '20mb' }));

const DATA_FILE = path.join(__dirname, 'trays.json');

// ── Tray data ────────────────────────────────────────────────────────
app.get('/api/trays', (req, res) => {
  try {
    res.json(fs.existsSync(DATA_FILE) ? JSON.parse(fs.readFileSync(DATA_FILE, 'utf8')) : []);
  } catch(e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/trays', (req, res) => {
  try {
    fs.writeFileSync(DATA_FILE, JSON.stringify(req.body, null, 2));
    res.json({ ok: true });
  } catch(e) { res.status(500).json({ error: e.message }); }
});

// ── PDF parse ────────────────────────────────────────────────────────
app.post('/api/parse-pdf', async (req, res) => {
  try {
    const buffer = Buffer.from(req.body.data, 'base64');
    const result = await pdfParse(buffer);
    res.json({ text: result.text });
  } catch(e) { res.status(500).json({ error: e.message }); }
});

// ── Export all trays to ~/Desktop/TrayTag-Export ─────────────────────
app.post('/api/export', (req, res) => {
  try {
    const { trays } = req.body;
    const exportDir = path.join(require('os').homedir(), 'Desktop', 'TrayTag-Export');
    const traysDir = path.join(exportDir, 'trays');

    // Create folders
    fs.mkdirSync(traysDir, { recursive: true });

    const links = [];

    // Write each tray page
    for (const tray of trays) {
      const slug = tray.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
      const html = buildTrayPage(tray);
      fs.writeFileSync(path.join(traysDir, slug + '.html'), html, 'utf8');
      links.push({ name: tray.name, slug });
    }

    // Write index page
    fs.writeFileSync(path.join(exportDir, 'index.html'), buildIndexPage(links), 'utf8');

    res.json({ ok: true, path: exportDir, count: trays.length });
  } catch(e) {
    res.status(500).json({ error: e.message });
  }
});

function esc(s) { return String(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }

function buildTrayPage(tray) {
  const rows = tray.items.map(i =>
    '<tr><td>' + esc(i.item||'—') + '</td><td class="c">' + esc(i.qty||'—') + '</td><td class="c g">' + esc(i.exp||'') + '</td></tr>'
  ).join('');
  return '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/><title>' + esc(tray.name) + '</title><style>*{box-sizing:border-box;margin:0;padding:0}body{font-family:system-ui,sans-serif;max-width:600px;margin:0 auto;padding:1.5rem 1rem;color:#111;background:#fff}h1{font-size:1.4rem;font-weight:700;margin-bottom:4px}.sub{color:#555;font-size:.85rem;margin-bottom:1.5rem}table{width:100%;border-collapse:collapse;font-size:.95rem}th{text-align:left;padding:8px 6px;border-bottom:2px solid #111;font-size:.72rem;text-transform:uppercase;letter-spacing:.06em;color:#333}td{padding:10px 6px;border-bottom:1px solid #ddd}.c{text-align:center;width:70px}.g{color:#777}tr:hover td{background:#f5f5f5}.back{display:inline-block;margin-top:1.5rem;font-size:.8rem;color:#1a56a0;text-decoration:none}footer{margin-top:2rem;font-size:.72rem;color:#aaa;border-top:1px solid #eee;padding-top:10px}</style></head><body><h1>' + esc(tray.name) + '</h1><p class="sub">Contents checklist — verify all items before use</p><table><thead><tr><th>Item</th><th class="c">Qty</th><th class="c">Expiry</th></tr></thead><tbody>' + rows + '</tbody></table><a class="back" href="../index.html">← All trays</a><footer>TrayTag · ' + new Date().toLocaleDateString('en-GB',{day:'numeric',month:'long',year:'numeric'}) + '</footer></body></html>';
}

function buildIndexPage(links) {
  const items = links.map(l => '<li><a href="trays/' + l.slug + '.html">' + esc(l.name) + '</a></li>').join('');
  return '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/><title>TrayTag</title><style>*{box-sizing:border-box;margin:0;padding:0}body{font-family:system-ui,sans-serif;max-width:500px;margin:0 auto;padding:2rem 1rem;color:#111;background:#fff}h1{font-size:1.3rem;font-weight:700;margin-bottom:.4rem}p{color:#555;font-size:.85rem;margin-bottom:1.5rem}ul{list-style:none}li{border-bottom:1px solid #eee}li a{display:block;padding:14px 4px;color:#1a56a0;text-decoration:none;font-size:1rem;font-weight:500}li a:hover{background:#f5f5f5}footer{margin-top:2rem;font-size:.72rem;color:#aaa}</style></head><body><h1>Medical Equipment Lists</h1><p>Tap a bag or tray to view its contents checklist.</p><ul>' + items + '</ul><footer>TrayTag · ' + new Date().toLocaleDateString('en-GB',{day:'numeric',month:'long',year:'numeric'}) + '</footer></body></html>';
}

const PORT = 3000;
app.listen(PORT, '0.0.0.0', () => {
  console.log('\n  ✓ TrayTag running at http://localhost:' + PORT + '\n');
});
