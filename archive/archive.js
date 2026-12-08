/* Team Logan archive. Pages work with JavaScript off; this file only adds the town embed contract.
 *
 * Embed contract (master plan conv. 13 / 3.2):
 *   - READER = "?embed=1" in the URL (the town reader always opens the archive that way).
 *   - EMBED = READER or the page is inside a frame (window.top !== window): <html class="embed"> hides the
 *     header and footer (archive.css); only the READER also hides the sound dock and never plays audio.
 *   - a page that is only framed (e.g. a gallery iframe) keeps plain links: "Back to the town" navigates to index.html,
 *     or index.html?resume=1 when the town saved the walking position (see resumeLinks).
 *   - in READER: Escape is forwarded to the parent with postMessage('logan:esc'),
 *     "Back to the town" posts 'logan:close' to the parent instead of navigating,
 *     every internal link keeps embed=1 and navigates with location.replace (no frame history entries),
 *     and no audio is ever loaded or played.
 * Loaded in <head> without defer so the embed class lands before first paint.
 */
(function () {
  'use strict';

  var READER = /(?:^|[?&])embed=1(?:&|$)/.test(location.search);
  var EMBED = READER;
  try {
    EMBED = EMBED || window.top !== window;
  } catch (e) { EMBED = true; } // cross-origin top: certainly framed
  if (EMBED) document.documentElement.classList.add('embed');
  if (READER) document.documentElement.classList.add('reader'); // only the reader loses sound and dock; a framed page keeps both

  function post(msg) {
    try { window.parent.postMessage(msg, location.origin); } catch (e) { /* no parent */ }
  }

  /* Same-origin archive link -> its href (still relative) with embed=1 added and the hash kept; null = leave alone. */
  function embedHref(a) {
    if (!a || !a.getAttribute) return null;
    var raw = a.getAttribute('href');
    if (!raw || raw.charAt(0) === '#' || a.target === '_blank' || a.hasAttribute('download') || a.classList.contains('back-town')) return null;
    var u;
    try { u = new URL(a.href, location.href); } catch (e) { return null; }
    if (u.origin !== location.origin || !/^https?:$/.test(u.protocol)) return null;
    var hash = '', i = raw.indexOf('#');
    if (i >= 0) { hash = raw.slice(i); raw = raw.slice(0, i); }
    var q = '', j = raw.indexOf('?');
    if (j >= 0) { q = raw.slice(j + 1); raw = raw.slice(0, j); }
    q = q.split('&').filter(function (x) { return x && x.indexOf('embed=') !== 0; });
    q.push('embed=1');
    return raw + '?' + q.join('&') + hash;
  }

  /* Member pages: every Build is a <details class="build-full" open> in the HTML (JS-off keeps all the text). Here all but
     the :target one collapse on load, and a hash change (chip, "More from", in-frame replace) opens the target's. */
  function memberDetails() {
    var all = document.querySelectorAll('details.build-full');
    if (!all.length) return;
    function targetCard() {
      var id = location.hash.slice(1), el = null;
      try { el = id ? document.getElementById(decodeURIComponent(id)) : null; } catch (e) { /* malformed hash */ }
      return el && el.closest ? el.closest('.essay-card') : null;
    }
    function openTarget(collapse) {
      var card = targetCard();
      for (var i = 0; i < all.length; i++) {
        var mine = !!card && card.contains(all[i]);
        if (mine) all[i].open = true; else if (collapse) all[i].open = false;
      }
      if (card) card.scrollIntoView();
    }
    openTarget(true);
    window.addEventListener('hashchange', function () { openTarget(false); });
  }

  /* Framed or direct (not the reader): when the town saved where the visitor was walking (sessionStorage logan3d.pos, written
     by js/resume.js), every Back to the town link goes to index.html?resume=1 so the town puts them back there.
     No saved pose (direct visit) or JS off: the links stay plain index.html. */
  function resumeLinks() {
    var ok = false;
    try {
      var p = JSON.parse(sessionStorage.getItem('logan3d.pos'));
      ok = !!p && isFinite(p.x) && isFinite(p.z);
    } catch (e) { /* no storage */ }
    if (!ok) return;
    var l = document.querySelectorAll('a.back-town');
    for (var i = 0; i < l.length; i++) {
      var h = l[i].getAttribute('href');
      if (h && h.indexOf('?') < 0 && h.indexOf('#') < 0) l[i].setAttribute('href', h + '?resume=1');
    }
  }

  function init() {
    memberDetails();
    if (!READER) { resumeLinks(); return; }
    // keep embed=1 on every internal link so state survives navigation even before a click is handled
    var links = document.querySelectorAll('a[href]');
    for (var i = 0; i < links.length; i++) {
      var h = embedHref(links[i]);
      if (h) links[i].setAttribute('href', h);
    }
    document.addEventListener('click', function (e) {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      var a = e.target.closest ? e.target.closest('a[href]') : null;
      if (!a) return;
      if (a.classList.contains('back-town')) { e.preventDefault(); post('logan:close'); return; }
      var raw = a.getAttribute('href');
      if (raw.charAt(0) === '#') { // same-page anchor: still no frame history entry
        e.preventDefault();
        location.replace(location.href.split('#')[0] + raw);
        return;
      }
      var h = embedHref(a);
      if (!h) return;
      e.preventDefault();
      location.replace(new URL(h, location.href).href);
    }, true);
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') post('logan:esc');
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();

  /* ===== WP10 SOUND RESUME (owned by WP10; leave this section for them) =====
   * Archive pages resume the town's music on the first click when sessionStorage says it was playing and not muted
   * (keys logan3d.music.playing, logan3d.music.pos, local logan3d.music). The town reader NEVER plays audio:
   * everything WP10 adds here must sit inside `if (!READER) { ... }` (a merely framed page, e.g. the gallery, keeps sound). Nothing is loaded or played yet.
   */
  if (!READER) {
    (function () {
      var AC = window.AudioContext || window.webkitAudioContext;
      var cs = document.currentScript;
      var base = cs && cs.src ? cs.src : (function () {
        var s = document.querySelector('script[src*="archive.js"]');
        return s ? s.src : location.href;
      })();
      var URL_MP3 = new URL('../assets/audio/main-title.mp3', base).href;
      var VOLUME = 0.55;
      var ctx = null, master = null, buffer = null, source = null, startedAt = 0, loading = null, timer = null;
      function ls(k, v) { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) {} return null; }
      function ss(k, v) {
        try { if (v === undefined) return sessionStorage.getItem(k); if (v === null) sessionStorage.removeItem(k); else sessionStorage.setItem(k, v); } catch (e) {}
        return null;
      }
      var muted = /off/.test(ls('logan3d.music') || '');
      var want = ss('logan3d.music.playing') === '1' && !muted; // the town (or an earlier page) was playing
      var bonus = want; // the elapsed-time top-up applies to the first start after the load only
      function savedPos() {
        var o = parseFloat(ss('logan3d.music.pos')), t = parseFloat(ss('logan3d.music.ts'));
        o = isFinite(o) && o >= 0 ? o : 0;
        // the track kept going while this page loaded: add the time since the last save (capped, so an old tab never jumps far)
        if (bonus && isFinite(t)) o += Math.min(30, Math.max(0, (Date.now() - t) / 1000));
        return o;
      }
      function position() { return ctx && source && buffer ? (ctx.currentTime - startedAt) % buffer.duration : savedPos(); }
      function isPlaying() { return !!(ctx && source && ctx.state === 'running'); }
      function savePos() { if (source) { ss('logan3d.music.pos', String(Math.round(position() * 100) / 100)); ss('logan3d.music.ts', String(Date.now())); } }
      var btn = null, label = null, dot = null;
      function paint() {
        if (!btn) return;
        var on = !muted && (isPlaying() || (want && !source));
        label.textContent = on ? 'Mute' : 'Unmute';
        btn.setAttribute('aria-pressed', on ? 'false' : 'true');
        btn.setAttribute('data-state', muted || !on ? 'muted' : (isPlaying() ? 'playing' : 'waiting'));
      }
      function startSource() {
        if (muted || source || !buffer || !ctx) return;
        var off = savedPos() % buffer.duration, t = ctx.currentTime;
        bonus = false; want = true;
        source = ctx.createBufferSource();
        source.buffer = buffer; source.loop = true; source.connect(master);
        startedAt = t - off;
        source.start(0, off);
        master.gain.cancelScheduledValues(t);
        master.gain.setValueAtTime(0, t);
        master.gain.linearRampToValueAtTime(VOLUME, t + 1.2);
        ss('logan3d.music.playing', '1');
        if (!timer) timer = setInterval(savePos, 2000);
        paint();
      }
      function start() {
        if (muted || !AC || /[?&]test=1(&|$)/.test(location.search)) return; // ?test=1 never plays
        if (!ctx) {
          ctx = new AC();
          master = ctx.createGain(); master.gain.value = 0; master.connect(ctx.destination);
          ctx.onstatechange = paint;
        }
        if (buffer) startSource();
        else if (!loading) {
          loading = fetch(URL_MP3)
            .then(function (r) { if (!r.ok) throw new Error('music ' + r.status); return r.arrayBuffer(); })
            .then(function (d) { return new Promise(function (res, rej) { ctx.decodeAudioData(d, res, rej); }); })
            .then(function (b) { buffer = b; startSource(); })
            .catch(function () { loading = null; });
        }
        if (ctx.state !== 'running') { var p = ctx.resume(); if (p && p.then) p.then(paint, function () {}); }
      }
      function stop() {
        if (source) { savePos(); try { source.stop(); } catch (e) {} try { source.disconnect(); } catch (e) {} source = null; }
        if (timer) { clearInterval(timer); timer = null; }
        ss('logan3d.music.playing', null);
        if (ctx && ctx.state === 'running') ctx.suspend();
      }
      // Resume only on a first real click or key, and only if the town was playing and is not muted.
      var NOKEYS = { Tab: 1, Escape: 1, Shift: 1, Control: 1, Alt: 1, Meta: 1, AltGraph: 1, CapsLock: 1 };
      function onGesture(e) {
        if (!want || muted || isPlaying()) return;
        if (e.type === 'keydown' && (NOKEYS[e.key] || e.metaKey || e.ctrlKey || e.altKey)) return;
        if (e.button > 0) return;
        if (e.target && e.target.closest && e.target.closest('.sound-dock')) return;
        start();
      }
      // The town was playing: begin loading and try to resume at once (works when the browser allows it; otherwise the context
      // stays suspended at the right position and the first click or key resumes it).
      if (want) start();
      ['pointerdown', 'pointerup', 'keydown', 'click'].forEach(function (ev) { window.addEventListener(ev, onGesture, { capture: true, passive: true }); });
      window.addEventListener('pagehide', savePos);
      document.addEventListener('visibilitychange', function () {
        if (!ctx || !source) return;
        if (document.visibilityState === 'hidden') { savePos(); if (ctx.state === 'running') ctx.suspend(); }
        else if (!muted) ctx.resume();
      });
      function dock() {
        var st = document.createElement('style');
        st.textContent = '.sound-dock{position:fixed;right:1rem;bottom:1rem;z-index:80;font:400 .95rem/1 Georgia,serif}' +
          '.sound-dock button{display:inline-flex;align-items:center;gap:.5rem;padding:.45rem .8rem;border-radius:4px;cursor:pointer;color:#ffd98a;background:#0b1020;border:1px solid #ffd98a;font:inherit}' +
          '.sound-dock button:hover,.sound-dock button:focus-visible{background:#ffd98a;color:#0b1020}' +
          '.sound-dock button:focus-visible{outline:2px solid #0b1020;outline-offset:2px}' +
          '.sound-dock i{width:.55rem;height:.55rem;border-radius:50%;border:1px solid currentColor;box-sizing:border-box}' +
          '.sound-dock [data-state="playing"] i{background:currentColor}' +
          // phones: a compact round button (label stays for screen readers) and room under the page so text is never beneath it
          '@media (max-width:40rem){.sound-dock{right:.5rem;bottom:.5rem}.sound-dock button{width:2.5rem;height:2.5rem;padding:0;justify-content:center;border-radius:50%}' +
          '.sound-dock button span{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}body{padding-bottom:0}.site-foot{padding-bottom:4rem}}';
        document.head.appendChild(st);
        var wrap = document.createElement('div');
        wrap.className = 'sound-dock';
        btn = document.createElement('button');
        btn.type = 'button';
        dot = document.createElement('i'); dot.setAttribute('aria-hidden', 'true');
        label = document.createElement('span');
        btn.appendChild(dot); btn.appendChild(label);
        wrap.appendChild(btn);
        btn.addEventListener('click', function () {
          if (muted || !(isPlaying() || (want && !source))) { muted = false; ls('logan3d.music', JSON.stringify('on')); want = true; start(); }
          else { muted = true; ls('logan3d.music', JSON.stringify('off')); stop(); }
          paint();
        });
        document.body.appendChild(wrap);
        paint();
      }
      if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', dock); else dock();
      // Read-only observability for the browser tests (?obs=1 or ?test=1), same shape as the town's __music().
      var obsOn = /[?&](obs|test)=1\b/.test(location.search + ' ' + document.referrer);
      try { if (obsOn) sessionStorage.setItem('logan3d.obs', '1'); else obsOn = sessionStorage.getItem('logan3d.obs') === '1'; } catch (e) {}
      if (obsOn) {
        window.__music = function () {
          return { playing: isPlaying(), muted: muted, loaded: !!buffer, position: Math.round(position() * 100) / 100, state: ctx ? ctx.state : 'none' };
        };
      }
    })();
  }
  /* ===== end WP10 SOUND RESUME ===== */
})();
