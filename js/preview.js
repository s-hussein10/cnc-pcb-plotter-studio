/* CNC Plotter Studio — Interactive 2D Toolpath Preview Canvas */
window.CPS = window.CPS || {};

CPS.Preview = class Preview {
  constructor(canvas, cursorEl) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.cursorEl = cursorEl;

    this.segments = [];
    this.bounds = null;
    this.alignmentPins = null;
    this.completedSeg = -1;
    this.livePos = { x: 0, y: 0, z: 0 };
    this.bed = { w: 300, h: 180 };
    this.penWidth = 0.5;
    this.showTravel = true;
    this.showBed = true;
    this.showPenWidth = true;

    // View transform: screenX = ox + worldX * scale, screenY = oy - worldY * scale
    this.scale = 5;
    this.ox = 60;
    this.oy = 360;

    // Simulation state
    this.simActive = false;
    this._simRaf = null;
    this._simSeg = 0;

    this._bindEvents();
    this.resize();
  }

  _bindEvents() {
    let dragging = false, lx = 0, ly = 0;

    this.canvas.addEventListener('pointerdown', (e) => {
      dragging = true; lx = e.clientX; ly = e.clientY;
      this.canvas.classList.add('dragging');
      this.canvas.setPointerCapture(e.pointerId);
    });
    this.canvas.addEventListener('pointermove', (e) => {
      const rect = this.canvas.getBoundingClientRect();
      const sx = e.clientX - rect.left, sy = e.clientY - rect.top;
      if (dragging) {
        this.ox += e.clientX - lx;
        this.oy += e.clientY - ly;
        lx = e.clientX; ly = e.clientY;
        this.draw();
      }
      if (this.cursorEl) {
        const wx = (sx - this.ox) / this.scale;
        const wy = (this.oy - sy) / this.scale;
        this.cursorEl.textContent = `X ${wx.toFixed(2)}  Y ${wy.toFixed(2)} mm`;
      }
    });
    const endDrag = () => { dragging = false; this.canvas.classList.remove('dragging'); };
    this.canvas.addEventListener('pointerup', endDrag);
    this.canvas.addEventListener('pointercancel', endDrag);
    this.canvas.addEventListener('pointerleave', () => { if (this.cursorEl) this.cursorEl.textContent = ''; });

    this.canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      const rect = this.canvas.getBoundingClientRect();
      const sx = e.clientX - rect.left, sy = e.clientY - rect.top;
      const factor = e.deltaY < 0 ? 1.18 : 1 / 1.18;
      this.zoomAt(sx, sy, factor);
    }, { passive: false });

    new ResizeObserver(() => this.resize()).observe(this.canvas.parentElement);
  }

  resize() {
    const rect = this.canvas.parentElement.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    this.w = Math.max(100, rect.width);
    this.h = Math.max(100, rect.height);
    this.canvas.width = Math.round(this.w * dpr);
    this.canvas.height = Math.round(this.h * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.draw();
  }

  zoomAt(sx, sy, factor) {
    const newScale = Math.max(0.2, Math.min(200, this.scale * factor));
    const ratio = newScale / this.scale;
    this.ox = sx - (sx - this.ox) * ratio;
    this.oy = sy - (sy - this.oy) * ratio;
    this.scale = newScale;
    this.draw();
  }

  zoomCenter(factor) { this.zoomAt(this.w / 2, this.h / 2, factor); }

  setData(segments, bounds) {
    this.stopSimulation();
    this.segments = segments || [];
    this.bounds = bounds || null;
    this.completedSeg = -1;
    this.fit();
  }

  setCompleted(segIdx) {
    this.completedSeg = segIdx;
    this.draw();
  }

  setLivePos(x, y, z) {
    this.livePos = { x, y, z };
    this.draw();
  }

  fit() {
    let minX = 0, minY = 0, maxX = this.bed.w, maxY = this.bed.h;
    if (this.bounds && (this.bounds.w > 0 || this.bounds.h > 0)) {
      minX = Math.min(0, this.bounds.minX);
      minY = Math.min(0, this.bounds.minY);
      maxX = Math.max(this.bounds.maxX, minX + 10);
      maxY = Math.max(this.bounds.maxY, minY + 10);
    }
    const pad = 44;
    const bw = Math.max(1, maxX - minX);
    const bh = Math.max(1, maxY - minY);
    this.scale = Math.min((this.w - pad * 2) / bw, (this.h - pad * 2) / bh);
    this.ox = (this.w - bw * this.scale) / 2 - minX * this.scale;
    this.oy = (this.h + bh * this.scale) / 2 + minY * this.scale;
    this.draw();
  }

  startSimulation(onDone) {
    if (!this.segments.length) return;
    this.stopSimulation();
    this.simActive = true;
    this._simSeg = 0;
    const total = this.segments.length;
    const stepPerFrame = Math.max(1, Math.ceil(total / 300)); // ~5s animation

    const tick = () => {
      if (!this.simActive) return;
      this._simSeg = Math.min(total - 1, this._simSeg + stepPerFrame);
      this.completedSeg = this._simSeg;
      const seg = this.segments[this._simSeg];
      if (seg) this.livePos = { x: seg.x2, y: seg.y2, z: seg.type === 'draw' ? 0 : 2 };
      this.draw();
      if (this._simSeg >= total - 1) {
        this.simActive = false;
        if (onDone) onDone();
      } else {
        this._simRaf = requestAnimationFrame(tick);
      }
    };
    this._simRaf = requestAnimationFrame(tick);
  }

  stopSimulation() {
    this.simActive = false;
    if (this._simRaf) { cancelAnimationFrame(this._simRaf); this._simRaf = null; }
  }

  toScreen(x, y) { return [this.ox + x * this.scale, this.oy - y * this.scale]; }

  draw() {
    const ctx = this.ctx;
    if (!ctx) return;
    ctx.clearRect(0, 0, this.w, this.h);

    // Background
    ctx.fillStyle = '#090C0B';
    ctx.fillRect(0, 0, this.w, this.h);

    this._drawGrid(ctx);
    if (this.showBed) this._drawBed(ctx);
    this._drawAxes(ctx);
    this._drawPaths(ctx);
    if (this.alignmentPins && this.alignmentPins.length) this._drawPins(ctx);
    this._drawLivePen(ctx);
  }

  _drawPins(ctx) {
    ctx.save();
    for (const p of this.alignmentPins) {
      const [px, py] = this.toScreen(p.x, p.y);
      const r = Math.max(5, 1.6 * this.scale);
      ctx.strokeStyle = '#FACC15';
      ctx.fillStyle = 'rgba(250, 204, 21, 0.16)';
      ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.arc(px, py, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(px - r - 4, py); ctx.lineTo(px + r + 4, py);
      ctx.moveTo(px, py - r - 4); ctx.lineTo(px, py + r + 4);
      ctx.stroke();
      ctx.fillStyle = '#FACC15';
      ctx.font = 'bold 11px monospace';
      ctx.fillText(`${p.label} (${p.x.toFixed(1)}, ${p.y.toFixed(1)})`, px + r + 6, py - 4);
    }
    ctx.restore();
  }

  _drawGrid(ctx) {
    // Choose nice grid step in mm
    const targetPx = 40;
    const rawMm = targetPx / this.scale;
    const pow = Math.pow(10, Math.floor(Math.log10(rawMm)));
    let step = pow;
    if (rawMm / pow > 5) step = 10 * pow;
    else if (rawMm / pow > 2) step = 5 * pow;
    else if (rawMm / pow > 1) step = 2 * pow;

    const minX = -this.ox / this.scale;
    const maxX = (this.w - this.ox) / this.scale;
    const minY = (this.oy - this.h) / this.scale;
    const maxY = this.oy / this.scale;

    ctx.strokeStyle = 'rgba(30, 43, 38, 0.75)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = Math.floor(minX / step) * step; x <= maxX; x += step) {
      const sx = Math.round(this.ox + x * this.scale) + 0.5;
      ctx.moveTo(sx, 0); ctx.lineTo(sx, this.h);
    }
    for (let y = Math.floor(minY / step) * step; y <= maxY; y += step) {
      const sy = Math.round(this.oy - y * this.scale) + 0.5;
      ctx.moveTo(0, sy); ctx.lineTo(this.w, sy);
    }
    ctx.stroke();
  }

  _drawBed(ctx) {
    const [x0, y0] = this.toScreen(0, this.bed.h);
    const bw = this.bed.w * this.scale;
    const bh = this.bed.h * this.scale;
    ctx.save();
    ctx.strokeStyle = 'rgba(0, 220, 130, 0.35)';
    ctx.setLineDash([6, 4]);
    ctx.lineWidth = 1.2;
    ctx.strokeRect(x0, y0, bw, bh);
    ctx.fillStyle = 'rgba(132, 153, 143, 0.75)';
    ctx.font = '11px monospace';
    ctx.fillText(`Bed ${this.bed.w}×${this.bed.h} mm`, x0 + 6, y0 + 14);
    ctx.restore();
  }

  _drawAxes(ctx) {
    const [ox, oy] = this.toScreen(0, 0);
    // X axis
    ctx.strokeStyle = 'rgba(255, 59, 92, 0.55)';
    ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(0, oy); ctx.lineTo(this.w, oy); ctx.stroke();
    // Y axis
    ctx.strokeStyle = 'rgba(0, 220, 130, 0.55)';
    ctx.beginPath(); ctx.moveTo(ox, 0); ctx.lineTo(ox, this.h); ctx.stroke();

    // Origin dot
    ctx.fillStyle = '#E6F2EC';
    ctx.beginPath(); ctx.arc(ox, oy, 3.5, 0, Math.PI * 2); ctx.fill();
    ctx.font = '11px monospace';
    ctx.fillStyle = '#84998F';
    ctx.fillText('(0,0)', ox + 6, oy - 6);
  }

  _drawPaths(ctx) {
    if (!this.segments.length) return;
    const drawW = this.showPenWidth ? Math.max(1.2, this.penWidth * this.scale) : 1.5;

    // 1. Travel paths (dashed muted)
    if (this.showTravel) {
      ctx.save();
      ctx.strokeStyle = 'rgba(132, 153, 143, 0.38)';
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      for (const s of this.segments) {
        if (s.type !== 'travel') continue;
        const [x1, y1] = this.toScreen(s.x1, s.y1);
        const [x2, y2] = this.toScreen(s.x2, s.y2);
        ctx.moveTo(x1, y1); ctx.lineTo(x2, y2);
      }
      ctx.stroke();
      ctx.restore();
    }

    // 2. Remaining draw paths (PCB Emerald neon)
    ctx.save();
    ctx.strokeStyle = '#00DC82';
    ctx.lineWidth = drawW;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    for (let i = Math.max(0, this.completedSeg + 1); i < this.segments.length; i++) {
      const s = this.segments[i];
      if (s.type !== 'draw') continue;
      const [x1, y1] = this.toScreen(s.x1, s.y1);
      const [x2, y2] = this.toScreen(s.x2, s.y2);
      ctx.moveTo(x1, y1); ctx.lineTo(x2, y2);
    }
    ctx.stroke();

    // 3. Completed draw paths (vivid yellow)
    if (this.completedSeg >= 0) {
      ctx.strokeStyle = '#FACC15';
      ctx.beginPath();
      const end = Math.min(this.completedSeg, this.segments.length - 1);
      for (let i = 0; i <= end; i++) {
        const s = this.segments[i];
        if (s.type !== 'draw') continue;
        const [x1, y1] = this.toScreen(s.x1, s.y1);
        const [x2, y2] = this.toScreen(s.x2, s.y2);
        ctx.moveTo(x1, y1); ctx.lineTo(x2, y2);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  _drawLivePen(ctx) {
    const [px, py] = this.toScreen(this.livePos.x, this.livePos.y);
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 59, 92, 0.5)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(px - 10, py); ctx.lineTo(px + 10, py);
    ctx.moveTo(px, py - 10); ctx.lineTo(px, py + 10);
    ctx.stroke();

    ctx.fillStyle = '#FF3B5C';
    ctx.beginPath(); ctx.arc(px, py, 4.5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();
  }
};
