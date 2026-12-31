// DynamicNotLand 1.1.0 - zero-lag idle hiding for Dynamic Island.
// Only checks container geometry (no recursive subview walk) and only writes when state changes.
var enabled = true;
var stateMap = {}; // ptr -> {v, hidden, oldHidden, oldAlpha}

function ptr(o) { var m = String(o).match(/0x[0-9a-fA-F]+/); return m ? m[0] : String(o); }

function syncContainer(container) {
  if (!enabled || !container) return;
  try {
    var f = container.frame();
    if (!f || f.length < 4) return;
    var w = f[2], h = f[3];
    if (w < 40 || h < 16) return;

    var idle = (w <= 135 && h <= 42);
    var k = ptr(container);
    var rec = stateMap[k];
    if (!rec) {
      rec = stateMap[k] = {
        v: container,
        hidden: false,
        oldHidden: !!container.isHidden(),
        oldAlpha: Number(container.alpha()) || 1.0
      };
      whenGone(container, "setHidden:", 0);
    }

    if (idle && !rec.hidden) {
      rec.hidden = true;
      var useAlpha = String(pref("hideMode") || "Ẩn hoàn toàn") === "Làm trong suốt (alpha 0)";
      if (useAlpha) {
        container.setAlpha_(0.0);
      } else {
        container.setHidden_(true);
      }
    } else if (!idle && rec.hidden) {
      rec.hidden = false;
      container.setHidden_(false);
      container.setAlpha_(rec.oldAlpha > 0.01 ? rec.oldAlpha : 1.0);
    }
  } catch (_) {}
}

function restore() {
  for (var k in stateMap) {
    var rec = stateMap[k];
    try {
      rec.v.setHidden_(rec.oldHidden);
      rec.v.setAlpha_(rec.oldAlpha > 0.01 ? rec.oldAlpha : 1.0);
    } catch (_) {}
  }
  stateMap = {};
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
onPrefs(function () { restore(); refresh(); });
onSwitch(function (s) { enabled = !!s; if (enabled) refresh(); else restore(); });
