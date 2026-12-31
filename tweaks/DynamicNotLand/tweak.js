// DynamicNotLand 1.0.0 - hides SBSystemApertureContainerView when the Dynamic Island is idle,
// restores it instantly whenever any activity (music, timer, call, Face ID, Silent, expanded card) appears.
var enabled = true;
var hiddenMap = {}; // container ptr -> {v, wasHidden, oldAlpha}

function ptr(o) { var m = String(o).match(/0x[0-9a-fA-F]+/); return m ? m[0] : String(o); }
function className(o) { try { return String(o.class() || ""); } catch (_) { return ""; } }
function subviewsOf(v) { try { return v.subviews() || []; } catch (_) { return []; } }

function hasLiveContent(v, depth, state) {
  if (!v || depth > 7 || state.count > 90) return false;
  try {
    if (v.isHidden() || Number(v.alpha()) <= 0.01) return false;
    state.count++;
    var name = className(v).toLowerCase();
    // Skip ShimaStyle background tag if present.
    if (v.tag() === 770054) return false;
    if (/waveform|haptic|artwork|pearl|glyph|label|button/.test(name)) {
      var f = v.frame();
      if (f[2] > 4 && f[3] > 4) return true;
    }
    var subs = subviewsOf(v);
    for (var i = 0; i < subs.length; i++) {
      if (hasLiveContent(subs[i], depth + 1, state)) return true;
    }
  } catch (_) {}
  return false;
}

function isIdle(container) {
  try {
    var f = container.frame();
    var w = f[2], h = f[3];
    // Wide compact pill or expanded card -> definitely in use!
    if (w > 136 || h > 44) return false;
    if (w < 40 || h < 16) return false;
    // Small resting pill: only hide if there's no active icon/waveform/glyph inside.
    return !hasLiveContent(container, 0, { count: 0 });
  } catch (_) { return false; }
}

function syncContainer(container) {
  if (!enabled || !container) return;
  try {
    var k = ptr(container);
    var idle = isIdle(container);
    var useAlpha = String(pref("hideMode") || "Ẩn hoàn toàn") === "Làm trong suốt (alpha 0)";
    if (idle) {
      if (!hiddenMap[k]) {
        hiddenMap[k] = { v: container, wasHidden: !!container.isHidden(), oldAlpha: Number(container.alpha()) };
        whenGone(container, "setHidden:", 0);
      }
      if (useAlpha) {
        container.setAlpha_(0.0);
        container.setHidden_(false);
      } else {
        container.setHidden_(true);
      }
    } else if (hiddenMap[k]) {
      var rec = hiddenMap[k];
      try {
        rec.v.setHidden_(false);
        rec.v.setAlpha_(rec.oldAlpha > 0.01 ? rec.oldAlpha : 1.0);
      } catch (_) {}
      delete hiddenMap[k];
    }
  } catch (_) {}
}

function restore() {
  for (var k in hiddenMap) {
    var rec = hiddenMap[k];
    try {
      rec.v.setHidden_(rec.wasHidden);
      rec.v.setAlpha_(rec.oldAlpha > 0.01 ? rec.oldAlpha : 1.0);
    } catch (_) {}
  }
  hiddenMap = {};
}

function refresh() {
  if (!enabled) return;
  try {
    var list = views("SBSystemApertureContainerView") || [];
    for (var i = 0; i < list.length; i++) syncContainer(list[i]);
  } catch (_) {}
}

hook("SBSystemApertureContainerView", "layoutSubviews", function (self, orig) {
  orig();
  syncContainer(self);
});

after(0.8, refresh);
every(1.0, refresh);
onPrefs(function () { restore(); refresh(); });
onSwitch(function (s) { enabled = !!s; if (enabled) refresh(); else restore(); });
