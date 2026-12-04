/* CNC Plotter Studio — Main Application Controller */
(function () {
  const $ = (id) => document.getElementById(id);
  const t = (k, v) => CPS.i18n.t(k, v);

  const grbl = new CPS.GRBL();
  let preview = null;

  // Current loaded source & generated job
  const state = {
    sourceType: null,     // 'image' | 'svg' | 'gcode' | 'excellon'
    fileName: '',
    raster: null,         // { w, h, gray }
    svgData: null,        // { paths, filledPolys }
    rawGcode: '',
    rawExcellon: '',
    mmPaths: [],
    mmWidth: 0,
    mmHeight: 0,
    job: null,            // { lines, meta, segments, text, stats }
    jogMode: 'cont',      // 'cont' | 'step'
    jogStep: 1,
    cmdHistory: [],
    cmdHistIdx: -1,
    heightMap: null,      // { minX, minY, maxX, maxY, cols, rows, grid }
    probing: false,
    pcbMode: '1layer',    // '1layer' | '2layer'
    pcbSide: 'top',       // 'pins' | 'top' | 'bottom'
    pcbStage: 'copper',   // 'copper' | 'mask' | 'drill' | 'cutout'
    layers: { top: null, bottom: null },
    stages: { copper: null, mask: null, drill: null, cutout: null },
    boardBounds: null,
    alignmentPins: null,
    batchQueue: [],       // [{ file, kind, order, stage, preset, done }]
    batchIdx: -1
  };

  // Wegstr-style PCB presets
  const PCB_PRESETS = {
    pen:    { penMode: 'z', penUp: 2, penDown: 0,     drawFeed: 1200, plungeFeed: 400, passes: 1, spindleOn: false, applyHmap: false },
    copper: { penMode: 'z', penUp: 2, penDown: -0.08, drawFeed: 180,  plungeFeed: 60,  passes: 1, spindleOn: true,  spindleS: 1000, applyHmap: true },
    mask:   { penMode: 'z', penUp: 2, penDown: -0.04, drawFeed: 250,  plungeFeed: 80,  passes: 1, spindleOn: true,  spindleS: 1000, applyHmap: true },
    drill:  { penMode: 'z', penUp: 3, penDown: -2.0,  drawFeed: 150,  plungeFeed: 80,  passes: 1, spindleOn: true,  spindleS: 1000, applyHmap: false, pinPeck: 0.8 },
    cutout: { penMode: 'z', penUp: 3, penDown: -1.8,  drawFeed: 120,  plungeFeed: 60,  passes: 4, spindleOn: true,  spindleS: 1000, applyHmap: false }
  };

  // Persistent user settings
  const STORE_KEY = 'cps.config.v1';
  const defaultCfg = {
    baud: 115200,
    jogXYFeed: 2500, jogZFeed: 400,
    penMode: 'z', penUp: 2, penDown: 0,
    servoUp: 0, servoDown: 90, servoDelay: 250,
    bedW: 300, bedH: 180, travelFeed: 2000, plungeFeed: 400,
    penWidth: 0.5, spindleS: 1000, spindleOn: false, returnHome: true,
    traceMode: 'contour', threshold: 128, smoothing: 1.0,
    hatchOn: false, invertOn: false,
    targetWidth: 50, drawFeed: 1200, hatchSpacing: 0.4, passes: 1,
    offsetX: 0, offsetY: 0, flipY: true, mirrorX: false, optimize: true,
    probeDepth: 15, probeFeed: 40, probePlate: 0, probeRetract: 2,
    hmapCols: 4, hmapRows: 4, applyHmap: true,
    pcbMode: '1layer', flipAxis: 'x', pinMargin: 5, pinDepth: 5, pinPeck: 1.5, pinFeed: 120, showGuide: true
  };
  let cfg = { ...defaultCfg };

  function loadCfg() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORE_KEY) || '{}');
      cfg = { ...defaultCfg, ...saved };
    } catch {}
    // Populate inputs
    const setVal = (id, v) => { const el = $(id); if (el) el.value = v; };
    const setChk = (id, v) => { const el = $(id); if (el) el.checked = !!v; };
    setVal('baudSel', cfg.baud);
    setVal('jogXYFeed', cfg.jogXYFeed);
    setVal('jogZFeed', cfg.jogZFeed);
    setVal('penMode', cfg.penMode);
    setVal('penUp', cfg.penUp);
    setVal('penDown', cfg.penDown);
    setVal('servoUp', cfg.servoUp);
    setVal('servoDown', cfg.servoDown);
    setVal('servoDelay', cfg.servoDelay);
    setVal('bedW', cfg.bedW);
    setVal('bedH', cfg.bedH);
    setVal('travelFeed', cfg.travelFeed);
    setVal('plungeFeed', cfg.plungeFeed);
    setVal('penWidth', cfg.penWidth);
    setVal('spindleS', cfg.spindleS);
    setChk('spindleOn', cfg.spindleOn);
    setChk('returnHome', cfg.returnHome);
    setVal('traceMode', cfg.traceMode);
    setVal('threshold', cfg.threshold);
    setVal('smoothing', cfg.smoothing);
    setChk('hatchOn', cfg.hatchOn);
    setChk('invertOn', cfg.invertOn);
    setVal('targetWidth', cfg.targetWidth);
    setVal('drawFeed', cfg.drawFeed);
    setVal('hatchSpacing', cfg.hatchSpacing);
    setVal('passes', cfg.passes);
    setVal('offsetX', cfg.offsetX);
    setVal('offsetY', cfg.offsetY);
    setChk('flipY', cfg.flipY);
    setChk('mirrorX', cfg.mirrorX);
    setChk('optimize', cfg.optimize);
    setVal('probeDepth', cfg.probeDepth);
    setVal('probeFeed', cfg.probeFeed);
    setVal('probePlate', cfg.probePlate);
    setVal('probeRetract', cfg.probeRetract);
    setVal('hmapCols', cfg.hmapCols);
    setVal('hmapRows', cfg.hmapRows);
    setChk('applyHmap', cfg.applyHmap);
    setVal('flipAxis', cfg.flipAxis);
    setVal('pinMargin', cfg.pinMargin);
    setVal('pinDepth', cfg.pinDepth);
    setVal('pinPeck', cfg.pinPeck);
    setVal('pinFeed', cfg.pinFeed);
    state.pcbMode = cfg.pcbMode || '1layer';
    $('thrVal').textContent = cfg.threshold;
    $('smoothVal').textContent = Number(cfg.smoothing).toFixed(1);
    $('jogFeedLabel').textContent = 'F' + cfg.jogXYFeed;
    updatePenModeUI();
  }

  function saveCfg() {
    cfg.baud = Number($('baudSel').value) || 115200;
    cfg.jogXYFeed = Number($('jogXYFeed').value) || 2500;
    cfg.jogZFeed = Number($('jogZFeed').value) || 400;
    cfg.penMode = $('penMode').value;
    cfg.penUp = Number($('penUp').value);
    cfg.penDown = Number($('penDown').value);
    cfg.servoUp = Number($('servoUp').value);
    cfg.servoDown = Number($('servoDown').value);
    cfg.servoDelay = Number($('servoDelay').value);
    cfg.bedW = Number($('bedW').value) || 300;
    cfg.bedH = Number($('bedH').value) || 180;
    cfg.travelFeed = Number($('travelFeed').value) || 2000;
    cfg.plungeFeed = Number($('plungeFeed').value) || 400;
    cfg.penWidth = Number($('penWidth').value) || 0.5;
    cfg.spindleS = Number($('spindleS').value) || 1000;
    cfg.spindleOn = $('spindleOn').checked;
    cfg.returnHome = $('returnHome').checked;
    cfg.traceMode = $('traceMode').value;
    cfg.threshold = Number($('threshold').value);
    cfg.smoothing = Number($('smoothing').value);
    cfg.hatchOn = $('hatchOn').checked;
    cfg.invertOn = $('invertOn').checked;
    cfg.targetWidth = Number($('targetWidth').value) || 50;
    cfg.drawFeed = Number($('drawFeed').value) || 1200;
    cfg.hatchSpacing = Number($('hatchSpacing').value) || 0.4;
    cfg.passes = Number($('passes').value) || 1;
    cfg.offsetX = Number($('offsetX').value) || 0;
    cfg.offsetY = Number($('offsetY').value) || 0;
    cfg.flipY = $('flipY').checked;
    cfg.mirrorX = $('mirrorX').checked;
    cfg.optimize = $('optimize').checked;
    cfg.probeDepth = Number($('probeDepth').value) || 15;
    cfg.probeFeed = Number($('probeFeed').value) || 40;
    cfg.probePlate = Number($('probePlate').value) || 0;
    cfg.probeRetract = Number($('probeRetract').value) || 2;
    cfg.hmapCols = Math.max(2, Math.min(12, Math.round(Number($('hmapCols').value) || 4)));
    cfg.hmapRows = Math.max(2, Math.min(12, Math.round(Number($('hmapRows').value) || 4)));
    cfg.applyHmap = $('applyHmap').checked;
    cfg.pcbMode = state.pcbMode;
    cfg.flipAxis = $('flipAxis').value || 'x';
    cfg.pinMargin = Number($('pinMargin').value) || 5;
    cfg.pinDepth = Number($('pinDepth').value) || 5;
    cfg.pinPeck = Number($('pinPeck').value) || 1.5;
    cfg.pinFeed = Number($('pinFeed').value) || 120;

    localStorage.setItem(STORE_KEY, JSON.stringify(cfg));
    $('jogFeedLabel').textContent = 'F' + cfg.jogXYFeed;
    $('brandSub').textContent = `Arduino Uno · GRBL 1.1h · ${cfg.baud} baud`;
    if (preview) {
      preview.bed = { w: cfg.bedW, h: cfg.bedH };
      preview.penWidth = cfg.penWidth;
      preview.draw();
    }
    updatePenLabel();
  }

  // ---- Toasts & Console ----
  function toast(msg, type = 'info', ms = 3500) {
    const el = document.createElement('div');
    el.className = 'toast ' + type;
    el.textContent = msg;
    $('toasts').appendChild(el);
    setTimeout(() => el.remove(), ms);
  }

  function logLine(cls, text) {
    const box = $('consoleLog');
    const div = document.createElement('div');
    div.className = cls;
    div.textContent = text;
    box.appendChild(div);
    while (box.childElementCount > 400) box.firstChild.remove();
    box.scrollTop = box.scrollHeight;
  }

  function fmtTime(sec) {
    if (!isFinite(sec) || sec < 0) return '—';
    const s = Math.round(sec);
    if (s < 60) return `${s}s`;
    const m = Math.floor(s / 60), r = s % 60;
    return `${m}m ${r}s`;
  }

  // ---- Connection & GRBL Callbacks ----
  function updateConnUI() {
    const pill = $('connPill');
    const badge = $('stateBadge');
    if (grbl.connected) {
      pill.classList.add('on');
      $('connText').textContent = t('connectedTo', { baud: grbl.serial.baudRate });
      $('btnConnect').textContent = t('disconnect');
      $('btnConnect').classList.remove('primary');
    } else {
      pill.classList.remove('on');
      $('connText').textContent = t('disconnected');
      $('btnConnect').textContent = t('connect');
      $('btnConnect').classList.add('primary');
    }
    badge.textContent = grbl.connected ? grbl.state : '—';
    badge.className = 'state-badge ' + (grbl.connected ? grbl.state : '');

    const jc = $('jogCenter');
    if (grbl.state === 'Jog' || grbl.state === 'Run') {
      jc.textContent = t('moving');
      jc.classList.add('moving');
    } else {
      jc.textContent = t('ready');
      jc.classList.remove('moving');
    }
  }

  grbl.onLog = (cls, msg) => logLine(cls, msg);
  grbl.onConnect = (baud) => {
    updateConnUI();
    logLine('info', t('waitingGrbl'));
    toast(t('connectedTo', { baud }), 'ok');
  };
  grbl.onDisconnect = (unexpected) => {
    updateConnUI();
    if (unexpected) toast(t('portLost'), 'error', 5000);
  };
  grbl.onStatus = (snap, raw) => {
    $('droX').textContent = snap.wpos.x.toFixed(3);
    $('droY').textContent = snap.wpos.y.toFixed(3);
    $('droZ').textContent = snap.wpos.z.toFixed(3);
    $('liveZ').textContent = snap.wpos.z.toFixed(3);
    const pp = $('probePill'), pt = $('probeText');
    if (pp && pt) {
      pp.classList.toggle('triggered', !!snap.probeTriggered);
      pt.textContent = snap.probeTriggered ? t('probeTriggered') : t('probeOpen');
    }
    updateConnUI();
    if (preview && !preview.simActive) preview.setLivePos(snap.wpos.x, snap.wpos.y, snap.wpos.z);
    if ($('showStatus').checked && raw) logLine('st', raw);
  };
  grbl.onSettings = (s) => {
    const set = (id, key) => { if (s[key] !== undefined) $(id).value = s[key]; };
    set('set100', 100); set('set101', 101); set('set102', 102);
    set('set110', 110); set('set111', 111); set('set112', 112);
    set('set120', 120); set('set121', 121); set('set122', 122);
    if (s[3] !== undefined) {
      const mask = Math.round(s[3]);
      $('invX').checked = !!(mask & 1);
      $('invY').checked = !!(mask & 2);
      $('invZ').checked = !!(mask & 4);
    }
    updateCalCalc();
  };
  grbl.onError = (msg, line) => {
    toast(t('errorMsg', { e: msg, l: line || '' }), 'error', 4500);
  };
  grbl.onAlarm = (msg) => {
    toast(t('alarmMsg', { a: msg }), 'error', 6000);
  };
  grbl.onJobProgress = (done, total, segIdx, startTime) => {
    const pct = total ? Math.round((done / total) * 100) : 0;
    $('progBar').style.width = pct + '%';
    const elapsed = (Date.now() - startTime) / 1000;
    const rem = done > 5 ? (elapsed / done) * (total - done) : 0;
    $('jobInfo').textContent = t('jobProgress', { a: done, b: total, p: pct, el: fmtTime(elapsed), rem: fmtTime(rem) });
    if (preview && typeof segIdx === 'number' && segIdx >= 0) preview.setCompleted(segIdx);
  };
  grbl.onJobEnd = (reason) => {
    $('toolChangeModal')?.classList.add('hidden');
    const map = {
      done: ['jobDone', 'ok'],
      stopped: ['jobStopped', 'warn'],
      alarm: ['jobAlarm', 'error'],
      reset: ['jobReset', 'warn'],
      disconnected: ['jobDisconnected', 'error']
    };
    const [k, type] = map[reason] || ['jobStopped', 'info'];
    toast(t(k), type, 4500);
    if (reason === 'done') {
      $('progBar').style.width = '100%';
      if (state.batchQueue.length && state.batchIdx >= 0 && state.batchIdx < state.batchQueue.length) {
        state.batchQueue[state.batchIdx].done = true;
        const nextIdx = state.batchIdx + 1;
        if (nextIdx < state.batchQueue.length) {
          loadBatchStep(nextIdx);
          toast(t('batchAdvanced', { name: state.batchQueue[nextIdx].file.name }), 'ok', 6500);
        } else {
          renderBatchQueue();
          toast(t('batchAllDone'), 'ok', 6000);
        }
      }
    }
  };

  grbl.onToolChange = ({ cmd, info }) => {
    // Stop spindle and lift Z safely for bit swap
    if (grbl.connected) {
      grbl.sendLine('M5');
      grbl.sendLine('G91 G0 Z20');
      grbl.sendLine('G90');
    }
    $('tcInfo').textContent = info || cmd;
    $('toolChangeModal').classList.remove('hidden');
  };

  function requireConnected() {
    if (!grbl.connected) { toast(t('notConnected'), 'warn'); return false; }
    if (grbl.state === 'Alarm') { toast(t('unlockFirst'), 'warn'); return false; }
    return true;
  }

  // ---- File Loading & Processing ----
  let rebuildTimer = null;
  function scheduleRebuild() {
    clearTimeout(rebuildTimer);
    rebuildTimer = setTimeout(rebuild, 80);
  }

  function classifyPcbFile(file) {
    const name = file.name.toLowerCase();
    const ext = name.split('.').pop();
    if (/align|pin/.test(name)) return { kind: 'pins', order: 1, stage: 'copper', preset: 'drill', side: 'top' };
    if (/mask|solder/.test(name)) return { kind: 'mask', order: 4, stage: 'mask', preset: 'mask', side: 'top' };
    if (['drl', 'xln'].includes(ext) || /drill|excellon|pth/.test(name)) return { kind: 'drill', order: 5, stage: 'drill', preset: 'drill', side: 'top' };
    if (/cutout|edge|outline|profile|board/.test(name)) return { kind: 'cutout', order: 6, stage: 'cutout', preset: 'cutout', side: 'top' };
    if (/bot|bottom|b[._-]?cu|back|mirror/.test(name)) return { kind: 'bottom', order: 3, stage: 'copper', preset: 'copper', side: 'bottom' };
    if (/top|f[._-]?cu|front/.test(name)) return { kind: 'top', order: 2, stage: 'copper', preset: 'copper', side: 'top' };
    return { kind: 'other', order: 9, stage: 'copper', preset: 'copper', side: 'top' };
  }

  function renderBatchQueue() {
    const box = $('batchBox');
    if (!state.batchQueue.length) {
      box.classList.add('hidden');
      return;
    }
    box.classList.remove('hidden');
    $('batchTitle').textContent = t('batchTitle', { n: state.batchQueue.length });
    const list = $('batchList');
    list.innerHTML = '';
    state.batchQueue.forEach((item, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'batch-item' + (idx === state.batchIdx ? ' active' : '') + (item.done ? ' done' : '');
      const num = item.done ? '✔' : String(idx + 1);
      btn.innerHTML = `<span class="bnum">${num}</span><span>${t('bk_' + item.kind)}</span><small>${item.file.name}</small>`;
      btn.addEventListener('click', () => loadBatchStep(idx));
      list.appendChild(btn);
    });
    const cur = state.batchQueue[state.batchIdx];
    $('batchHint').textContent = cur ? t('bh_' + cur.kind, { i: state.batchIdx + 1 }) : '';
    $('btnBatchNext').disabled = state.batchIdx >= state.batchQueue.length - 1;
  }

  function loadBatchStep(idx) {
    if (idx < 0 || idx >= state.batchQueue.length) return;
    state.batchIdx = idx;
    const item = state.batchQueue[idx];
    state.pcbStage = item.stage;
    state.pcbSide = item.side;
    updateStagePills();
    updateSideButtons();
    applyPreset(item.preset, true);
    renderBatchQueue();
    handleFile(item.file);
  }

  function handleFiles(fileList) {
    const arr = Array.from(fileList || []);
    if (!arr.length) return;
    if (arr.length === 1) {
      handleFile(arr[0]);
      return;
    }
    // Filter out non-machining text files (e.g. README.txt) when dropping a whole folder
    const valid = arr.filter(f => {
      const n = f.name.toLowerCase();
      const ext = n.split('.').pop();
      if (/^readme/.test(n)) return false;
      return ['svg', 'gcode', 'nc', 'ngc', 'tap', 'gc', 'cnc', 'drl', 'xln', 'png', 'jpg', 'jpeg', 'webp', 'bmp'].includes(ext);
    });
    if (!valid.length) return toast(t('unsupported'), 'error');

    // Deduplicate if both 5_Drills.nc and 5_Drills.drl are dropped: keep .nc (already has M6)
    const names = new Set(valid.map(f => f.name.toLowerCase()));
    const dedup = valid.filter(f => {
      const n = f.name.toLowerCase();
      if (n.endsWith('.drl') && names.has(n.replace(/\.drl$/, '.nc'))) return false;
      return true;
    });

    const items = dedup.map(file => ({ file, ...classifyPcbFile(file), done: false }));
    items.sort((a, b) => (a.order - b.order) || a.file.name.localeCompare(b.file.name, undefined, { numeric: true }));

    // Auto-enable 2-Layer mode if alignment pins or bottom copper are detected
    if (items.some(it => it.kind === 'pins' || it.kind === 'bottom')) {
      state.pcbMode = '2layer';
      saveCfg();
      renderPcbGuide();
    }

    state.batchQueue = items;
    toast(t('batchLoaded', { n: items.length }), 'ok', 4000);
    loadBatchStep(0);
  }

  function handleFile(file) {
    if (!file) return;
    if (state.pcbSide === 'pins') { state.pcbSide = 'top'; updateSideButtons(); }
    const name = file.name;
    const ext = name.split('.').pop().toLowerCase();
    state.fileName = name;

    if (ext === 'svg') {
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = CPS.svgparse.parseSVG(reader.result);
          if (!parsed.paths.length) { toast(t('svgNoPaths'), 'warn'); return; }
          state.sourceType = 'svg';
          state.svgData = parsed;
          state.raster = null;
          state.rawGcode = '';
          $('traceMode').value = 'vector';
          $('thumb').className = 'thumb';
          $('thumb').innerHTML = `<img src="${URL.createObjectURL(file)}" alt="">`;
          $('traceRow').classList.remove('disabled');
          $('paramRow')?.classList.remove('disabled');
          saveCfg();
          rebuild();
        } catch (err) {
          toast(t('loadError', { e: err.message }), 'error');
        }
      };
      reader.readAsText(file);
    } else if (['drl', 'xln'].includes(ext)) {
      const reader = new FileReader();
      reader.onload = () => {
        state.sourceType = 'excellon';
        state.rawExcellon = reader.result;
        state.rawGcode = '';
        state.raster = null;
        state.svgData = null;
        $('thumb').className = 'thumb code';
        $('thumb').textContent = 'DRILL';
        $('traceRow').classList.add('disabled');
        rebuild();
      };
      reader.readAsText(file);
    } else if (['gcode', 'nc', 'ngc', 'tap', 'gc', 'cnc', 'txt'].includes(ext)) {
      const reader = new FileReader();
      reader.onload = () => {
        const txt = reader.result;
        // Auto-detect Excellon drill files saved with .txt extension
        if (ext === 'txt' && (/^\s*M48\b/m.test(txt) || /^\s*T0*1C\d/m.test(txt))) {
          state.sourceType = 'excellon';
          state.rawExcellon = txt;
          state.rawGcode = '';
          $('thumb').className = 'thumb code';
          $('thumb').textContent = 'DRILL';
        } else {
          state.sourceType = 'gcode';
          state.rawGcode = txt;
          state.rawExcellon = '';
          $('thumb').className = 'thumb code';
          $('thumb').textContent = 'G-CODE';
        }
        state.raster = null;
        state.svgData = null;
        $('traceRow').classList.add('disabled');
        rebuild();
      };
      reader.readAsText(file);
    } else if (file.type.startsWith('image/') || ['png', 'jpg', 'jpeg', 'webp', 'bmp', 'gif'].includes(ext)) {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        state.sourceType = 'image';
        state.raster = CPS.tracer.rasterize(img);
        state.svgData = null;
        state.rawGcode = '';
        if ($('traceMode').value === 'vector') $('traceMode').value = 'contour';
        $('thumb').className = 'thumb';
        $('thumb').innerHTML = `<img src="${url}" alt="">`;
        $('traceRow').classList.remove('disabled');
        saveCfg();
        rebuild();
      };
      img.onerror = () => toast(t('loadError', { e: 'Image decode error' }), 'error');
      img.src = url;
    } else {
      toast(t('unsupported'), 'error');
    }
  }

  function renderPcbGuide() {
    const is2L = state.pcbMode === '2layer';
    $('pcb2LBox').classList.toggle('hidden', !is2L);
    $('pcbModeTabs').querySelectorAll('.tab').forEach(b => b.classList.toggle('active', b.dataset.pcbmode === state.pcbMode));
    $('pcbGuide').classList.toggle('hidden', !cfg.showGuide);
    $('guideTitle').textContent = is2L ? t('guide2Title') : t('guide1Title');
    const steps = is2L ? t('guide2Steps') : t('guide1Steps');
    const list = $('guideList');
    list.innerHTML = '';
    if (Array.isArray(steps)) {
      steps.forEach(txt => {
        const li = document.createElement('li');
        li.textContent = txt;
        list.appendChild(li);
      });
    }
    updateSideButtons();
    updateAlignmentPins();
  }

  function updateSideButtons() {
    const map = { pins: 'btnSidePins', top: 'btnSideTop', bottom: 'btnSideBottom' };
    Object.entries(map).forEach(([side, id]) => {
      const btn = $(id);
      if (btn) btn.classList.toggle('primary', state.pcbSide === side);
    });
  }

  function updateAlignmentPins() {
    if (state.pcbMode !== '2layer') {
      state.alignmentPins = null;
      $('pinCoords').textContent = 'Pins: —';
      if (preview) { preview.alignmentPins = null; preview.draw(); }
      return;
    }
    const b = state.boardBounds || (state.job && state.job.stats.bounds);
    if (!b) {
      state.alignmentPins = null;
      $('pinCoords').textContent = 'Pins: —';
      if (preview) { preview.alignmentPins = null; preview.draw(); }
      return;
    }
    const pins = CPS.gcode.computeAlignmentPins(b, cfg.flipAxis, cfg.pinMargin);
    state.alignmentPins = pins;
    $('pinCoords').textContent = `P1(${pins[0].x.toFixed(1)}, ${pins[0].y.toFixed(1)}) · P2(${pins[1].x.toFixed(1)}, ${pins[1].y.toFixed(1)})`;
    if (preview) { preview.alignmentPins = pins; preview.draw(); }
  }

  function snapshotCurrentLayer() {
    if (!state.sourceType) return null;
    return {
      sourceType: state.sourceType,
      fileName: state.fileName,
      raster: state.raster,
      svgData: state.svgData,
      rawGcode: state.rawGcode,
      rawExcellon: state.rawExcellon,
      thumbHtml: $('thumb').innerHTML,
      thumbClass: $('thumb').className
    };
  }

  function restoreLayer(layer) {
    if (!layer) return false;
    state.sourceType = layer.sourceType;
    state.fileName = layer.fileName;
    state.raster = layer.raster;
    state.svgData = layer.svgData;
    state.rawGcode = layer.rawGcode;
    state.rawExcellon = layer.rawExcellon || '';
    $('thumb').className = layer.thumbClass;
    $('thumb').innerHTML = layer.thumbHtml;
    $('traceRow').classList.toggle('disabled', layer.sourceType === 'gcode' || layer.sourceType === 'excellon');
    return true;
  }

  function updateStagePills() {
    $('stageBar').querySelectorAll('.stage-pill').forEach(btn => {
      const st = btn.dataset.stage;
      btn.classList.toggle('active', st === state.pcbStage);
      btn.classList.toggle('has-file', !!state.stages[st]);
    });
  }

  function applyPreset(key, silent = false) {
    const p = PCB_PRESETS[key];
    if (!p) return;
    $('pcbPreset').value = key;
    if (p.penMode !== undefined) $('penMode').value = p.penMode;
    if (p.penUp !== undefined) $('penUp').value = p.penUp;
    if (p.penDown !== undefined) $('penDown').value = p.penDown;
    if (p.drawFeed !== undefined) $('drawFeed').value = p.drawFeed;
    if (p.plungeFeed !== undefined) $('plungeFeed').value = p.plungeFeed;
    if (p.passes !== undefined) $('passes').value = p.passes;
    if (p.spindleOn !== undefined) $('spindleOn').checked = p.spindleOn;
    if (p.spindleS !== undefined) $('spindleS').value = p.spindleS;
    if (p.applyHmap !== undefined) $('applyHmap').checked = p.applyHmap;
    if (p.pinPeck !== undefined) $('pinPeck').value = p.pinPeck;
    updatePenModeUI();
    saveCfg();
    rebuild();
    if (!silent) {
      const opt = $('pcbPreset').selectedOptions[0];
      toast(t('presetApplied', { name: opt ? opt.textContent : key }), 'ok');
    }
  }

  function rebuild() {
    saveCfg();
    if (state.pcbMode === '2layer' && state.pcbSide === 'pins') {
      if (!state.alignmentPins) updateAlignmentPins();
      if (!state.alignmentPins) return;
      const pinJob = CPS.gcode.generateAlignmentHoles(state.alignmentPins, cfg);
      state.job = pinJob;
      updateStats(pinJob);
      preview.alignmentPins = state.alignmentPins;
      preview.setData(pinJob.segments, pinJob.stats.bounds);
      $('emptyHint').classList.add('hidden');
      return;
    }
    if (!state.sourceType) return;

    if (state.sourceType === 'excellon') {
      try {
        let parsed = CPS.gcode.parseExcellon(state.rawExcellon, cfg);
        state.job = parsed;
        state.mmPaths = [];
        if (state.pcbSide !== 'pins' && parsed.stats.bounds) state.boardBounds = parsed.stats.bounds;
        state.stages[state.pcbStage] = snapshotCurrentLayer();
        updateStagePills();
        updateStats(parsed);
        updateAlignmentPins();
        preview.setData(parsed.segments, parsed.stats.bounds);
        $('emptyHint').classList.add('hidden');
      } catch (err) {
        toast(t('loadError', { e: err.message }), 'error');
      }
      return;
    }

    if (state.sourceType === 'gcode') {
      let parsed = CPS.gcode.parseGcode(state.rawGcode, Math.max(cfg.penDown + 0.05, 0.05));
      if (state.heightMap && cfg.applyHmap) {
        parsed = CPS.gcode.applyHeightMap(parsed, state.heightMap, Math.max(cfg.penDown + 0.05, 0.05), 2.0);
      }
      state.job = parsed;
      state.mmPaths = [];
      if (state.pcbSide !== 'pins' && parsed.stats.bounds) state.boardBounds = parsed.stats.bounds;
      if (state.pcbMode === '2layer' && (state.pcbSide === 'top' || state.pcbSide === 'bottom')) {
        state.layers[state.pcbSide] = snapshotCurrentLayer();
      }
      state.stages[state.pcbStage] = snapshotCurrentLayer();
      updateStagePills();
      updateStats(parsed);
      updateAlignmentPins();
      preview.setData(parsed.segments, parsed.stats.bounds);
      $('emptyHint').classList.add('hidden');
      return;
    }

    let rawPaths = [];
    if (state.sourceType === 'image' && state.raster) {
      const pxPerMm = state.raster.w / Math.max(1, cfg.targetWidth);
      const hatchSpacingPx = Math.max(1.2, cfg.hatchSpacing * pxPerMm);
      const mode = cfg.traceMode === 'vector' ? 'contour' : cfg.traceMode;
      rawPaths = CPS.tracer.trace(state.raster, {
        mode,
        threshold: cfg.threshold,
        smoothing: cfg.smoothing,
        invert: cfg.invertOn,
        hatch: cfg.hatchOn,
        hatchSpacingPx
      });
    } else if (state.sourceType === 'svg' && state.svgData) {
      rawPaths = state.svgData.paths.slice();
      if (cfg.hatchOn && state.svgData.filledPolys.length) {
        const b = CPS.geom.bounds(rawPaths);
        const scale = b && b.w > 0 ? b.w / Math.max(1, cfg.targetWidth) : 1;
        const hatchUnits = Math.max(0.2, cfg.hatchSpacing * scale);
        const hPaths = CPS.geom.hatch(state.svgData.filledPolys, hatchUnits, 45);
        rawPaths = rawPaths.concat(hPaths);
      }
    }

    if (!rawPaths.length) {
      state.job = null;
      preview.setData([], null);
      $('emptyHint').classList.remove('hidden');
      toast(t('geomEmpty'), 'warn');
      return;
    }

    const laid = CPS.gcode.layoutPaths(rawPaths, cfg);
    state.mmPaths = laid.paths;
    state.mmWidth = laid.width;
    state.mmHeight = laid.height;

    let job = CPS.gcode.generate(laid.paths, cfg);
    if (state.heightMap && cfg.applyHmap && cfg.penMode === 'z') {
      job = CPS.gcode.applyHeightMap(job, state.heightMap, Math.max(cfg.penDown + 0.05, 0.05), 2.0);
    }
    state.job = job;
    if (state.pcbSide !== 'pins' && job.stats.bounds) state.boardBounds = job.stats.bounds;
    if (state.pcbMode === '2layer' && (state.pcbSide === 'top' || state.pcbSide === 'bottom')) {
      state.layers[state.pcbSide] = snapshotCurrentLayer();
    }
    state.stages[state.pcbStage] = snapshotCurrentLayer();
    updateStagePills();
    updateStats(job, laid.width, laid.height);
    updateAlignmentPins();
    preview.setData(job.segments, job.stats.bounds);
    $('emptyHint').classList.add('hidden');
  }

  function updateStats(job, w, h) {
    const b = job.stats.bounds;
    const width = w !== undefined ? w : (b ? b.w : 0);
    const height = h !== undefined ? h : (b ? b.h : 0);
    $('stFile').textContent = state.fileName || '—';
    $('stSize').textContent = `${width.toFixed(1)} × ${height.toFixed(1)} mm`;
    $('stPaths').textContent = String(job.stats.paths);
    $('stLength').textContent = `${job.stats.drawLen.toFixed(1)} mm`;
    $('stTime').textContent = fmtTime(job.stats.estSeconds);
    updatePenLabel();
  }

  function updatePenLabel() {
    $('stPen').textContent = cfg.penMode === 'servo'
      ? `S${cfg.servoUp} / S${cfg.servoDown}`
      : `Z${cfg.penUp} / Z${cfg.penDown}`;
    $('penNote').textContent = cfg.penMode === 'servo'
      ? t('servoSaved', { up: cfg.servoUp, down: cfg.servoDown })
      : t('penSaved', { up: cfg.penUp, down: cfg.penDown });
  }

  function updatePenModeUI() {
    const isServo = $('penMode').value === 'servo';
    $('zPenBox').classList.toggle('hidden', isServo);
    $('servoPenBox').classList.toggle('hidden', !isServo);
    updatePenLabel();
  }

  function updateCalCalc() {
    const ax = Number($('calAxis').value);
    const cmd = Number($('calCmd').value) || 0;
    const meas = Number($('calMeas').value) || 0;
    const cur = grbl.settings[100 + ax] || Number($(`set${100 + ax}`).value) || 0;
    if (cur > 0 && cmd > 0 && meas > 0) {
      const nw = (cur * cmd / meas).toFixed(3);
      $('calResult').textContent = t('calResult', { cur: cur.toFixed(3), nw });
    } else {
      $('calResult').textContent = '—';
    }
  }

  function downloadFile(filename, content, mime) {
    const blob = new Blob([content], { type: mime });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  // ---- Wire up all UI events ----
  function initUI() {
    CPS.i18n.apply();
    if (!CPS.SerialPort.isSupported()) $('serialBanner').classList.remove('hidden');

    preview = new CPS.Preview($('preview'), $('cursorPos'));
    loadCfg();
    preview.bed = { w: cfg.bedW, h: cfg.bedH };
    preview.penWidth = cfg.penWidth;
    preview.fit();

    CPS.i18n.onChange(() => {
      updateConnUI();
      updatePenLabel();
      updateCalCalc();
      renderPcbGuide();
      renderBatchQueue();
    });

    // PCB 1-Layer / 2-Layer Mode & Guide
    renderPcbGuide();
    $('pcbModeTabs').addEventListener('click', (e) => {
      const btn = e.target.closest('.tab');
      if (!btn) return;
      state.pcbMode = btn.dataset.pcbmode;
      if (state.pcbMode === '1layer') state.pcbSide = 'top';
      saveCfg();
      renderPcbGuide();
      rebuild();
    });
    $('btnToggleGuide').addEventListener('click', () => {
      cfg.showGuide = !cfg.showGuide;
      saveCfg();
      renderPcbGuide();
    });

    const switchSide = (side) => {
      if (side === 'pins') {
        if (!state.boardBounds && !(state.job && state.job.stats.bounds)) {
          return toast(t('needBoardForPins'), 'warn');
        }
        state.pcbSide = 'pins';
        updateSideButtons();
        updateAlignmentPins();
        rebuild();
        toast(t('pinsReady'), 'ok');
        return;
      }
      if (state.pcbSide === 'top' || state.pcbSide === 'bottom') {
        state.layers[state.pcbSide] = snapshotCurrentLayer();
      }
      state.pcbSide = side;
      updateSideButtons();
      // Auto-configure mirror for Bottom vs Top
      if (cfg.flipAxis === 'x') {
        $('mirrorX').checked = (side === 'bottom');
      } else {
        $('flipY').checked = (side !== 'bottom');
      }
      if (state.layers[side]) restoreLayer(state.layers[side]);
      toast(side === 'top' ? t('switchedTop') : t('switchedBottom'), 'info');
      rebuild();
    };
    $('btnSidePins').addEventListener('click', () => switchSide('pins'));
    $('btnSideTop').addEventListener('click', () => switchSide('top'));
    $('btnSideBottom').addEventListener('click', () => switchSide('bottom'));
    $('btnGenPins').addEventListener('click', () => switchSide('pins'));
    ['flipAxis', 'pinMargin', 'pinDepth', 'pinPeck', 'pinFeed'].forEach(id => {
      $(id).addEventListener('change', () => { saveCfg(); updateAlignmentPins(); if (state.pcbSide === 'pins') rebuild(); });
    });

    // Wegstr-style PCB Presets & 4-Stage Pipeline
    $('pcbPreset').addEventListener('change', () => {
      const k = $('pcbPreset').value;
      if (k !== 'custom') applyPreset(k);
    });
    $('stageBar').addEventListener('click', (e) => {
      const btn = e.target.closest('.stage-pill');
      if (!btn) return;
      const nextStage = btn.dataset.stage;
      if (state.sourceType && state.pcbSide !== 'pins') {
        state.stages[state.pcbStage] = snapshotCurrentLayer();
      }
      state.pcbStage = nextStage;
      if (state.pcbSide === 'pins') { state.pcbSide = 'top'; updateSideButtons(); }
      if (state.stages[nextStage]) {
        restoreLayer(state.stages[nextStage]);
      }
      updateStagePills();
      applyPreset(nextStage, true);
      toast(t('stageSwitched', { name: btn.textContent }), 'info');
    });

    // Smart Tool-Change Modal (M6)
    $('btnTcLift').addEventListener('click', () => {
      if (!requireConnected()) return;
      grbl.sendLine('G91 G0 Z20');
      grbl.sendLine('G90');
    });
    $('btnTcProbe').addEventListener('click', async () => {
      if (!requireConnected()) return;
      if (state.probing) return;
      saveCfg();
      state.probing = true;
      $('btnTcProbe').disabled = true;
      toast(t('probing'), 'info');
      try {
        const res = await grbl.probeZ(cfg.probeDepth, cfg.probeFeed);
        const plate = Number(cfg.probePlate) || 0;
        const retract = Math.max(0.5, Number(cfg.probeRetract) || 2);
        await grbl.sendCommand(`G10 L20 P1 Z${plate.toFixed(3)}`);
        await grbl.sendCommand(`G90 G0 Z${(plate + retract).toFixed(3)}`);
        toast(t('probeOk', { z: res.wpos.z.toFixed(3) }), 'ok', 5000);
      } catch (err) {
        toast(t('probeFail', { e: err.message || err }), 'error', 5000);
      } finally {
        state.probing = false;
        $('btnTcProbe').disabled = false;
      }
    });
    $('btnTcResume').addEventListener('click', () => {
      $('toolChangeModal').classList.add('hidden');
      grbl.resumeAfterToolChange();
    });
    $('btnTcAbort').addEventListener('click', () => {
      $('toolChangeModal').classList.add('hidden');
      grbl.stopJob();
    });

    // Top bar
    $('btnLang').addEventListener('click', () => CPS.i18n.toggle());
    $('baudSel').addEventListener('change', saveCfg);

    $('btnConnect').addEventListener('click', async () => {
      if (grbl.connected) {
        await grbl.disconnect();
      } else {
        try {
          $('connText').textContent = t('connecting');
          await grbl.connect(Number($('baudSel').value) || 115200);
        } catch (err) {
          updateConnUI();
          if (err && err.name !== 'NotFoundError') toast(err.message || String(err), 'error');
        }
      }
    });

    $('btnUnlock').addEventListener('click', () => {
      if (!grbl.connected) return toast(t('notConnected'), 'warn');
      grbl.sendLine('$X');
    });

    $('btnReturnZero').addEventListener('click', () => {
      if (!requireConnected()) return;
      if (cfg.penMode === 'servo') grbl.sendLine(`M3 S${Math.round(cfg.servoUp)}`);
      else grbl.sendLine(`G90 G0 Z${cfg.penUp}`);
      grbl.sendLine('G90 G0 X0 Y0');
    });

    $('btnEstop').addEventListener('click', () => {
      if (!grbl.connected) return;
      grbl.softReset();
      toast(t('jobEstop'), 'error', 5000);
    });

    // Jog mode tabs & step chips
    $('jogModeTabs').addEventListener('click', (e) => {
      const btn = e.target.closest('.tab');
      if (!btn) return;
      state.jogMode = btn.dataset.mode;
      $('jogModeTabs').querySelectorAll('.tab').forEach(b => b.classList.toggle('active', b === btn));
      $('stepSizes').classList.toggle('hidden', state.jogMode !== 'step');
    });
    $('stepSizes').addEventListener('click', (e) => {
      const ch = e.target.closest('.chip');
      if (!ch) return;
      state.jogStep = Number(ch.dataset.step) || 1;
      $('stepSizes').querySelectorAll('.chip').forEach(c => c.classList.toggle('active', c === ch));
    });

    // Jog buttons (continuous hold OR fixed step)
    document.querySelectorAll('.jog-btn').forEach(btn => {
      const axis = btn.dataset.axis;
      const dir = Number(btn.dataset.dir);
      const feed = () => axis === 'Z' ? (Number($('jogZFeed').value) || 400) : (Number($('jogXYFeed').value) || 2500);

      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        if (!requireConnected()) return;
        btn.classList.add('active');
        btn.setPointerCapture(e.pointerId);
        if (state.jogMode === 'step') {
          grbl.jogStep(axis, dir * state.jogStep, feed());
        } else {
          grbl.startContinuousJog(axis, dir, feed());
        }
      });
      const stop = () => {
        btn.classList.remove('active');
        if (state.jogMode === 'cont') grbl.stopJog();
      };
      btn.addEventListener('pointerup', stop);
      btn.addEventListener('pointercancel', stop);
    });

    // Keyboard jogging (arrow keys + PgUp/PgDn)
    window.addEventListener('keydown', (e) => {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;
      if (!grbl.connected || grbl.job.active) return;
      const map = { ArrowLeft: ['X', -1], ArrowRight: ['X', 1], ArrowUp: ['Y', 1], ArrowDown: ['Y', -1], PageUp: ['Z', 1], PageDown: ['Z', -1] };
      const m = map[e.key];
      if (!m) return;
      e.preventDefault();
      const [axis, dir] = m;
      const feed = axis === 'Z' ? (Number($('jogZFeed').value) || 400) : (Number($('jogXYFeed').value) || 2500);
      grbl.jogStep(axis, dir * state.jogStep, feed);
    });

    // Zero & Home buttons
    $('btnZeroAll').addEventListener('click', () => { if (requireConnected()) grbl.sendLine('G10 L20 P1 X0 Y0 Z0'); });
    $('btnZeroXY').addEventListener('click', () => { if (requireConnected()) grbl.sendLine('G10 L20 P1 X0 Y0'); });
    $('btnZeroZ').addEventListener('click', () => { if (requireConnected()) grbl.sendLine('G10 L20 P1 Z0'); });
    $('btnHome').addEventListener('click', () => { if (grbl.connected) grbl.sendLine('$H'); else toast(t('notConnected'), 'warn'); });

    // Calibration tabs
    $('calibTabs').addEventListener('click', (e) => {
      const btn = e.target.closest('.tab');
      if (!btn) return;
      $('calibTabs').querySelectorAll('.tab').forEach(b => b.classList.toggle('active', b === btn));
      ['tabPen', 'tabProbe', 'tabAxes', 'tabMachine'].forEach(id => $(id).classList.toggle('hidden', id !== btn.dataset.tab));
    });

    // Z-Probe & PCB Auto-Leveling
    function renderHeightMap() {
      const box = $('hmapGrid');
      const note = $('hmapNote');
      if (!state.heightMap) {
        box.innerHTML = '';
        note.className = 'note';
        note.textContent = t('hmapNone');
        return;
      }
      const { cols, rows, grid } = state.heightMap;
      let minZ = Infinity, maxZ = -Infinity;
      for (const row of grid) for (const v of row) {
        if (v < minZ) minZ = v;
        if (v > maxZ) maxZ = v;
      }
      const delta = maxZ - minZ;
      note.className = 'note ok';
      note.textContent = t('hmapDone', {
        n: cols * rows,
        min: minZ.toFixed(3),
        max: maxZ.toFixed(3),
        d: delta.toFixed(3)
      });
      box.style.gridTemplateColumns = `repeat(${cols}, 1fr)`;
      box.innerHTML = '';
      // Display top row (maxY) first so it matches physical board view
      for (let r = rows - 1; r >= 0; r--) {
        for (let c = 0; c < cols; c++) {
          const v = grid[r][c];
          const norm = delta > 1e-4 ? (v - minZ) / delta : 0.5;
          // Color from red/low (#FF3B5C) -> emerald (#00DC82) -> yellow/high (#FACC15)
          const hue = 135 - (1 - norm) * 60 + norm * 30;
          const cell = document.createElement('div');
          cell.className = 'hmap-cell';
          cell.style.background = `hsl(${Math.round(hue)}, 82%, 52%)`;
          cell.textContent = (v >= 0 ? '+' : '') + v.toFixed(2);
          box.appendChild(cell);
        }
      }
    }

    $('btnAutoProbe').addEventListener('click', async () => {
      if (!requireConnected()) return;
      if (grbl.job.active || state.probing) return toast(t('jobRunning'), 'warn');
      saveCfg();
      if (!confirm(t('confirmProbe'))) return;
      state.probing = true;
      $('btnAutoProbe').disabled = true;
      toast(t('probing'), 'info');
      try {
        const res = await grbl.probeZ(cfg.probeDepth, cfg.probeFeed);
        const plate = Number(cfg.probePlate) || 0;
        const retract = Math.max(0.5, Number(cfg.probeRetract) || 2);
        await grbl.sendCommand(`G10 L20 P1 Z${plate.toFixed(3)}`);
        await grbl.sendCommand(`G90 G0 Z${(plate + retract).toFixed(3)}`);
        toast(t('probeOk', { z: res.wpos.z.toFixed(3) }), 'ok', 5000);
      } catch (err) {
        toast(t('probeFail', { e: err.message || err }), 'error', 5000);
      } finally {
        state.probing = false;
        $('btnAutoProbe').disabled = false;
      }
    });

    $('btnScanMap').addEventListener('click', async () => {
      if (!requireConnected()) return;
      if (grbl.job.active || state.probing) return toast(t('jobRunning'), 'warn');
      if (!state.job || !state.job.stats.bounds) return toast(t('noFile'), 'warn');
      saveCfg();
      const b = state.job.stats.bounds;
      const cols = cfg.hmapCols, rows = cfg.hmapRows;
      const total = cols * rows;
      if (!confirm(t('confirmHmap', { n: total, gx: cols, gy: rows }))) return;

      state.probing = true;
      $('btnScanMap').disabled = true;
      $('btnAutoProbe').disabled = true;
      const retract = Math.max(0.5, Number(cfg.probeRetract) || 2);
      const grid = Array.from({ length: rows }, () => new Array(cols).fill(0));
      let count = 0;

      try {
        await grbl.sendCommand(`G90 G0 Z${retract.toFixed(3)}`);
        for (let r = 0; r < rows; r++) {
          const y = rows > 1 ? b.minY + (b.maxY - b.minY) * (r / (rows - 1)) : b.minY;
          const rev = r % 2 === 1;
          for (let ci = 0; ci < cols; ci++) {
            const c = rev ? (cols - 1 - ci) : ci;
            const x = cols > 1 ? b.minX + (b.maxX - b.minX) * (c / (cols - 1)) : b.minX;
            count++;
            $('hmapNote').textContent = t('hmapScanning', { a: count, b: total });
            await grbl.sendCommand(`G90 G0 X${x.toFixed(3)} Y${y.toFixed(3)}`);
            const res = await grbl.probeZ(cfg.probeDepth, cfg.probeFeed);
            grid[r][c] = res.wpos.z - (Number(cfg.probePlate) || 0);
            await grbl.sendCommand(`G90 G0 Z${retract.toFixed(3)}`);
          }
        }
        await grbl.sendCommand(`G90 G0 X${b.minX.toFixed(3)} Y${b.minY.toFixed(3)}`);
        state.heightMap = { minX: b.minX, minY: b.minY, maxX: b.maxX, maxY: b.maxY, cols, rows, grid };
        renderHeightMap();
        rebuild();
        toast(t('hmapDone', {
          n: total,
          min: Math.min(...grid.flat()).toFixed(3),
          max: Math.max(...grid.flat()).toFixed(3),
          d: (Math.max(...grid.flat()) - Math.min(...grid.flat())).toFixed(3)
        }), 'ok', 6000);
      } catch (err) {
        toast(t('probeFail', { e: err.message || err }), 'error', 6000);
      } finally {
        state.probing = false;
        $('btnScanMap').disabled = false;
        $('btnAutoProbe').disabled = false;
      }
    });

    $('btnClearMap').addEventListener('click', () => {
      state.heightMap = null;
      renderHeightMap();
      rebuild();
      toast(t('hmapCleared'), 'info');
    });

    ['probeDepth', 'probeFeed', 'probePlate', 'probeRetract', 'hmapCols', 'hmapRows'].forEach(id => {
      $(id).addEventListener('change', saveCfg);
    });
    $('applyHmap').addEventListener('change', () => { saveCfg(); rebuild(); });

    // Pen calibration
    $('penMode').addEventListener('change', () => { updatePenModeUI(); scheduleRebuild(); });
    $('capUp').addEventListener('click', () => { $('penUp').value = Number(grbl.wpos.z.toFixed(3)); saveCfg(); scheduleRebuild(); });
    $('capDown').addEventListener('click', () => { $('penDown').value = Number(grbl.wpos.z.toFixed(3)); saveCfg(); scheduleRebuild(); });
    $('saveUp').addEventListener('click', () => { saveCfg(); scheduleRebuild(); toast(t('penSaved', { up: cfg.penUp, down: cfg.penDown }), 'ok'); });
    $('saveDown').addEventListener('click', () => { saveCfg(); scheduleRebuild(); toast(t('penSaved', { up: cfg.penUp, down: cfg.penDown }), 'ok'); });
    $('testUp').addEventListener('click', () => { if (requireConnected()) grbl.sendLine(`G90 G0 Z${Number($('penUp').value)}`); });
    $('testDown').addEventListener('click', () => { if (requireConnected()) grbl.sendLine(`G90 G1 Z${Number($('penDown').value)} F${Number($('plungeFeed').value) || 400}`); });
    $('testServoUp').addEventListener('click', () => { if (requireConnected()) grbl.sendLine(`M3 S${Math.round(Number($('servoUp').value))}`); });
    $('testServoDown').addEventListener('click', () => { if (requireConnected()) grbl.sendLine(`M3 S${Math.round(Number($('servoDown').value))}`); });
    $('saveServo').addEventListener('click', () => { saveCfg(); scheduleRebuild(); toast(t('servoSaved', { up: cfg.servoUp, down: cfg.servoDown }), 'ok'); });

    // GRBL settings read/write
    $('btnReadSettings').addEventListener('click', () => {
      if (!grbl.connected) return toast(t('notConnected'), 'warn');
      grbl.sendLine('$$');
    });
    $('btnWriteSettings').addEventListener('click', () => {
      if (!grbl.connected) return toast(t('notConnected'), 'warn');
      if (!confirm(t('confirmWrite'))) return;
      const cmds = [];
      [100, 101, 102, 110, 111, 112, 120, 121, 122].forEach(k => {
        const v = Number($(`set${k}`).value);
        if (isFinite(v) && v > 0) cmds.push(`$${k}=${v}`);
      });
      const mask = ($('invX').checked ? 1 : 0) | ($('invY').checked ? 2 : 0) | ($('invZ').checked ? 4 : 0);
      cmds.push(`$3=${mask}`);
      cmds.forEach(c => grbl.sendLine(c));
      toast(t('settingsWritten'), 'ok');
    });

    // Steps/mm calibration wizard
    ['calAxis', 'calCmd', 'calMeas'].forEach(id => $(id).addEventListener('input', updateCalCalc));
    $('calMove').addEventListener('click', () => {
      if (!requireConnected()) return;
      const axes = ['X', 'Y', 'Z'];
      const ax = axes[Number($('calAxis').value)] || 'X';
      const dist = Number($('calCmd').value) || 50;
      const feed = ax === 'Z' ? (Number($('jogZFeed').value) || 400) : (Number($('jogXYFeed').value) || 1500);
      grbl.jogStep(ax, dist, feed);
    });
    $('calApply').addEventListener('click', () => {
      if (!grbl.connected) return toast(t('notConnected'), 'warn');
      const ax = Number($('calAxis').value);
      const cur = grbl.settings[100 + ax] || Number($(`set${100 + ax}`).value) || 0;
      const cmd = Number($('calCmd').value) || 0;
      const meas = Number($('calMeas').value) || 0;
      if (!(cur > 0 && cmd > 0 && meas > 0)) return toast(t('needSettings'), 'warn');
      const nw = Number((cur * cmd / meas).toFixed(3));
      $(`set${100 + ax}`).value = nw;
      grbl.sendLine(`$${100 + ax}=${nw}`);
      grbl.sendLine('$$');
      toast(`$${100 + ax}=${nw}`, 'ok');
    });

    // Console
    const sendConsole = () => {
      const val = $('consoleInput').value.trim();
      if (!val) return;
      if (!grbl.connected) return toast(t('notConnected'), 'warn');
      state.cmdHistory.unshift(val);
      state.cmdHistIdx = -1;
      $('consoleInput').value = '';
      if (val === '?') grbl.realtime('?');
      else grbl.sendLine(val);
    };
    $('btnSend').addEventListener('click', sendConsole);
    $('consoleInput').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') sendConsole();
      else if (e.key === 'ArrowUp' && state.cmdHistory.length) {
        state.cmdHistIdx = Math.min(state.cmdHistory.length - 1, state.cmdHistIdx + 1);
        $('consoleInput').value = state.cmdHistory[state.cmdHistIdx];
      } else if (e.key === 'ArrowDown') {
        state.cmdHistIdx = Math.max(-1, state.cmdHistIdx - 1);
        $('consoleInput').value = state.cmdHistIdx >= 0 ? state.cmdHistory[state.cmdHistIdx] : '';
      }
    });
    $('btnClearLog').addEventListener('click', () => { $('consoleLog').innerHTML = ''; });
    document.querySelectorAll('.quick .chip').forEach(ch => {
      ch.addEventListener('click', () => {
        if (!grbl.connected) return toast(t('notConnected'), 'warn');
        const c = ch.dataset.cmd;
        if (c === '?') grbl.realtime('?'); else grbl.sendLine(c);
      });
    });

    // Dropzone & file input (supports single file OR multi-file Auto-Sequence)
    const dz = $('dropZone');
    $('fileInput').addEventListener('change', (e) => { handleFiles(e.target.files); e.target.value = ''; });
    dz.addEventListener('dragover', (e) => { e.preventDefault(); dz.classList.add('drag'); });
    dz.addEventListener('dragleave', () => dz.classList.remove('drag'));
    dz.addEventListener('drop', (e) => {
      e.preventDefault(); dz.classList.remove('drag');
      if (e.dataTransfer.files.length) handleFiles(e.dataTransfer.files);
    });
    $('btnBatchNext').addEventListener('click', () => {
      if (state.batchIdx + 1 < state.batchQueue.length) {
        if (state.batchIdx >= 0) state.batchQueue[state.batchIdx].done = true;
        loadBatchStep(state.batchIdx + 1);
      }
    });
    $('btnBatchClear').addEventListener('click', () => {
      state.batchQueue = [];
      state.batchIdx = -1;
      renderBatchQueue();
    });

    // Live parameter changes
    ['traceMode', 'hatchOn', 'invertOn', 'targetWidth', 'drawFeed', 'hatchSpacing', 'passes',
      'offsetX', 'offsetY', 'flipY', 'mirrorX', 'optimize', 'penUp', 'penDown', 'servoUp',
      'servoDown', 'servoDelay', 'travelFeed', 'plungeFeed', 'spindleS', 'spindleOn', 'returnHome',
      'bedW', 'bedH', 'penWidth', 'jogXYFeed', 'jogZFeed'
    ].forEach(id => {
      const el = $(id);
      if (el) el.addEventListener('change', scheduleRebuild);
    });

    $('threshold').addEventListener('input', () => { $('thrVal').textContent = $('threshold').value; scheduleRebuild(); });
    $('smoothing').addEventListener('input', () => { $('smoothVal').textContent = Number($('smoothing').value).toFixed(1); scheduleRebuild(); });

    // Preview controls
    $('zoomIn').addEventListener('click', () => preview.zoomCenter(1.25));
    $('zoomOut').addEventListener('click', () => preview.zoomCenter(0.8));
    $('zoomFit').addEventListener('click', () => preview.fit());
    $('showTravel').addEventListener('change', () => { preview.showTravel = $('showTravel').checked; preview.draw(); });
    $('showBed').addEventListener('change', () => { preview.showBed = $('showBed').checked; preview.draw(); });
    $('showPenWidth').addEventListener('change', () => { preview.showPenWidth = $('showPenWidth').checked; preview.draw(); });

    // Downloads
    $('btnDlGcode').addEventListener('click', () => {
      if (!state.job) return toast(t('dlNone'), 'warn');
      const base = (state.fileName || 'drawing').replace(/\.[^.]+$/, '');
      downloadFile(base + '.gcode', state.job.text, 'text/plain');
    });
    $('btnDlSvg').addEventListener('click', () => {
      if (!state.mmPaths.length) return toast(t('dlNone'), 'warn');
      const base = (state.fileName || 'drawing').replace(/\.[^.]+$/, '');
      downloadFile(base + '.svg', CPS.gcode.toSVG(state.mmPaths, state.mmWidth, state.mmHeight), 'image/svg+xml');
    });

    // Job control buttons
    $('btnStart').addEventListener('click', () => {
      if (!state.job) return toast(t('noFile'), 'warn');
      if (!requireConnected()) return;
      if (grbl.job.active) return toast(t('jobRunning'), 'warn');
      const upStr = cfg.penMode === 'servo' ? `S${cfg.servoUp}` : `Z${cfg.penUp} mm`;
      const dnStr = cfg.penMode === 'servo' ? `S${cfg.servoDown}` : `Z${cfg.penDown} mm`;
      if (!confirm(t('confirmStart', { up: upStr, down: dnStr }))) return;
      preview.stopSimulation();
      preview.setCompleted(-1);
      $('progBar').style.width = '0%';
      grbl.startJob(state.job.lines, state.job.meta);
    });

    $('btnPause').addEventListener('click', () => { if (grbl.job.active) grbl.pauseJob(); else if (grbl.connected) grbl.feedHold(); });
    $('btnResume').addEventListener('click', () => { if (grbl.job.active) grbl.resumeJob(); else if (grbl.connected) grbl.cycleStart(); });
    $('btnStop').addEventListener('click', () => {
      if (grbl.job.active) grbl.stopJob();
      else if (grbl.connected) grbl.softReset();
    });

    $('btnFrame').addEventListener('click', () => {
      if (!state.job || !state.job.stats.bounds) return toast(t('noFile'), 'warn');
      if (!requireConnected()) return;
      const b = state.job.stats.bounds;
      toast(t('framing'), 'info');
      if (cfg.penMode === 'servo') grbl.sendLine(`M3 S${Math.round(cfg.servoUp)}`);
      else grbl.sendLine(`G90 G0 Z${cfg.penUp}`);
      grbl.sendLine(`G90 G0 X${b.minX.toFixed(2)} Y${b.minY.toFixed(2)}`);
      grbl.sendLine(`G1 X${b.maxX.toFixed(2)} Y${b.minY.toFixed(2)} F${cfg.travelFeed}`);
      grbl.sendLine(`G1 X${b.maxX.toFixed(2)} Y${b.maxY.toFixed(2)}`);
      grbl.sendLine(`G1 X${b.minX.toFixed(2)} Y${b.maxY.toFixed(2)}`);
      grbl.sendLine(`G1 X${b.minX.toFixed(2)} Y${b.minY.toFixed(2)}`);
    });

    $('btnSim').addEventListener('click', () => {
      if (!state.job) return toast(t('noFile'), 'warn');
      if (preview.simActive) {
        preview.stopSimulation();
        $('btnSim').querySelector('span').textContent = t('simulate');
      } else {
        $('btnSim').querySelector('span').textContent = t('stopSim');
        preview.startSimulation(() => {
          $('btnSim').querySelector('span').textContent = t('simulate');
          toast(t('simDone'), 'ok');
        });
      }
    });

    updateConnUI();
  }

  window.addEventListener('DOMContentLoaded', initUI);
})();
