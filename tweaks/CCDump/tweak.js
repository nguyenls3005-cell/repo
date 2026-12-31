// CCDump 1.0.0 - read-only: logs the real view tree of Control Center or the Dynamic Island.
var on = true, done = false, lines = 0;
function ptr(o) { var m = String(o).match(/0x[0-9a-fA-F]+/); return m ? m[0] : String(o); }
function className(o) { try { return String(o.class() || ""); } catch (_) { return ""; } }
function recipeOf(v) {
  try {
    var l = v.layer();
    if (className(l).indexOf("MTMaterial") < 0) return "";
    return String(l.recipeName() || "").toLowerCase();
  } catch (_) { return ""; }
}
function sizeOf(v) { try { var f = v.frame(); return [f[2], f[3]]; } catch (_) { return [0, 0]; } }
function subviewsOf(v) { try { return v.subviews() || []; } catch (_) { return []; } }
function dump(v, depth) {
  if (!v || depth > 12 || lines >= 250) return;
  var info = "";
  try { var f = v.frame(); info += " " + [f[2], f[3]].map(Math.round).join("x"); } catch (_) {}
  try { info += " r=" + Math.round(Number(v.layer().cornerRadius())); } catch (_) {}
  try { info += " a=" + Number(v.alpha()).toFixed(2) + (v.isHidden() ? " HIDDEN" : ""); } catch (_) {}
  try { var c = v.backgroundColor(); if (c) info += " bg=" + String(c).replace("UIExtended", "").replace("ColorSpace", ""); } catch (_) {}
  var rc = recipeOf(v); if (rc) info += " recipe=" + rc;
  lines++;
  log("[D] " + depth + " " + className(v) + info);
  var s = subviewsOf(v);
  for (var i = 0; i < s.length; i++) dump(s[i], depth + 1);
}
function run() {
  if (!on || done) return;
  var island = String(pref("target")) === "Dynamic Island";
  var list = views(island ? "SBSystemApertureContainerView" : "CCUIContentModuleContentContainerView") || [];
  var roots = [], i;
  for (i = 0; i < list.length; i++) {
    try { var w = list[i].window(); if (w) roots.push(island ? w : list[i]); } catch (_) {}
    if (island && roots.length) break;
  }
  if (!roots.length) return;
  done = true; lines = 0;
  for (i = 0; i < roots.length; i++) dump(roots[i], 0);
  log("[D] end, lines=" + lines);
}
every(3, run);
onPrefs(function () { done = false; });
onSwitch(function (s) { on = !!s; done = false; });
