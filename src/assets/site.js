(function () {
  var d = document;
  var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Top bar gains a background once the page scrolls.
  var bar = d.querySelector('[data-bar]');
  function onScroll() { if (bar) bar.classList.toggle('scrolled', window.scrollY > 8); }
  onScroll();
  addEventListener('scroll', onScroll, { passive: true });

  // Scroll reveal. Without JS (or with reduced motion) everything is simply visible.
  var items = d.querySelectorAll('[data-reveal]');
  if ('IntersectionObserver' in window && !reduce) {
    var io = new IntersectionObserver(function (entries) {
      var n = 0;
      entries.forEach(function (en) {
        if (!en.isIntersecting) return;
        en.target.style.setProperty('--d', Math.min(n++, 6) * 60 + 'ms');
        en.target.classList.add('in');
        io.unobserve(en.target);
      });
    }, { rootMargin: '0px 0px -6% 0px', threshold: 0.05 });
    Array.prototype.forEach.call(items, function (el) { io.observe(el); });
  } else {
    Array.prototype.forEach.call(items, function (el) { el.classList.add('in'); });
  }

  // Typewriter: cycles the first prompt of every project, newest first.
  var typer = d.querySelector('.typer');
  if (typer && !reduce) {
    var lines = [];
    try { lines = JSON.parse(typer.getAttribute('data-lines') || '[]'); } catch (e) {}
    if (lines.length) {
      var sr = d.createElement('span');
      sr.className = 'visually-hidden';
      sr.textContent = typer.textContent;
      typer.parentNode.insertBefore(sr, typer);
      typer.setAttribute('aria-hidden', 'true');
      var i = 0, pos = lines[0].length, mode = "del";
      var tick = function () {
        if (d.hidden) { setTimeout(tick, 600); return; }
        var s = lines[i], wait;
        if (mode === "del") {
          pos--; typer.textContent = s.slice(0, pos); wait = 14;
          if (pos <= 0) { i = (i + 1) % lines.length; mode = "type"; wait = 350; }
        } else {
          pos++; typer.textContent = lines[i].slice(0, pos); wait = 26 + Math.random() * 30;
          if (pos >= lines[i].length) { mode = "del"; wait = 2400; }
        }
        setTimeout(tick, wait);
      };
      if (lines.length > 1) setTimeout(function () { mode = "del"; tick(); }, 2400);
    }
  }

  // Copy buttons on prompt blocks.
  if (!navigator.clipboard) return;
  var blocks = d.querySelectorAll('.prompt');
  var ICON = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h8"/></svg>';
  Array.prototype.forEach.call(blocks, function (block) {
    var pre = block.querySelector('[data-prompt]');
    var slot = block.querySelector('[data-copy-slot]');
    if (!pre || !slot) return;
    var aria = blocks.length > 1 ? 'Copy ' + (pre.getAttribute('aria-label') || 'prompt') : 'Copy prompt';
    var btn = d.createElement('button');
    btn.type = 'button';
    btn.className = 'copy';
    btn.innerHTML = ICON + '<span class="copy__t"></span>';
    var txt = btn.lastChild;
    btn.setAttribute('aria-label', aria);
    var timer;
    function reset() { btn.classList.remove('done'); txt.textContent = ''; btn.setAttribute('aria-label', aria); }
    btn.addEventListener('click', function () {
      navigator.clipboard.writeText(pre.textContent).then(function () {
        btn.classList.add('done'); txt.textContent = 'Copied'; btn.setAttribute('aria-label', 'Copied');
        clearTimeout(timer); timer = setTimeout(reset, 1800);
      }, function () { txt.textContent = 'Failed'; btn.setAttribute('aria-label', 'Copy failed'); });
    });
    slot.appendChild(btn);
  });
})();
