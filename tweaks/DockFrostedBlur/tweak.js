// Dockbar iOS 18 UI 1.0.17 by Adnan (adnan120hz). All Rights Reserved.
// Dock white solid after Solarium off = same material fallback as CC.
// Probe log 489EDA4C proven tree: SBDockView > UIView 369x109 r41
// systemBackground > SBDockIconListView > icons. NO MTMaterialView /
// feather-blur layer exists in the dock after Solarium off.
// 1.0.10 inserted UIVisualEffectView dark blur at index 0 of that
// UIView. 1.0.11 stopped walk() painting the blur backdrop subtree.
// 1.0.12 scaled tint pct/200. Device 2027-01-01 22:39 WIB still:
// slider 0% = tinted transparent, >10% = no blur at all, lowering
// slider no effect. Audit: old walk() painted up to 4 views
// (roots=4 faded=4 log) from BOTH SBDockView and SBDockIconListView
// roots; any non-UIView bg candidate got dark(pct/100) + alpha
// 0.7+0.3*pct/100, i.e. a near-solid cover above the blur even at
// low slider. Tint alpha pct/200 (0.05 at 10%) cannot hide blur
// from below, so a painted cover above the blur is the mechanism.
// Fix 1.0.13: ONE host only (direct full-size UIView child of
// SBDockView, probe-proven). Every other full-size bg candidate in
// the dock subtree is cleared (bg clear, alpha 1, restore saved)
// so nothing covers the blur. Host bg clear; blur index 0 under
// icons; tint overlay INSIDE blur.contentView, alpha pct/200,
// slider controls tint only. Log proves host/blur z/candidates.
// 1.0.13 device-approved "nice work" 2027-01-01 22:43 WIB; Adnan
// asked less black density + slightly less frost. 1.0.14: tint
// alpha pct/200 -> pct/300 (65: 0.325->0.217, 40: 0.20->0.133),
// blur view alpha 1 -> 0.85. Render/mechanism/search pill same.
// 1.0.15: Adnan reversed frost only (22:47 WIB) -> blur alpha
// back to 1 exactly as 1.0.13; tint pct/300 kept (less black);
// default frostIntensity 40 -> 25 (bawaan less black, slider
// still customizable; saved prefs override default).
// 1.0.16: Adnan 22:48 WIB black far less ("jauh lebih kurang
// hitamnya"), default still black. Dock tint only: alpha
// pct/300 -> pct/600 (fresh default 15: 0.025; saved 65: 0.108
// vs 0.217) and tint color white 0.12 -> 0.25 via dockTint().
// Blur alpha 1 (1.0.13 frost) kept; default 25 -> 15. Search
// pill unchanged: still dark() white 0.12 at pct/100.
// 1.0.17: Adnan 23:12 WIB reduce black by exactly 30%.
// Dock tint alpha pct/600 -> pct/600*0.7 (saved 65: 0.108 ->
// 0.0758; default 15: 0.025 -> 0.0175). Tint color white 0.25,
// default 15, blur alpha 1 frost, slider, search pill unchanged.
var enabled=true, saved=[], lastLog=0, roots=0, faded=0, lastState="";
function cname(v){try{return String(v.class()||"");}catch(e){return "";}}
function dark(a){try{return cls("UIColor").colorWithWhite_alpha_(0.12,a);}catch(e){return null;}}
function dockTint(a){try{return cls("UIColor").colorWithWhite_alpha_(0.25,a);}catch(e){return null;}}
function clearC(){try{return cls("UIColor").clearColor();}catch(e){return null;}}
function size(v){try{var p=String(v.frame()).split(",");if(p.length===4)return[parseFloat(p[2]),parseFloat(p[3])];}catch(e){}return[0,0];}
function pctVal(){var pct=Number(pref("frostIntensity"));if(!(pct>=0&&pct<=100))pct=15;return pct;}
function remember(v){for(var i=0;i<saved.length;i++)if(saved[i].v===v)return saved[i];
  var a=1,b=null;try{a=Number(v.alpha());}catch(e){}try{b=v.backgroundColor();}catch(e){}
  var e={v:v,a:a,b:b,blur:null,tint:null};saved.push(e);return e;}
function isBg(n){var t=n.toLowerCase();
  return t.indexOf("material")>=0||t.indexOf("backdrop")>=0||t.indexOf("platter")>=0||t.indexOf("background")>=0||t==="uiview";}
function collect(v,depth,rootSize,out){
  if(!v||depth>4)return;
  var n=cname(v);
  if(n.indexOf("VisualEffect")>=0)return;
  if(n.indexOf("SBIconView")>=0||n.indexOf("SBIconImageView")>=0)return;
  var s=size(v);
  if(depth>0&&isBg(n)&&s[0]>=rootSize[0]*0.8&&s[1]>=rootSize[1]*0.8)
    out.push({v:v,n:n,depth:depth,w:s[0],h:s[1]});
  var subs=null;try{subs=v.subviews();}catch(e){}
  if(subs)for(var i=0;i<subs.length;i++)collect(subs[i],depth+1,rootSize,out);
}
function ensureBlur(host){
  var e=remember(host),sz=size(host),pct=pctVal();
  var blur=e.blur;
  if(!blur){
    var subs=null;try{subs=host.subviews();}catch(err){}
    if(subs)for(var i=0;i<subs.length;i++)if(cname(subs[i])==="UIVisualEffectView"){blur=subs[i];break;}
  }
  if(!blur){
    try{
      var eff=cls("UIBlurEffect").effectWithStyle_(2);
      blur=cls("UIVisualEffectView").alloc().initWithEffect_(eff);
      var r=0;try{r=Number(host.layer().cornerRadius());}catch(err){}
      if(!(r>0))r=sz[1]*0.375;
      try{blur.layer().setCornerRadius_(r);}catch(err){}
      try{blur.setClipsToBounds_(true);}catch(err){}
      try{blur.setUserInteractionEnabled_(false);}catch(err){}
      try{blur.setAutoresizingMask_(18);}catch(err){}
      host.insertSubview_atIndex_(blur,0);
    }catch(err){log("dock blur: create "+err);return null;}
  }
  e.blur=blur;
  try{blur.setFrame_([0,0,sz[0],sz[1]]);blur.setHidden_(false);blur.setAlpha_(1);}catch(err){}
  // Tint overlay inside blur contentView: above backdrop, below icons,
  // alpha low. Slider controls this tint only, never the blur itself.
  var tint=e.tint,cv=null;
  try{cv=blur.contentView();}catch(err){}
  if(cv&&!tint){
    var cs=null;try{cs=cv.subviews();}catch(err){}
    if(cs)for(var j=0;j<cs.length;j++){var tg=0;try{tg=Number(cs[j].tag());}catch(err){}
      if(tg===12013){tint=cs[j];break;}}
  }
  if(cv&&!tint){
    try{tint=cls("UIView").alloc().initWithFrame_([0,0,sz[0],sz[1]]);
      tint.setTag_(12013);tint.setUserInteractionEnabled_(false);
      try{tint.setAutoresizingMask_(18);}catch(err){}
      cv.addSubview_(tint);}catch(err){log("dock blur: tint "+err);tint=null;}
  }
  e.tint=tint;
  if(tint){try{tint.setFrame_([0,0,sz[0],sz[1]]);tint.setBackgroundColor_(dockTint(pct/600*0.7));tint.setAlpha_(1);tint.setHidden_(false);}catch(err){}}
  else{try{host.setBackgroundColor_(dockTint(pct/600*0.7));}catch(err){}}
  return blur;
}
function applyDock(){
  var list=null;try{list=views("SBDockView");}catch(e){}
  if(!list)return;
  for(var i=0;i<list.length;i++){
    roots++;
    var root=list[i],rs=size(root),cands=[];
    collect(root,0,rs,cands);
    if(!cands.length)continue;
    // Host: shallowest direct UIView; else shallowest candidate.
    var host=null;
    for(var a=0;a<cands.length;a++)if(cands[a].depth===1&&cands[a].n==="UIView"){host=cands[a];break;}
    if(!host){host=cands[0];for(var b=1;b<cands.length;b++)if(cands[b].depth<host.depth)host=cands[b];}
    // Clear every other candidate so no painted cover sits above blur.
    for(var c=0;c<cands.length;c++){
      if(cands[c]===host)continue;
      remember(cands[c].v);
      try{cands[c].v.setBackgroundColor_(clearC());}catch(e){}
      try{cands[c].v.setAlpha_(1);}catch(e){}
      faded++;
    }
    remember(host.v);
    try{host.v.setBackgroundColor_(clearC());}catch(e){}
    try{host.v.setAlpha_(1);}catch(e){}
    var blur=ensureBlur(host.v);
    faded++;
    // Proof log, once per state change.
    var zi=-1,zc=0,subs=null;try{subs=host.v.subviews();}catch(e){}
    if(subs){zc=subs.length;for(var z=0;z<subs.length;z++)if(subs[z]===blur)zi=z;}
    var names=[];for(var d=0;d<cands.length;d++)names.push(cands[d].n+"@"+cands[d].depth+" "+Math.round(cands[d].w)+"x"+Math.round(cands[d].h));
    var state="host="+host.n+" "+Math.round(host.w)+"x"+Math.round(host.h)+" blurZ="+zi+"/"+zc+" tintAlpha="+(pctVal()/600*0.7)+" cands=["+names.join(",")+"]";
    if(state!==lastState){lastState=state;log("dock blur: "+state);}
  }
}

function scanPill(v,depth){
  if(!v||depth>14)return;
  var n=cname(v),sz=size(v);
  if(n==="MTMaterialView"||n==="SBFFeatherBlurView"||n==="SBSearchBackdropView")return;
  if((n==="_UIPageControlContentView"||n==="SBHSearchPillView")&&sz[0]>40&&sz[0]<160&&sz[1]>20&&sz[1]<60){
    roots++;remember(v);
    var pct=Number(pref("frostIntensity"));if(!(pct>=0&&pct<=100))pct=25;
    try{v.setBackgroundColor_(dark(pct/100));}catch(e){}
    try{v.layer().setCornerRadius_(sz[1]/2);}catch(e){}
    try{v.setClipsToBounds_(true);}catch(e){}
    faded++;return;
  }
  if(n.indexOf("SBIconView")>=0)return;
  var subs=null;try{subs=v.subviews();}catch(e){}
  if(subs)for(var i=0;i<subs.length;i++)scanPill(subs[i],depth+1);
}
function apply(){
  if(!enabled)return;
  roots=0;faded=0;
  applyDock();
  var folder=null;try{folder=views("SBRootFolderView");}catch(e){}
  if(folder)for(var fi=0;fi<folder.length;fi++)scanPill(folder[fi],0);
  var now=Date.now();
  if(now-lastLog>5000){lastLog=now;log("DockFrost roots="+roots+" faded="+faded);}
}
function restore(){for(var i=0;i<saved.length;i++){
  if(saved[i].blur){try{saved[i].blur.removeFromSuperview();}catch(e){}}
  try{saved[i].v.setAlpha_(saved[i].a);}catch(e){}
  try{saved[i].v.setBackgroundColor_(saved[i].b);}catch(e){}}saved=[];lastState="";}
onSwitch(function(on){enabled=on;if(on)apply();else restore();});
try{onPrefs(function(){apply();});}catch(e){}
try{hook("SBDockView","didMoveToWindow",function(self,orig){orig();after(0.05,apply);});}catch(e){log("dock hook: "+e);}

// Search pill pressed/scroll morph: white is _UIPageControlContentView
// 78x30 r15 systemBackground (probe 489EDA4C) + SBHSearchPillView.
// Hook only search candidate classes: white bg -> dark frosted same
// runloop, radius half height, clip. Recursion guard.
var searchGuard=false;
function searchHook(clsName){
  try{hook(clsName,"setBackgroundColor:",function(self,orig,c){
    if(searchGuard){orig(c);return;}
    var cs="";try{cs=String(c||"");}catch(e){}
    var sz=size(self);
    if(sz[0]>40&&sz[0]<400&&sz[1]>20&&sz[1]<90&&(cs.indexOf("1 1")>=0||cs.indexOf("systemBackground")>=0||cs.indexOf("white")>=0)){
      var pct=Number(pref("frostIntensity"));if(!(pct>=0&&pct<=100))pct=25;
      searchGuard=true;try{orig(dark(pct/100));}catch(e){}searchGuard=false;
      try{self.layer().setCornerRadius_(sz[1]/2);}catch(e){}
      try{self.setClipsToBounds_(true);}catch(e){}
      return;
    }
    orig(c);
  });}catch(e){}
  try{hook(clsName,"setHighlighted:",function(self,orig,h){orig(h);after(0.02,apply);});}catch(e){}
}
["SBHSearchPillView","_UIPageControlContentView"].forEach(searchHook);
after(0.1,apply);every(1,apply);
log("Dockbar iOS 18 UI 1.0.17 loaded");
