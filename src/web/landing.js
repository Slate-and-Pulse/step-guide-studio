(function () {
  // 1. Preserve backwards-compatible ?src=<url> deep links by forwarding to /app/
  var params = new URLSearchParams(window.location.search);
  if (params.has('src')) {
    var target = new URL('./app/' + window.location.search + window.location.hash, window.location.href);
    window.location.replace(target.href);
    return;
  }

  // 2. Register or clean up Service Worker (auto-unregister on localhost unless ?sw=1)
  if ('serviceWorker' in navigator) {
    var host = window.location.hostname;
    var isLocal = host === 'localhost' || host === '127.0.0.1' || host === '[::1]';
    var forceSw = params.get('sw') === '1';

    if (isLocal && !forceSw) {
      navigator.serviceWorker
        .getRegistrations()
        .then(function (regs) {
          return Promise.all(
            regs.map(function (r) {
              return r.unregister();
            })
          );
        })
        .catch(function () {});
    } else {
      window.addEventListener('load', function () {
        navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(function () {});
      });
    }
  }

  // 3. Progressive interactive preview stepper on the hero card
  var previewRoot = document.querySelector('[data-lp-preview]');
  if (!previewRoot) return;

  var tabs = Array.prototype.slice.call(previewRoot.querySelectorAll('[data-lp-step-tab]'));
  var panels = Array.prototype.slice.call(previewRoot.querySelectorAll('[data-lp-step-panel]'));
  var captions = Array.prototype.slice.call(previewRoot.querySelectorAll('[data-lp-step-caption]'));
  var advanceButtons = Array.prototype.slice.call(previewRoot.querySelectorAll('[data-lp-next-step]'));

  var activeStep = '1';

  function setStep(stepId) {
    activeStep = String(stepId);
    tabs.forEach(function (btn) {
      var isCurrent = btn.getAttribute('data-lp-step-tab') === activeStep;
      btn.setAttribute('aria-pressed', isCurrent ? 'true' : 'false');
    });
    panels.forEach(function (panel) {
      var isCurrent = panel.getAttribute('data-lp-step-panel') === activeStep;
      panel.hidden = !isCurrent;
    });
    captions.forEach(function (cap) {
      var isCurrent = cap.getAttribute('data-lp-step-caption') === activeStep;
      cap.setAttribute('data-active', isCurrent ? 'true' : 'false');
    });
  }

  tabs.forEach(function (btn) {
    btn.addEventListener('click', function () {
      var nextId = btn.getAttribute('data-lp-step-tab');
      if (nextId) setStep(nextId);
    });
  });

  advanceButtons.forEach(function (btn) {
    btn.addEventListener('click', function () {
      var nextId = btn.getAttribute('data-lp-next-step');
      if (nextId) setStep(nextId);
    });
  });

  setStep(activeStep);
})();
