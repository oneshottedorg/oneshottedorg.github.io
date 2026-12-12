// Progressive enhancement: copy-to-clipboard for the prompt block.
(function () {
  var pre = document.querySelector('[data-prompt]');
  var slot = document.querySelector('[data-copy-slot]');
  if (!pre || !slot || !navigator.clipboard) return;
  var btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'copy';
  btn.textContent = 'Copy prompt';
  var timer;
  btn.addEventListener('click', function () {
    navigator.clipboard.writeText(pre.textContent).then(function () {
      btn.textContent = 'Copied';
      clearTimeout(timer);
      timer = setTimeout(function () { btn.textContent = 'Copy prompt'; }, 1800);
    }, function () {
      btn.textContent = 'Copy failed';
    });
  });
  slot.appendChild(btn);
})();
