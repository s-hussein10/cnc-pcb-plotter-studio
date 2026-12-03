/* CNC Plotter Studio — GRBL 1.1h controller & streaming engine */
window.CPS = window.CPS || {};

CPS.GRBL = class GRBL {
  constructor() {
    this.serial = new CPS.SerialPort();
    this.connected = false;
    this.ready = false;
    this.version = '';
    this.state = 'Disconnected';
    this.mpos = { x: 0, y: 0, z: 0 };
    this.wco = { x: 0, y: 0, z: 0 };
    this.wpos = { x: 0, y: 0, z: 0 };
    this.pins = '';
    this.probeTriggered = false;
    this.lastProbe = null;
    this.settings = {};

    // Character-counting streaming protocol (GRBL RX buffer = 128 bytes)
    this.RX_BUFFER_SIZE = 120;
    this._inFlight = [];      // [{ len, line, isJob, jobIdx, onOk, onErr }]
    this._inFlightBytes = 0;
    this._cmdQueue = [];      // [{ line, onOk, onErr }]
    this._probeWaiter = null;

    // Job state
    this.job = {
      active: false,
      paused: false,
      lines: [],
      nextIdx: 0,
      doneCount: 0,
      startTime: 0,
      meta: []
    };

    // Status polling
    this._pollTimer = null;
    this._jogTimer = null;

    // Callbacks
    this.onLog = () => {};
    this.onStatus = () => {};
    this.onConnect = () => {};
    this.onDisconnect = () => {};
    this.onSettings = () => {};
    this.onJobProgress = () => {};
    this.onJobEnd = () => {};
    this.onError = () => {};
    this.onAlarm = () => {};
    this.onProbe = () => {};
    this.onToolChange = () => {};

    this.serial.onLine = (line) => this._handleLine(line);
    this.serial.onDisconnect = (unexpected) => this._handleDisconnect(unexpected);
    this.serial.onError = (err) => this.onError(String(err.message || err));
  }

  static ERRORS = {
    1: 'G-code words consist of a letter and a value. Letter was not found.',
    2: 'Numeric value format is not valid or missing.',
    3: 'Grbl "$" system command was not recognized.',
    4: 'Negative value received for an expected positive value.',
    5: 'Homing cycle is not enabled via settings ($22=1).',
    6: 'Minimum step pulse time must be > 3usec.',
    7: 'EEPROM read failed. Reset and restored to default values.',
    8: 'Grbl "$" command cannot be used unless Grbl is IDLE.',
    9: 'G-code locked out during alarm or jog state.',
    10: 'Soft limits cannot be enabled without homing also enabled.',
    11: 'Max characters per line exceeded.',
    12: 'Step rate exceeds maximum supported (30kHz).',
    13: 'Safety door detected as opened.',
    14: 'Build info or startup line exceeded EEPROM line length limit.',
    15: 'Jog target exceeds machine travel. Command ignored.',
    16: 'Jog command with no "=" or contains prohibited g-code.',
    20: 'Unsupported or invalid g-code command.',
    21: 'More than one g-code command from same modal group.',
    22: 'Feed rate has not yet been set or is undefined.',
    23: 'G-code command requires an integer value.',
    24: 'Two G-code commands that both require the use of XYZ axis words.',
    25: 'A G-code word was repeated in the block.',
    26: 'A G-code command implicitly or explicitly requires XYZ axis words.',
    27: 'N line number value is not within the valid range.',
    28: 'A G-code command was sent, but is missing some required P or L value words.',
    29: 'Grbl supports six work coordinate systems G54-G59.',
    30: 'The G53 G-code command requires either a G0 seek or G1 feed motion mode.',
    31: 'There are unused axis words in the block and G80 motion mode cancel is active.',
    32: 'A G2 or G3 arc was commanded but there are no XYZ axis words.',
    33: 'The motion command has an invalid target.',
    34: 'A G2 or G3 arc calculation failed.',
    35: 'A G2 or G3 arc is missing I, J, or K offset.',
    36: 'There are unused leftover G-code words.',
    37: 'The G43.1 dynamic tool length offset command cannot apply to an axis other than Z.'
  };

  static ALARMS = {
    1: 'ALARM 1: Hard limit triggered. Machine position likely lost. Re-home recommended.',
    2: 'ALARM 2: G-code motion target exceeds machine travel (Soft limit).',
    3: 'ALARM 3: Reset while in motion. Grbl cannot guarantee position.',
    4: 'ALARM 4: Probe fail. The probe is not in the expected initial state.',
    5: 'ALARM 5: Probe fail. Probe did not contact workpiece.',
    6: 'ALARM 6: Homing fail. Reset during active homing cycle.',
    7: 'ALARM 7: Homing fail. Safety door was opened during active homing cycle.',
    8: 'ALARM 8: Homing fail. Cycle failed to clear limit switch.',
    9: 'ALARM 9: Homing fail. Could not find limit switch within search distance.'
  };

  async connect(baudRate = 115200) {
    await this.serial.connect(baudRate);
    this.connected = true;
    this.ready = false;
    this.state = 'Idle';
    this._inFlight = [];
    this._inFlightBytes = 0;
    this._cmdQueue = [];
    this.onConnect(baudRate);

    // Start polling status every 150ms
    this._pollTimer = setInterval(() => {
      if (this.connected) this.realtime('?');
    }, 150);

    // Wake up GRBL if it didn't auto-reset on DTR
    setTimeout(() => {
      if (this.connected && !this.ready) {
        this.realtime('?');
        this.sendLine('$$');
      }
    }, 1800);
  }

  async disconnect() {
    this._stopPolling();
    this.stopJog();
    if (this.job.active) {
      this.job.active = false;
      this.onJobEnd('disconnected');
    }
    await this.serial.disconnect();
    this.connected = false;
    this.ready = false;
    this.state = 'Disconnected';
    this.onDisconnect(false);
  }

  _handleDisconnect(unexpected) {
    this._stopPolling();
    this.stopJog();
    this.connected = false;
    this.ready = false;
    this.state = 'Disconnected';
    if (this.job.active) {
      this.job.active = false;
      this.onJobEnd('disconnected');
    }
    this.onDisconnect(unexpected);
  }

  _stopPolling() {
    if (this._pollTimer) { clearInterval(this._pollTimer); this._pollTimer = null; }
  }

  realtime(cmd) {
    if (!this.connected) return;
    if (typeof cmd === 'number') {
      this.serial.writeRaw([cmd]);
    } else {
      this.serial.writeRaw([cmd.charCodeAt(0)]);
    }
  }

  feedHold() { this.realtime('!'); if (this.job.active) this.job.paused = true; }
  cycleStart() { this.realtime('~'); if (this.job.active) this.job.paused = false; }
  jogCancel() { this.realtime(0x85); }

  softReset() {
    this.stopJog();
    if (this._probeWaiter) {
      this._probeWaiter.reject(new Error('Reset during probe'));
      this._probeWaiter = null;
    }
    this._inFlight.forEach(it => { if (it.onErr) it.onErr(new Error('Reset')); });
    this._cmdQueue.forEach(it => { if (it.onErr) it.onErr(new Error('Reset')); });
    this._inFlight = [];
    this._inFlightBytes = 0;
    this._cmdQueue = [];
    if (this.job.active) {
      this.job.active = false;
      this.job.paused = false;
      this.onJobEnd('stopped');
    }
    this.realtime(0x18);
    this.onLog('tx', '[CTRL-X Soft Reset]');
  }

  sendLine(line) {
    if (!this.connected) return;
    const clean = line.trim();
    if (!clean) return;
    this._cmdQueue.push({ line: clean });
    this._pump();
  }

  sendCommand(line) {
    return new Promise((resolve, reject) => {
      if (!this.connected) return reject(new Error('Not connected'));
      const clean = line.trim();
      if (!clean) return resolve();
      this._cmdQueue.push({ line: clean, onOk: resolve, onErr: reject });
      this._pump();
    });
  }

  /** Run a single GRBL G38.2 Z-probe and resolve with { mpos, wpos, ok }. */
  probeZ(maxDepth = 15, feed = 40) {
    return new Promise((resolve, reject) => {
      if (!this.connected) return reject(new Error('Not connected'));
      if (this._probeWaiter) return reject(new Error('Probe already active'));
      const timer = setTimeout(() => {
        if (this._probeWaiter) {
          this._probeWaiter = null;
          reject(new Error('Probe timed out'));
        }
      }, 60000);
      this._probeWaiter = {
        resolve: (res) => { clearTimeout(timer); resolve(res); },
        reject: (err) => { clearTimeout(timer); reject(err); }
      };
      const d = Math.abs(Number(maxDepth) || 15).toFixed(3);
      const f = Math.max(5, Math.round(Number(feed) || 40));
      this._cmdQueue.push({
        line: `G38.2 G91 Z-${d} F${f}`,
        onErr: (err) => {
          if (this._probeWaiter) {
            const w = this._probeWaiter;
            this._probeWaiter = null;
            w.reject(err);
          }
        }
      });
      this._cmdQueue.push({ line: 'G90' });
      this._pump();
    });
  }

  // ---- Jogging ----
  jogStep(axis, dist, feed) {
    if (!this.connected) return;
    const cmd = `$J=G91 G21 ${axis}${dist.toFixed(3)} F${Math.round(feed)}`;
    this.sendLine(cmd);
  }

  startContinuousJog(axis, dir, feed) {
    this.stopJog();
    if (!this.connected) return;
    const dt = 0.08; // 80ms increments
    const step = Math.max(0.05, (feed / 60) * dt);
    const sendTick = () => {
      if (!this.connected) return this.stopJog();
      // Only queue if buffer has room so stop is responsive
      if (this._inFlight.length < 4) {
        const cmd = `$J=G91 G21 ${axis}${(dir * step).toFixed(3)} F${Math.round(feed)}`;
        this._sendImmediate(cmd, false, -1, true);
      }
    };
    sendTick();
    this._jogTimer = setInterval(sendTick, 60);
  }

  stopJog() {
    if (this._jogTimer) {
      clearInterval(this._jogTimer);
      this._jogTimer = null;
      if (this.connected) this.jogCancel();
    }
  }

  // ---- Job streaming ----
  startJob(lines, meta = []) {
    if (!this.connected || this.job.active) return false;
    const filtered = [];
    const filteredMeta = [];
    const rawComments = [];
    for (let i = 0; i < lines.length; i++) {
      const orig = lines[i];
      const commentMatch = /(?:;|\()(.*?)(?:\)|$)/.exec(orig);
      const comment = commentMatch ? commentMatch[1].trim() : '';
      const s = orig.replace(/;.*$/, '').replace(/\(.*?\)/g, '').trim();
      if (s.length) {
        filtered.push(s);
        filteredMeta.push(meta[i] || null);
        rawComments.push(comment);
      }
    }
    if (!filtered.length) return false;
    this.job = {
      active: true,
      paused: false,
      waitingToolChange: false,
      lines: filtered,
      meta: filteredMeta,
      comments: rawComments,
      nextIdx: 0,
      doneCount: 0,
      startTime: Date.now()
    };
    this._pump();
    return true;
  }

  resumeAfterToolChange() {
    if (!this.job.active || !this.job.waitingToolChange) return;
    this.job.waitingToolChange = false;
    this.job.paused = false;
    this._pump();
  }

  pauseJob() {
    if (!this.job.active) return;
    this.job.paused = true;
    this.feedHold();
  }

  resumeJob() {
    if (!this.job.active) return;
    this.job.paused = false;
    this.cycleStart();
    this._pump();
  }

  stopJob() {
    if (!this.job.active) return;
    this.feedHold();
    setTimeout(() => {
      this.softReset();
    }, 120);
  }

  _sendImmediate(line, isJob, jobIdx, quiet = false, onOk = null, onErr = null) {
    const len = line.length + 1;
    this._inFlight.push({ len, line, isJob, jobIdx, onOk, onErr });
    this._inFlightBytes += len;
    this.serial.writeLine(line);
    if (!quiet) this.onLog('tx', '> ' + line);
  }

  _pump() {
    if (!this.connected) return;
    // Interactive commands take priority when no job is active
    while (this._cmdQueue.length) {
      const next = this._cmdQueue[0];
      const len = next.line.length + 1;
      if (this._inFlightBytes + len > this.RX_BUFFER_SIZE) break;
      this._cmdQueue.shift();
      this._sendImmediate(next.line, false, -1, false, next.onOk, next.onErr);
    }

    if (this.job.active && !this.job.paused && !this.job.waitingToolChange) {
      while (this.job.nextIdx < this.job.lines.length) {
        const next = this.job.lines[this.job.nextIdx];
        // Intercept M6 / M06 tool change (GRBL doesn't execute M6 natively)
        if (/\bM0?6\b/i.test(next)) {
          // Wait until in-flight commands finish draining before prompting tool change
          if (this._inFlight.length > 0) break;
          const idx = this.job.nextIdx++;
          this.job.doneCount++;
          this.job.waitingToolChange = true;
          this.job.paused = true;
          const info = (this.job.comments && this.job.comments[idx]) || next;
          this.onLog('info', `[TOOL CHANGE] ${info}`);
          this.onToolChange({ cmd: next, info, lineIdx: idx });
          break;
        }
        const len = next.length + 1;
        if (this._inFlightBytes + len > this.RX_BUFFER_SIZE) break;
        const idx = this.job.nextIdx++;
        this._sendImmediate(next, true, idx, true);
      }
    }
  }

  _handleLine(line) {
    const s = line.trim();
    if (!s) return;

    // 1. Real-time status report <Idle|MPos:0.000,0.000,0.000|...>
    if (s.startsWith('<') && s.endsWith('>')) {
      this._parseStatus(s);
      return;
    }

    // 2. Welcome / reset banner: Grbl 1.1h ['$' for help]
    if (/^Grbl\s+/i.test(s)) {
      this.version = s;
      this.ready = true;
      this._inFlight = [];
      this._inFlightBytes = 0;
      this.onLog('info', s);
      if (this.job.active) {
        this.job.active = false;
        this.onJobEnd('reset');
      }
      // Auto-read settings once connected
      setTimeout(() => { if (this.connected) this.sendLine('$$'); }, 300);
      return;
    }

    // 3. ok
    if (s === 'ok') {
      const item = this._inFlight.shift();
      if (item) {
        this._inFlightBytes = Math.max(0, this._inFlightBytes - item.len);
        if (item.onOk) item.onOk();
        if (item.isJob && this.job.active) {
          this.job.doneCount++;
          this.onJobProgress(this.job.doneCount, this.job.lines.length, this.job.meta[item.jobIdx], this.job.startTime);
          if (this.job.doneCount >= this.job.lines.length) {
            this.job.active = false;
            this.onJobEnd('done');
          }
        } else {
          this.onLog('ok', 'ok');
        }
      }
      this._pump();
      return;
    }

    // 4. error:N
    const errMatch = /^error:(\d+)/i.exec(s);
    if (errMatch) {
      const code = Number(errMatch[1]);
      const item = this._inFlight.shift();
      if (item) this._inFlightBytes = Math.max(0, this._inFlightBytes - item.len);
      const desc = GRBL.ERRORS[code] || s;
      const msg = `error:${code} — ${desc}`;
      this.onLog('err', msg + (item ? `  [${item.line}]` : ''));
      this.onError(msg, item ? item.line : '');
      if (item && item.onErr) item.onErr(new Error(msg));
      this._pump();
      return;
    }

    // 5. ALARM:N
    const alarmMatch = /^ALARM:(\d+)/i.exec(s);
    if (alarmMatch) {
      const code = Number(alarmMatch[1]);
      const desc = GRBL.ALARMS[code] || s;
      this.state = 'Alarm';
      this.onLog('alarm', desc);
      this.onAlarm(desc);
      if (this._probeWaiter) {
        const w = this._probeWaiter;
        this._probeWaiter = null;
        w.reject(new Error(desc));
      }
      if (this.job.active) {
        this.job.active = false;
        this.onJobEnd('alarm');
      }
      this.onStatus(this._snapshot());
      return;
    }

    // 5b. Probe result [PRB:x,y,z:ok]
    const prbMatch = /^\[PRB:([-+]?\d*\.?\d+),([-+]?\d*\.?\d+),([-+]?\d*\.?\d+):(\d)\]/.exec(s);
    if (prbMatch) {
      const mx = Number(prbMatch[1]), my = Number(prbMatch[2]), mz = Number(prbMatch[3]);
      const ok = prbMatch[4] === '1';
      const res = {
        ok,
        mpos: { x: mx, y: my, z: mz },
        wpos: { x: mx - this.wco.x, y: my - this.wco.y, z: mz - this.wco.z }
      };
      this.lastProbe = res;
      this.onLog('info', s);
      this.onProbe(res);
      if (this._probeWaiter) {
        const w = this._probeWaiter;
        this._probeWaiter = null;
        if (ok) w.resolve(res);
        else w.reject(new Error('Probe did not contact workpiece'));
      }
      return;
    }

    // 6. Setting line $100=400.000
    const setMatch = /^\$(\d+)=([-+]?\d*\.?\d+)/.exec(s);
    if (setMatch) {
      this.settings[Number(setMatch[1])] = Number(setMatch[2]);
      this.onLog('rx', s);
      this.onSettings(this.settings);
      return;
    }

    // 7. Other feedback [MSG:...] etc.
    this.onLog('rx', s);
  }

  _parseStatus(raw) {
    const inner = raw.slice(1, -1);
    const parts = inner.split('|');
    const mainState = parts[0].split(':')[0]; // e.g., Hold:0 -> Hold
    this.state = mainState;

    let hasMPos = false, hasWPos = false;
    let pins = '';
    for (let i = 1; i < parts.length; i++) {
      const p = parts[i];
      if (p.startsWith('MPos:')) {
        const [x, y, z] = p.slice(5).split(',').map(Number);
        this.mpos = { x: x || 0, y: y || 0, z: z || 0 };
        hasMPos = true;
      } else if (p.startsWith('WPos:')) {
        const [x, y, z] = p.slice(5).split(',').map(Number);
        this.wpos = { x: x || 0, y: y || 0, z: z || 0 };
        hasWPos = true;
      } else if (p.startsWith('WCO:')) {
        const [x, y, z] = p.slice(4).split(',').map(Number);
        this.wco = { x: x || 0, y: y || 0, z: z || 0 };
      } else if (p.startsWith('Pn:')) {
        pins = p.slice(3);
      }
    }
    this.pins = pins;
    this.probeTriggered = pins.includes('P');

    if (hasMPos && !hasWPos) {
      this.wpos = {
        x: this.mpos.x - this.wco.x,
        y: this.mpos.y - this.wco.y,
        z: this.mpos.z - this.wco.z
      };
    } else if (hasWPos && !hasMPos) {
      this.mpos = {
        x: this.wpos.x + this.wco.x,
        y: this.wpos.y + this.wco.y,
        z: this.wpos.z + this.wco.z
      };
    }

    this.onStatus(this._snapshot(), raw);
  }

  _snapshot() {
    return {
      connected: this.connected,
      state: this.state,
      mpos: { ...this.mpos },
      wpos: { ...this.wpos },
      wco: { ...this.wco },
      pins: this.pins,
      probeTriggered: this.probeTriggered
    };
  }
};
