(function () {
  var d = document;
  var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var each = function (list, fn) { Array.prototype.forEach.call(list, fn); };

  // Reveal on first scroll into view. Without JS (or with reduced motion) everything is simply visible.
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

  // Floating screenshot that follows the cursor over the project list (fine pointers only).
  var list = d.querySelector('.rows');
  if (list && !reduce && matchMedia('(hover: hover) and (pointer: fine)').matches && innerWidth >= 1180) {
    var box = d.createElement('div');
    box.className = 'preview';
    box.setAttribute('aria-hidden', 'true');
    var img = d.createElement('img');
    img.alt = '';
    box.appendChild(img);
    d.body.appendChild(box);
    var tx = 0, ty = 0, x = 0, y = 0, raf = 0, shown = false;
    var place = function () {
      var r = list.parentNode.getBoundingClientRect();
      return [r.right + 32, Math.max(8, Math.min(ty - 100, innerHeight - 208))];
    };
    var frame = function () {
      var p = place();
      x += (p[0] - x) * 0.18; y += (p[1] - y) * 0.18;
      box.style.translate = x + 'px ' + y + 'px';
      raf = (shown || Math.abs(p[0] - x) + Math.abs(p[1] - y) > 0.5) ? requestAnimationFrame(frame) : 0;
    };
    var show = function (src, e) {
      tx = e.clientX; ty = e.clientY;
      if (!shown) { var p = place(); x = p[0]; y = p[1]; box.style.translate = x + 'px ' + y + 'px'; }
      if (img.getAttribute('src') !== src) img.src = src;
      shown = true; box.classList.add('on');
      if (!raf) raf = requestAnimationFrame(frame);
    };
    var hide = function () { shown = false; box.classList.remove('on'); };
    list.addEventListener('pointermove', function (e) {
      if (e.pointerType === 'touch') return;
      var a = e.target.closest && e.target.closest('.row');
      var src = a && a.getAttribute('data-preview');
      if (src && innerWidth >= 1180 && place()[0] + 320 <= innerWidth - 8) show(src, e); else hide();
    });
    list.addEventListener('pointerleave', hide);
    addEventListener('scroll', hide, { passive: true });
  }

  // Copy buttons on prompt blocks.
  if (!navigator.clipboard) return;
  var blocks = d.querySelectorAll('.prompt');
  each(blocks, function (block) {
    var pre = block.querySelector('[data-prompt]');
    var slot = block.querySelector('[data-copy-slot]');
    if (!pre || !slot) return;
    var aria = blocks.length > 1 ? 'Copy ' + (pre.getAttribute('aria-label') || 'prompt') : 'Copy prompt';
    var btn = d.createElement('button');
    btn.type = 'button';
    btn.className = 'copy';
    btn.innerHTML = '<span class="copy__t">Copy</span>';
    var txt = btn.firstChild, timer;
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
