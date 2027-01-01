// CC Blur Restore 1.7.12 (All-in-One + CCDump log) - Original author: Adnan (adnan120hz)
function ccdump(msg) {
  try {
    var on = pref("ccdumpLog");
    if (on === false || on === 0 || on === "0" || on === "false") return;
  } catch (_) {}
  log("[CCDump] " + msg);
}
// CC Blur Restore 1.7.12 by Adnan (adnan120hz) - GPL-3.0, original code.
// 1.7.12 = 1.7.11 + slider material radius re-applied in its own
// layout (drag rounded->square glitch fix). Look unchanged.
// 1.6.5 = 1.6.4 + slider radius re-applied in slider layout (drag fix).
// 1.6.4 = 1.6.3 + slider fill material radius follows corner radius.
// 1.6.3 = 1.6.0 + brightness/volume slider corners follow radius only.
// 1.6.0 = 1.3.2 + custom tile corner radius slider (default 28 = 1.3.2).
// Device probe (iPhone14,7 iOS 27.0.1): no MTMaterialView in CC tree.
// White = plain UIView full-frame state backgrounds inside CCUIRoundButton,
// plus module container / slider content backgrounds. Glyphs untouched.
var enabled = true;
var saved = [];
var lastLog = 0;
var found = 0;
var faded = 0;
var tileRadius = 28;

function cname(v) {
  try { return String(v.class() || ""); } catch (e) { return ""; }
}
function dark(a) {
  // 1.7.11 frosted glass: milky white tint instead of near-black
  // transparent paint, same alpha/geometry/render paths as 1.6.5.
  try { return cls("UIColor").colorWithWhite_alpha_(0.12, a); }
  catch (e) { return null; }
}
function frostEdge(v) {
  // Highlight is glow, not border: clear any border left by
  // 1.7.0/1.7.3. Glow lives on the slider only (sliderGlow).
  try { v.layer().setBorderWidth_(0); } catch (e) {}
}
function sliderGlow(v) {
  try {
    var c = cls("UIColor").colorWithWhite_alpha_(1, 1);
    v.layer().setShadowColor_(c.CGColor());
    v.layer().setShadowOpacity_(0.12);
    v.layer().setShadowRadius_(10);
    v.layer().setShadowOffset_({width: 0, height: 0});
    v.layer().setMasksToBounds_(false);
  } catch (e) {}
}
function frameSize(v) {
  try {
    var p = String(v.frame()).split(",");
    if (p.length === 4) return [parseFloat(p[2]), parseFloat(p[3])];
  } catch (e) {}
  return [0, 0];
}
function savedEntry(v) {
  for (var i = 0; i < saved.length; i++) {
    if (saved[i].v === v) return saved[i];
  }
  return null;
}
function remember(v) {
  if (savedEntry(v)) return;
  var a = 1;
  try { a = Number(v.alpha()); } catch (e) {}
  saved.push({ v: v, a: a });
}
function setBg(v, bg) {
  if (!bg) return;
  try { v.setBackgroundColor_(bg); faded++; } catch (e) {}
}
function roundCorners(v, size) {
  // Fluid/rounded corners instead of clearing the container (1.0.3 regression):
  // keep the 1.0.2 dark background, just clip it to the tile shape.
  var m = Math.min(size[0], size[1]);
  if (!(m > 0)) return;
  // Brightness/volume slider stack is tall (68x151): 1.6.0 gave it
  // m/2 = pill 34, ignoring the corner radius slider. Tall views now
  // take tileRadius, capped at half width. All else as 1.6.0.
  var r;
  if (size[1] > size[0] * 1.5) r = Math.min(tileRadius, size[0] / 2);
  else r = m <= 80 ? m / 2 : tileRadius;
  try { v.layer().setCornerRadius_(r); } catch (e) {}
  try { v.layer().setMaskedCorners_(15); } catch (e) {}
  try { v.layer().setMasksToBounds_(true); } catch (e) {}
  try { v.setClipsToBounds_(true); } catch (e) {}
  frostEdge(v);
}
function clearRadius(v) {
  try { v.layer().setCornerRadius_(0); } catch (e) {}
  try { v.layer().setMasksToBounds_(false); } catch (e) {}
  try { v.setClipsToBounds_(false); } catch (e) {}
}
function isColoredBg(v) {
  // Clean log EXP1: active state UIView bg name = systemBlueColor /
  // systemOrangeColor / systemGreenColor; white state =
  // UIExtendedGrayColorSpace 1 1. Colored = original active colour.
  try {
    var b = String(v.backgroundColor() || "");
    return b.indexOf("system") >= 0 && b.indexOf("Color") >= 0 &&
      b.indexOf("systemBackground") < 0 && b.indexOf("labelColor") < 0;
  } catch (e) { return false; }
}
function isMusicBg(n) {
  var t = n.toLowerCase();
  return t.indexOf("mru") >= 0 || t.indexOf("media") >= 0 ||
         t.indexOf("artwork") >= 0 || t.indexOf("material") >= 0 ||
         t.indexOf("backdrop") >= 0 || t.indexOf("platter") >= 0 ||
         t.indexOf("background") >= 0;
}
var CONTAINERS = {
  "CCUIContentModuleContentContainerView": 1,
  "CCUIContentModuleContainerView": 1,
  "CCUITouchPassThroughView": 1,
  "CCUIPodLayoutView": 1,
  "CCUIControlTemplateView": 1,
  "_CCUIBaseSliderContentView": 1,
  "CCUIContinuousSliderView": 1,
  "MRUControlCenterView": 1
};

var visited = [];
function walk(v, d, parentName, parentSize, bg, bgSoft, op, sheet, inSession, inSlider) {
  if (!v || d > 10) return;
  if (visited.indexOf(v) >= 0) return; // roots overlap: walk once
  visited.push(v);
  var n = cname(v);
  if (n === "UIImageView" || n === "UILabel" || n === "CCUICAPackageView") return;
  var size = frameSize(v);
  if (n === "CCUIRoundButton") sliderGlow(v);
  if (n === "CCUIContinuousSliderView" || n === "_CCUIBaseSliderContentView") inSlider = true;
  var full = parentSize[0] > 0 && Math.abs(size[0] - parentSize[0]) < 2 &&
             Math.abs(size[1] - parentSize[1]) < 2;
  // Clean probe log 2026-12-31 (Blur off): expanded sheet root is
  // 317x649, its bg is systemBackground alpha=0, TouchPassThrough bg
  // nil/black alpha=0, PodLayout bg nil alpha=0. Painting those three
  // ancestors stacked dark layers over the whole sheet (black/grey,
  // blur killed). In a sheet, paint only the leaf cards/session.
  if (d === 0 && size[0] > 250) sheet = true;
  // Clean log EXP0: sheet 317x649, session 317x566 centred in it.
  // CCUIContentModuleContainerView (317x649 root) was still painted
  // full-sheet; only the 83pt top/bottom strips not covered by the
  // session showed it. Stop painting that strip; session stays.
  var sheetAncestor = sheet && (n === "CCUIContentModuleContentContainerView" ||
    n === "CCUITouchPassThroughView" || n === "CCUIPodLayoutView" ||
    (n === "CCUIContentModuleContainerView" && size[0] > 250));

  if (sheet && (n.indexOf("MediaControlsModuleView") >= 0 ||
      n.indexOf("RoutePickerSessionsView") >= 0)) {
    // Log EXP0 (Blur on): these 317x649 ancestors painted dark(0.42)
    // full-sheet; session 317x566 covers middle, top/bottom strips
    // showed as shadow overlay. Clear, do not paint.
    setBg(v, dark(0));
  } else if (n === "UIView" && inSlider) {
    // Probe 1.0.7 clean log: fill UIView native clip=true mask=true,
    // frame height = value (volume 66 -> 151 across dumps), child
    // MTMaterialView is full 151 tall offset -y. clearRadius set
    // clip/mask false every apply, so the white material rendered
    // full-pill no matter the fill frame: fill looked stuck white.
    // Keep native clip/mask. Fill bottom corners take the same
    // tileRadius (cap half width), maskedCorners bottom only
    // (4|8 = 12), top stays flat: at radius 23 the native pill
    // fill mask (r=34) left black corners under the fill.
    if (parentName === "_CCUIBaseSliderContentView" && size[0] >= 60) {
      var fr = Math.min(tileRadius, size[0] / 2);
      try { v.layer().setCornerRadius_(fr); } catch (e) {}
      try { v.layer().setMaskedCorners_(12); } catch (e) {}
      try { v.layer().setMasksToBounds_(true); } catch (e) {}
      try { v.setClipsToBounds_(true); } catch (e) {}
      sliderGlow(v);
    }
  } else if (n === "MTMaterialView" && inSlider) {
    // Probe log: white fill shape is this material (68x151, native
    // r=34 pill, offset -y inside the fill UIView). The fill view is
    // only a rectangular clip (r=0, mask=true): giving the clip
    // r=23 (1.6.3) cannot ADD white into the corners, intersection
    // with the r=34 material curve is unchanged, black corners
    // stayed. The material itself must take tileRadius so its
    // bottom curve matches the container and white fills full to
    // the bottom corners; top curve sits above the fill frame, so
    // the visible top stays flat.
    if (size[0] >= 60) {
      var mr = Math.min(tileRadius, size[0] / 2);
      try { v.layer().setCornerRadius_(mr); } catch (e) {}
      try { v.layer().setMaskedCorners_(15); } catch (e) {}
      try { v.layer().setMasksToBounds_(true); } catch (e) {}
      try { v.setClipsToBounds_(true); } catch (e) {}
    }
  } else if (n === "UIView" && full) {
    found++;
    if (parentName === "CCUIRoundButton") {
      // State background (white/grey/blue). Lower alpha only, keep its colour
      // so Wi-Fi stays blue and the dark blurred backdrop shows through.
      var a = 1;
      try { a = Number(v.alpha()); } catch (e) {}
      if (isColoredBg(v)) {
        // Active Wi-Fi/Low Power/etc: keep original colour at full
        // alpha, do not fade toward black. Undo earlier fade.
        if (a > 0 && a < 0.99) { try { v.setAlpha_(1); } catch (e) {} }
      } else {
        // Frosted glow inside the circle: milky tint instead of
        // plain transparent fade (shadow glow was clipped).
        remember(v);
        try { v.setAlpha_(1); } catch (e) {}
        try { v.setBackgroundColor_(cls("UIColor").colorWithWhite_alpha_(0.60, 0.22)); faded++; } catch (e) {}
      }
      sliderGlow(v);
    } else if (!inSession) {
      // Inside expanded music session: no second surface. Session is
      // the one painted layer (log EXP0); full-frame descendants
      // (crossfade/backdrop/artwork frames) painted again showed
      // stacked overlay edges.
      setBg(v, bg);
      // Slider fill must stay flat on top like brightness; our radius
      // made the volume fill top oval. No radius/clip inside slider.
      if (inSlider) clearRadius(v); else roundCorners(v, size);
    }
  } else if (CONTAINERS[n]) {
    if (n === "CCUIContentModuleContainerView" && size[0] > 250) {
      setBg(v, dark(0)); // clear leftover full-sheet paint from <=1.2.2
    } else if (!sheetAncestor && !inSession) {
      found++;
      setBg(v, d === 0 ? bg : bgSoft);
      roundCorners(v, size);
    }
  } else if (sheet && n.indexOf("MediaControlsModuleSessionView") >= 0) {
    // Clean probe EXP0: session 317x566, bg systemBackground alpha=0,
    // r=30.2, inside transparent sheet. One soft layer only, native
    // radius kept; descendants below are not painted again.
    found++;
    setBg(v, bgSoft);
    inSession = true;
  } else if (!inSession && !inSlider && size[0] > 100 && size[1] > 100 && isMusicBg(n)) {
    // Music module inner background (inside its container, deeper than 6).
    // Skipped inside expanded session: CrossfadeImageView (336, a=0.55)
    // + BackdropView (317x566, a=0) painted over session = stacked dark.
    found++;
    setBg(v, bg);
    if (inSlider) clearRadius(v); else roundCorners(v, size);
  } else if (d === 0 && n !== "CCUIRoundButton") {
    setBg(v, bg);
    roundCorners(v, size);
  }

  var s = [];
  try { s = v.subviews() || []; } catch (e) {}
  for (var i = 0; i < s.length; i++) {
    walk(s[i], d + 1, n, size, bg, bgSoft, op, sheet, inSession, inSlider);
  }
}

function apply() {
  if (!enabled) return;
  found = 0;
  faded = 0;
  visited = [];
  var pct = Number(pref("materialAlpha"));
  if (isNaN(pct)) pct = 42;
  pct = Math.max(0, Math.min(95, pct));
  tileRadius = Number(pref("cornerRadius"));
  if (isNaN(tileRadius)) tileRadius = 28;
  tileRadius = Math.max(0, Math.min(60, tileRadius));
  var op = pct / 100;
  var bg = dark(op);
  var bgSoft = dark(op * 0.5);
  var classes = [
    "CCUIContentModuleContentContainerView",
    "CCUIContentModuleContainerView",
    "CCUIButtonModuleView",
    // Log 2026-12-31: CCUIRoundButton x8 already inside the 151x151
    // container walk; as roots they were painted twice (roots=40).
    "CCUIContinuousSliderView"
  ];
  var roots = 0;
  for (var c = 0; c < classes.length; c++) {
    var list = [];
    try { list = views(classes[c]) || []; } catch (e) {}
    roots += list.length;
    for (var i = 0; i < list.length; i++) {
      walk(list[i], 0, "", [0, 0], bg, bgSoft, op);
    }
  }
  var musicRoots = 0;
  var now = Date.now();
  if (now - lastLog > 5000) {
    lastLog = now;
    ccdump("CCBlur roots=" + roots + " musicRoots=" + musicRoots +
        " found=" + found + " faded=" + faded + " opacity=" + pct);
  }
}

function restore() {
  for (var i = 0; i < saved.length; i++) {
    try { saved[i].v.setAlpha_(saved[i].a); } catch (e) {}
  }
  saved = [];
}

// Timing only (1.2.4): expanded music opens white, then turns dark
// translucent once the every(1) timer paints the new session view.
// Trigger one debounced apply as soon as a container/session view
// moves to a window, so the first frames are already painted.
// No walk in the hook; colours/alpha/radius unchanged from 1.2.1.
var applyPending = false;
function scheduleApply() {
  if (applyPending || !enabled) return;
  applyPending = true;
  after(0.05, function () { applyPending = false; apply(); });
}
var HOOK_CLASSES = [
  "CCUIContentModuleContentContainerView",
  "CCUIContentModuleContainerView",
  "MediaControls.MediaControlsModuleSessionView",
  "MRUControlCenterView",
  "MRUNowPlayingView"
];
for (var h = 0; h < HOOK_CLASSES.length; h++) {
  (function (name) {
    try {
      hook(name, "didMoveToWindow", function (self, orig) {
        orig();
        scheduleApply();
      });
    } catch (e) { ccdump("hook skip " + name + " " + e); }
  })(HOOK_CLASSES[h]);
}

// Render only (1.3.1, class name fixed 1.3.2): expanded music opens white ~1s, then dark
// translucent once apply paints the session. Hook setBackgroundColor:
// on MediaControlsModuleSessionView ONLY (not container/sheet):
// white/systemBackground is replaced in the same runloop with the
// exact soft dark paint apply uses (dark(op*0.5)), so the first
// frame is already the final colour. Guard against recursion.
// No other branch, slider, or colour is changed from 1.3.0.
var inSessionBgHook = false;
function sessionSoftBg() {
  var pct = Number(pref("materialAlpha"));
  if (isNaN(pct)) pct = 42;
  pct = Math.max(0, Math.min(95, pct));
  return dark((pct / 100) * 0.5);
}
function isWhiteBg(color) {
  try {
    var b = String(color || "");
    return b.indexOf("systemBackground") >= 0 ||
      b.indexOf("UIExtendedGrayColorSpace 1 1") >= 0 ||
      b.indexOf("whiteColor") >= 0;
  } catch (e) { return false; }
}
try {
  hook("MediaControls.MediaControlsModuleSessionView", "setBackgroundColor:",
    function (self, orig, color) {
      if (!enabled || inSessionBgHook || !isWhiteBg(color)) {
        orig(color);
        return;
      }
      inSessionBgHook = true;
      try { orig(sessionSoftBg()); } catch (e) { orig(color); }
      inSessionBgHook = false;
    });
} catch (e) { ccdump("session bg hook skip " + e); }

// Drag only (1.6.5): 1.6.4 approved at rest, but while dragging
// brightness/volume the white pill snapped back to native r=34
// (black corners under the fill), normal again on release. Native
// slider layout resets the fill material cornerRadius on every
// layout pass during the drag; apply() only runs on the 1s timer,
// so it lost until the drag stopped. Hook layoutSubviews on the
// slider classes ONLY: after orig() (native reset done), re-apply
// the exact 1.6.4 radius to this slider's own subtree (material +
// fill clip + tall stack). No full walk, no paint, nothing else.
var inSliderLayoutHook = false;
function reapplySliderRadius(v, d, parentName) {
  if (!v || d > 6) return;
  var n = cname(v);
  var size = frameSize(v);
  if (n === "MTMaterialView" && size[0] >= 60) {
    var mr = Math.min(tileRadius, size[0] / 2);
    try { v.layer().setCornerRadius_(mr); } catch (e) {}
    try { v.layer().setMaskedCorners_(15); } catch (e) {}
    try { v.layer().setMasksToBounds_(true); } catch (e) {}
    try { v.setClipsToBounds_(true); } catch (e) {}
  } else if (n === "UIView" && parentName === "_CCUIBaseSliderContentView" &&
             size[0] >= 60) {
    var fr = Math.min(tileRadius, size[0] / 2);
    try { v.layer().setCornerRadius_(fr); } catch (e) {}
    try { v.layer().setMaskedCorners_(12); } catch (e) {}
    try { v.layer().setMasksToBounds_(true); } catch (e) {}
    try { v.setClipsToBounds_(true); } catch (e) {}
  } else if (size[1] > size[0] * 1.5 && size[0] >= 60) {
    roundCorners(v, size);
  }
  var s = [];
  try { s = v.subviews() || []; } catch (e) {}
  for (var i = 0; i < s.length; i++) reapplySliderRadius(s[i], d + 1, n);
}
var SLIDER_HOOK_CLASSES = [
  "CCUIContinuousSliderView",
  "_CCUIBaseSliderContentView"
];
for (var sh = 0; sh < SLIDER_HOOK_CLASSES.length; sh++) {
  (function (name) {
    try {
      hook(name, "layoutSubviews", function (self, orig) {
        orig();
        if (!enabled || inSliderLayoutHook) return;
        inSliderLayoutHook = true;
        try { reapplySliderRadius(self, 0, ""); } catch (e) {}
        inSliderLayoutHook = false;
      });
    } catch (e) { ccdump("slider layout hook skip " + name + " " + e); }
  })(SLIDER_HOOK_CLASSES[sh]);
}

// Drag glitch (1.7.12): 1.7.11 approved, but dragging brightness/
// volume briefly showed rounded (native pill r=34), then square/
// fitted again a moment later. The 1.6.5 hook runs on the slider
// parents; UIKit lays out parents before children, so the fill
// MTMaterialView's own layout pass runs after that hook and resets
// its cornerRadius to native pill. Nothing corrected it until the
// every(1) apply timer -- exactly the rounded-then-fitted delay.
// Fix: re-apply the same radius after the material's own
// layoutSubviews, guarded to materials inside a slider ancestor
// (superview chain, max 5) with width >= 60, same values as walk().
// Materials elsewhere (music, notifications) are untouched.
var lastMaterialLog = 0;
function inSliderAncestor(v) {
  var cur = v;
  for (var i = 0; i < 5; i++) {
    try { cur = cur.superview(); } catch (e) { return false; }
    if (!cur) return false;
    var n = cname(cur);
    if (n === "CCUIContinuousSliderView" ||
        n === "_CCUIBaseSliderContentView") return true;
  }
  return false;
}
try {
  hook("MTMaterialView", "layoutSubviews", function (self, orig) {
    orig();
    if (!enabled || inSliderLayoutHook) return;
    var size = frameSize(self);
    if (size[0] < 60 || !inSliderAncestor(self)) return;
    var mr = Math.min(tileRadius, size[0] / 2);
    try { self.layer().setCornerRadius_(mr); } catch (e) {}
    try { self.layer().setMaskedCorners_(15); } catch (e) {}
    try { self.layer().setMasksToBounds_(true); } catch (e) {}
    try { self.setClipsToBounds_(true); } catch (e) {}
    var now = Date.now();
    if (now - lastMaterialLog > 5000) {
      lastMaterialLog = now;
      ccdump("slider material layout r=" + mr + " w=" + size[0]);
    }
  });
} catch (e) { ccdump("material layout hook skip " + e); }

after(0.5, apply);
every(1, apply);
onPrefs(apply);
onSwitch(function (on) {
  enabled = !!on;
  if (on) apply(); else restore();
  ccdump("CC Blur Restore " + (on ? "on" : "off"));
});
ccdump("CC Blur Restore 1.7.12 (adnan120hz) loaded", device.model, "iOS", device.system);
