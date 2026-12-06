/* ============================================================
   CanvasMap — renders a project "mental map" and handles
   pan / zoom / fit. Shared by the public project pages and by
   the editor (pages/canvas-editor.html), so what you build is
   literally what visitors see.

   Canvas document shape:
   {
     "title": "Aquarium Monitor",
     "subtitle": "...",
     "nodes": [
       { "id":"n1", "type":"title", "x":0, "y":0, "w":460, "h":120,
         "text":"Aquarium Monitor", "kicker":"2024", "size":46 },
       { "id":"n2", "type":"text",  "x":..., "text":"**bold** and *italic*" },
       { "id":"n3", "type":"image", "src":"assets/images/Projects/x.jpg",
         "caption":"...", "fit":"cover", "frame":true, "focus":"top" },
       { "id":"n4", "type":"video", "src":"https://youtu.be/ID" },
       { "id":"n5", "type":"note",  "text":"...", "tone":"yellow", "size":18 },
       { "id":"n6", "type":"link",  "text":"View on GitHub", "href":"..." },
       { "id":"n7", "type":"group", "label":"Hardware" }
     ],
     "edges": [
       { "id":"e1", "from":"n1", "to":"n2", "fromSide":"auto", "toSide":"auto",
         "label":"leads to", "style":"solid", "color":"#4a9fb5", "arrow":"end" }
     ]
   }

   Image paths are stored relative to the REPO ROOT (no leading
   slash). `basePath` tells the renderer how to get back there:
   "../../" from pages/projects/, "../" from pages/. Absolute
   URLs and data: URIs are passed through untouched.
   ============================================================ */

(function (global) {
  'use strict';

  var SIDES = ['top', 'right', 'bottom', 'left'];

  var DEFAULT_SIZE = {
    title: { w: 460, h: 120 },
    text:  { w: 320, h: 170 },
    image: { w: 300, h: 240 },
    video: { w: 480, h: 270 },
    note:  { w: 230, h: 180 },
    link:  { w: 240, h: 56 },
    group: { w: 620, h: 460 }
  };

  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  /* A deliberately small markdown subset: enough to write a project
     page, small enough that it can never inject markup. */
  function miniMarkdown(raw) {
    var text = esc(raw);
    var lines = text.split('\n');
    var out = [];
    var inList = false;

    lines.forEach(function (line) {
      var listItem = line.match(/^\s*[-*]\s+(.*)$/);
      if (listItem) {
        if (!inList) { out.push('<ul>'); inList = true; }
        out.push('<li>' + listItem[1] + '</li>');
        return;
      }
      if (inList) { out.push('</ul>'); inList = false; }

      var heading = line.match(/^\s*#{1,3}\s+(.*)$/);
      if (heading) { out.push('<h3>' + heading[1] + '</h3>'); return; }
      if (line.trim() === '') { out.push(''); return; }
      out.push('<p>' + line + '</p>');
    });
    if (inList) out.push('</ul>');

    return out.join('\n')
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
      .replace(/(^|[^*])\*([^*]+)\*/g, '$1<em>$2</em>')
      .replace(/`([^`]+)`/g, '<code>$1</code>')
      .replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g,
               '<a href="$2" target="_blank" rel="noopener">$1</a>');
  }

  function youtubeId(url) {
    var m = String(url).match(
      /(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([\w-]{6,})/);
    return m ? m[1] : null;
  }

  function nodeSize(node) {
    var d = DEFAULT_SIZE[node.type] || DEFAULT_SIZE.text;
    return { w: node.w || d.w, h: node.h || d.h };
  }

  /* ---------------------------------------------------------- */

  function CanvasMap(options) {
    this.viewport = options.viewport;
    this.basePath = options.basePath || '';
    this.editable = !!options.editable;
    this.minZoom = options.minZoom || 0.12;
    this.maxZoom = options.maxZoom || 3;
    this.onSelect = options.onSelect || null;
    this.onNodeMoved = options.onNodeMoved || null;

    this.doc = { title: '', subtitle: '', nodes: [], edges: [] };
    this.nodeEls = {};
    this.previews = {};          // id -> data URL, editor-only, never exported
    this.tx = 0; this.ty = 0; this.zoom = 1;

    this.world = document.createElement('div');
    this.world.className = 'cm-world';

    this.svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    this.svg.setAttribute('class', 'cm-edges');

    // Arrows pass BEHIND the cards, but their labels must stay readable,
    // so labels live in a second layer stacked above everything.
    this.svgTop = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    this.svgTop.setAttribute('class', 'cm-edges cm-edges--labels');

    this.world.appendChild(this.svg);
    this.world.appendChild(this.svgTop);
    this.viewport.appendChild(this.world);

    this._bindPanZoom();
  }

  CanvasMap.prototype.resolve = function (src) {
    if (!src) return '';
    if (/^(https?:|data:|blob:|\/\/)/.test(src)) return src;
    return this.basePath + src.replace(/^\.?\//, '');
  };

  /* ---------------------------------------------- rendering ---- */

  CanvasMap.prototype.load = function (doc) {
    this.doc = {
      title: doc.title || '',
      subtitle: doc.subtitle || '',
      tech: (doc.tech || []).slice(),
      nodes: (doc.nodes || []).map(function (n) { return Object.assign({}, n); }),
      edges: (doc.edges || []).map(function (e) { return Object.assign({}, e); })
    };
    this.render();
    return this;
  };

  CanvasMap.prototype.render = function () {
    var self = this;
    Object.keys(this.nodeEls).forEach(function (id) {
      self.nodeEls[id].remove();
    });
    this.nodeEls = {};

    this.doc.nodes.forEach(function (node) {
      var el = self._buildNode(node);
      self.world.insertBefore(el, self.svgTop);
      self.nodeEls[node.id] = el;
    });

    this.drawEdges();
  };

  CanvasMap.prototype._buildNode = function (node) {
    var size = nodeSize(node);
    var el = document.createElement('div');
    el.className = 'cm-node cm-node--' + node.type;
    el.dataset.id = node.id;
    el.style.left = node.x + 'px';
    el.style.top = node.y + 'px';
    el.style.width = size.w + 'px';
    el.style.height = size.h + 'px';
    if (node.rotate) el.style.transform = 'rotate(' + node.rotate + 'deg)';

    var body;

    switch (node.type) {
      case 'title':
        body = document.createElement('div');
        body.className = 'cm-body';
        body.style.fontSize = (node.size || 44) + 'px';
        if (node.color) body.style.color = node.color;
        body.innerHTML = '<div>' +
          (node.kicker ? '<span class="cm-kicker">' + esc(node.kicker) + '</span>' : '') +
          esc(node.text || '') + '</div>';
        break;

      case 'text':
        body = document.createElement('div');
        body.className = 'cm-body';
        if (node.size) body.style.fontSize = node.size + 'px';
        body.innerHTML = miniMarkdown(node.text || '');
        break;

      case 'note':
        body = document.createElement('div');
        body.className = 'cm-body';
        if (node.tone) el.classList.add('tone-' + node.tone);
        if (node.size) body.style.fontSize = node.size + 'px';
        body.innerHTML = miniMarkdown(node.text || '');
        break;

      case 'image':
        body = document.createElement('figure');
        body.className = 'cm-body';
        body.style.margin = '0';
        if (node.frame === false) el.classList.add('is-plain');
        if (node.fit === 'contain') el.classList.add('is-contain');
        var img = document.createElement('img');
        img.src = this.previews[node.id] || this.resolve(node.src);
        img.alt = node.caption || node.alt || '';
        img.loading = 'lazy';
        // which part of a cropped picture stays visible: "top", "50% 20%"…
        if (node.focus) img.style.objectPosition = node.focus;
        img.addEventListener('error', function () {
          img.style.background =
            'repeating-linear-gradient(45deg,#ece2d6,#ece2d6 10px,#e0d4c4 10px,#e0d4c4 20px)';
        });
        body.appendChild(img);
        if (node.caption) {
          var cap = document.createElement('figcaption');
          cap.textContent = node.caption;
          body.appendChild(cap);
        }
        break;

      case 'video':
        body = document.createElement('div');
        body.className = 'cm-body';
        var yt = youtubeId(node.src || '');
        if (yt) {
          body.innerHTML = '<iframe src="https://www.youtube-nocookie.com/embed/' +
            esc(yt) + '" title="' + esc(node.caption || 'video') +
            '" allow="accelerometer; clipboard-write; encrypted-media; picture-in-picture"' +
            ' allowfullscreen loading="lazy"></iframe>';
        } else if (node.src) {
          body.innerHTML = '<video src="' + esc(this.resolve(node.src)) +
            '" controls preload="metadata"' +
            (node.poster ? ' poster="' + esc(this.resolve(node.poster)) + '"' : '') +
            '></video>';
        } else {
          body.innerHTML = '';
        }
        break;

      case 'link':
        body = document.createElement('a');
        body.className = 'cm-body';
        body.href = node.href || '#';
        body.target = '_blank';
        body.rel = 'noopener';
        body.innerHTML = '<span>' + esc(node.icon || '→') + '</span><span>' +
          esc(node.text || 'Open link') + '</span>';
        break;

      case 'group':
        body = document.createElement('div');
        body.className = 'cm-body';
        if (node.label) {
          var label = document.createElement('span');
          label.className = 'cm-group-label';
          label.textContent = node.label;
          el.appendChild(label);
        }
        break;

      default:
        body = document.createElement('div');
        body.className = 'cm-body';
        body.textContent = node.text || '';
    }

    el.insertBefore(body, el.firstChild);
    return el;
  };

  /* ------------------------------------------------- edges ----- */

  CanvasMap.prototype._anchor = function (node, side, other) {
    var s = nodeSize(node);
    var cx = node.x + s.w / 2, cy = node.y + s.h / 2;

    if (!side || side === 'auto') {
      var os = nodeSize(other);
      var dx = (other.x + os.w / 2) - cx;
      var dy = (other.y + os.h / 2) - cy;
      side = Math.abs(dx) > Math.abs(dy)
        ? (dx > 0 ? 'right' : 'left')
        : (dy > 0 ? 'bottom' : 'top');
    }

    switch (side) {
      case 'top':    return { x: cx, y: node.y, side: side };
      case 'bottom': return { x: cx, y: node.y + s.h, side: side };
      case 'left':   return { x: node.x, y: cy, side: side };
      default:       return { x: node.x + s.w, y: cy, side: side };
    }
  };

  CanvasMap.prototype._path = function (a, b) {
    var dist = Math.hypot(b.x - a.x, b.y - a.y);
    var pull = clamp(dist * 0.42, 40, 190);
    var off = function (p) {
      if (p.side === 'top')    return [p.x, p.y - pull];
      if (p.side === 'bottom') return [p.x, p.y + pull];
      if (p.side === 'left')   return [p.x - pull, p.y];
      return [p.x + pull, p.y];
    };
    var c1 = off(a), c2 = off(b);
    return 'M ' + a.x + ' ' + a.y + ' C ' + c1[0] + ' ' + c1[1] + ', ' +
           c2[0] + ' ' + c2[1] + ', ' + b.x + ' ' + b.y;
  };

  CanvasMap.prototype.drawEdges = function () {
    var self = this;
    var NS = 'http://www.w3.org/2000/svg';
    this.svg.innerHTML = '';
    this.svgTop.innerHTML = '';

    var byId = {};
    this.doc.nodes.forEach(function (n) { byId[n.id] = n; });

    var colors = {};
    this.doc.edges.forEach(function (e) { colors[e.color || '#4a9fb5'] = true; });

    var defs = document.createElementNS(NS, 'defs');
    Object.keys(colors).forEach(function (color) {
      ['end', 'start'].forEach(function (which) {
        var marker = document.createElementNS(NS, 'marker');
        marker.setAttribute('id', 'cm-arrow-' + which + '-' + color.replace(/[^\w]/g, ''));
        marker.setAttribute('viewBox', '0 0 10 10');
        marker.setAttribute('refX', which === 'end' ? '9' : '1');
        marker.setAttribute('refY', '5');
        marker.setAttribute('markerWidth', '7');
        marker.setAttribute('markerHeight', '7');
        marker.setAttribute('orient', which === 'end' ? 'auto' : 'auto-start-reverse');
        var p = document.createElementNS(NS, 'path');
        p.setAttribute('d', which === 'end' ? 'M 0 0 L 10 5 L 0 10 z'
                                            : 'M 10 0 L 0 5 L 10 10 z');
        p.setAttribute('fill', color);
        marker.appendChild(p);
        defs.appendChild(marker);
      });
    });
    this.svg.appendChild(defs);

    this.doc.edges.forEach(function (edge) {
      var from = byId[edge.from], to = byId[edge.to];
      if (!from || !to) return;

      var a = self._anchor(from, edge.fromSide, to);
      var b = self._anchor(to, edge.toSide, from);
      var d = self._path(a, b);
      var color = edge.color || '#4a9fb5';
      var key = color.replace(/[^\w]/g, '');
      var arrow = edge.arrow || 'end';

      var g = document.createElementNS(NS, 'g');
      g.dataset.edgeId = edge.id;

      var hit = document.createElementNS(NS, 'path');
      hit.setAttribute('class', 'cm-edge-hit');
      hit.setAttribute('d', d);
      g.appendChild(hit);

      var path = document.createElementNS(NS, 'path');
      path.setAttribute('d', d);
      path.setAttribute('fill', 'none');
      path.setAttribute('stroke', color);
      path.setAttribute('stroke-width', edge.width || 2.5);
      path.setAttribute('stroke-linecap', 'round');
      if (edge.style === 'dashed') path.setAttribute('stroke-dasharray', '9 8');
      if (edge.style === 'dotted') path.setAttribute('stroke-dasharray', '1 7');
      if (arrow === 'end' || arrow === 'both')
        path.setAttribute('marker-end', 'url(#cm-arrow-end-' + key + ')');
      if (arrow === 'start' || arrow === 'both')
        path.setAttribute('marker-start', 'url(#cm-arrow-start-' + key + ')');
      g.appendChild(path);

      if (edge.label) {
        var len = path.getTotalLength ? path.getTotalLength() : 0;
        var mid = len ? path.getPointAtLength(len / 2)
                      : { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        var text = document.createElementNS(NS, 'text');
        text.setAttribute('x', mid.x);
        text.setAttribute('y', mid.y - 6);
        text.setAttribute('text-anchor', 'middle');
        text.textContent = edge.label;
        self.svgTop.appendChild(text);
      }

      self.svg.appendChild(g);
    });
  };

  /* --------------------------------------------- pan & zoom ---- */

  CanvasMap.prototype.apply = function () {
    this.world.style.transform =
      'translate(' + this.tx + 'px,' + this.ty + 'px) scale(' + this.zoom + ')';
  };

  CanvasMap.prototype.setZoom = function (z, cx, cy) {
    var rect = this.viewport.getBoundingClientRect();
    if (cx == null) cx = rect.width / 2;
    if (cy == null) cy = rect.height / 2;
    var next = clamp(z, this.minZoom, this.maxZoom);
    var wx = (cx - this.tx) / this.zoom;
    var wy = (cy - this.ty) / this.zoom;
    this.zoom = next;
    this.tx = cx - wx * next;
    this.ty = cy - wy * next;
    this.apply();
  };

  CanvasMap.prototype.zoomBy = function (factor) {
    this.setZoom(this.zoom * factor);
  };

  CanvasMap.prototype.bounds = function () {
    if (!this.doc.nodes.length) return { x: 0, y: 0, w: 800, h: 600 };
    var x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
    this.doc.nodes.forEach(function (n) {
      var s = nodeSize(n);
      x1 = Math.min(x1, n.x); y1 = Math.min(y1, n.y);
      x2 = Math.max(x2, n.x + s.w); y2 = Math.max(y2, n.y + s.h);
    });
    return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
  };

  CanvasMap.prototype.fit = function (padding) {
    var rect = this.viewport.getBoundingClientRect();
    if (!rect.width) return;
    // A phone cannot spare 80px of margin on each side.
    if (padding == null) padding = Math.min(80, rect.width * 0.07);
    var b = this.bounds();
    var z = clamp(Math.min((rect.width - padding * 2) / b.w,
                           (rect.height - padding * 2) / b.h),
                  this.minZoom, 1.1);
    this.zoom = z;
    this.tx = (rect.width - b.w * z) / 2 - b.x * z;
    this.ty = (rect.height - b.h * z) / 2 - b.y * z;
    this.apply();
  };

  CanvasMap.prototype.toWorld = function (clientX, clientY) {
    var rect = this.viewport.getBoundingClientRect();
    return {
      x: (clientX - rect.left - this.tx) / this.zoom,
      y: (clientY - rect.top - this.ty) / this.zoom
    };
  };

  CanvasMap.prototype._bindPanZoom = function () {
    var self = this;
    var vp = this.viewport;
    var pointers = new Map();
    var panning = false;
    var last = null;
    var pinch = null;

    vp.addEventListener('wheel', function (e) {
      e.preventDefault();
      var rect = vp.getBoundingClientRect();
      var cx = e.clientX - rect.left, cy = e.clientY - rect.top;

      // Trackpads send ctrlKey-wheel for pinch; plain two-finger scroll pans.
      if (e.ctrlKey || e.metaKey) {
        self.setZoom(self.zoom * Math.exp(-e.deltaY * 0.01), cx, cy);
      } else if (e.shiftKey) {
        self.tx -= e.deltaY; self.apply();
      } else if (Math.abs(e.deltaX) > 0 && Math.abs(e.deltaX) >= Math.abs(e.deltaY)) {
        self.tx -= e.deltaX; self.ty -= e.deltaY; self.apply();
      } else {
        self.setZoom(self.zoom * Math.exp(-e.deltaY * 0.0016), cx, cy);
      }
    }, { passive: false });

    vp.addEventListener('pointerdown', function (e) {
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

      if (pointers.size === 2) {
        var pts = Array.from(pointers.values());
        pinch = {
          dist: Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y),
          zoom: self.zoom
        };
        panning = false;
        return;
      }

      // In the editor, dragging a node is the editor's job, not ours.
      if (self.editable && e.target.closest('.cm-node')) return;
      if (e.target.closest('a, button, iframe, video, .cm-controls')) return;

      panning = true;
      last = { x: e.clientX, y: e.clientY };
      vp.classList.add('is-panning');
      vp.setPointerCapture(e.pointerId);
    });

    vp.addEventListener('pointermove', function (e) {
      if (pointers.has(e.pointerId)) {
        pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      }

      if (pinch && pointers.size === 2) {
        var pts = Array.from(pointers.values());
        var d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        var rect = vp.getBoundingClientRect();
        self.setZoom(pinch.zoom * (d / pinch.dist),
                     (pts[0].x + pts[1].x) / 2 - rect.left,
                     (pts[0].y + pts[1].y) / 2 - rect.top);
        return;
      }

      if (!panning || !last) return;
      self.tx += e.clientX - last.x;
      self.ty += e.clientY - last.y;
      last = { x: e.clientX, y: e.clientY };
      self.apply();
    });

    function release(e) {
      pointers.delete(e.pointerId);
      if (pointers.size < 2) pinch = null;
      if (!pointers.size) {
        panning = false;
        last = null;
        vp.classList.remove('is-panning');
      }
    }
    vp.addEventListener('pointerup', release);
    vp.addEventListener('pointercancel', release);
    vp.addEventListener('pointerleave', release);

    vp.addEventListener('dblclick', function (e) {
      if (self.editable) return;
      var rect = vp.getBoundingClientRect();
      self.setZoom(self.zoom * 1.6, e.clientX - rect.left, e.clientY - rect.top);
    });
  };

  /* ------------------------------------------ linear fallback -- */

  CanvasMap.prototype.outlineHTML = function () {
    var self = this;
    var ordered = this.doc.nodes.slice()
      .filter(function (n) { return n.type !== 'group'; })
      .sort(function (a, b) {
        if (Math.abs(a.y - b.y) > 90) return a.y - b.y;
        return a.x - b.x;
      });

    return ordered.map(function (n) {
      var inner = '';
      if (n.type === 'title') {
        inner = '<h2>' + esc(n.text || '') + '</h2>';
      } else if (n.type === 'image') {
        inner = '<img src="' + esc(self.resolve(n.src)) + '" alt="' +
          esc(n.caption || '') + '" loading="lazy">' +
          (n.caption ? '<div class="cm-outline-caption">' + esc(n.caption) + '</div>' : '');
      } else if (n.type === 'video') {
        var yt = youtubeId(n.src || '');
        inner = yt
          ? '<iframe width="100%" height="320" style="border:0;border-radius:12px"' +
            ' src="https://www.youtube-nocookie.com/embed/' + esc(yt) +
            '" allowfullscreen loading="lazy"></iframe>'
          : '<video src="' + esc(self.resolve(n.src)) + '" controls style="width:100%"></video>';
      } else if (n.type === 'link') {
        inner = '<p><a href="' + esc(n.href || '#') + '" target="_blank" rel="noopener">' +
          esc(n.text || 'Open link') + '</a></p>';
      } else {
        inner = miniMarkdown(n.text || '');
      }
      return '<div class="cm-outline-item">' + inner + '</div>';
    }).join('\n');
  };

  /* --------------------------------------------------- misc ---- */

  CanvasMap.uid = function (prefix) {
    return (prefix || 'n') + Math.random().toString(36).slice(2, 8);
  };
  CanvasMap.defaultSize = DEFAULT_SIZE;
  CanvasMap.nodeSize = nodeSize;
  CanvasMap.sides = SIDES;
  CanvasMap.escapeHTML = esc;

  global.CanvasMap = CanvasMap;
})(window);
