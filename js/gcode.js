/* CNC Plotter Studio — G-code generator, G-code parser, and SVG exporter */
window.CPS = window.CPS || {};

CPS.gcode = (function () {
  const fmt = (n) => Number(n.toFixed(3)).toString();

  /**
   * Transform raw paths (in SVG or pixel units) into machine mm coordinates:
   * - Normalize to (0,0)
   * - Scale so width == targetWidth
   * - Flip Y (image/SVG Y-down -> CNC Y-up)
   * - Optional Mirror X (for bottom copper PCB)
   * - Apply offsetX, offsetY
   * - Optional optimize & joinTouching
   */
  function layoutPaths(rawPaths, opts) {
    const b = CPS.geom.bounds(rawPaths);
    if (!b || (b.w === 0 && b.h === 0)) return { paths: [], width: 0, height: 0, bounds: null };

    const targetW = Math.max(0.5, Number(opts.targetWidth) || 50);
    const scale = b.w > 0 ? (targetW / b.w) : (targetW / b.h);
    const outW = b.w * scale;
    const outH = b.h * scale;
    const flipY = !!opts.flipY;
    const mirrorX = !!opts.mirrorX;
    const ox = Number(opts.offsetX) || 0;
    const oy = Number(opts.offsetY) || 0;

    let paths = rawPaths.map(p => p.map(([x, y]) => {
      let nx = (x - b.minX) * scale;
      let ny = (y - b.minY) * scale;
      if (flipY) ny = outH - ny;
      if (mirrorX) nx = outW - nx;
      return [nx + ox, ny + oy];
    })).filter(p => p.length >= 2);

    if (opts.optimize) {
      paths = CPS.geom.optimize(paths, [ox, oy]);
      paths = CPS.geom.joinTouching(paths, 0.03);
    }

    return { paths, width: outW, height: outH, bounds: CPS.geom.bounds(paths) };
  }

  /**
   * Build GRBL 1.1h G-code + segment list (for preview & live progress).
   * Segment: { type: 'draw'|'travel', x1, y1, x2, y2, lineIdx }
   */
  function generate(paths, opts) {
    const lines = [];
    const meta = [];     // parallel to lines: segment index completed by this line
    const segments = [];

    const penMode = opts.penMode || 'z';
    const penUp = Number(opts.penUp);
    const penDown = Number(opts.penDown);
    const servoUp = Number(opts.servoUp) || 0;
    const servoDown = Number(opts.servoDown) || 90;
    const servoDelay = Math.max(0, Number(opts.servoDelay) || 0) / 1000;
    const drawFeed = Math.max(10, Number(opts.drawFeed) || 1200);
    const travelFeed = Math.max(10, Number(opts.travelFeed) || 2000);
    const plungeFeed = Math.max(10, Number(opts.plungeFeed) || 400);
    const passes = Math.max(1, Math.min(20, Math.round(Number(opts.passes) || 1)));
    const spindleOn = !!opts.spindleOn;
    const spindleS = Math.max(0, Number(opts.spindleS) || 1000);
    const returnHome = opts.returnHome !== false;

    const push = (cmd, segIdx = -1) => {
      lines.push(cmd);
      meta.push(segIdx);
    };

    const emitPenUp = () => {
      if (penMode === 'servo') {
        push(`M3 S${Math.round(servoUp)}`);
        if (servoDelay > 0) push(`G4 P${fmt(servoDelay)}`);
      } else {
        push(`G0 Z${fmt(penUp)}`);
      }
    };

    const emitPenDown = () => {
      if (penMode === 'servo') {
        push(`M3 S${Math.round(servoDown)}`);
        if (servoDelay > 0) push(`G4 P${fmt(servoDelay)}`);
      } else {
        push(`G1 Z${fmt(penDown)} F${Math.round(plungeFeed)}`);
      }
    };

    push('; CNC Plotter Studio — GRBL 1.1h G-code');
    push('; Copyright (c) 2026 Eng. Seif Hussein Abd-Elmoaty Alshabory — All Rights Reserved');
    push('G21 ; millimeters');
    push('G90 ; absolute positioning');
    push('G17 ; XY plane');
    emitPenUp();
    if (penMode === 'z' && spindleOn) {
      push(`M3 S${Math.round(spindleS)}`);
      push('G4 P1');
    }

    let cx = 0, cy = 0;
    let drawLen = 0, travelLen = 0, penLifts = 0;

    for (let pass = 0; pass < passes; pass++) {
      if (passes > 1) push(`; Pass ${pass + 1} / ${passes}`);
      for (const p of paths) {
        if (p.length < 2) continue;
        const [sx, sy] = p[0];
        const td = Math.hypot(sx - cx, sy - cy);
        if (td > 1e-4) {
          const segIdx = segments.length;
          segments.push({ type: 'travel', x1: cx, y1: cy, x2: sx, y2: sy });
          travelLen += td;
          push(`G0 X${fmt(sx)} Y${fmt(sy)}`, segIdx);
          cx = sx; cy = sy;
        }
        emitPenDown();
        penLifts++;
        let firstMove = true;
        for (let i = 1; i < p.length; i++) {
          const [nx, ny] = p[i];
          const dd = Math.hypot(nx - cx, ny - cy);
          if (dd < 1e-5) continue;
          const segIdx = segments.length;
          segments.push({ type: 'draw', x1: cx, y1: cy, x2: nx, y2: ny });
          drawLen += dd;
          push(firstMove ? `G1 X${fmt(nx)} Y${fmt(ny)} F${Math.round(drawFeed)}` : `G1 X${fmt(nx)} Y${fmt(ny)}`, segIdx);
          firstMove = false;
          cx = nx; cy = ny;
        }
        emitPenUp();
      }
    }

    if (penMode === 'z' && spindleOn) push('M5');
    if (returnHome) {
      const td = Math.hypot(cx, cy);
      if (td > 1e-4) {
        const segIdx = segments.length;
        segments.push({ type: 'travel', x1: cx, y1: cy, x2: 0, y2: 0 });
        travelLen += td;
        push('G0 X0 Y0', segIdx);
      }
    }
    push('M2');

    // Time estimate (seconds)
    const drawSec = (drawLen / drawFeed) * 60;
    const travelSec = (travelLen / travelFeed) * 60;
    const zStroke = penMode === 'servo' ? servoDelay * 2 : (Math.abs(penUp - penDown) * 2 / plungeFeed) * 60;
    const estSeconds = drawSec + travelSec + penLifts * zStroke;

    return {
      lines,
      meta,
      segments,
      text: lines.join('\n'),
      stats: {
        paths: paths.length,
        drawLen,
        travelLen,
        totalLen: drawLen + travelLen,
        estSeconds,
        bounds: CPS.geom.bounds(paths)
      }
    };
  }

  /**
   * Parse an existing G-code file (.gcode / .nc) into segments & stats so it can be previewed and run directly.
   */
  function parseGcode(text, penDownThreshold = 0.05) {
    const rawLines = text.split(/\r?\n/);
    const lines = [];
    const meta = [];
    const segments = [];

    let cx = 0, cy = 0, cz = 1;
    let abs = true, unitScale = 1; // G21=1, G20=25.4
    let motion = 0; // 0=G0, 1=G1, 2=G2, 3=G3
    let feed = 1000;
    let servoDown = false;
    let drawLen = 0, travelLen = 0;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    const track = (x, y) => {
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
    };

    for (let li = 0; li < rawLines.length; li++) {
      const clean = rawLines[li].replace(/;.*$/, '').replace(/\(.*?\)/g, '').trim();
      if (!clean) continue;

      const words = clean.toUpperCase().match(/[A-Z][-+]?(?:\d+\.?\d*|\.\d+)/g) || [];
      let nx = cx, ny = cy, nz = cz, hasXY = false, hasI = 0, hasJ = 0;

      for (const w of words) {
        const code = w[0];
        const val = parseFloat(w.slice(1));
        if (isNaN(val)) continue;
        if (code === 'G') {
          if (val === 0) motion = 0;
          else if (val === 1) motion = 1;
          else if (val === 2) motion = 2;
          else if (val === 3) motion = 3;
          else if (val === 20) unitScale = 25.4;
          else if (val === 21) unitScale = 1;
          else if (val === 90) abs = true;
          else if (val === 91) abs = false;
        } else if (code === 'M') {
          if (val === 5) servoDown = false;
        } else if (code === 'S') {
          servoDown = val > 10;
        } else if (code === 'F') {
          if (val > 0) feed = val * unitScale;
        } else if (code === 'X') {
          nx = abs ? val * unitScale : cx + val * unitScale; hasXY = true;
        } else if (code === 'Y') {
          ny = abs ? val * unitScale : cy + val * unitScale; hasXY = true;
        } else if (code === 'Z') {
          nz = abs ? val * unitScale : cz + val * unitScale;
        } else if (code === 'I') {
          hasI = val * unitScale;
        } else if (code === 'J') {
          hasJ = val * unitScale;
        }
      }

      let segIdx = -1;
      if (hasXY) {
        const isDraw = motion >= 1 && (nz <= penDownThreshold || servoDown);
        if ((motion === 2 || motion === 3) && (hasI !== 0 || hasJ !== 0)) {
          // Approximate arc into small segments for preview
          const ox = cx + hasI, oy = cy + hasJ;
          const r = Math.hypot(hasI, hasJ);
          const a0 = Math.atan2(cy - oy, cx - ox);
          let a1 = Math.atan2(ny - oy, nx - ox);
          const cw = motion === 2;
          if (cw && a1 >= a0) a1 -= Math.PI * 2;
          if (!cw && a1 <= a0) a1 += Math.PI * 2;
          const steps = Math.max(8, Math.ceil(Math.abs(a1 - a0) * r / 0.5));
          let px = cx, py = cy;
          for (let s = 1; s <= steps; s++) {
            const a = a0 + (a1 - a0) * (s / steps);
            const qx = ox + r * Math.cos(a), qy = oy + r * Math.sin(a);
            segIdx = segments.length;
            segments.push({ type: isDraw ? 'draw' : 'travel', x1: px, y1: py, x2: qx, y2: qy });
            const d = Math.hypot(qx - px, qy - py);
            if (isDraw) { drawLen += d; track(px, py); track(qx, qy); } else travelLen += d;
            px = qx; py = qy;
          }
        } else {
          const d = Math.hypot(nx - cx, ny - cy);
          if (d > 1e-5) {
            segIdx = segments.length;
            segments.push({ type: isDraw ? 'draw' : 'travel', x1: cx, y1: cy, x2: nx, y2: ny });
            if (isDraw) { drawLen += d; track(cx, cy); track(nx, ny); } else travelLen += d;
          }
        }
      }

      cx = nx; cy = ny; cz = nz;
      lines.push(clean);
      meta.push(segIdx);
    }

    const bounds = minX < Infinity ? { minX, minY, maxX, maxY, w: maxX - minX, h: maxY - minY } : null;
    const estSeconds = ((drawLen + travelLen) / Math.max(100, feed)) * 60;
    return {
      lines,
      meta,
      segments,
      text: lines.join('\n'),
      stats: {
        paths: segments.filter(s => s.type === 'draw').length,
        drawLen,
        travelLen,
        totalLen: drawLen + travelLen,
        estSeconds,
        bounds
      }
    };
  }

  /** Export mm polylines to a clean SVG file. */
  function toSVG(paths, width, height) {
    const w = Math.max(1, width || 50);
    const h = Math.max(1, height || 50);
    const b = CPS.geom.bounds(paths) || { minX: 0, minY: 0, maxX: w, maxY: h };
    const out = [
      `<?xml version="1.0" encoding="UTF-8"?>`,
      `<svg xmlns="http://www.w3.org/2000/svg" width="${fmt(w)}mm" height="${fmt(h)}mm" viewBox="0 0 ${fmt(w)} ${fmt(h)}">`,
      `  <g fill="none" stroke="#000000" stroke-width="0.3" stroke-linecap="round" stroke-linejoin="round">`
    ];
    for (const p of paths) {
      if (p.length < 2) continue;
      // Flip back to SVG Y-down
      const d = p.map((q, i) => `${i === 0 ? 'M' : 'L'}${fmt(q[0] - b.minX)} ${fmt(h - (q[1] - b.minY))}`).join(' ');
      out.push(`    <path d="${d}"/>`);
    }
    out.push('  </g>', '</svg>');
    return out.join('\n');
  }

  return { layoutPaths, generate, parseGcode, toSVG };
})();
