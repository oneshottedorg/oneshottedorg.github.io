// Progressive enhancement: a copy button for each prompt block.
(function () {
  if (!navigator.clipboard) return;
  var blocks = document.querySelectorAll('.prompt');
  Array.prototype.forEach.call(blocks, function (block) {
    var pre = block.querySelector('[data-prompt]');
    var slot = block.querySelector('[data-copy-slot]');
    if (!pre || !slot) return;
    var label = blocks.length > 1 ? 'Copy' : 'Copy prompt';
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'copy';
    btn.textContent = label;
    var aria = blocks.length > 1 ? 'Copy ' + (pre.getAttribute('aria-label') || 'prompt') : null;
    if (aria) btn.setAttribute('aria-label', aria);
    var timer;
    btn.addEventListener('click', function () {
      navigator.clipboard.writeText(pre.textContent).then(function () {
        btn.textContent = 'Copied';
        btn.removeAttribute('aria-label');
        clearTimeout(timer);
        timer = setTimeout(function () { btn.textContent = label; if (aria) btn.setAttribute('aria-label', aria); }, 1800);
      }, function () {
        btn.textContent = 'Copy failed';
      });
    });
    slot.appendChild(btn);
  });
})();
