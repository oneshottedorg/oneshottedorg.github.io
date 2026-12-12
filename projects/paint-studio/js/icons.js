// Inline SVG icons (24px grid, stroke based).
const P = {
  brush: '<path d="M20.5 3.5l-9 9"/><path d="M10 11.5c-2.6-.6-4.9 1.1-5 3.5-.1 1.7-1 2.8-2.5 3.5 3.2 1.3 7.200.8 8.600-1.700.9-1.600.5-4-1.100-5.300z"/>',
  eraser: '<path d="M9 20h11"/><path d="M5.2 14.8l8.600-8.600a2 2 0 012.800 0l3.200 3.200a2 2 0 010 2.800L12 20H8.400l-3.200-3.200a2 2 0 010-2z"/><path d="M10.500 9l6 6"/>',
  smudge: '<path d="M3.500 17.500c4.500-.5 6.500-4.500 9-8.500 1.800-2.800 5-3.500 7.500-2-.8 4.800-4 8.500-8.500 10.500-3 1.300-6.500 1.300-8-.0z"/><path d="M6 20.500c3 .5 5.500 0 7.500-1.200"/>',
  fill: '<path d="M4.500 12.500l6.500-6.500 7 7-6.500 6.500a2 2 0 01-2.800 0l-4.200-4.200a2 2 0 010-2.800z"/><path d="M11 6L8.500 3.500"/><path d="M20 15.500c1.100 1.600 1.600 2.600 1.600 3.400a1.600 1.600 0 01-3.200 0c0-.8.500-1.800 1.600-3.400z"/>',
  eyedropper: '<path d="M20.200 3.800a2.200 2.200 0 00-3.100 0l-3 3 3.100 3.100 3-3a2.200 2.200 0 000-3.100z"/><path d="M14.100 6.800l-9.600 9.600V20h3.600l9.600-9.600"/>',
  shape: '<rect x="3.500" y="10" width="10" height="10" rx="1.200"/><circle cx="15.500" cy="8.500" r="5"/>',
  move: '<path d="M12 3v18M3 12h18M12 3l-3 3M12 3l3 3M12 21l-3-3M12 21l3-3M3 12l3-3M3 12l3 3M21 12l-3-3M21 12l-3 3"/>',
  hand: '<path d="M8 12.500V5.500a1.500 1.500 0 013 0V11m0-1V4.500a1.500 1.500 0 013 0V11m0-4.500a1.500 1.500 0 013 0v6M8 12.500V10a1.500 1.500 0 00-3 0v4.500c0 3.900 3 6.500 7 6.500s7-2.600 7-6.500V11a1.500 1.500 0 00-3 0"/>',
  undo: '<path d="M9 14L4 9l5-5"/><path d="M4 9h10.500a5.500 5.500 0 010 11H11"/>',
  redo: '<path d="M15 14l5-5-5-5"/><path d="M20 9H9.500a5.500 5.500 0 000 11H13"/>',
  eye: '<path d="M2 12s3.600-7 10-7 10 7 10 7-3.600 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  eyeoff: '<path d="M3 3l18 18"/><path d="M10.600 6.100A9.500 9.500 0 0112 6c6.400 0 10 6 10 6a17 17 0 01-3.100 3.800M6.700 7.700C3.900 9.500 2 12 2 12s3.600 7 10 7a9.800 9.800 0 004.200-.9"/>',
  lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 018 0v3"/>',
  unlock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 017.500-1.800"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 00-2-2H6a2 2 0 00-2 2v8a2 2 0 002 2h2"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 002 2h6a2 2 0 002-2l1-12M9 7V4h6v3"/>',
  up: '<path d="M12 19V5M6 11l6-6 6 6"/>',
  down: '<path d="M12 5v14M6 13l6 6 6-6"/>',
  merge: '<path d="M6 4v5a6 6 0 006 6 6 6 0 006-6V4M12 15v5M9 17l3 3 3-3"/>',
  clear: '<path d="M4 4l16 16M20 4L4 20" opacity="0"/><rect x="4" y="4" width="16" height="16" rx="2"/><path d="M8 8l8 8"/>',
  layers: '<path d="M12 3l9 5-9 5-9-5 9-5z"/><path d="M3 13l9 5 9-5"/>',
  palette: '<path d="M12 3a9 9 0 100 18c1.400 0 2-1 2-2 0-1.500-1-1.600-1-3s1-2 2.500-2H19a2 2 0 002-2c0-5-4-9-9-9z"/><circle cx="7.500" cy="11" r="1"/><circle cx="10" cy="7" r="1"/><circle cx="15" cy="7" r="1"/>',
  sliders: '<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>',
  file: '<path d="M6 3h8l5 5v13H6z"/><path d="M14 3v5h5"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  sym: '<path d="M12 3v18" stroke-dasharray="2 2.500"/><path d="M9 7L4 12l5 5V7zM15 7l5 5-5 5V7z"/>',
  fit: '<path d="M4 9V5h4M20 9V5h-4M4 15v4h4M20 15v4h-4"/>',
  zoomin: '<circle cx="11" cy="11" r="6.500"/><path d="M20 20l-4.500-4.500M11 8v6M8 11h6"/>',
  zoomout: '<circle cx="11" cy="11" r="6.500"/><path d="M20 20l-4.500-4.500M8 11h6"/>',
  download: '<path d="M12 4v11M7 11l5 5 5-5M5 20h14"/>',
  upload: '<path d="M12 16V5M7 9l5-5 5 5M5 20h14"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.500 9.500a2.500 2.500 0 114 2c-.9.600-1.500 1.100-1.500 2.300M12 17v.1"/>',
  hideui: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16"/>',
  flip: '<path d="M12 3v18" stroke-dasharray="2 2.500"/><path d="M8 7L3 12l5 5V7z"/><path d="M16 7l5 5-5 5" opacity=".5"/>',
  rotate: '<path d="M20 12a8 8 0 11-2.800-6.100"/><path d="M20 4v5h-5"/>',
  check: '<path d="M5 12.500l4.500 4.500L19 7.500"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  line: '<path d="M5 19L19 5"/>',
  rect: '<rect x="4" y="6" width="16" height="12" rx="1"/>',
  ellipse: '<ellipse cx="12" cy="12" rx="8.500" ry="6"/>',
};

export function icon(name, cls = '') {
  return `<svg class="ic ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[name] || ''}</svg>`;
}
export function hydrateIcons(root = document) {
  root.querySelectorAll('[data-ic]').forEach((el) => {
    if (el.dataset.icDone) return;
    el.dataset.icDone = '1';
    el.insertAdjacentHTML('afterbegin', icon(el.dataset.ic));
  });
}
