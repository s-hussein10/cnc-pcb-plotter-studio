/* CNC Plotter Studio — SVG vector parser (flattens all shapes & transforms to polylines) */
window.CPS = window.CPS || {};

CPS.svgparse = (function () {
  const SVG_NS = 'http://www.w3.org/2000/svg';

  function parseSVG(svgText, sampleStep = 0.5) {
    const parser = new DOMParser();
    const doc = parser.parseFromString(svgText, 'image/svg+xml');
    const err = doc.querySelector('parsererror');
    if (err) throw new Error('Invalid SVG XML');
    const svg = doc.querySelector('svg');
    if (!svg) throw new Error('No <svg> root element found');

    // Mount invisibly so browser computes getTotalLength(), getPointAtLength(), getCTM()
    const host = document.createElement('div');
    host.style.cssText = 'position:fixed;left:-99999px;top:-99999px;width:1000px;height:1000px;visibility:hidden;pointer-events:none;';
    const clone = document.importNode(svg, true);
    if (!clone.getAttribute('width') && !clone.getAttribute('viewBox')) {
      clone.setAttribute('width', '100');
      clone.setAttribute('height', '100');
    }
    host.appendChild(clone);
    document.body.appendChild(host);

    const paths = [];
    const filledPolys = [];

    try {
      const rootCTM = clone.getScreenCTM() || clone.getCTM();
      const invRoot = rootCTM ? rootCTM.inverse() : null;

      const shapeSelector = 'path,line,polyline,polygon,rect,circle,ellipse';
      const nodes = clone.querySelectorAll(shapeSelector);

      for (const el of nodes) {
        if (isHidden(el)) continue;

        // Compute element -> root SVG matrix
        let m = el.getScreenCTM();
        if (m && invRoot) m = invRoot.multiply(m);
        else m = el.getCTM();

        const tag = el.tagName.toLowerCase();
        const style = window.getComputedStyle(el);
        const fillVal = (el.getAttribute('fill') || style.fill || '').trim().toLowerCase();
        const hasFill = fillVal && fillVal !== 'none' && fillVal !== 'transparent' && fillVal !== 'rgba(0, 0, 0, 0)';

        if (tag === 'path') {
          const d = el.getAttribute('d') || '';
          const subs = splitSubpaths(d);
          for (const subD of subs) {
            const tmp = document.createElementNS(SVG_NS, 'path');
            tmp.setAttribute('d', subD);
            el.parentNode.insertBefore(tmp, el);
            try {
              const pts = sampleGeometry(tmp, m, sampleStep);
              if (pts.length >= 2) {
                paths.push(pts);
                if (hasFill && CPS.geom.isClosed(pts, 0.2)) filledPolys.push(pts);
              }
            } finally {
              tmp.remove();
            }
          }
        } else if (tag === 'line') {
          const x1 = parseFloat(el.getAttribute('x1')) || 0;
          const y1 = parseFloat(el.getAttribute('y1')) || 0;
          const x2 = parseFloat(el.getAttribute('x2')) || 0;
          const y2 = parseFloat(el.getAttribute('y2')) || 0;
          paths.push([txPt(x1, y1, m), txPt(x2, y2, m)]);
        } else if (tag === 'polyline' || tag === 'polygon') {
          const raw = (el.getAttribute('points') || '').trim().split(/[\s,]+/).map(Number);
          const pts = [];
          for (let i = 0; i + 1 < raw.length; i += 2) {
            if (!isNaN(raw[i]) && !isNaN(raw[i + 1])) pts.push(txPt(raw[i], raw[i + 1], m));
          }
          if (tag === 'polygon' && pts.length >= 2) pts.push(pts[0].slice());
          if (pts.length >= 2) {
            paths.push(pts);
            if (hasFill && tag === 'polygon') filledPolys.push(pts);
          }
        } else {
          // rect, circle, ellipse
          const pts = sampleGeometry(el, m, sampleStep);
          if (pts.length >= 2) {
            if (!CPS.geom.isClosed(pts, 0.05)) pts.push(pts[0].slice());
            paths.push(pts);
            if (hasFill) filledPolys.push(pts);
          }
        }
      }
    } finally {
      host.remove();
    }

    return { paths, filledPolys };
  }

  function isHidden(el) {
    let cur = el;
    while (cur && cur.nodeType === 1) {
      const tag = cur.tagName.toLowerCase();
      if (tag === 'defs' || tag === 'clippath' || tag === 'mask' || tag === 'symbol' || tag === 'pattern') return true;
      if (cur.getAttribute('display') === 'none' || cur.getAttribute('visibility') === 'hidden') return true;
      cur = cur.parentNode;
    }
    return false;
  }

  function txPt(x, y, m) {
    if (!m) return [x, y];
    return [m.a * x + m.c * y + m.e, m.b * x + m.d * y + m.f];
  }

  function sampleGeometry(el, m, step) {
    let total = 0;
    try { total = el.getTotalLength(); } catch { return []; }
    if (!isFinite(total) || total <= 0) return [];
    const n = Math.min(4000, Math.max(8, Math.ceil(total / Math.max(0.1, step))));
    const pts = [];
    for (let i = 0; i <= n; i++) {
      const p = el.getPointAtLength((total * i) / n);
      pts.push(txPt(p.x, p.y, m));
    }
    return pts;
  }

  /** Split a compound SVG path `d` into individual M/m subpaths (converting relative m to absolute M). */
  function splitSubpaths(d) {
    const tokens = d.match(/[a-zA-Z]|[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g);
    if (!tokens) return [];
    // Simple reliable split: if only one M/m, return as-is
    let mCount = 0;
    for (const tk of tokens) if (tk === 'M' || tk === 'm') mCount++;
    if (mCount <= 1) return [d];

    // Track current point so relative `m` starts at the right absolute coordinate
    const subs = [];
    let cur = [];
    let cx = 0, cy = 0, sx = 0, sy = 0;
    let i = 0;
    const num = () => parseFloat(tokens[i++]);

    while (i < tokens.length) {
      const cmd = tokens[i++];
      if (!/[a-zA-Z]/.test(cmd)) continue;
      const rel = cmd === cmd.toLowerCase();
      const C = cmd.toUpperCase();

      if (C === 'M') {
        if (cur.length) { subs.push(cur.join(' ')); cur = []; }
        let first = true;
        while (i < tokens.length && !/[a-zA-Z]/.test(tokens[i])) {
          const x = num(), y = num();
          if (rel) { cx += x; cy += y; } else { cx = x; cy = y; }
          if (first) { sx = cx; sy = cy; cur.push(`M ${cx} ${cy}`); first = false; }
          else cur.push(`L ${cx} ${cy}`);
        }
      } else if (C === 'Z') {
        cur.push('Z');
        cx = sx; cy = sy;
      } else if (C === 'L' || C === 'T') {
        while (i < tokens.length && !/[a-zA-Z]/.test(tokens[i])) {
          const x = num(), y = num();
          if (rel) { cx += x; cy += y; } else { cx = x; cy = y; }
          cur.push(`${C} ${cx} ${cy}`);
        }
      } else if (C === 'H') {
        while (i < tokens.length && !/[a-zA-Z]/.test(tokens[i])) {
          const x = num();
          cx = rel ? cx + x : x;
          cur.push(`H ${cx}`);
        }
      } else if (C === 'V') {
        while (i < tokens.length && !/[a-zA-Z]/.test(tokens[i])) {
          const y = num();
          cy = rel ? cy + y : y;
          cur.push(`V ${cy}`);
        }
      } else if (C === 'C') {
        while (i < tokens.length && !/[a-zA-Z]/.test(tokens[i])) {
          const x1 = num(), y1 = num(), x2 = num(), y2 = num(), x = num(), y = num();
          const ax1 = rel ? cx + x1 : x1, ay1 = rel ? cy + y1 : y1;
          const ax2 = rel ? cx + x2 : x2, ay2 = rel ? cy + y2 : y2;
          cx = rel ? cx + x : x; cy = rel ? cy + y : y;
          cur.push(`C ${ax1} ${ay1} ${ax2} ${ay2} ${cx} ${cy}`);
        }
      } else if (C === 'S' || C === 'Q') {
        while (i < tokens.length && !/[a-zA-Z]/.test(tokens[i])) {
          const x1 = num(), y1 = num(), x = num(), y = num();
          const ax1 = rel ? cx + x1 : x1, ay1 = rel ? cy + y1 : y1;
          cx = rel ? cx + x : x; cy = rel ? cy + y : y;
          cur.push(`${C} ${ax1} ${ay1} ${cx} ${cy}`);
        }
      } else if (C === 'A') {
        while (i < tokens.length && !/[a-zA-Z]/.test(tokens[i])) {
          const rx = num(), ry = num(), rot = num(), la = num(), sw = num(), x = num(), y = num();
          cx = rel ? cx + x : x; cy = rel ? cy + y : y;
          cur.push(`A ${rx} ${ry} ${rot} ${la} ${sw} ${cx} ${cy}`);
        }
      }
    }
    if (cur.length) subs.push(cur.join(' '));
    return subs;
  }

  return { parseSVG };
})();
