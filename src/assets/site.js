(function () {
  var d = document;
  var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var each = function (list, fn) { Array.prototype.forEach.call(list, fn); };

  // Reveal on first scroll into view (stagger 60ms, max 5). Without JS or with reduced motion everything is simply visible.
  var items = d.querySelectorAll('[data-reveal]');
  if ('IntersectionObserver' in window && !reduce) {
    var io = new IntersectionObserver(function (entries) {
      var n = 0;
      entries.forEach(function (en) {
        if (!en.isIntersecting) return;
        en.target.style.setProperty('--d', Math.min(n++, 5) * 60 + 'ms');
        en.target.classList.add('in');
        io.unobserve(en.target);
      });
    }, { threshold: 0.01 });
    each(items, function (el) { io.observe(el); });
  } else {
    each(items, function (el) { el.classList.add('in'); });
  }

  // Copy buttons on prompt blocks.
  if (!navigator.clipboard) return;
  var blocks = d.querySelectorAll('.prompt');
  var ICON = '<svg class="ic" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><rect x="9" y="9" width="11" height="11" rx="2.5"/><path d="M15 9V6.5A2.5 2.5 0 0 0 12.5 4h-6A2.5 2.5 0 0 0 4 6.5v6A2.5 2.5 0 0 0 6.5 15H9"/></svg>';
  each(blocks, function (block) {
    var pre = block.querySelector('[data-prompt]');
    var slot = block.querySelector('[data-copy-slot]');
    if (!pre || !slot) return;
    var aria = blocks.length > 1 ? 'Copy ' + (pre.getAttribute('aria-label') || 'prompt') : 'Copy prompt';
    var btn = d.createElement('button');
    btn.type = 'button';
    btn.className = 'copy';
    btn.innerHTML = ICON + '<span class="copy__t">Copy</span>';
    var txt = btn.lastChild, timer;
    btn.setAttribute('aria-label', aria);
    var swap = function (label, aria2) {
      btn.setAttribute('aria-label', aria2);
      txt.classList.add('out');
      setTimeout(function () { txt.textContent = label; txt.classList.remove('out'); }, reduce ? 0 : 120);
    };
    btn.addEventListener('click', function () {
      navigator.clipboard.writeText(pre.textContent).then(function () {
        swap('Copied', 'Copied');
        clearTimeout(timer); timer = setTimeout(function () { swap('Copy', aria); }, 1500);
      }, function () { swap('Failed', 'Copy failed'); });
    });
    slot.appendChild(btn);
  });
})();
