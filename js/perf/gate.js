/* js/perf/gate.js: classic script, loaded first in <head>, no defer (plan 07).
   Sets window.LOGAN_CAPS and sends phones / no-WebGL2 / software GL / low-memory machines to the archive.
   ?force3d=1 skips every check (tests need it: SwiftShader counts as software). */
(function (w) {
  var q = new URLSearchParams(w.location.search), n = w.navigator || {}, ua = n.userAgent || "";
  function mm(s) { try { return !!(w.matchMedia && w.matchMedia(s).matches); } catch (e) { return false; } }
  function ls(k) { try { return w.localStorage.getItem(k); } catch (e) { return null; } }
  var caps = {
    webgl2: false, software: false, gpu: "", mobile: false, lowMem: false,
    reducedMotion: mm("(prefers-reduced-motion: reduce)"), startTier: "high", route: null
  };
  var gl = null;
  try {
    var c = w.document.createElement("canvas");
    gl = c.getContext("webgl2", { failIfMajorPerformanceCaveat: true });
    caps.webgl2 = !!gl;
    if (!gl) gl = c.getContext("webgl2") || c.getContext("webgl"); // second look, only to read the GPU name
    var ext = gl && gl.getExtension("WEBGL_debug_renderer_info");
    if (ext) caps.gpu = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || "");
  } catch (e) { /* treated as no WebGL */ }
  caps.software = /SwiftShader|llvmpipe|Basic Render|softpipe/i.test(caps.gpu);
  caps.mobile = !mm("(any-pointer: fine)") || /Mobi|Android|iPhone/i.test(ua) ||
    Math.min(w.innerWidth || 0, w.innerHeight || 0) < 500;
  var conn = n.connection;
  caps.lowMem = (n.deviceMemory != null && n.deviceMemory <= 2) || !!(conn && conn.saveData);

  var qual = q.get("quality") || ls("logan3d.quality");
  if (qual === "low" || qual === "medium" || qual === "high") caps.startTier = qual;
  else if (/CrOS/.test(ua) || /Intel.*(HD|UHD) Graphics/i.test(caps.gpu)) caps.startTier = "low";
  else if (/Intel|Mali|Adreno/i.test(caps.gpu)) caps.startTier = "medium";

  var why = null;
  if (q.get("force3d") !== "1") {
    if (q.get("archive") === "1" || ls("logan3d.mode") === "archive") why = "archive";
    else if (caps.mobile) why = "mobile";
    else if (caps.lowMem) why = "lowmem";
    else if (!caps.webgl2) why = "nowebgl";
    else if (caps.software) why = "software";
  }
  caps.route = why;
  w.LOGAN_CAPS = caps;
  if (why) w.location.replace("archive/index.html?why=" + why);
})(window);
