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

    const emitPenDown = (targetZ = penDown) => {
      if (penMode === 'servo') {
        push(`M3 S${Math.round(servoDown)}`);
        if (servoDelay > 0) push(`G4 P${fmt(servoDelay)}`);
      } else {
        push(`G1 Z${fmt(targetZ)} F${Math.round(plungeFeed)}`);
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
      // Progressive Z-stepping when milling below Z=0 with multiple passes
      const passZ = (penMode === 'z' && penDown < 0 && passes > 1)
        ? (penDown * (pass + 1) / passes)
        : penDown;
      if (passes > 1) push(`; Pass ${pass + 1} / ${passes} (Z=${fmt(passZ)})`);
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
        emitPenDown(passZ);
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

  /** Bilinear interpolation on a probed PCB height map. */
  function sampleHeightMap(map, x, y) {
    if (!map || !map.grid || !map.grid.length) return 0;
    const cols = map.cols, rows = map.rows;
    const tx = map.maxX > map.minX ? Math.max(0, Math.min(1, (x - map.minX) / (map.maxX - map.minX))) : 0;
    const ty = map.maxY > map.minY ? Math.max(0, Math.min(1, (y - map.minY) / (map.maxY - map.minY))) : 0;
    const fx = tx * (cols - 1), fy = ty * (rows - 1);
    const c0 = Math.floor(fx), c1 = Math.min(cols - 1, c0 + 1);
    const r0 = Math.floor(fy), r1 = Math.min(rows - 1, r0 + 1);
    const u = fx - c0, v = fy - r0;
    const z00 = map.grid[r0][c0], z10 = map.grid[r0][c1];
    const z01 = map.grid[r1][c0], z11 = map.grid[r1][c1];
    const z0 = z00 * (1 - u) + z10 * u;
    const z1 = z01 * (1 - u) + z11 * u;
    return z0 * (1 - v) + z1 * v;
  }

  /**
   * Apply a probed Z height map to a generated/parsed G-code job.
   * Subdivides long cutting/drawing G1 XY moves (<= maxSegLen mm) so Z tracks board warp smoothly.
   */
  function applyHeightMap(job, map, penDownThreshold = 0.05, maxSegLen = 2.0) {
    if (!job || !map || !map.grid) return job;
    const outLines = [];
    const outMeta = [];
    let cx = 0, cy = 0, cz = 2;
    let abs = true, motion = 0;

    for (let i = 0; i < job.lines.length; i++) {
      const raw = job.lines[i];
      const segIdx = job.meta[i];
      const clean = raw.replace(/;.*$/, '').replace(/\(.*?\)/g, '').trim();
      if (!clean) { outLines.push(raw); outMeta.push(segIdx); continue; }

      const words = clean.toUpperCase().match(/[A-Z][-+]?(?:\d+\.?\d*|\.\d+)/g) || [];
      let nx = cx, ny = cy, nz = cz;
      let hasX = false, hasY = false, hasZ = false, feedWord = null;
      let hasArc = false;

      for (const w of words) {
        const c = w[0], v = parseFloat(w.slice(1));
        if (isNaN(v)) continue;
        if (c === 'G') {
          if (v === 0) motion = 0;
          else if (v === 1) motion = 1;
          else if (v === 2) { motion = 2; hasArc = true; }
          else if (v === 3) { motion = 3; hasArc = true; }
          else if (v === 90) abs = true;
          else if (v === 91) abs = false;
        } else if (c === 'X') { nx = abs ? v : cx + v; hasX = true; }
        else if (c === 'Y') { ny = abs ? v : cy + v; hasY = true; }
        else if (c === 'Z') { nz = abs ? v : cz + v; hasZ = true; }
        else if (c === 'F') { feedWord = w; }
      }

      if (abs && motion === 1 && !hasArc) {
        if (hasZ && !hasX && !hasY && nz <= penDownThreshold) {
          // Plunge move: shift Z by height map at current XY
          const dz = sampleHeightMap(map, cx, cy);
          const adjZ = nz + dz;
          outLines.push(`G1 Z${fmt(adjZ)}${feedWord ? ' ' + feedWord : ''}`);
          outMeta.push(segIdx);
          cz = nz;
          continue;
        }
        if ((hasX || hasY) && nz <= penDownThreshold) {
          // Cutting/drawing XY move: subdivide and adjust Z along the segment
          const dist = Math.hypot(nx - cx, ny - cy);
          const steps = Math.max(1, Math.ceil(dist / Math.max(0.5, maxSegLen)));
          for (let s = 1; s <= steps; s++) {
            const t = s / steps;
            const px = cx + (nx - cx) * t;
            const py = cy + (ny - cy) * t;
            const pz = cz + (nz - cz) * t + sampleHeightMap(map, px, py);
            outLines.push(`G1 X${fmt(px)} Y${fmt(py)} Z${fmt(pz)}${s === 1 && feedWord ? ' ' + feedWord : ''}`);
            outMeta.push(segIdx);
          }
          cx = nx; cy = ny; cz = nz;
          continue;
        }
      }

      cx = nx; cy = ny; cz = nz;
      outLines.push(raw);
      outMeta.push(segIdx);
    }

    return {
      ...job,
      lines: outLines,
      meta: outMeta,
      text: outLines.join('\n')
    };
  }

  /**
   * Compute 2 symmetric alignment pin positions for 2-Layer PCB flipping.
   * - flipAxis === 'x' (Left <-> Right mirror): pins sit on midY at (minX - margin) and (maxX + margin)
   * - flipAxis === 'y' (Top <-> Bottom mirror): pins sit on midX at (minY - margin) and (maxY + margin)
   */
  function computeAlignmentPins(bounds, flipAxis = 'x', margin = 5) {
    if (!bounds) return null;
    const m = Math.max(1, Number(margin) || 5);
    const midX = (bounds.minX + bounds.maxX) / 2;
    const midY = (bounds.minY + bounds.maxY) / 2;
    if (flipAxis === 'y') {
      return [
        { x: midX, y: bounds.minY - m, label: 'PIN 1' },
        { x: midX, y: bounds.maxY + m, label: 'PIN 2' }
      ];
    }
    return [
      { x: bounds.minX - m, y: midY, label: 'PIN 1' },
      { x: bounds.maxX + m, y: midY, label: 'PIN 2' }
    ];
  }

  /**
   * Generate safe peck-drilling G-code for the 2 symmetric alignment holes (board + MDF spoilboard).
   */
  function generateAlignmentHoles(pins, opts) {
    if (!pins || pins.length < 2) return null;
    const safeZ = Math.max(2, Number(opts.penUp) || 3);
    const depth = Math.max(0.5, Number(opts.pinDepth) || 5);
    const peck = Math.max(0.2, Number(opts.pinPeck) || 1.5);
    const feed = Math.max(10, Number(opts.pinFeed) || 120);
    const spindleOn = !!opts.spindleOn;
    const spindleS = Math.max(0, Number(opts.spindleS) || 1000);

    const lines = [];
    const meta = [];
    const segments = [];
    const push = (cmd, segIdx = -1) => { lines.push(cmd); meta.push(segIdx); };

    push('; CNC Plotter Studio — 2-Layer PCB Alignment Holes (Peck Drilling)');
    push('; Copyright (c) 2026 Eng. Seif Hussein Abd-Elmoaty Alshabory — All Rights Reserved');
    push('G21 ; millimeters');
    push('G90 ; absolute positioning');
    push(`G0 Z${fmt(safeZ)}`);
    if (spindleOn) {
      push(`M3 S${Math.round(spindleS)}`);
      push('G4 P1.5');
    }

    let cx = 0, cy = 0, travelLen = 0;
    for (let i = 0; i < pins.length; i++) {
      const p = pins[i];
      push(`; ${p.label} at X${fmt(p.x)} Y${fmt(p.y)}`);
      const segIdx = segments.length;
      segments.push({ type: 'travel', x1: cx, y1: cy, x2: p.x, y2: p.y });
      travelLen += Math.hypot(p.x - cx, p.y - cy);
      push(`G0 X${fmt(p.x)} Y${fmt(p.y)}`, segIdx);
      cx = p.x; cy = p.y;

      // Add small marker circle in preview segments so holes are visible
      const r = 1.5;
      for (let a = 0; a < 12; a++) {
        const a0 = (a / 12) * Math.PI * 2, a1 = ((a + 1) / 12) * Math.PI * 2;
        segments.push({
          type: 'draw',
          x1: p.x + r * Math.cos(a0), y1: p.y + r * Math.sin(a0),
          x2: p.x + r * Math.cos(a1), y2: p.y + r * Math.sin(a1)
        });
      }

      // Peck drill cycle
      for (let z = peck; z < depth + 1e-4; z += peck) {
        const curZ = Math.min(depth, z);
        push(`G1 Z-${fmt(curZ)} F${Math.round(feed)}`, segments.length - 1);
        push(`G0 Z${fmt(safeZ)}`);
        if (curZ >= depth) break;
      }
    }

    if (spindleOn) push('M5');
    push(`G0 Z${fmt(safeZ)}`);
    push('G0 X0 Y0');
    push('M2');

    const xs = pins.map(p => p.x), ys = pins.map(p => p.y);
    const bounds = {
      minX: Math.min(...xs) - 2, minY: Math.min(...ys) - 2,
      maxX: Math.max(...xs) + 2, maxY: Math.max(...ys) + 2,
      w: Math.max(...xs) - Math.min(...xs) + 4,
      h: Math.max(...ys) - Math.min(...ys) + 4
    };
    const estSeconds = (travelLen / 1500) * 60 + pins.length * Math.ceil(depth / peck) * ((depth / feed) * 60 + 1);

    return {
      lines,
      meta,
      segments,
      text: lines.join('\n'),
      stats: { paths: pins.length, drawLen: 0, travelLen, totalLen: travelLen, estSeconds, bounds }
    };
  }

  /**
   * Parse an Excellon PCB Drill file (.drl / .xln) from KiCad / EasyEDA / Altium
   * and convert it into safe peck-drilling G-code with automatic M6 tool-change markers.
   */
  function parseExcellon(text, opts = {}) {
    const rawLines = text.split(/\r?\n/);
    let unitScale = 1; // 1 = mm (METRIC), 25.4 = inch
    let decimals = 3;  // default trailing/implied decimal places if no decimal point
    let isMetric = true;
    const tools = {};  // { 'T1': 0.8, ... }
    const holesByTool = {}; // { 'T1': [[x,y], ...] }
    let curTool = 'T1';

    for (const r of rawLines) {
      const s = r.trim();
      if (!s || s.startsWith(';')) continue;
      if (/^METRIC/i.test(s)) {
        isMetric = true; unitScale = 1;
        if (s.includes('000.000')) decimals = 3;
        else if (s.includes('0000.00')) decimals = 2;
        continue;
      }
      if (/^INCH/i.test(s)) {
        isMetric = false; unitScale = 25.4; decimals = 4;
        continue;
      }
      // Tool definition: T01C0.800 or T1F00S00C0.0315
      const tDef = /^T0*(\d+).*?C([-+]?\d*\.?\d+)/i.exec(s);
      if (tDef) {
        const key = 'T' + Number(tDef[1]);
        tools[key] = Number(tDef[2]) * unitScale;
        continue;
      }
      // Tool selection: T01 or T1
      const tSel = /^T0*(\d+)$/i.exec(s);
      if (tSel) {
        curTool = 'T' + Number(tSel[1]);
        continue;
      }
      // Coordinates: X...Y...
      const xy = /^X([-+]?\d*\.?\d+)Y([-+]?\d*\.?\d+)/i.exec(s);
      if (xy) {
        const parseCoord = (str) => {
          if (str.includes('.')) return parseFloat(str) * unitScale;
          return (parseFloat(str) / Math.pow(10, decimals)) * unitScale;
        };
        const x = parseCoord(xy[1]);
        const y = parseCoord(xy[2]);
        if (!holesByTool[curTool]) holesByTool[curTool] = [];
        holesByTool[curTool].push([x, y]);
      }
    }

    const toolKeys = Object.keys(holesByTool).filter(k => holesByTool[k].length > 0);
    if (!toolKeys.length) throw new Error('No drill holes found in Excellon file');

    // Normalize/offset & optional mirror
    const allPts = toolKeys.flatMap(k => holesByTool[k]);
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const [x, y] of allPts) {
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
    }
    const ox = Number(opts.offsetX) || 0;
    const oy = Number(opts.offsetY) || 0;
    const mirrorX = !!opts.mirrorX;
    const safeZ = Math.max(2, Number(opts.penUp) || 3);
    const depth = Math.max(0.5, Math.abs(Number(opts.penDown) < 0 ? Number(opts.penDown) : 2.0));
    const peck = Math.max(0.2, Number(opts.pinPeck) || 0.8);
    const feed = Math.max(10, Number(opts.plungeFeed) || 80);
    const spindleOn = opts.spindleOn !== false;
    const spindleS = Math.max(0, Number(opts.spindleS) || 1000);

    const lines = [];
    const meta = [];
    const segments = [];
    const push = (cmd, segIdx = -1) => { lines.push(cmd); meta.push(segIdx); };

    push('; CNC Plotter Studio — PCB Excellon Drill Job');
    push('; Copyright (c) 2026 Eng. Seif Hussein Abd-Elmoaty Alshabory — All Rights Reserved');
    push('G21 ; millimeters');
    push('G90 ; absolute positioning');
    push(`G0 Z${fmt(safeZ)}`);

    let cx = 0, cy = 0, travelLen = 0, totalHoles = 0;
    let bMinX = Infinity, bMinY = Infinity, bMaxX = -Infinity, bMaxY = -Infinity;

    for (let ti = 0; ti < toolKeys.length; ti++) {
      const tk = toolKeys[ti];
      const dia = tools[tk] ? tools[tk].toFixed(2) + ' mm' : 'Unknown';
      const pts = holesByTool[tk].map(([x, y]) => {
        const nx = (mirrorX ? (maxX - x) : (x - minX)) + ox;
        const ny = (y - minY) + oy;
        if (nx < bMinX) bMinX = nx; if (nx > bMaxX) bMaxX = nx;
        if (ny < bMinY) bMinY = ny; if (ny > bMaxY) bMaxY = ny;
        return [nx, ny];
      });

      // Nearest-neighbor sort for drill holes
      const sorted = [];
      const used = new Uint8Array(pts.length);
      let sx = cx, sy = cy;
      for (let k = 0; k < pts.length; k++) {
        let best = -1, bd = Infinity;
        for (let i = 0; i < pts.length; i++) {
          if (used[i]) continue;
          const d = (pts[i][0] - sx) ** 2 + (pts[i][1] - sy) ** 2;
          if (d < bd) { bd = d; best = i; }
        }
        used[best] = 1;
        sorted.push(pts[best]);
        sx = pts[best][0]; sy = pts[best][1];
      }

      if (ti > 0 || toolKeys.length > 1) {
        push(`M6 ${tk} ; Tool Change: ${tk} (${dia} drill — ${sorted.length} holes)`);
      }
      if (spindleOn) {
        push(`M3 S${Math.round(spindleS)}`);
        push('G4 P1');
      }

      const r = Math.max(0.35, (tools[tk] || 0.8) / 2);
      for (const [hx, hy] of sorted) {
        totalHoles++;
        const segIdx = segments.length;
        segments.push({ type: 'travel', x1: cx, y1: cy, x2: hx, y2: hy });
        travelLen += Math.hypot(hx - cx, hy - cy);
        push(`G0 X${fmt(hx)} Y${fmt(hy)}`, segIdx);
        cx = hx; cy = hy;

        for (let a = 0; a < 10; a++) {
          const a0 = (a / 10) * Math.PI * 2, a1 = ((a + 1) / 10) * Math.PI * 2;
          segments.push({
            type: 'draw',
            x1: hx + r * Math.cos(a0), y1: hy + r * Math.sin(a0),
            x2: hx + r * Math.cos(a1), y2: hy + r * Math.sin(a1)
          });
        }

        for (let z = peck; z < depth + 1e-4; z += peck) {
          const curZ = Math.min(depth, z);
          push(`G1 Z-${fmt(curZ)} F${Math.round(feed)}`, segments.length - 1);
          push(`G0 Z${fmt(safeZ)}`);
          if (curZ >= depth) break;
        }
      }
      if (spindleOn) push('M5');
    }

    push(`G0 Z${fmt(safeZ)}`);
    push('G0 X0 Y0');
    push('M2');

    const bounds = bMinX < Infinity ? { minX: bMinX, minY: bMinY, maxX: bMaxX, maxY: bMaxY, w: bMaxX - bMinX, h: bMaxY - bMinY } : null;
    const estSeconds = (travelLen / 1500) * 60 + totalHoles * Math.ceil(depth / peck) * ((depth / feed) * 60 + 0.6);
    return {
      lines,
      meta,
      segments,
      text: lines.join('\n'),
      stats: { paths: totalHoles, drawLen: 0, travelLen, totalLen: travelLen, estSeconds, bounds }
    };
  }

  return { layoutPaths, generate, parseGcode, parseExcellon, toSVG, sampleHeightMap, applyHeightMap, computeAlignmentPins, generateAlignmentHoles };
})();
