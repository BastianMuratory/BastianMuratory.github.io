/* ============================================================
   Boots a read-only project canvas from the JSON embedded in the
   page as <script type="application/json" id="canvas-data">.
   Every project page under pages/projects/ loads this file and
   nothing else.
   ============================================================ */

(function () {
  'use strict';

  document.addEventListener('DOMContentLoaded', function () {
    var stage = document.querySelector('.cm-stage');
    var viewport = stage && stage.querySelector('.cm-viewport');
    var dataEl = document.getElementById('canvas-data');
    if (!stage || !viewport || !dataEl) return;

    var doc;
    try {
      doc = JSON.parse(dataEl.textContent);
    } catch (err) {
      viewport.innerHTML =
        '<p style="padding:40px;color:#b35a33">This canvas could not be read: ' +
        err.message + '</p>';
      return;
    }

    var map = new CanvasMap({
      viewport: viewport,
      basePath: stage.dataset.base || '../../'
    });
    map.load(doc);

    // Fit once images know their size, so nothing is cut off.
    map.fit();
    window.addEventListener('load', function () { map.fit(); });

    var fitTimer;
    window.addEventListener('resize', function () {
      clearTimeout(fitTimer);
      fitTimer = setTimeout(function () { map.fit(); }, 180);
    });

    // ---- linear reading view (mobile + anyone who prefers it) ----
    var outline = stage.querySelector('.cm-outline');
    if (outline) outline.innerHTML = map.outlineHTML();

    var toggle = stage.querySelector('[data-cm-action="outline"]');
    function setOutline(on) {
      stage.classList.toggle('is-outline', on);
      document.body.classList.toggle('is-outline-mode', on);
      if (toggle) {
        toggle.textContent = on ? '▦' : '☰';
        toggle.title = on ? 'Back to the canvas' : 'Read as a list';
      }
      if (!on) setTimeout(function () { map.fit(); }, 30);
    }
    if (toggle) {
      toggle.addEventListener('click', function () {
        setOutline(!stage.classList.contains('is-outline'));
      });
    }
    if (window.matchMedia('(max-width: 620px)').matches) setOutline(true);

    // ---- zoom buttons ----
    stage.querySelectorAll('[data-cm-action]').forEach(function (btn) {
      var action = btn.dataset.cmAction;
      if (action === 'outline') return;
      btn.addEventListener('click', function () {
        if (action === 'in') map.zoomBy(1.3);
        else if (action === 'out') map.zoomBy(1 / 1.3);
        else if (action === 'fit') map.fit();
      });
    });

    // ---- keyboard ----
    document.addEventListener('keydown', function (e) {
      if (e.target.matches('input, textarea')) return;
      if (e.key === '+' || e.key === '=') { map.zoomBy(1.25); e.preventDefault(); }
      else if (e.key === '-' || e.key === '_') { map.zoomBy(0.8); e.preventDefault(); }
      else if (e.key === '0') { map.fit(); e.preventDefault(); }
    });

    // ---- the "drag to explore" hint fades on first interaction ----
    var hint = stage.querySelector('.cm-hint');
    if (hint) {
      var dismiss = function () {
        hint.classList.add('is-gone');
        viewport.removeEventListener('pointerdown', dismiss);
        viewport.removeEventListener('wheel', dismiss);
      };
      viewport.addEventListener('pointerdown', dismiss);
      viewport.addEventListener('wheel', dismiss, { passive: true });
      setTimeout(dismiss, 7000);
    }

    window.projectCanvas = map;
  });
})();
