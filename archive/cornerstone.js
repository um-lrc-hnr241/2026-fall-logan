/* Cornerstone: spiral map of the course's thinkers + filterable bibliography.
   Ported from site-preview@8556cb3 cornerstone.js. The hard-coded UNITS/EXTRA/BIB_KEYS tables are gone: the generator
   (tools/build_site.py render_cornerstone) writes them into <script type="application/json" id="units-data">, with
   hrefs already rewritten to archive paths. Citations are added in content/bibliography.json, never here.
   Reads location.hash only; never writes history (the reader's one-history-entry rule; archive.js owns navigation). */
(function () {
  'use strict';
  var dataEl = document.getElementById('units-data');
  if (!dataEl) return;
  var DATA = JSON.parse(dataEl.textContent);
  var UNITS = DATA.units, EXTRA = DATA.extra, BIB_KEYS = DATA.bib_keys;
  var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  function smooth() { return reduce ? 'auto' : 'smooth'; }
  /* the generated page keeps the plain lists for JS-off; the map and the filter box exist only once this runs */
  var mapSec = document.getElementById('map-sec');
  if (mapSec) mapSec.hidden = false;
  var tools = document.querySelector('.bib-tools');
  if (tools) tools.hidden = false;
  var NS = 'http://www.w3.org/2000/svg';
  var ALL = UNITS.concat([EXTRA]);
  var byId = {};
  ALL.forEach(function (n) { byId[n.id] = n; });
  var W = 760, C = W / 2, R0 = 300, STEP = 23.5, TURN = 0.155, A0 = -Math.PI / 2;
  var svg = document.getElementById('map');
  var list = document.getElementById('map-list');
  var panel = document.getElementById('panel');
  var sel = null;

  function pt(t) { /* t = fractional index along the path */
    var r = t <= 9 ? R0 - STEP * t : (R0 - STEP * 9) * (10 - t);
    var a = A0 + t * TURN * 2 * Math.PI;
    return [C + r * Math.cos(a), C + r * Math.sin(a), r, a];
  }
  function el(name, attrs, parent) {
    var e = document.createElementNS(NS, name);
    for (var k in attrs) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  }
  function cited(n) { return n.cites.length > 0; }

  /* --- SVG map --- */
  var d = '';
  for (var t = 0; t <= 10.001; t += 0.1) { var p = pt(t); d += (t === 0 ? 'M' : 'L') + p[0].toFixed(1) + ' ' + p[1].toFixed(1); }
  el('path', { d: d, class: 'trail-path' }, svg);
  var nodeEls = {};
  UNITS.forEach(function (n, i) {
    var p = pt(i), g = el('g', { class: 'cnode' + (cited(n) ? ' lit' : '') + (p[2] < 150 ? ' deep' : ''), tabindex: 0, role: 'button',
      'data-id': n.id, transform: 'translate(' + p[0].toFixed(1) + ' ' + p[1].toFixed(1) + ')',
      'aria-label': 'Unit ' + n.unit + ', ' + n.short + (cited(n) ? ', cited in a build' : ', not yet cited') }, svg);
    el('circle', { class: 'glow', r: 34 }, g);
    el('circle', { class: 'dot', r: 17 }, g);
    var num = el('text', { class: 'num', y: 5, 'text-anchor': 'middle' }, g); num.textContent = n.unit;
    var lab = el('text', { class: 'lab', 'text-anchor': 'middle' }, g);
    var ox = Math.cos(p[3]), oy = Math.sin(p[3]);
    if (i === 10) { ox = 0; oy = 1; }
    var anc = ox > 0.45 ? 'start' : ox < -0.45 ? 'end' : 'middle';
    lab.setAttribute('text-anchor', anc);
    lab.setAttribute('x', (anc === 'middle' ? 0 : ox * 30).toFixed(1));
    lab.setAttribute('y', (anc === 'middle' ? oy * 38 + 5 : oy * 22 + 5).toFixed(1));
    lab.textContent = n.short;
    nodeEls[n.id] = g;
  });
  (function () { /* extra node, off the path */
    var g = el('g', { class: 'cnode extra lit', tabindex: 0, role: 'button', 'data-id': EXTRA.id, transform: 'translate(660 80)',
      'aria-label': 'Also cited: Dennett' }, svg);
    el('circle', { class: 'glow', r: 34 }, g);
    el('circle', { class: 'dot', r: 17 }, g);
    var num = el('text', { class: 'num', y: 5, 'text-anchor': 'middle' }, g); num.textContent = '+';
    var l1 = el('text', { class: 'lab', 'text-anchor': 'middle', y: 44 }, g); l1.textContent = 'Dennett';
    var l2 = el('text', { class: 'lab sub', 'text-anchor': 'middle', y: 62 }, g); l2.textContent = 'also cited';
    nodeEls[EXTRA.id] = g;
  })();

  /* --- list version (phones) --- */
  ALL.forEach(function (n) {
    var li = document.createElement('li');
    if (n.extra) li.className = 'extra-li';
    var b = document.createElement('button');
    b.type = 'button'; b.setAttribute('data-id', n.id);
    b.className = 'lnode' + (cited(n) ? ' lit' : '');
    b.innerHTML = '<span class="ln">' + (n.extra ? '+' : n.unit) + '</span><span class="lt"></span>';
    b.querySelector('.lt').textContent = n.extra ? 'Dennett (also cited)' : (n.short === n.title ? n.short : n.short + ' · ' + n.title);
    li.appendChild(b); list.appendChild(li);
  });

  /* --- panel --- */
  function esc(s) { var x = document.createElement('div'); x.textContent = s; return x.innerHTML; }
  function show(id, focusPanel) {
    var n = byId[id]; if (!n) return;
    sel = id;
    Object.keys(nodeEls).forEach(function (k) { nodeEls[k].classList.toggle('sel', k === id); });
    [].forEach.call(list.querySelectorAll('button'), function (b) { b.classList.toggle('sel', b.getAttribute('data-id') === id); });
    var h = '<p class="eyebrow">' + (n.extra ? 'Also cited' : 'Unit ' + esc(n.unit)) + '</p><h3>' + esc(n.extra ? n.thinkers[0].name : n.title) + '</h3><dl class="works">';
    n.thinkers.forEach(function (th) { h += '<div><dt>' + esc(th.name) + '</dt><dd>' + esc(th.work) + '</dd></div>'; });
    h += '</dl><h4>Where our builds use them</h4>';
    if (n.cites.length) {
      h += '<ul class="cites">';
      n.cites.forEach(function (c) {
        var lab = 'Build ' + c.build + (c.who === 'team' ? ' (team)' : ' (' + esc(c.who) + ')');
        h += '<li><b>' + (c.href ? '<a href="' + esc(c.href) + '">' + lab + '</a>' : lab) + '</b> cites ' + esc(c.thinker) + ': ' + esc(c.text) + '</li>';
      });
      h += '</ul>';
    } else h += '<p class="none">Not yet cited in a posted build.</p>';
    h += '<p class="jump"><a href="#bib" data-search="' + esc(n.thinkers[0].name.split(' ').pop()) + '">See in the bibliography</a></p>';
    panel.innerHTML = h;
    if (focusPanel) panel.focus({ preventScroll: false });
    var link = panel.querySelector('.jump a');
    link.addEventListener('click', function (e) {
      e.preventDefault();
      var q = document.getElementById('bib-q'); q.value = link.getAttribute('data-search'); filter();
      document.getElementById('bib').scrollIntoView({ behavior: smooth() });
    });
  }
  function pick(e) {
    var g = e.target.closest('[data-id]'); if (!g) return;
    show(g.getAttribute('data-id'), g.tagName === 'button' || window.innerWidth < 840);
  }
  svg.addEventListener('click', pick);
  list.addEventListener('click', pick);
  svg.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(e); }
  });
  /* focusing a node also opens it, per brief */
  svg.addEventListener('focusin', function (e) { var g = e.target.closest && e.target.closest('[data-id]'); if (g) show(g.getAttribute('data-id'), false); });

  /* --- bibliography: markers + live filter --- */
  var bibList = document.getElementById('bib-list');
  var items = [].slice.call(bibList.querySelectorAll('li'));
  var lastKey = null;
  items.forEach(function (li) {
    var txt = li.textContent.trim(), key = null;
    li.setAttribute('data-text', txt.toLowerCase());
    if (/^-{3,}/.test(txt)) key = lastKey;
    else BIB_KEYS.forEach(function (k) { if (!key && txt.indexOf(k[0]) === 0) key = k[1]; });
    lastKey = key;
    if (key) {
      var a = document.createElement('a');
      a.className = 'bib-mark'; a.href = '#map-sec'; a.textContent = '◉ on the map';
      a.setAttribute('aria-label', 'Show ' + byId[key].short + ' on the map');
      a.addEventListener('click', function (e) {
        e.preventDefault(); show(key, false);
        document.getElementById('map-sec').scrollIntoView({ behavior: smooth() });
        (nodeEls[key]).focus({ preventScroll: true });
      });
      li.appendChild(document.createTextNode(' ')); li.appendChild(a);
    }
  });
  var q = document.getElementById('bib-q'), count = document.getElementById('bib-count'), none = document.getElementById('bib-none');
  function filter() {
    var terms = q.value.toLowerCase().split(/\s+/).filter(Boolean), shown = 0;
    items.forEach(function (li) {
      var t = li.getAttribute('data-text');
      var ok = terms.every(function (w) { return t.indexOf(w) !== -1; });
      li.hidden = !ok; if (ok) shown++;
    });
    count.textContent = shown + ' of ' + items.length + ' entries';
    none.hidden = shown !== 0;
  }
  q.addEventListener('input', filter);
  filter();

  var h = location.hash.replace('#unit-', '');
  show(byId[h] ? h : 'hegel', false);
})();
