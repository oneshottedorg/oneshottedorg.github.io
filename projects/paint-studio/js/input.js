// Pointer handling: strokes, tools, pan/zoom/rotate gestures, palm rejection, tap shortcuts.

const isTyping = (t) => t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);

export function attachInput(ctl) {
  const { canvas, view, painter } = ctl;
  const ptrs = new Map();
  let mode = null, strokeId = null;
  let penActive = false, penTimer = 0;
  let tap = { t: 0, max: 0, moved: false, touch: false };
  let g = null, pan = null, rotS = null;
  let spaceDown = false, rKey = false;

  const pressureOf = (e) => (e.pointerType === 'pen' ? (e.pressure || 0.5) : 1);
  const markPen = () => {
    penActive = true; clearTimeout(penTimer);
    penTimer = setTimeout(() => { penActive = false; }, 900);
  };

  function startGesture() {
    if (mode === 'stroke') { painter.cancel(); strokeId = null; }
    else if (mode === 'shape' || mode === 'move') { painter.cancel(); }
    const [a, b] = [...ptrs.values()];
    g = {
      cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2,
      d: Math.hypot(b.x - a.x, b.y - a.y) || 1,
      ang: Math.atan2(b.y - a.y, b.x - a.x),
      zoom: view.zoom, rot: view.rot, rotOn: false,
    };
    g.doc = view.toDoc(g.cx, g.cy);
    mode = 'gesture';
  }
  function moveGesture() {
    const [a, b] = [...ptrs.values()];
    if (!a || !b) return;
    const cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2;
    const d = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    let da = Math.atan2(b.y - a.y, b.x - a.x) - g.ang;
    while (da > Math.PI) da -= Math.PI * 2;
    while (da < -Math.PI) da += Math.PI * 2;
    if (!g.rotOn && Math.abs(da) > 0.14) g.rotOn = true;
    view.zoom = Math.max(0.05, Math.min(48, g.zoom * d / g.d));
    view.rot = g.rot + (g.rotOn ? (view.flip ? -da : da) : 0);
    const s = view.toClient(g.doc.x, g.doc.y);
    view.panX += cx - s.x; view.panY += cy - s.y;
    view._clampPan(); view._changed();
  }

  function begin(tool, e) {
    const d = view.toDoc(e.clientX, e.clientY);
    switch (tool) {
      case 'eyedropper': mode = 'eyedrop'; ctl.pick(d.x, d.y); return;
      case 'fill': mode = 'done'; ctl.fill(d.x, d.y); return;
      case 'brush': case 'eraser': case 'smudge': case 'shape': case 'move': {
        if (!ctl.canPaint()) { mode = 'done'; return; }
        mode = tool === 'shape' ? 'shape' : tool === 'move' ? 'move' : 'stroke';
        strokeId = e.pointerId;
        ctl.beginStroke(tool, d.x, d.y, pressureOf(e), e.timeStamp, e.pointerType === 'pen', e.tiltX || 0, e.tiltY || 0);
        return;
      }
      default: mode = 'done';
    }
  }

  canvas.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'pen') markPen();
    else if (e.pointerType === 'touch' && penActive) return;
    if (e.pointerType === 'mouse' && e.button !== 0 && e.button !== 1) return;
    if (e.button === 1) e.preventDefault();
    try { canvas.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
    view.refreshRect();
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, type: e.pointerType });
    if (ptrs.size === 1) tap = { t: performance.now(), max: 1, moved: false, touch: e.pointerType === 'touch' };
    else { tap.max = Math.max(tap.max, ptrs.size); if (e.pointerType !== 'touch') tap.touch = false; }
    ctl.hover(e);
    if (ptrs.size >= 2) {
      if (e.pointerType === 'touch') { if (ptrs.size === 2) startGesture(); }
      return;
    }
    const tool = ctl.effectiveTool(e);
    if (e.button === 1 || spaceDown || tool === 'hand') { mode = 'pan'; pan = { x: e.clientX, y: e.clientY }; ctl.setGrab(true); return; }
    if (rKey) { mode = 'rotate'; const r = view.rect; rotS = { a: Math.atan2(e.clientY - (r.top + r.height / 2), e.clientX - (r.left + r.width / 2)) }; return; }
    begin(tool, e);
  });

  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'pen') markPen();
    ctl.hover(e);
    const p = ptrs.get(e.pointerId);
    if (!p) return;
    if (Math.hypot(e.clientX - p.sx, e.clientY - p.sy) > 14) tap.moved = true;
    const px = p.x, py = p.y;
    p.x = e.clientX; p.y = e.clientY;
    switch (mode) {
      case 'stroke': case 'shape': case 'move': {
        if (e.pointerId !== strokeId) return;
        let list = e.getCoalescedEvents ? e.getCoalescedEvents() : null;
        if (!list || !list.length) list = [e];
        for (const ev of list) {
          const d = view.toDoc(ev.clientX, ev.clientY);
          ctl.moveStroke(d.x, d.y, pressureOf(ev), ev.timeStamp || e.timeStamp, e.pointerType === 'pen', ev.tiltX || 0, ev.tiltY || 0, e.shiftKey);
        }
        break;
      }
      case 'eyedrop': { const d = view.toDoc(e.clientX, e.clientY); ctl.pick(d.x, d.y); break; }
      case 'pan': view.panBy(e.clientX - px, e.clientY - py); break;
      case 'rotate': {
        const r = view.rect;
        const a = Math.atan2(e.clientY - (r.top + r.height / 2), e.clientX - (r.left + r.width / 2));
        let da = a - rotS.a;
        while (da > Math.PI) da -= Math.PI * 2;
        while (da < -Math.PI) da += Math.PI * 2;
        rotS.a = a; view.rotateBy(da);
        break;
      }
      case 'gesture': if (ptrs.size >= 2) moveGesture(); break;
      default: break;
    }
  });

  function up(e) {
    const p = ptrs.get(e.pointerId);
    if (!p) return;
    ptrs.delete(e.pointerId);
    const cancelled = e.type === 'pointercancel';
    if ((mode === 'stroke' || mode === 'shape' || mode === 'move') && e.pointerId === strokeId) {
      const d = view.toDoc(e.clientX, e.clientY);
      if (cancelled) painter.cancel(); else ctl.endStroke(d.x, d.y, e.shiftKey);
      strokeId = null; mode = ptrs.size ? 'done' : null;
    } else if (mode === 'gesture' && ptrs.size < 2) {
      if (Math.abs(view.rot) < 0.06) view.setRotation(0);
      mode = ptrs.size ? 'done' : null;
    } else if (mode === 'pan') { ctl.setGrab(false); mode = null; }
    else if (mode === 'rotate' || mode === 'eyedrop') mode = null;
    if (ptrs.size === 0) {
      mode = null;
      if (tap.touch && !tap.moved && performance.now() - tap.t < 380) {
        if (tap.max === 2) ctl.undo(); else if (tap.max === 3) ctl.redo();
      }
      if (e.pointerType === 'pen') markPen();
    }
  }
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('lostpointercapture', (e) => { if (ptrs.has(e.pointerId) && mode === 'stroke') up(e); });
  canvas.addEventListener('pointerleave', (e) => { if (e.pointerType !== 'touch') ctl.leave(); });
  canvas.addEventListener('pointerenter', (e) => ctl.hover(e));

  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    view.refreshRect();
    const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY, dx = e.deltaMode === 1 ? e.deltaX * 16 : e.deltaX;
    if (e.ctrlKey || e.metaKey) {
      view.zoomBy(Math.exp(-Math.max(-60, Math.min(60, dy)) * 0.01), e.clientX, e.clientY);
    } else if (dx === 0 && Math.abs(dy) >= 50 && Number.isInteger(dy)) {
      view.zoomBy(dy < 0 ? 1.18 : 1 / 1.18, e.clientX, e.clientY);
    } else {
      view.panBy(-dx, -dy);
    }
  }, { passive: false });

  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  for (const t of ['gesturestart', 'gesturechange', 'gestureend']) document.addEventListener(t, (e) => e.preventDefault());

  window.addEventListener('keydown', (e) => {
    if (isTyping(e.target)) return;
    if (e.code === 'Space') { if (!spaceDown) { spaceDown = true; ctl.setGrab(true); } e.preventDefault(); }
    else if (e.key === 'r' || e.key === 'R') { if (!e.ctrlKey && !e.metaKey) rKey = true; }
  });
  window.addEventListener('keyup', (e) => {
    if (e.code === 'Space') { spaceDown = false; if (mode !== 'pan') ctl.setGrab(false); }
    else if (e.key === 'r' || e.key === 'R') rKey = false;
  });
  window.addEventListener('blur', () => { spaceDown = false; rKey = false; });
}
