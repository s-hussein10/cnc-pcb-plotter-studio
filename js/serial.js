/* CNC Plotter Studio — Web Serial transport */
window.CPS = window.CPS || {};

CPS.SerialPort = class SerialPort {
  constructor() {
    this.port = null;
    this.reader = null;
    this.writer = null;
    this.connected = false;
    this.baudRate = 115200;
    this._buf = '';
    this._closing = false;
    this._writeChain = Promise.resolve();
    this.onLine = () => {};
    this.onDisconnect = () => {};
    this.onError = () => {};
  }

  static isSupported() {
    return typeof navigator !== 'undefined' && 'serial' in navigator;
  }

  async connect(baudRate = 115200) {
    if (!SerialPort.isSupported()) throw new Error('Web Serial API not supported');
    this.baudRate = Number(baudRate) || 115200;
    this._closing = false;
    this._buf = '';

    this.port = await navigator.serial.requestPort();
    await this.port.open({ baudRate: this.baudRate });

    this.writer = this.port.writable.getWriter();
    this.reader = this.port.readable.getReader();
    this.connected = true;

    this._onPortDisconnect = () => {
      if (!this._closing) this._handleUnexpectedClose();
    };
    this.port.addEventListener('disconnect', this._onPortDisconnect);

    this._readLoop();
  }

  async _readLoop() {
    const decoder = new TextDecoder();
    try {
      while (this.connected && this.reader) {
        const { value, done } = await this.reader.read();
        if (done) break;
        if (value) {
          this._buf += decoder.decode(value, { stream: true });
          let idx;
          while ((idx = this._buf.search(/\r\n|\n|\r/)) !== -1) {
            const line = this._buf.slice(0, idx);
            const sep = this._buf[idx] === '\r' && this._buf[idx + 1] === '\n' ? 2 : 1;
            this._buf = this._buf.slice(idx + sep);
            if (line.length) this.onLine(line);
          }
        }
      }
    } catch (err) {
      if (!this._closing) {
        this.onError(err);
        this._handleUnexpectedClose();
      }
    }
  }

  async _handleUnexpectedClose() {
    const was = this.connected;
    await this.disconnect(true);
    if (was) this.onDisconnect(true);
  }

  writeRaw(bytes) {
    if (!this.connected || !this.writer) return Promise.resolve();
    const data = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    this._writeChain = this._writeChain.then(() => {
      if (!this.connected || !this.writer) return;
      return this.writer.write(data);
    }).catch(err => {
      if (!this._closing) this.onError(err);
    });
    return this._writeChain;
  }

  writeLine(text) {
    const enc = new TextEncoder();
    return this.writeRaw(enc.encode(text + '\n'));
  }

  async disconnect(silent = false) {
    this._closing = true;
    const was = this.connected;
    this.connected = false;
    try {
      if (this.port && this._onPortDisconnect) {
        this.port.removeEventListener('disconnect', this._onPortDisconnect);
      }
    } catch {}
    try { if (this.reader) { await this.reader.cancel(); this.reader.releaseLock(); } } catch {}
    try { if (this.writer) { this.writer.releaseLock(); } } catch {}
    try { if (this.port) { await this.port.close(); } } catch {}
    this.reader = null;
    this.writer = null;
    this.port = null;
    this._buf = '';
    if (was && !silent) this.onDisconnect(false);
  }
};
