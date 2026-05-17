// ═══════════════════════════════════════════════
// GLOBAL STATE
// ═══════════════════════════════════════════════
let RAW_DATA = [];
let FILTERED_DATA = [];
let COLUMNS = [];
let COL_TYPES = {};  // 'number' | 'date' | 'text'
let CHARTS = {};
let SORT_COL = null;
let SORT_DIR = 1;
let CURRENT_PAGE = 1;
let SEP = 'auto';

const PALETTE = [
  '#4f8ef7','#38e2b8','#f7c94f','#f75f5f','#a78bf7',
  '#f7934f','#4ff7c9','#f74fa0','#7bf74f','#4fc9f7',
  '#e2b838','#8ef74f','#f74f7a','#4f7af7','#38e2e2'
];

const STATUS_MAP = {
  'booked':    {cls:'pill-green', label:'Booked'},
  'confirmed': {cls:'pill-green', label:'Confirmed'},
  'active':    {cls:'pill-green', label:'Active'},
  'paid':      {cls:'pill-green', label:'Paid'},
  'completed': {cls:'pill-green', label:'Completed'},
  'cancelled': {cls:'pill-red',   label:'Cancelled'},
  'canceled':  {cls:'pill-red',   label:'Cancelled'},
  'rejected':  {cls:'pill-red',   label:'Rejected'},
  'failed':    {cls:'pill-red',   label:'Failed'},
  'pending':   {cls:'pill-amber', label:'Pending'},
  'ontime':    {cls:'pill-green', label:'On-time'},
  'on-time':   {cls:'pill-green', label:'On-time'},
  'delay':     {cls:'pill-amber', label:'Delay'},
  'delayed':   {cls:'pill-amber', label:'Delayed'},
  'in progress':{cls:'pill-blue', label:'In Progress'},
  'open':      {cls:'pill-blue',  label:'Open'},
  'new':       {cls:'pill-blue',  label:'New'},
  'closed':    {cls:'pill-gray',  label:'Closed'},
};

// ═══════════════════════════════════════════════
// SEPARATOR TOGGLE
// ═══════════════════════════════════════════════
document.querySelectorAll('.sep-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.sep-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    SEP = btn.dataset.sep;
    previewBadges();
  });
});

// Live preview badges as user types
document.getElementById('rawInput').addEventListener('input', previewBadges);

function detectSep(text) {
  const line = text.split('\n')[0];
  const tabs = (line.match(/\t/g)||[]).length;
  const commas = (line.match(/,/g)||[]).length;
  const pipes = (line.match(/\|/g)||[]).length;
  const semis = (line.match(/;/g)||[]).length;
  const max = Math.max(tabs, commas, pipes, semis);
  if (max === 0) return '\t';
  if (tabs === max) return '\t';
  if (commas === max) return ',';
  if (pipes === max) return '|';
  return ';';
}

function previewBadges() {
  const text = document.getElementById('rawInput').value.trim();
  if (!text) return;
  try {
    const {data, cols} = parseData(text);
    const numCols = cols.filter(c => COL_TYPES[c] === 'number').length;
    document.getElementById('badge-rows').textContent = data.length + ' rows';
    document.getElementById('badge-cols').textContent = cols.length + ' cols';
    document.getElementById('badge-format').textContent = detectFormat(text);
    document.getElementById('badge-nums').textContent = numCols + ' numeric';
    document.querySelectorAll('#formatBadges .badge').forEach(b => b.classList.add('active'));
  } catch(e) {}
}

function detectFormat(text) {
  const t = text.trim();
  if (t.startsWith('{') || t.startsWith('[')) return 'JSON';
  const line = t.split('\n')[0];
  if ((line.match(/\t/g)||[]).length > 0) return 'TSV / Excel paste';
  if ((line.match(/,/g)||[]).length > 0) return 'CSV';
  if ((line.match(/\|/g)||[]).length > 0) return 'Pipe-separated';
  return 'Text';
}

// ═══════════════════════════════════════════════
// PARSE DATA
// ═══════════════════════════════════════════════
function parseData(text) {
  text = text.trim();
  COL_TYPES = {};

  // JSON
  if (text.startsWith('[') || text.startsWith('{')) {
    let parsed = JSON.parse(text);
    if (!Array.isArray(parsed)) parsed = [parsed];
    const cols = Object.keys(parsed[0] || {});
    inferTypes(parsed, cols);
    return { data: parsed, cols };
  }

  // Delimited
  const sep = SEP === 'auto' ? detectSep(text) :
              SEP === 'tab' ? '\t' :
              SEP === 'comma' ? ',' :
              SEP === 'pipe' ? '|' : ';';

  const lines = text.split('\n').filter(l => l.trim());
  const headers = lines[0].split(sep).map(h => h.trim().replace(/^["']|["']$/g,''));

  const data = [];
  for (let i = 1; i < lines.length; i++) {
    const vals = splitLine(lines[i], sep);
    if (vals.length === 0) continue;
    const row = {};
    headers.forEach((h, j) => {
      row[h] = vals[j] !== undefined ? vals[j].trim().replace(/^["']|["']$/g,'') : '';
    });
    data.push(row);
  }

  inferTypes(data, headers);
  return { data, cols: headers };
}

function splitLine(line, sep) {
  if (sep !== ',') return line.split(sep);
  // Handle quoted CSV
  const result = [];
  let inQ = false, cur = '';
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') { inQ = !inQ; continue; }
    if (c === sep && !inQ) { result.push(cur); cur = ''; continue; }
    cur += c;
  }
  result.push(cur);
  return result;
}

function inferTypes(data, cols) {
  cols.forEach(col => {
    const vals = data.map(r => r[col]).filter(v => v !== '' && v !== null && v !== undefined);
    const numVals = vals.filter(v => !isNaN(parseFloat(String(v).replace(/,/g,'').replace(/₹|$|€|£|%/g,'').trim())) && isFinite(String(v).replace(/,/g,'').replace(/₹|$|€|£|%/g,'').trim()));
    const dateVals = vals.filter(v => isDateLike(String(v)));

    if (numVals.length / vals.length > 0.7) {
      COL_TYPES[col] = 'number';
      data.forEach(r => {
        const cleaned = String(r[col] || 0).replace(/,/g,'').replace(/₹|\$|€|£|%/g,'').trim();
        r[col] = parseFloat(cleaned) || 0;
      });
    } else if (dateVals.length / vals.length > 0.6) {
      COL_TYPES[col] = 'date';
    } else {
      COL_TYPES[col] = 'text';
    }
  });
}

function isDateLike(v) {
  return /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\b/i.test(v) ||
         /\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4}/.test(v) ||
         /\d{4}[\/\-]\d{1,2}[\/\-]\d{1,2}/.test(v) ||
         /\b20\d{2}\b/.test(v);
}

// ═══════════════════════════════════════════════
// SAMPLE DATA
// ═══════════════════════════════════════════════
function loadSample() {
  document.getElementById('rawInput').value =
`Month	Vendor	Airline	Travel Type	Status	Ontime	Invoice Amount	COE
Jan-26	AMEX GBT	Air India	IND-Domestic	Booked	Ontime	7595	Sunita Sehrawat
Jan-26	AMEX GBT	Air India	IND-Domestic	Booked	Ontime	6062	Sunita Sehrawat
Jan-26	Onkar	Air India	IND-Domestic	Booked	Ontime	8179	Abhijeet Pawar
Jan-26	AMEX GBT	Indigo	IND-Domestic	Booked	Ontime	7523	Divye Sikka
Jan-26	AMEX GBT	Air India	IND-Domestic	Cancelled	Ontime	1100	Sunita Sehrawat
Jan-26	AMEX GBT	Indigo	IND-Domestic	Booked	Delay	9236	Asawari Kapur
Jan-26	AMEX GBT	Akasa	IND-Domestic	Booked	Ontime	7016	Divye Sikka
Jan-26	AMEX GBT	Air India	IND-Domestic	Booked	Delay	5209	Divye Sikka
Jan-26	Onkar	Air India	IND-Domestic	Booked	Delay	5208	Divye Sikka
Jan-26	AMEX GBT	Indigo	IND-Domestic	Booked	Delay	10606	Divye Sikka
Jan-26	AMEX GBT	Air India	IND-Domestic	Booked	Ontime	12056	Teeshna Bahadur
Jan-26	AMEX GBT	Air India	IND-Domestic	Cancelled	Ontime	475	Teeshna Bahadur
Jan-26	AMEX GBT	Air India	IND-Domestic	Booked	Delay	15516	Divye Sikka
Jan-26	AMEX GBT	Indigo	IND-Domestic	Booked	Ontime	13317	Rajiv Chintalwar
Feb-26	AMEX GBT	Air India	IND-Domestic	Booked	Ontime	10296	Sunita Sehrawat
Feb-26	AMEX GBT	Indigo	IND-Domestic	Booked	Ontime	6803	Divye Sikka
Feb-26	AMEX GBT	Air India	IND-Domestic	Booked	Ontime	6994	Divye Sikka
Feb-26	Onkar	Indigo	IND-Domestic	Booked	Delay	5190	Divye Sikka
Feb-26	AMEX GBT	Air India	International	Booked	Delay	78360	Teeshna Bahadur
Feb-26	AMEX GBT	Indigo	IND-Domestic	Booked	Ontime	11978	Rajiv Chintalwar
Feb-26	AMEX GBT	Air India	IND-Domestic	Booked	Delay	5243	Sunita Sehrawat
Feb-26	AMEX GBT	Indigo	IND-Domestic	Booked	Delay	8583	Divye Sikka
Feb-26	Onkar	Air India	IND-Domestic	Booked	Delay	8106	Sunita Sehrawat
Feb-26	AMEX GBT	Emirates	International	Booked	Ontime	730100	Sunita Sehrawat
Feb-26	Onkar	Emirates	International	Booked	Ontime	694235	Swati Khandelwal
Feb-26	AMEX GBT	Turkish Airlines	International	Booked	Ontime	614542	Divye Sikka
Feb-26	AMEX GBT	Air India	International	Booked	Delay	401367	Ritesh Kumar
Feb-26	AMEX GBT	Indigo	IND-Domestic	Booked	Ontime	6418	Divye Sikka
Feb-26	AMEX GBT	Air India	IND-Domestic	Cancelled	Ontime	475	Divye Sikka
Feb-26	AMEX GBT	Indigo	IND-Domestic	Cancelled	Ontime	199	Divye Sikka
Mar-26	AMEX GBT	Air India	IND-Domestic	Booked	Ontime	7019	Divye Sikka
Mar-26	AMEX GBT	Air India Express	IND-Domestic	Booked	Ontime	7266	Rajiv Chintalwar
Mar-26	AMEX GBT	Indigo	IND-Domestic	Booked	Ontime	8328	Divye Sikka
Mar-26	MMT	Flynas	INTL-Domestic	Booked	Delay	33180	Divye Sikka
Mar-26	Onkar	Turkish Airlines	International	Booked	Delay	402618	Sunita Sehrawat
Mar-26	AMEX GBT	Air India	International	Booked	Ontime	513022	Ritesh Kumar
Mar-26	AMEX GBT	Air India	IND-Domestic	Booked	Ontime	13795	Rajiv Chintalwar
Mar-26	AMEX GBT	Indigo	IND-Domestic	Booked	Ontime	7047	Ritesh Kumar
Mar-26	AMEX GBT	Air India	IND-Domestic	Booked	Ontime	7247	Divye Sikka
Mar-26	AMEX GBT	Air India	IND-Domestic	Booked	Delay	5910	Amit Kalra
Mar-26	Onkar	Air India	IND-Domestic	Booked	Ontime	7163	Abhijeet Pawar
Mar-26	AMEX GBT	Indigo	IND-Domestic	Booked	Delay	8202	Divye Sikka
Mar-26	AMEX GBT	Air India	IND-Domestic	Booked	Ontime	7439	Amit Kalra
Mar-26	AMEX GBT	Indigo	IND-Domestic	Booked	Ontime	6151	Divye Sikka
Mar-26	AMEX GBT	Air India	IND-Domestic	Booked	Ontime	8899	Swati Khandelwal
Mar-26	AMEX GBT	Indigo	IND-Domestic	Booked	Delay	5940	Swati Khandelwal
Mar-26	AMEX GBT	Air India	IND-Domestic	Cancelled	Ontime	237	Divye Sikka
Mar-26	AMEX GBT	Indigo	IND-Domestic	Cancelled	Ontime	199	Divye Sikka`;
  previewBadges();
}

// ═══════════════════════════════════════════════
// FILE UPLOAD
// ═══════════════════════════════════════════════
function handleFile(event) {
  const file = event.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (e) => {
    document.getElementById('rawInput').value = e.target.result;
    previewBadges();
    showToast('File loaded: ' + file.name, 'success');
  };
  reader.readAsText(file);
}

// Drag and drop
const zone = document.getElementById('uploadZone');
zone.addEventListener('dragover', e => { e.preventDefault(); zone.classList.add('drag'); });
zone.addEventListener('dragleave', () => zone.classList.remove('drag'));
zone.addEventListener('drop', e => {
  e.preventDefault(); zone.classList.remove('drag');
  const file = e.dataTransfer.files[0];
  if (file) { const inp = document.getElementById('fileInput'); inp.files = e.dataTransfer.files; handleFile({target:inp}); }
});

// ═══════════════════════════════════════════════
// MAIN: PROCESS DATA
// ═══════════════════════════════════════════════
function processData() {
  const text = document.getElementById('rawInput').value.trim();
  if (!text) { showToast('Please paste some data first', 'error'); return; }

  try {
    const {data, cols} = parseData(text);
    if (data.length === 0) { showToast('No data rows found', 'error'); return; }

    RAW_DATA = data;
    COLUMNS = cols;
    FILTERED_DATA = [...data];

    buildDashboard();
    document.getElementById('landing').style.display = 'none';
    document.getElementById('dashboard').style.display = 'flex';
    showToast(`✓ Loaded ${data.length} rows × ${cols.length} cols`, 'success');

  } catch(e) {
    showToast('Parse error: ' + e.message, 'error');
    console.error(e);
  }
}

function backToLanding() {
  document.getElementById('landing').style.display = 'flex';
  document.getElementById('dashboard').style.display = 'none';
  destroyAllCharts();
}

// ═══════════════════════════════════════════════
// BUILD DASHBOARD
// ═══════════════════════════════════════════════
function buildDashboard() {
  const numCols = COLUMNS.filter(c => COL_TYPES[c] === 'number');
  const textCols = COLUMNS.filter(c => COL_TYPES[c] === 'text');
  const dateCols = COLUMNS.filter(c => COL_TYPES[c] === 'date');

  document.getElementById('dashDatasetName').textContent =
    `— ${RAW_DATA.length} rows · ${COLUMNS.length} cols`;

  buildSummaryBar(numCols, textCols);
  buildFilters(textCols, dateCols);
  buildKPIs(numCols, textCols);
  buildCharts(numCols, textCols, dateCols);
  buildPivotSelectors(textCols, numCols);
  buildPivot();
  renderDetailTable();
}

// ═══════════════════════════════════════════════
// SUMMARY BAR
// ═══════════════════════════════════════════════
function buildSummaryBar(numCols, textCols) {
  const items = [
    `<span class="s-item">Records: <strong>${FILTERED_DATA.length}</strong></span>`,
    `<span class="s-dot"></span>`,
    `<span class="s-item">Columns: <strong>${COLUMNS.length}</strong></span>`,
  ];
  if (numCols.length) items.push(`<span class="s-dot"></span>`, `<span class="s-item">Numeric cols: <strong>${numCols.length}</strong></span>`);
  if (textCols.length) items.push(`<span class="s-dot"></span>`, `<span class="s-item">Category cols: <strong>${textCols.length}</strong></span>`);

  // main num col sum
  if (numCols.length) {
    const col = numCols[0];
    const total = FILTERED_DATA.reduce((s,r)=>s+(r[col]||0),0);
    items.push(`<span class="s-dot"></span>`, `<span class="s-item">${col} total: <strong>${fmtNum(total)}</strong></span>`);
  }
  document.getElementById('summaryBar').innerHTML = items.join('');
}

// ═══════════════════════════════════════════════
// FILTERS
// ═══════════════════════════════════════════════
function buildFilters(textCols, dateCols) {
  const bar = document.getElementById('filtersBar');
  bar.innerHTML = '';

  const filterCols = [...textCols.filter(c => {
    const unique = new Set(RAW_DATA.map(r=>r[c])).size;
    return unique > 1 && unique <= 50;
  }), ...dateCols].slice(0, 5);

  filterCols.forEach(col => {
    const vals = [...new Set(RAW_DATA.map(r=>r[col]).filter(Boolean))].sort();
    const grp = document.createElement('div');
    grp.className = 'filter-group';
    grp.innerHTML = `<label>${col}</label>
      <select class="filter-select" data-col="${col}" onchange="applyFilters()">
        <option value="">All</option>
        ${vals.map(v=>`<option value="${v}">${v}</option>`).join('')}
      </select>`;
    bar.appendChild(grp);
  });

  const reset = document.createElement('button');
  reset.className = 'filter-reset';
  reset.textContent = '✕ Reset';
  reset.onclick = resetFilters;
  bar.appendChild(reset);
}

function applyFilters() {
  FILTERED_DATA = RAW_DATA.filter(row => {
    return [...document.querySelectorAll('.filter-select')].every(sel => {
      const col = sel.dataset.col;
      const val = sel.value;
      return !val || String(row[col]) === val;
    });
  });
  CURRENT_PAGE = 1;
  refreshAll();
}

function resetFilters() {
  document.querySelectorAll('.filter-select').forEach(s => s.value = '');
  document.getElementById('tableSearch').value = '';
  FILTERED_DATA = [...RAW_DATA];
  CURRENT_PAGE = 1;
  refreshAll();
}

function refreshAll() {
  const numCols = COLUMNS.filter(c => COL_TYPES[c] === 'number');
  const textCols = COLUMNS.filter(c => COL_TYPES[c] === 'text');
  const dateCols = COLUMNS.filter(c => COL_TYPES[c] === 'date');
  buildSummaryBar(numCols, textCols);
  buildKPIs(numCols, textCols);
  destroyAllCharts();
  buildCharts(numCols, textCols, dateCols);
  buildPivot();
  renderDetailTable();
}

// ═══════════════════════════════════════════════
// KPI CARDS
// ═══════════════════════════════════════════════
function buildKPIs(numCols, textCols) {
  const grid = document.getElementById('kpiGrid');
  grid.innerHTML = '';
  const data = FILTERED_DATA;

  const kpis = [];

  // Total records
  kpis.push({label:'Total Records', val:data.length.toLocaleString(), sub:'All rows', color:'var(--accent)'});

  // Numeric KPIs
  numCols.slice(0, 3).forEach((col, i) => {
    const vals = data.map(r=>r[col]).filter(v=>!isNaN(v));
    const sum = vals.reduce((s,v)=>s+v,0);
    const avg = vals.length ? sum/vals.length : 0;
    const colors = ['var(--accent2)', 'var(--accent3)', '#a78bf7'];
    kpis.push({label:'Total ' + col, val: fmtNum(sum), sub:`Avg: ${fmtNum(avg)}`, color:colors[i]||'var(--accent)'});
  });

  // Status-based KPIs (look for status/booked/cancelled type columns)
  const statusCol = textCols.find(c => {
    const vals = [...new Set(data.map(r=>r[c]).map(v=>String(v).toLowerCase()))];
    return vals.some(v => ['booked','cancelled','active','completed','pending','delay','ontime'].includes(v));
  });

  if (statusCol) {
    const vals = data.map(r=>String(r[statusCol]).toLowerCase());
    const positiveKeys = ['booked','active','completed','paid','confirmed','ontime','on-time'];
    const negativeKeys = ['cancelled','canceled','rejected','failed','delay','delayed'];
    const posCount = vals.filter(v => positiveKeys.includes(v)).length;
    const negCount = vals.filter(v => negativeKeys.includes(v)).length;
    if (posCount > 0) kpis.push({label:'✓ ' + statusCol, val: posCount.toLocaleString(), sub: Math.round(posCount/data.length*100)+'% of total', color:'var(--success)'});
    if (negCount > 0) kpis.push({label:'✗ Cancelled/Delayed', val: negCount.toLocaleString(), sub: Math.round(negCount/data.length*100)+'% rate', color:'var(--danger)'});
  }

  // Unique counts for text columns
  textCols.slice(0, 2).forEach(col => {
    const unique = new Set(data.map(r=>r[col])).size;
    if (unique > 1 && unique < data.length * 0.9) {
      kpis.push({label:'Unique ' + col, val: unique.toLocaleString(), sub:'Distinct values', color:'#f7934f'});
    }
  });

  kpis.slice(0, 6).forEach((k, i) => {
    const card = document.createElement('div');
    card.className = 'kpi-card';
    card.style.setProperty('--accent-line', k.color);
    card.innerHTML = `<div class="kpi-label">${k.label}</div>
      <div class="kpi-val">${k.val}</div>
      <div class="kpi-sub">${k.sub}</div>`;
    grid.appendChild(card);
  });
}

// ═══════════════════════════════════════════════
// CHARTS
// ═══════════════════════════════════════════════
function buildCharts(numCols, textCols, dateCols) {
  const data = FILTERED_DATA;
  let chartCount = 0;

  // Chart 1: Best categorical + numeric
  const catCol = textCols.find(c => {
    const u = new Set(data.map(r=>r[c])).size;
    return u > 1 && u <= 20;
  });
  const numCol = numCols[0];

  if (catCol && numCol) {
    const groups = groupBy(data, catCol);
    const labels = Object.keys(groups).sort((a,b)=>sumVals(groups[b],numCol)-sumVals(groups[a],numCol)).slice(0,12);
    const values = labels.map(l => sumVals(groups[l], numCol));
    document.getElementById('chart1Title').textContent = numCol + ' by ' + catCol;
    buildBar('chart1', labels, [{label:numCol, data:values, backgroundColor:PALETTE.slice(0,labels.length)}], 'chart1Legend');
    chartCount++;
  }

  // Chart 2: Distribution donut or second cat col
  const catCol2 = textCols.find(c => c !== catCol && new Set(data.map(r=>r[c])).size >= 2 && new Set(data.map(r=>r[c])).size <= 12);
  if (catCol2) {
    const groups = groupBy(data, catCol2);
    const labels = Object.keys(groups);
    const values = labels.map(l => groups[l].length);
    document.getElementById('chart2Title').textContent = 'Distribution — ' + catCol2;
    buildDonut('chart2', labels, values, 'chart2Legend');
    chartCount++;
  } else if (numCols.length > 1) {
    const nc = numCols[1];
    if (catCol) {
      const groups = groupBy(data, catCol);
      const labels = Object.keys(groups).slice(0,10);
      const values = labels.map(l => sumVals(groups[l], nc));
      document.getElementById('chart2Title').textContent = nc + ' by ' + catCol;
      buildBar('chart2', labels, [{label:nc, data:values, backgroundColor:PALETTE.slice(0,labels.length)}], 'chart2Legend');
    }
  }

  // Charts Row 2: date trend + another breakdown
  const dateCol = dateCols[0] || textCols.find(c => {
    const sample = data[0]?.[c];
    return sample && isDateLike(String(sample));
  });

  if (dateCol && numCol) {
    document.getElementById('chartsRow2').style.display = 'grid';
    const groups = groupBy(data, dateCol);
    const labels = Object.keys(groups).sort();
    const values = labels.map(l => sumVals(groups[l], numCol));
    document.getElementById('chart3Title').textContent = numCol + ' trend by ' + dateCol;
    buildLine('chart3', labels, [{label:numCol, data:values}], 'chart3Legend');

    // Chart 4: counts over time
    const counts = labels.map(l => groups[l].length);
    document.getElementById('chart4Title').textContent = 'Record count by ' + dateCol;
    buildBar('chart4', labels, [{label:'Count', data:counts, backgroundColor:PALETTE[1]}], 'chart4Legend', true);
  } else if (numCols.length >= 3 && catCol) {
    document.getElementById('chartsRow2').style.display = 'grid';
    const nc3 = numCols[2];
    const groups = groupBy(data, catCol);
    const labels = Object.keys(groups).slice(0,10);
    document.getElementById('chart3Title').textContent = nc3 + ' by ' + catCol;
    buildBar('chart3', labels, [{label:nc3, data:labels.map(l=>sumVals(groups[l],nc3)), backgroundColor:PALETTE[2]}], 'chart3Legend');
    // record count
    document.getElementById('chart4Title').textContent = 'Record count by ' + catCol;
    buildBar('chart4', labels, [{label:'Count', data:labels.map(l=>groups[l].length), backgroundColor:PALETTE[3]}], 'chart4Legend');
  } else {
    document.getElementById('chartsRow2').style.display = 'none';
  }
}

function buildBar(id, labels, datasets, legendId, stacked=false) {
  destroyChart(id);
  const ctx = document.getElementById(id).getContext('2d');
  CHARTS[id] = new Chart(ctx, {
    type: 'bar',
    data: { labels, datasets: datasets.map((d,i) => ({
      ...d,
      backgroundColor: d.backgroundColor || PALETTE[i],
      borderRadius: 4, borderSkipped: false
    }))},
    options: {
      responsive: true, maintainAspectRatio: false,
      plugins: { legend: { display: false },
        tooltip: { callbacks: { label: function(c){ return c.dataset.label + ': ' + fmtNum(c.raw); } },
          backgroundColor:'#1e222c', titleColor:'#e8eaf0', bodyColor:'#8b91a8',
          borderColor:'#2e3340', borderWidth:1 }},
      scales: {
        x: { stacked, grid: { color:'rgba(46,51,64,.3)' }, ticks: { color:'#555d72', font:{size:10}, maxRotation:40 } },
        y: { stacked, grid: { color:'rgba(46,51,64,.3)' }, ticks: { color:'#555d72', font:{size:10}, callback: function(v){return fmtNum(v);} } }
      }
    }
  });
  buildLegend(legendId, datasets.map((d,i) => ({label:d.label, color:Array.isArray(d.backgroundColor)?d.backgroundColor[0]:d.backgroundColor||PALETTE[i]})));
}

function buildDonut(id, labels, values, legendId) {
  destroyChart(id);
  const ctx = document.getElementById(id).getContext('2d');
  CHARTS[id] = new Chart(ctx, {
    type: 'doughnut',
    data: { labels, datasets: [{ data: values, backgroundColor: PALETTE.slice(0, labels.length), borderWidth: 2, borderColor: '#0d0f14' }]},
    options: {
      responsive: true, maintainAspectRatio: false,
      plugins: { legend: { display: false },
        tooltip: { callbacks: { label: function(c){var tot=values.reduce(function(a,b){return a+b;},0);return c.label+': '+c.raw+' ('+Math.round(c.raw/tot*100)+'%)';} },
          backgroundColor:'#1e222c', titleColor:'#e8eaf0', bodyColor:'#8b91a8', borderColor:'#2e3340', borderWidth:1 }},
      cutout: '62%'
    }
  });
  buildLegend(legendId, labels.map((l,i) => ({label:`${l} (${values[i]})`, color:PALETTE[i]})));
}

function buildLine(id, labels, datasets, legendId) {
  destroyChart(id);
  const ctx = document.getElementById(id).getContext('2d');
  CHARTS[id] = new Chart(ctx, {
    type: 'line',
    data: { labels, datasets: datasets.map((d,i) => ({
      ...d,
      borderColor: PALETTE[i], backgroundColor: PALETTE[i]+'30',
      fill: true, tension: 0.35, pointRadius: 4, pointBackgroundColor: PALETTE[i]
    }))},
    options: {
      responsive: true, maintainAspectRatio: false,
      plugins: { legend: { display: false },
        tooltip: { callbacks: { label: function(c){return c.dataset.label+': '+fmtNum(c.raw);} },
          backgroundColor:'#1e222c', titleColor:'#e8eaf0', bodyColor:'#8b91a8', borderColor:'#2e3340', borderWidth:1 }},
      scales: {
        x: { grid: { color:'rgba(46,51,64,.3)' }, ticks: { color:'#555d72', font:{size:10} }},
        y: { grid: { color:'rgba(46,51,64,.3)' }, ticks: { color:'#555d72', font:{size:10}, callback: function(v){return fmtNum(v);} }}
      }
    }
  });
  buildLegend(legendId, datasets.map((d,i) => ({label:d.label, color:PALETTE[i]})));
}

function buildLegend(id, items) {
  const el = document.getElementById(id);
  if (!el) return;
  el.innerHTML = items.map(it => `<span class="legend-item"><span class="legend-dot" style="background:${it.color}"></span>${it.label}</span>`).join('');
}

function destroyChart(id) { if(CHARTS[id]){CHARTS[id].destroy();delete CHARTS[id];}}
function destroyAllCharts() { Object.keys(CHARTS).forEach(destroyChart); }

// ═══════════════════════════════════════════════
// PIVOT TABLE
// ═══════════════════════════════════════════════
function buildPivotSelectors(textCols, numCols) {
  const pivRow = document.getElementById('pivotRow');
  const pivVal = document.getElementById('pivotVal');
  pivRow.innerHTML = textCols.map(c=>`<option value="${c}">${c}</option>`).join('');
  pivVal.innerHTML = numCols.map(c=>`<option value="${c}">${c}</option>`).join('') +
    '<option value="_count">Count (records)</option>';
}

function buildPivot() {
  const rowCol = document.getElementById('pivotRow').value;
  const valCol = document.getElementById('pivotVal').value;
  const func = document.getElementById('pivotFunc').value;
  const data = FILTERED_DATA;

  if (!rowCol) return;

  const rowVals = [...new Set(data.map(r=>r[rowCol]).filter(Boolean))].sort();

  // Find a column dimension (date or another cat col with <=12 unique)
  const dateCols = COLUMNS.filter(c => COL_TYPES[c] === 'date' || (c !== rowCol && isDateLike(String(data[0]?.[c]||''))));
  const colDim = dateCols[0] || COLUMNS.filter(c => c !== rowCol && COL_TYPES[c]==='text' && new Set(data.map(r=>r[c])).size<=12 && new Set(data.map(r=>r[c])).size>1)[0];

  const colVals = colDim ? [...new Set(data.map(r=>r[colDim]).filter(Boolean))].sort() : null;

  let html = '<table class="pivot"><thead><tr>';
  html += `<th>${rowCol}</th>`;
  if (colVals) { colVals.forEach(cv => html += `<th>${cv}</th>`); }
  html += `<th>Total</th></tr></thead><tbody>`;

  let grandTotals = colVals ? colVals.map(()=>0) : [];
  let grandAll = 0;
  const allRowVals = [];

  rowVals.forEach(rv => {
    const rowData = data.filter(r => r[rowCol] === rv);
    html += `<tr><td>${rv}</td>`;

    if (colVals) {
      let rowTotal = 0;
      colVals.forEach((cv, ci) => {
        const cellData = rowData.filter(r => r[colDim] === cv);
        const val = aggVal(cellData, valCol, func);
        rowTotal += (typeof val === 'number' ? val : 0);
        grandTotals[ci] = (grandTotals[ci]||0) + (typeof val === 'number' ? val : 0);
        html += `<td>${valCol==='_count'?val:fmtNum(val)}</td>`;
      });
      grandAll += rowTotal;
      allRowVals.push(rowTotal);
      html += `<td>${valCol==='_count'?rowTotal:fmtNum(rowTotal)}</td>`;
    } else {
      const val = aggVal(rowData, valCol, func);
      grandAll += (typeof val === 'number' ? val : 0);
      allRowVals.push(typeof val === 'number' ? val : 0);
      html += `<td>${valCol==='_count'?val:fmtNum(val)}</td>`;
    }
    html += '</tr>';
  });

  // Grand total row
  html += '<tr class="total-row"><td>Grand Total</td>';
  if (colVals) { grandTotals.forEach(t => html += `<td>${valCol==='_count'?t:fmtNum(t)}</td>`); }
  html += `<td>${valCol==='_count'?grandAll:fmtNum(grandAll)}</td></tr>`;
  html += '</tbody></table>';

  document.getElementById('pivotContainer').innerHTML = html;

  // Apply heat map coloring
  if (allRowVals.length > 0) {
    const maxVal = Math.max(...allRowVals);
    const cells = document.querySelectorAll('#pivotContainer table.pivot tbody tr:not(.total-row) td:last-child');
    cells.forEach((td, i) => {
      const v = allRowVals[i] || 0;
      const intensity = maxVal > 0 ? v / maxVal : 0;
      td.style.background = `rgba(79,142,247,${intensity * 0.25})`;
      if (intensity > 0.6) td.style.color = '#e8eaf0';
    });
  }
}

function aggVal(data, col, func) {
  if (col === '_count') return data.length;
  const vals = data.map(r=>r[col]).filter(v=>!isNaN(v));
  if (vals.length === 0) return 0;
  switch(func) {
    case 'sum': return vals.reduce((a,b)=>a+b,0);
    case 'count': return data.length;
    case 'avg': return vals.reduce((a,b)=>a+b,0)/vals.length;
    case 'max': return Math.max(...vals);
    case 'min': return Math.min(...vals);
    default: return vals.reduce((a,b)=>a+b,0);
  }
}

// ═══════════════════════════════════════════════
// DETAIL TABLE
// ═══════════════════════════════════════════════
function renderDetailTable() {
  const search = document.getElementById('tableSearch').value.toLowerCase();
  const pageSize = parseInt(document.getElementById('pageSizeSelect').value);

  let data = FILTERED_DATA.filter(row => {
    if (!search) return true;
    return COLUMNS.some(c => String(row[c]||'').toLowerCase().includes(search));
  });

  if (SORT_COL) {
    data = [...data].sort((a,b) => {
      const va = a[SORT_COL], vb = b[SORT_COL];
      if (typeof va === 'number') return (va-vb)*SORT_DIR;
      return String(va||'').localeCompare(String(vb||''))*SORT_DIR;
    });
  }

  const total = data.length;
  const totalPages = Math.ceil(total/pageSize);
  if (CURRENT_PAGE > totalPages) CURRENT_PAGE = 1;
  const start = (CURRENT_PAGE-1)*pageSize;
  const pageData = data.slice(start, start+pageSize);

  let html = '<thead><tr>';
  COLUMNS.forEach(col => {
    const icon = SORT_COL===col ? (SORT_DIR===1?'▲':'▼') : '⇅';
    html += `<th onclick="sortBy('${col}')">${col} <span class="sort-icon">${icon}</span></th>`;
  });
  html += '</tr></thead><tbody>';

  if (pageData.length === 0) {
    html += `<tr><td colspan="${COLUMNS.length}" style="text-align:center;color:var(--text3);padding:2rem">No records match your search</td></tr>`;
  } else {
    pageData.forEach(row => {
      html += '<tr>';
      COLUMNS.forEach(col => {
        const val = row[col];
        html += `<td title="${val}">${formatCell(col, val)}</td>`;
      });
      html += '</tr>';
    });
  }
  html += '</tbody>';
  document.getElementById('detailTable').innerHTML = html;

  // Pagination
  const pag = document.getElementById('pagination');
  if (totalPages <= 1) { pag.innerHTML = `<span class="page-info">Showing ${total} records</span>`; return; }

  let pagHtml = '';
  pagHtml += `<button class="page-btn" onclick="goPage(${CURRENT_PAGE-1})" ${CURRENT_PAGE===1?'disabled':''}>‹</button>`;

  const range = getPageRange(CURRENT_PAGE, totalPages);
  range.forEach(p => {
    if (p === '...') pagHtml += `<span style="color:var(--text3);font-family:var(--mono);font-size:.75rem">...</span>`;
    else pagHtml += `<button class="page-btn ${p===CURRENT_PAGE?'active':''}" onclick="goPage(${p})">${p}</button>`;
  });

  pagHtml += `<button class="page-btn" onclick="goPage(${CURRENT_PAGE+1})" ${CURRENT_PAGE===totalPages?'disabled':''}>›</button>`;
  pagHtml += `<span class="page-info">Showing ${start+1}–${Math.min(start+pageSize,total)} of ${total}</span>`;
  pag.innerHTML = pagHtml;
}

function getPageRange(current, total) {
  if (total <= 7) return Array.from({length:total},(_,i)=>i+1);
  if (current <= 4) return [1,2,3,4,5,'...',total];
  if (current >= total-3) return [1,'...',total-4,total-3,total-2,total-1,total];
  return [1,'...',current-1,current,current+1,'...',total];
}

function goPage(p) {
  const pageSize = parseInt(document.getElementById('pageSizeSelect').value);
  const total = Math.ceil(FILTERED_DATA.length/pageSize);
  if (p < 1 || p > total) return;
  CURRENT_PAGE = p;
  renderDetailTable();
}

function sortBy(col) {
  if (SORT_COL === col) SORT_DIR *= -1;
  else { SORT_COL = col; SORT_DIR = 1; }
  CURRENT_PAGE = 1;
  renderDetailTable();
}

function formatCell(col, val) {
  if (val === null || val === undefined || val === '') return '<span style="color:var(--text3)">—</span>';
  const key = String(val).toLowerCase().trim();
  if (STATUS_MAP[key]) return `<span class="status-pill ${STATUS_MAP[key].cls}">${STATUS_MAP[key].label}</span>`;
  if (COL_TYPES[col] === 'number') {
    const n = parseFloat(val);
    if (n < 0) return `<span style="color:var(--danger)">${fmtNum(n)}</span>`;
    return fmtNum(n);
  }
  return String(val).length > 40 ? String(val).slice(0,40)+'…' : val;
}

// ═══════════════════════════════════════════════
// EXPORT CSV
// ═══════════════════════════════════════════════
function exportCSV() {
  const rows = [COLUMNS.join(',')];
  FILTERED_DATA.forEach(row => {
    rows.push(COLUMNS.map(c => {
      const v = String(row[c]||'');
      return v.includes(',') ? `"${v}"` : v;
    }).join(','));
  });
  const blob = new Blob([rows.join('\n')], {type:'text/csv'});
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'dataforge-export.csv';
  a.click();
  showToast('CSV exported', 'success');
}

// ═══════════════════════════════════════════════
// HELPERS
// ═══════════════════════════════════════════════
function groupBy(data, col) {
  const groups = {};
  data.forEach(r => {
    const key = r[col] || '(blank)';
    if (!groups[key]) groups[key] = [];
    groups[key].push(r);
  });
  return groups;
}

function sumVals(rows, col) {
  return rows.reduce((s,r) => s + (parseFloat(r[col])||0), 0);
}

function fmtNum(n) {
  if (isNaN(n)) return '0';
  const abs = Math.abs(n);
  const sign = n < 0 ? '-' : '';
  if (abs >= 10000000) return sign + (abs/10000000).toFixed(1) + 'Cr';
  if (abs >= 100000) return sign + (abs/100000).toFixed(1) + 'L';
  if (abs >= 1000) return sign + Math.round(abs).toLocaleString('en-IN');
  if (abs % 1 !== 0) return sign + abs.toFixed(1);
  return sign + abs.toString();
}

function showToast(msg, type='') {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.className = 'toast show ' + type;
  clearTimeout(t._timer);
  t._timer = setTimeout(() => t.className='toast', 3000);
}

// Keyboard shortcut
document.addEventListener('keydown', e => {
  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
    if (document.getElementById('landing').style.display !== 'none') processData();
  }
});