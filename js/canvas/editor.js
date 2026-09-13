/* ============================================================
   Canvas editor — drag/resize/connect on top of the SAME renderer
   the public pages use, so the editing surface and the published
   surface can never drift apart.

   Exports a complete pages/projects/<slug>.html that you drop into
   the repo. Re-open that same .html here later to keep editing it.
   ============================================================ */

(function () {
  'use strict';

  var IMAGE_DIR = 'assets/images/Projects/';
  var STORE_KEY = 'bm-canvas-editor-v1';
  var GRID = 10;

  var NOTE_TONES = {
    yellow: '#ffe9a8', pink: '#ffd4c4', blue: '#c9e6ef',
    green: '#d4e8c4', lilac: '#e0d6f0'
  };
  var EDGE_COLORS = ['#4a9fb5', '#f08c5d', '#7a9e5c', '#9b7ab5', '#8a8078'];

  var map, stage, viewport, panel, statusEl, slugInput;
  var selection = null;           // {kind:'node'|'edge', id}
  var drag = null;
  var connecting = null;
  var snapOn = true;
  var undoStack = [], redoStack = [];
  var dirty = false;

  /* ------------------------------------------------ helpers ---- */

  function $(sel, root) { return (root || document).querySelector(sel); }
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function snap(v) { return snapOn ? Math.round(v / GRID) * GRID : Math.round(v); }
  function findNode(id) {
    return map.doc.nodes.filter(function (n) { return n.id === id; })[0];
  }
  function findEdge(id) {
    return map.doc.edges.filter(function (e) { return e.id === id; })[0];
  }
  function status(text, sticky) {
    statusEl.textContent = text;
    if (!sticky) setTimeout(function () {
      if (statusEl.textContent === text) statusEl.textContent = dirty ? 'Unsaved changes' : '';
    }, 2600);
  }

  /* -------------------------------------------- undo / redo ---- */

  function pushUndo() {
    undoStack.push(JSON.stringify(map.doc));
    if (undoStack.length > 80) undoStack.shift();
    redoStack.length = 0;
    updateHistoryButtons();
  }

  function updateHistoryButtons() {
    $('#ce-undo').disabled = !undoStack.length;
    $('#ce-redo').disabled = !redoStack.length;
  }

  function undo() {
    if (!undoStack.length) return;
    redoStack.push(JSON.stringify(map.doc));
    map.load(JSON.parse(undoStack.pop()));
    selection = null;
    afterChange(true);
    updateHistoryButtons();
  }

  function redo() {
    if (!redoStack.length) return;
    undoStack.push(JSON.stringify(map.doc));
    map.load(JSON.parse(redoStack.pop()));
    selection = null;
    afterChange(true);
    updateHistoryButtons();
  }

  /* ---------------------------------------------- persistence -- */

  function autosave() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify({
        slug: slugInput.value, doc: map.doc
      }));
    } catch (err) { /* private mode, quota — not worth interrupting for */ }
  }

  function afterChange(skipUndoFlag) {
    dirty = true;
    map.render();
    decorateSelection();
    buildInspector();
    autosave();
    if (!skipUndoFlag) status('Unsaved changes', true);
  }

  /* ------------------------------------------------ selection -- */

  function select(kind, id) {
    selection = id ? { kind: kind, id: id } : null;
    decorateSelection();
    buildInspector();
  }

  function decorateSelection() {
    // clear
    Object.keys(map.nodeEls).forEach(function (id) {
      var node = map.nodeEls[id];
      node.classList.remove('is-selected');
      node.querySelectorAll('.ce-handle, .ce-anchor').forEach(function (h) { h.remove(); });
    });
    map.svg.querySelectorAll('g').forEach(function (g) { g.classList.remove('is-selected'); });

    if (!selection) return;

    if (selection.kind === 'edge') {
      var g = map.svg.querySelector('g[data-edge-id="' + selection.id + '"]');
      if (g) g.classList.add('is-selected');
      return;
    }

    var host = map.nodeEls[selection.id];
    if (!host) return;
    host.classList.add('is-selected');

    ['se', 'e', 's'].forEach(function (which) {
      var h = el('div', 'ce-handle ce-handle--' + which);
      h.dataset.resize = which;
      host.appendChild(h);
    });
    ['top', 'right', 'bottom', 'left'].forEach(function (side) {
      var a = el('div', 'ce-anchor ce-anchor--' + side);
      a.dataset.anchor = side;
      a.title = 'Drag to another card to draw an arrow';
      host.appendChild(a);
    });
  }

  /* -------------------------------------------- node creation -- */

  function centerOfView() {
    var rect = viewport.getBoundingClientRect();
    return map.toWorld(rect.left + rect.width / 2, rect.top + rect.height / 2);
  }

  var SEEDS = {
    title: { text: 'Project title', kicker: '2026', size: 46 },
    text:  { text: '### A heading\nSome **context** about this part of the project.\n\n- one thing\n- another thing' },
    note:  { text: 'A thought worth pinning down.', tone: 'yellow' },
    image: { src: IMAGE_DIR + 'replace-me.jpg', caption: 'Caption', fit: 'cover', frame: true },
    video: { src: 'https://youtu.be/dQw4w9WgXcQ' },
    link:  { text: 'View on GitHub', href: 'https://github.com/BastianMuratory', icon: '↗' },
    group: { label: 'Section' }
  };

  function addNode(type, at) {
    var size = CanvasMap.defaultSize[type];
    var c = at || centerOfView();
    var node = Object.assign({
      id: CanvasMap.uid(),
      type: type,
      x: snap(c.x - size.w / 2),
      y: snap(c.y - size.h / 2),
      w: size.w,
      h: size.h
    }, SEEDS[type] || {});

    pushUndo();
    if (type === 'group') map.doc.nodes.unshift(node);
    else map.doc.nodes.push(node);
    afterChange();
    select('node', node.id);
    return node;
  }

  /* --------------------------------------- pointer interaction - */

  function onPointerDown(e) {
    if (e.button !== 0) return;

    var handleEl = e.target.closest('.ce-handle');
    var anchorEl = e.target.closest('.ce-anchor');
    var nodeEl = e.target.closest('.cm-node');
    var edgeG = e.target.closest('g[data-edge-id]');

    if (anchorEl && nodeEl) {
      e.preventDefault();
      e.stopPropagation();
      startConnect(nodeEl.dataset.id, anchorEl.dataset.anchor, e);
      return;
    }

    if (handleEl && nodeEl) {
      e.preventDefault();
      e.stopPropagation();
      var rn = findNode(nodeEl.dataset.id);
      drag = {
        mode: 'resize', dir: handleEl.dataset.resize, node: rn,
        sx: e.clientX, sy: e.clientY, w0: rn.w, h0: rn.h
      };
      window.addEventListener('pointermove', onPointerMove);
      window.addEventListener('pointerup', onPointerUp);
      pushUndo();
      return;
    }

    if (nodeEl) {
      e.preventDefault();
      var node = findNode(nodeEl.dataset.id);
      if (!node) return;
      select('node', node.id);
      drag = {
        mode: 'move', node: node, moved: false,
        sx: e.clientX, sy: e.clientY, x0: node.x, y0: node.y
      };
      window.addEventListener('pointermove', onPointerMove);
      window.addEventListener('pointerup', onPointerUp);
      return;
    }

    if (edgeG) {
      e.preventDefault();
      select('edge', edgeG.dataset.edgeId);
      return;
    }

    select(null);
  }

  function onPointerMove(e) {
    if (!drag) return;
    var dx = (e.clientX - drag.sx) / map.zoom;
    var dy = (e.clientY - drag.sy) / map.zoom;

    if (drag.mode === 'move') {
      if (!drag.moved && Math.hypot(dx, dy) * map.zoom > 3) {
        drag.moved = true;
        pushUndo();
      }
      if (!drag.moved) return;
      drag.node.x = snap(drag.x0 + dx);
      drag.node.y = snap(drag.y0 + dy);
      var host = map.nodeEls[drag.node.id];
      host.style.left = drag.node.x + 'px';
      host.style.top = drag.node.y + 'px';
      map.drawEdges();
      if (selection && selection.kind === 'edge') decorateSelection();
    } else if (drag.mode === 'resize') {
      if (drag.dir === 'se' || drag.dir === 'e')
        drag.node.w = Math.max(70, snap(drag.w0 + dx));
      if (drag.dir === 'se' || drag.dir === 's')
        drag.node.h = Math.max(50, snap(drag.h0 + dy));
      var h2 = map.nodeEls[drag.node.id];
      h2.style.width = drag.node.w + 'px';
      h2.style.height = drag.node.h + 'px';
      map.drawEdges();
    }
  }

  function onPointerUp() {
    window.removeEventListener('pointermove', onPointerMove);
    window.removeEventListener('pointerup', onPointerUp);
    if (drag && (drag.moved || drag.mode === 'resize')) {
      dirty = true;
      autosave();
      buildInspector();
      status('Unsaved changes', true);
    }
    drag = null;
  }

  /* ------------------------------------------------ connecting - */

  function startConnect(fromId, side, e) {
    var NS = 'http://www.w3.org/2000/svg';
    var ghost = document.createElementNS(NS, 'path');
    ghost.setAttribute('fill', 'none');
    ghost.setAttribute('stroke', '#f08c5d');
    ghost.setAttribute('stroke-width', '2.5');
    ghost.setAttribute('stroke-dasharray', '6 6');
    map.svg.appendChild(ghost);

    connecting = { from: fromId, side: side, ghost: ghost, hover: null };
    stage.classList.add('is-connecting');

    function move(ev) {
      var from = findNode(fromId);
      var a = map._anchor(from, side, from);
      var p = map.toWorld(ev.clientX, ev.clientY);
      ghost.setAttribute('d', 'M ' + a.x + ' ' + a.y + ' L ' + p.x + ' ' + p.y);

      var over = document.elementFromPoint(ev.clientX, ev.clientY);
      var host = over && over.closest ? over.closest('.cm-node') : null;
      if (connecting.hover && connecting.hover !== host)
        connecting.hover.classList.remove('ce-droptarget');
      if (host && host.dataset.id !== fromId) {
        host.classList.add('ce-droptarget');
        connecting.hover = host;
      } else {
        connecting.hover = null;
      }
    }

    function up(ev) {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      stage.classList.remove('is-connecting');
      ghost.remove();
      if (connecting.hover) connecting.hover.classList.remove('ce-droptarget');

      var over = document.elementFromPoint(ev.clientX, ev.clientY);
      var host = over && over.closest ? over.closest('.cm-node') : null;
      if (host && host.dataset.id !== fromId) {
        pushUndo();
        var edge = {
          id: CanvasMap.uid('e'),
          from: fromId, to: host.dataset.id,
          fromSide: side, toSide: 'auto',
          style: 'solid', arrow: 'end', color: '#4a9fb5'
        };
        map.doc.edges.push(edge);
        afterChange();
        select('edge', edge.id);
        status('Arrow added');
      }
      connecting = null;
    }

    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    e.target.releasePointerCapture && e.target.releasePointerCapture(e.pointerId);
  }

  /* ------------------------------------------------ inspector -- */

  function field(label, control, help) {
    var wrap = el('div', 'ce-field');
    if (label) wrap.appendChild(el('label', null, label));
    wrap.appendChild(control);
    if (help) wrap.appendChild(el('div', 'ce-help', help));
    return wrap;
  }

  function textInput(value, onInput, type) {
    var i = document.createElement('input');
    i.type = type || 'text';
    i.value = value == null ? '' : value;
    i.addEventListener('input', function () { onInput(i.value); });
    return i;
  }

  function numberInput(value, onInput) {
    var i = document.createElement('input');
    i.type = 'number';
    i.value = value == null ? '' : value;
    i.addEventListener('input', function () { onInput(Number(i.value)); });
    return i;
  }

  function textArea(value, onInput) {
    var t = document.createElement('textarea');
    t.value = value || '';
    t.addEventListener('input', function () { onInput(t.value); });
    return t;
  }

  function selectBox(value, options, onChange) {
    var s = document.createElement('select');
    options.forEach(function (opt) {
      var o = document.createElement('option');
      o.value = opt[0];
      o.textContent = opt[1];
      if (opt[0] === value) o.selected = true;
      s.appendChild(o);
    });
    s.addEventListener('change', function () { onChange(s.value); });
    return s;
  }

  /* Live edits re-render but must not flood the undo stack, so they
     snapshot once when a field is first touched. */
  function liveEdit(target, key, value) {
    if (!liveEdit._armed) { pushUndo(); liveEdit._armed = true; }
    target[key] = value;
    dirty = true;
    map.render();
    decorateSelection();
    autosave();
  }
  function armLiveEdit() { liveEdit._armed = false; }

  function buildInspector() {
    panel.innerHTML = '';
    armLiveEdit();

    if (!selection) { inspectDocument(); return; }
    if (selection.kind === 'edge') { inspectEdge(findEdge(selection.id)); return; }
    inspectNode(findNode(selection.id));
  }

  function inspectDocument() {
    panel.appendChild(el('h2', null, 'Project page'));

    panel.appendChild(field('Title', textInput(map.doc.title, function (v) {
      map.doc.title = v; dirty = true; autosave();
    })));
    panel.appendChild(field('Subtitle', textInput(map.doc.subtitle, function (v) {
      map.doc.subtitle = v; dirty = true; autosave();
    })));
    panel.appendChild(field('Technologies',
      textInput((map.doc.tech || []).join(', '), function (v) {
        map.doc.tech = v.split(',').map(function (s) { return s.trim(); })
                        .filter(Boolean);
        dirty = true; autosave();
      }), 'Comma separated. Shown as chips under the title.'));

    panel.appendChild(el('h2', null, 'How this works'));
    var help = el('div', 'ce-empty');
    help.innerHTML =
      'Add cards from the left rail, drag them around, then drag a <b>blue dot</b> ' +
      'from one card onto another to draw an arrow.' +
      '<p style="margin:10px 0 0">Drop an image file straight onto the canvas to ' +
      'place it.</p>' +
      '<p style="margin:10px 0 0"><kbd>Del</kbd> remove · <kbd>Ctrl</kbd>+<kbd>D</kbd> ' +
      'duplicate · <kbd>Ctrl</kbd>+<kbd>Z</kbd> undo · arrows nudge · ' +
      '<kbd>0</kbd> fit to screen</p>';
    panel.appendChild(help);
  }

  function inspectNode(node) {
    if (!node) return;
    var label = node.type.charAt(0).toUpperCase() + node.type.slice(1);
    panel.appendChild(el('h2', null, label + ' card'));

    if (node.type === 'title') {
      panel.appendChild(field('Text', textInput(node.text, function (v) {
        liveEdit(node, 'text', v);
      })));
      panel.appendChild(field('Kicker', textInput(node.kicker, function (v) {
        liveEdit(node, 'kicker', v);
      }), 'Small caps line above the title — a year, a role.'));
      panel.appendChild(field('Font size', numberInput(node.size || 46, function (v) {
        liveEdit(node, 'size', v);
      })));
    }

    if (node.type === 'text' || node.type === 'note') {
      panel.appendChild(field('Content', textArea(node.text, function (v) {
        liveEdit(node, 'text', v);
      }), '### heading · **bold** · *italic* · `code` · - list · [link](url)'));
    }

    if (node.type === 'note') {
      var swatches = el('div', 'ce-swatches');
      Object.keys(NOTE_TONES).forEach(function (tone) {
        var s = el('button', 'ce-swatch' + ((node.tone || 'yellow') === tone ? ' is-active' : ''));
        s.style.background = NOTE_TONES[tone];
        s.title = tone;
        s.addEventListener('click', function () {
          liveEdit(node, 'tone', tone);
          buildInspector();
        });
        swatches.appendChild(s);
      });
      panel.appendChild(field('Paper colour', swatches));
    }

    if (node.type === 'image') {
      panel.appendChild(field('Image path', textInput(node.src, function (v) {
        delete map.previews[node.id];
        liveEdit(node, 'src', v);
      }), 'Relative to the repo root, e.g. ' + IMAGE_DIR + 'robot.jpg'));
      panel.appendChild(field('Caption', textInput(node.caption, function (v) {
        liveEdit(node, 'caption', v);
      })));
      panel.appendChild(field('Fit', selectBox(node.fit || 'cover', [
        ['cover', 'Fill the card (crop)'], ['contain', 'Fit inside (no crop)']
      ], function (v) { liveEdit(node, 'fit', v); })));
      panel.appendChild(field('Frame', selectBox(node.frame === false ? 'no' : 'yes', [
        ['yes', 'White photo frame'], ['no', 'No frame']
      ], function (v) { liveEdit(node, 'frame', v === 'yes'); })));
      if (map.previews[node.id]) {
        panel.appendChild(el('div', 'ce-help',
          '⚠ Showing a local preview. Copy the file into ' + IMAGE_DIR +
          ' in the repo, or the published page will show a blank frame.'));
      }
    }

    if (node.type === 'video') {
      panel.appendChild(field('Video', textInput(node.src, function (v) {
        liveEdit(node, 'src', v);
      }), 'A YouTube link, or a path like assets/videos/demo.mp4'));
    }

    if (node.type === 'link') {
      panel.appendChild(field('Label', textInput(node.text, function (v) {
        liveEdit(node, 'text', v);
      })));
      panel.appendChild(field('URL', textInput(node.href, function (v) {
        liveEdit(node, 'href', v);
      })));
      panel.appendChild(field('Icon', textInput(node.icon || '↗', function (v) {
        liveEdit(node, 'icon', v);
      })));
    }

    if (node.type === 'group') {
      panel.appendChild(field('Label', textInput(node.label, function (v) {
        liveEdit(node, 'label', v);
      })));
    }

    panel.appendChild(el('h2', null, 'Position & size'));
    var pos = el('div', 'ce-row');
    pos.appendChild(field('X', numberInput(node.x, function (v) { liveEdit(node, 'x', v); })));
    pos.appendChild(field('Y', numberInput(node.y, function (v) { liveEdit(node, 'y', v); })));
    panel.appendChild(pos);
    var size = el('div', 'ce-row');
    size.appendChild(field('Width', numberInput(node.w, function (v) { liveEdit(node, 'w', v); })));
    size.appendChild(field('Height', numberInput(node.h, function (v) { liveEdit(node, 'h', v); })));
    panel.appendChild(size);
    panel.appendChild(field('Tilt', numberInput(node.rotate || 0, function (v) {
      liveEdit(node, 'rotate', v);
    }), 'Degrees. A degree or two makes a sticky note look pinned.'));

    var front = el('button', 'ce-btn', 'Bring to front');
    front.style.width = '100%';
    front.addEventListener('click', function () {
      pushUndo();
      map.doc.nodes = map.doc.nodes.filter(function (n) { return n !== node; });
      map.doc.nodes.push(node);
      afterChange();
    });
    panel.appendChild(field(null, front));

    var del = el('button', 'ce-danger', 'Delete this card');
    del.addEventListener('click', deleteSelection);
    panel.appendChild(del);
  }

  function inspectEdge(edge) {
    if (!edge) return;
    panel.appendChild(el('h2', null, 'Arrow'));

    panel.appendChild(field('Label', textInput(edge.label, function (v) {
      liveEdit(edge, 'label', v);
    }), 'Optional words along the arrow.'));

    var sides = [['auto', 'Auto'], ['top', 'Top'], ['right', 'Right'],
                 ['bottom', 'Bottom'], ['left', 'Left']];
    var row = el('div', 'ce-row');
    row.appendChild(field('Leaves from', selectBox(edge.fromSide || 'auto', sides,
      function (v) { liveEdit(edge, 'fromSide', v); })));
    row.appendChild(field('Arrives at', selectBox(edge.toSide || 'auto', sides,
      function (v) { liveEdit(edge, 'toSide', v); })));
    panel.appendChild(row);

    panel.appendChild(field('Line', selectBox(edge.style || 'solid', [
      ['solid', 'Solid'], ['dashed', 'Dashed'], ['dotted', 'Dotted']
    ], function (v) { liveEdit(edge, 'style', v); })));

    panel.appendChild(field('Heads', selectBox(edge.arrow || 'end', [
      ['end', 'One way →'], ['both', 'Both ways ↔'], ['none', 'No head —']
    ], function (v) { liveEdit(edge, 'arrow', v); })));

    var swatches = el('div', 'ce-swatches');
    EDGE_COLORS.forEach(function (color) {
      var s = el('button', 'ce-swatch' + ((edge.color || '#4a9fb5') === color ? ' is-active' : ''));
      s.style.background = color;
      s.addEventListener('click', function () {
        liveEdit(edge, 'color', color);
        buildInspector();
      });
      swatches.appendChild(s);
    });
    panel.appendChild(field('Colour', swatches));

    panel.appendChild(field('Thickness', numberInput(edge.width || 2.5, function (v) {
      liveEdit(edge, 'width', v);
    })));

    var del = el('button', 'ce-danger', 'Delete this arrow');
    del.addEventListener('click', deleteSelection);
    panel.appendChild(del);
  }

  /* ------------------------------------------------- commands -- */

  function deleteSelection() {
    if (!selection) return;
    pushUndo();
    if (selection.kind === 'node') {
      map.doc.nodes = map.doc.nodes.filter(function (n) { return n.id !== selection.id; });
      map.doc.edges = map.doc.edges.filter(function (e) {
        return e.from !== selection.id && e.to !== selection.id;
      });
    } else {
      map.doc.edges = map.doc.edges.filter(function (e) { return e.id !== selection.id; });
    }
    selection = null;
    afterChange();
  }

  function duplicateSelection() {
    if (!selection || selection.kind !== 'node') return;
    var src = findNode(selection.id);
    if (!src) return;
    pushUndo();
    var copy = Object.assign({}, src, {
      id: CanvasMap.uid(), x: src.x + 30, y: src.y + 30
    });
    map.doc.nodes.push(copy);
    if (map.previews[src.id]) map.previews[copy.id] = map.previews[src.id];
    afterChange();
    select('node', copy.id);
  }

  function nudge(dx, dy) {
    if (!selection || selection.kind !== 'node') return;
    var node = findNode(selection.id);
    if (!node) return;
    pushUndo();
    node.x += dx; node.y += dy;
    afterChange();
  }

  /* --------------------------------------------------- export -- */

  function slugify(text) {
    return String(text || 'project').toLowerCase()
      .normalize('NFD').replace(/[̀-ͯ]/g, '')
      .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'project';
  }

  function download(filename, content, mime) {
    var blob = new Blob([content], { type: mime || 'text/plain;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  function cleanDoc() {
    return {
      title: map.doc.title || '',
      subtitle: map.doc.subtitle || '',
      tech: map.doc.tech || [],
      nodes: map.doc.nodes,
      edges: map.doc.edges
    };
  }

  function pageHTML(slug) {
    var doc = cleanDoc();
    var esc = CanvasMap.escapeHTML;
    var chips = (doc.tech || []).map(function (t) {
      return '          <span class="tech-chip">' + esc(t) + '</span>';
    }).join('\n');

    return '<!DOCTYPE html>\n' +
'<html lang="en">\n' +
'<head>\n' +
'  <meta charset="utf-8">\n' +
'  <link rel="icon" href="../../assets/images/me600.png" />\n' +
'  <title>' + esc(doc.title) + ' - Bastian Muratory</title>\n' +
'  <meta name="description" content="' + esc(doc.subtitle) + '" />\n' +
'  <meta name="viewport" content="width=device-width, initial-scale=1" />\n' +
'\n' +
'  <link rel="stylesheet" href="../../css/layout.css">\n' +
'  <link rel="stylesheet" href="../../css/utilities.css">\n' +
'  <link rel="stylesheet" href="../../css/theme.css">\n' +
'  <link rel="stylesheet" href="../../css/canvas.css">\n' +
'\n' +
'  <script defer src="../../js/canvas/renderer.js"><\/script>\n' +
'  <script defer src="../../js/canvas/viewer.js"><\/script>\n' +
'</head>\n' +
'<body class="project-canvas-body">\n' +
'  <nav class="navbar">\n' +
'    <div class="navbar-left">\n' +
'      <a href="../../index.html" class="button button-secondary">Home</a>\n' +
'    </div>\n' +
'    <div class="navbar-center">\n' +
'      <a href="../projects.html">Projects</a>\n' +
'      <a href="../origami.html">Origami</a>\n' +
'      <a href="../games-reviews.html">Games</a>\n' +
'      <a href="../tools.html">Tools</a>\n' +
'    </div>\n' +
'    <div class="navbar-right">\n' +
'      <a href="mailto:bastian.muratory@gmail.com" class="button button-secondary">Contact Me</a>\n' +
'    </div>\n' +
'  </nav>\n' +
'\n' +
'  <header class="project-head">\n' +
'    <a class="project-back" href="../projects.html">← All projects</a>\n' +
'    <div class="project-head-main">\n' +
'      <div>\n' +
'        <h1>' + esc(doc.title) + '</h1>\n' +
'        <p>' + esc(doc.subtitle) + '</p>\n' +
'      </div>\n' +
'      <div class="tech-chips">\n' + chips + '\n' +
'      </div>\n' +
'    </div>\n' +
'  </header>\n' +
'\n' +
'  <div class="cm-stage project-stage" data-base="../../">\n' +
'    <div class="cm-viewport"></div>\n' +
'    <div class="cm-hint">Drag to move · scroll to zoom · double-click to zoom in</div>\n' +
'    <div class="cm-controls">\n' +
'      <button type="button" data-cm-action="in" title="Zoom in">+</button>\n' +
'      <button type="button" data-cm-action="out" title="Zoom out">−</button>\n' +
'      <button type="button" data-cm-action="fit" title="Fit to screen">⤢</button>\n' +
'      <button type="button" data-cm-action="outline" title="Read as a list">☰</button>\n' +
'    </div>\n' +
'    <div class="cm-outline"></div>\n' +
'  </div>\n' +
'\n' +
'  <script type="application/json" id="canvas-data">\n' +
JSON.stringify(doc, null, 2) + '\n' +
'  <\/script>\n' +
'</body>\n' +
'</html>\n';
  }

  function exportPage() {
    var slug = slugify(slugInput.value || map.doc.title);
    slugInput.value = slug;
    download(slug + '.html', pageHTML(slug), 'text/html;charset=utf-8');
    dirty = false;
    status('Saved ' + slug + '.html → drop it in pages/projects/', true);
  }

  function exportJSON() {
    var slug = slugify(slugInput.value || map.doc.title);
    download(slug + '.canvas.json', JSON.stringify(cleanDoc(), null, 2),
             'application/json');
    status('Canvas JSON saved');
  }

  function openFile(file) {
    var reader = new FileReader();
    reader.onload = function () {
      var text = String(reader.result);
      var doc;
      try {
        if (/\.html?$/i.test(file.name)) {
          var m = text.match(
            /<script[^>]*id=["']canvas-data["'][^>]*>([\s\S]*?)<\/script>/i);
          if (!m) throw new Error('No canvas data found in that page.');
          doc = JSON.parse(m[1]);
          slugInput.value = file.name.replace(/\.html?$/i, '');
        } else {
          doc = JSON.parse(text);
          slugInput.value = file.name.replace(/\.canvas\.json$|\.json$/i, '');
        }
      } catch (err) {
        alert('Could not read that file:\n' + err.message);
        return;
      }
      pushUndo();
      map.previews = {};
      map.load(doc);
      selection = null;
      map.fit();
      afterChange(true);
      dirty = false;
      status('Opened ' + file.name);
    };
    reader.readAsText(file);
  }

  /* ------------------------------------------------ image drop - */

  function handleDroppedImage(file, at) {
    var reader = new FileReader();
    reader.onload = function () {
      var node = addNode('image', at);
      node.src = IMAGE_DIR + file.name;
      node.caption = '';
      map.previews[node.id] = String(reader.result);

      var probe = new Image();
      probe.onload = function () {
        var ratio = probe.height / probe.width;
        node.h = Math.round(node.w * ratio) + 0;
        afterChange();
        select('node', node.id);
      };
      probe.src = String(reader.result);

      afterChange();
      select('node', node.id);
      status('Copy ' + file.name + ' into ' + IMAGE_DIR, true);
    };
    reader.readAsDataURL(file);
  }

  /* ---------------------------------------------------- setup -- */

  // The published example page, so "what the editor shows" and
  // "what visitors see" start from exactly the same document.
  function demoDoc() {
    return {
        "title": "Aquarium Monitor",
        "subtitle": "An ESP32 that keeps 300 litres of water honest",
        "tech": [
            "C++",
            "ESP32",
            "MQTT",
            "InfluxDB",
            "Grafana"
        ],
        "nodes": [
            {
                "id": "t1",
                "type": "title",
                "x": -40,
                "y": -110,
                "w": 560,
                "h": 160,
                "text": "Aquarium Monitor",
                "kicker": "2025 · personal project",
                "size": 54
            },
            {
                "id": "p1",
                "type": "text",
                "x": -40,
                "y": 90,
                "w": 330,
                "h": 200,
                "text": "### Why\nThe tank kept drifting a full degree overnight and I only ever noticed the morning after.\n\nI wanted something that **watches while I don't**."
            },
            {
                "id": "p2",
                "type": "note",
                "x": 330,
                "y": 110,
                "w": 230,
                "h": 165,
                "rotate": -2.5,
                "tone": "yellow",
                "text": "Rule I set myself: if it needs a laptop to read it, it has failed."
            },
            {
                "id": "g1",
                "type": "group",
                "x": -90,
                "y": 360,
                "w": 660,
                "h": 390,
                "label": "Hardware"
            },
            {
                "id": "h1",
                "type": "text",
                "x": -50,
                "y": 425,
                "w": 290,
                "h": 200,
                "text": "### The board\nESP32-S3, three `DS18B20` probes on one bus, and a float switch wired to an interrupt pin.\n\n- deep sleep between reads\n- 18650 + solar, because outlets are far"
            },
            {
                "id": "h2",
                "type": "image",
                "x": 270,
                "y": 420,
                "w": 280,
                "h": 250,
                "src": "assets/images/Projects/placeholder-board.jpg",
                "caption": "The first, extremely ugly prototype",
                "fit": "cover",
                "frame": true
            },
            {
                "id": "g2",
                "type": "group",
                "x": 640,
                "y": 360,
                "w": 660,
                "h": 390,
                "label": "Software"
            },
            {
                "id": "s1",
                "type": "text",
                "x": 680,
                "y": 425,
                "w": 270,
                "h": 200,
                "text": "### Firmware\nArduino core, but the loop is a small state machine so a failed sensor never blocks the others.\n\nRetries back off, then give up loudly."
            },
            {
                "id": "s2",
                "type": "text",
                "x": 980,
                "y": 425,
                "w": 280,
                "h": 200,
                "text": "### Data path\nMQTT → a Raspberry Pi → Telegraf → InfluxDB.\n\nGrafana draws it and shouts on Telegram when the water moves too fast."
            },
            {
                "id": "r1",
                "type": "image",
                "x": 640,
                "y": 70,
                "w": 440,
                "h": 250,
                "src": "assets/images/Projects/placeholder-dashboard.png",
                "caption": "The dashboard I actually look at",
                "fit": "cover",
                "frame": true
            },
            {
                "id": "r2",
                "type": "note",
                "x": 1120,
                "y": 90,
                "w": 230,
                "h": 180,
                "rotate": 2,
                "tone": "blue",
                "text": "What I'd change: one bus for three probes was clever and fragile. Next time, three pins."
            },
            {
                "id": "l1",
                "type": "link",
                "x": -50,
                "y": 880,
                "w": 250,
                "h": 56,
                "text": "Source on GitHub",
                "href": "https://github.com/BastianMuratory",
                "icon": "↗"
            },
            {
                "id": "l2",
                "type": "link",
                "x": 230,
                "y": 880,
                "w": 260,
                "h": 56,
                "text": "Wiring diagram (PDF)",
                "href": "#",
                "icon": "▤"
            }
        ],
        "edges": [
            {
                "id": "e1",
                "from": "p1",
                "to": "h1",
                "fromSide": "bottom",
                "toSide": "top",
                "label": "so I built",
                "style": "solid",
                "arrow": "end",
                "color": "#4a9fb5"
            },
            {
                "id": "e2",
                "from": "h1",
                "to": "h2",
                "fromSide": "right",
                "toSide": "left",
                "style": "dashed",
                "arrow": "end",
                "color": "#8a8078"
            },
            {
                "id": "e3",
                "from": "h1",
                "to": "s1",
                "fromSide": "bottom",
                "toSide": "bottom",
                "label": "runs",
                "style": "solid",
                "arrow": "end",
                "color": "#f08c5d"
            },
            {
                "id": "e4",
                "from": "s1",
                "to": "s2",
                "fromSide": "right",
                "toSide": "left",
                "label": "publishes",
                "style": "solid",
                "arrow": "end",
                "color": "#f08c5d"
            },
            {
                "id": "e5",
                "from": "s2",
                "to": "r1",
                "fromSide": "top",
                "toSide": "bottom",
                "label": "draws",
                "style": "solid",
                "arrow": "end",
                "color": "#4a9fb5"
            },
            {
                "id": "e6",
                "from": "p2",
                "to": "r1",
                "fromSide": "right",
                "toSide": "left",
                "style": "dotted",
                "arrow": "none",
                "color": "#8a8078"
            },
            {
                "id": "e7",
                "from": "r1",
                "to": "r2",
                "fromSide": "right",
                "toSide": "left",
                "style": "dotted",
                "arrow": "end",
                "color": "#8a8078"
            }
        ]
    };
  }

  document.addEventListener('DOMContentLoaded', function () {
    stage = $('.ce-stage');
    viewport = $('.cm-viewport');
    panel = $('.ce-panel');
    statusEl = $('.ce-status');
    slugInput = $('.ce-slug');

    map = new CanvasMap({
      viewport: viewport,
      basePath: '../',
      editable: true
    });

    var restored = null;
    try { restored = JSON.parse(localStorage.getItem(STORE_KEY) || 'null'); }
    catch (err) { restored = null; }

    if (restored && restored.doc && restored.doc.nodes && restored.doc.nodes.length) {
      map.load(restored.doc);
      slugInput.value = restored.slug || 'project';
      status('Restored your last session', true);
    } else {
      map.load(demoDoc());
      slugInput.value = 'aquarium-monitor';
    }

    map.fit();
    buildInspector();
    updateHistoryButtons();

    // tool rail
    document.querySelectorAll('[data-add]').forEach(function (btn) {
      btn.addEventListener('click', function () { addNode(btn.dataset.add); });
    });

    // pointer interaction — capture so it runs before the renderer's panning
    viewport.addEventListener('pointerdown', onPointerDown, true);

    // links are content here, not navigation
    viewport.addEventListener('click', function (e) {
      if (e.target.closest('a')) e.preventDefault();
    });

    // zoom readout
    var zoomLabel = $('.ce-zoomlabel');
    var origApply = map.apply.bind(map);
    map.apply = function () {
      origApply();
      zoomLabel.textContent = Math.round(map.zoom * 100) + '%';
    };
    map.apply();

    // top bar
    $('#ce-undo').addEventListener('click', undo);
    $('#ce-redo').addEventListener('click', redo);
    $('#ce-fit').addEventListener('click', function () { map.fit(); });
    $('#ce-export').addEventListener('click', exportPage);
    $('#ce-json').addEventListener('click', exportJSON);
    $('#ce-new').addEventListener('click', function () {
      if (dirty && !confirm('Start a blank canvas? Unsaved changes are lost.')) return;
      pushUndo();
      map.previews = {};
      map.load({ title: 'New project', subtitle: '', tech: [], nodes: [], edges: [] });
      selection = null;
      map.tx = 400; map.ty = 260; map.zoom = 1; map.apply();
      afterChange(true);
    });

    var picker = $('#ce-file');
    $('#ce-open').addEventListener('click', function () { picker.click(); });
    picker.addEventListener('change', function () {
      if (picker.files[0]) openFile(picker.files[0]);
      picker.value = '';
    });

    var snapBtn = $('#ce-snap');
    snapBtn.classList.toggle('is-active', snapOn);
    snapBtn.addEventListener('click', function () {
      snapOn = !snapOn;
      snapBtn.classList.toggle('is-active', snapOn);
      status(snapOn ? 'Snapping to grid' : 'Free positioning');
    });

    // drag & drop images
    ['dragover', 'drop'].forEach(function (type) {
      viewport.addEventListener(type, function (e) {
        e.preventDefault();
        if (type !== 'drop') return;
        var at = map.toWorld(e.clientX, e.clientY);
        Array.from(e.dataTransfer.files).forEach(function (file, i) {
          if (!/^image\//.test(file.type)) return;
          handleDroppedImage(file, { x: at.x + i * 40, y: at.y + i * 40 });
        });
      });
    });

    // keyboard
    document.addEventListener('keydown', function (e) {
      if (e.target.matches('input, textarea, select')) return;
      var meta = e.ctrlKey || e.metaKey;

      if (meta && e.key.toLowerCase() === 'z' && !e.shiftKey) { e.preventDefault(); undo(); }
      else if (meta && (e.key.toLowerCase() === 'y' ||
                        (e.shiftKey && e.key.toLowerCase() === 'z'))) { e.preventDefault(); redo(); }
      else if (meta && e.key.toLowerCase() === 'd') { e.preventDefault(); duplicateSelection(); }
      else if (meta && e.key.toLowerCase() === 's') { e.preventDefault(); exportPage(); }
      else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); deleteSelection(); }
      else if (e.key === 'Escape') select(null);
      else if (e.key === '0') map.fit();
      else if (e.key.indexOf('Arrow') === 0) {
        e.preventDefault();
        var step = e.shiftKey ? 1 : GRID;
        nudge(e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0,
              e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0);
      }
    });

    window.addEventListener('beforeunload', function (e) {
      if (!dirty) return;
      e.preventDefault();
      e.returnValue = '';
    });

    window.canvasEditor = { map: map, export: exportPage };
  });
})();
