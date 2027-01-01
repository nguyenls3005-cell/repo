// App Library iOS 18 UI 1.0.7 by Adnan (adnan120hz). All Rights Reserved.
// App Library search bar + category cards white solid after Solarium off.
// Device-proven classes (probe log 489EDA4C): cards _SBHLibraryPodIconView
// > UIView 162.67x162.67 r=27.65 bg systemBackgroundColor; search
// SBHSearchBar > SBHSearchTextField 345x48 r=24 bg systemBackgroundColor.
var enabled=true, saved=[], lastLog=0, roots=0, faded=0;
function cname(v){try{return String(v.class()||"");}catch(e){return "";}}
function dark(a){try{return cls("UIColor").colorWithWhite_alpha_(0.12,a);}catch(e){return null;}}
function size(v){try{var p=String(v.frame()).split(",");if(p.length===4)return[parseFloat(p[2]),parseFloat(p[3])];}catch(e){}return[0,0];}
function remember(v){for(var i=0;i<saved.length;i++)if(saved[i].v===v)return;
  var a=1,b=null;try{a=Number(v.alpha());}catch(e){}try{b=v.backgroundColor();}catch(e){}
  saved.push({v:v,a:a,b:b});}
function isBg(n){var t=n.toLowerCase();
  return t.indexOf("material")>=0||t.indexOf("backdrop")>=0||t.indexOf("platter")>=0||t.indexOf("background")>=0||t==="uiview";}
function walk(v,depth,rootSize){
  if(!v||depth>6)return;
  var n=cname(v);
  if(n==="SBHLibraryCategoryPodIconListView"||n.indexOf("SBIconView")>=0||n.indexOf("SBIconImageView")>=0)return;
  var s=size(v);
  if(depth>0&&isBg(n)&&s[0]>=rootSize[0]*0.8&&s[1]>=rootSize[1]*0.8){
    remember(v);
    var pct=Number(pref("frostIntensity"));if(!(pct>=0&&pct<=100))pct=40;
    try{v.setBackgroundColor_(dark(pct/100));}catch(e){}
    try{v.setAlpha_(0.7+0.3*pct/100);}catch(e){}
    faded++;
  }
  var subs=null;try{subs=v.subviews();}catch(e){}
  if(subs)for(var i=0;i<subs.length;i++)walk(subs[i],depth+1,rootSize);
}
function paintWhite(v){
  // Paint ONLY the proven white layer itself. Never MTMaterialView /
  // SBFFeatherBlurView (that is the background blur behind it).
  remember(v);
  var pct=Number(pref("frostIntensity"));if(!(pct>=0&&pct<=100))pct=40;
  try{v.setBackgroundColor_(dark(pct/100));}catch(e){}
  faded++;
}
function scan(v,depth,inPod){
  if(!v||depth>14)return;
  var n=cname(v),sz=size(v);
  if(n==="MTMaterialView"||n==="SBFFeatherBlurView"||n==="SBSearchBackdropView")return;
  // Card white layer: plain UIView 162.67x162.67 inside pod icon view.
  if(inPod&&n==="UIView"&&sz[0]>120&&sz[0]<220&&Math.abs(sz[0]-sz[1])<2){
    var bg="";try{bg=String(v.backgroundColor()||"");}catch(e){}
    var known=false;for(var q=0;q<saved.length;q++)if(saved[q].v===v)known=true;
    if(known||bg.indexOf("systemBackground")>=0||bg.indexOf("0.08")>=0||bg.indexOf("1 1")>=0){roots++;paintWhite(v);}
    return; // icons live inside this view; do not recurse into them
  }
  // Search white layer: the text field itself 345x48.
  if(n==="SBHSearchTextField"&&sz[0]>200&&sz[1]>30&&sz[1]<80){roots++;paintWhite(v);return;}
  if(n.indexOf("SBIconView")>=0&&n!=="_SBHLibraryPodIconView")return;
  if(n==="SBHLibraryCategoryPodIconListView"||n==="SBHLibraryCategoryPodIconView")return;
  var subs=null;try{subs=v.subviews();}catch(e){}
  if(subs)for(var i=0;i<subs.length;i++)scan(subs[i],depth+1,inPod||n==="_SBHLibraryPodIconView");
}
function apply(){
  if(!enabled)return;
  roots=0;faded=0;
  // views(privateClass) returned roots=0 on device (log ECE94587);
  // SBRootFolderView is proven reachable, traverse from there.
  // Cards proven reachable via SBIconListView (probe ECE94587:
  // SBIconListView > _SBHLibraryPodIconListView > _SBHLibraryPodIconView
  // > SBHTouchPassThroughView x2 > UIView 162.67 white). Root-folder
  // traversal alone never reached them; search bar above unchanged.
  var rootsList=["SBRootFolderView","SBIconListView"];
  for(var k=0;k<rootsList.length;k++){
    var list=null;try{list=views(rootsList[k]);}catch(e){}
    if(list)for(var i=0;i<list.length;i++)scan(list[i],0,false);
  }
  var now=Date.now();
  if(now-lastLog>5000){lastLog=now;log("AppLibraryFrost roots="+roots+" faded="+faded);}
}
function restore(){for(var i=0;i<saved.length;i++){try{saved[i].v.setAlpha_(saved[i].a);}catch(e){}
  try{saved[i].v.setBackgroundColor_(saved[i].b);}catch(e){}}saved=[];}
onSwitch(function(on){enabled=on;if(on)apply();else restore();});
try{onPrefs(function(){apply();});}catch(e){}

// App Library search bar pressed state: white -> dark frosted, rounded.
var searchGuard=false;
function searchHook(clsName){
  try{hook(clsName,"setBackgroundColor:",function(self,orig,c){
    if(searchGuard){orig(c);return;}
    var cs="";try{cs=String(c||"");}catch(e){}
    var sz=size(self);
    if(sz[0]>40&&sz[0]<400&&sz[1]>20&&sz[1]<90&&(cs.indexOf("1 1")>=0||cs.indexOf("systemBackground")>=0||cs.indexOf("white")>=0)){
      var pct=Number(pref("frostIntensity"));if(!(pct>=0&&pct<=100))pct=40;
      searchGuard=true;try{orig(dark(pct/100));}catch(e){}searchGuard=false;
      try{self.layer().setCornerRadius_(sz[1]/2);}catch(e){}
      try{self.setClipsToBounds_(true);}catch(e){}
      return;
    }
    orig(c);
  });}catch(e){}
  try{hook(clsName,"setHighlighted:",function(self,orig,h){orig(h);after(0.02,apply);});}catch(e){}
}
["SBHSearchTextField"].forEach(searchHook);
// Scroll-down white flash (Adnan 2027-01-01): new/reused category cards
// render white until the every(1) timer paints them. Paint synchronously
// when a pod enters the window and on every layout (cell reuse resets the
// card bg to systemBackground during configure, before layout). Targeted
// subtree scan only -- no full traversal in the hook, icons untouched.
var podGuard=false;
function paintPod(self){
  if(!enabled||podGuard)return;
  podGuard=true;
  try{scan(self,0,true);}catch(e){}
  podGuard=false;
}
try{hook("_SBHLibraryPodIconView","didMoveToWindow",function(self,orig){
  orig();paintPod(self);after(0.02,function(){paintPod(self);});
});}catch(e){log("AppLibrary pod didMove hook: "+e);}
try{hook("_SBHLibraryPodIconView","layoutSubviews",function(self,orig){
  orig();paintPod(self);
});}catch(e){log("AppLibrary pod layout hook: "+e);}
try{hook("SBHSearchTextField","didMoveToWindow",function(self,orig){
  orig();if(enabled){roots++;paintWhite(self);}
});}catch(e){log("AppLibrary search didMove hook: "+e);}
after(0.1,apply);every(1,apply);
log("App Library iOS 18 UI 1.0.7 loaded");
