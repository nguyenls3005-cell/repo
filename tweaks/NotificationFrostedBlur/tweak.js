// Notification Frosted Blur 1.0.2 by Adnan (adnan120hz).
// Log-proven 2027-01-01: NCPlatterView children are UIVisualEffectView,
// MTMaterialView (hidden, alpha 0), UIVisualEffectView, and
// PLPlatterCustomContentView with solid systemBackgroundColor r=23.5.
// That solid layer is the black notification after Solarium off.
// Fix: make the custom content layer translucent dark and unhide the
// material layer so blur can show through again.
var enabled=true, saved=[], lastLog=0, roots=0, fixed=0;
function cname(v){try{return String(v.class()||"");}catch(e){return "";}}
function dark(a){try{return cls("UIColor").colorWithWhite_alpha_(0.08,a);}catch(e){return null;}}
function pct(){var p=Number(pref("frostIntensity"));return (p>=0&&p<=100)?p:30;}
function remember(v){for(var i=0;i<saved.length;i++)if(saved[i].v===v)return;
  var a=1,h=false,b=null;
  try{a=Number(v.alpha());}catch(e){}
  try{h=v.isHidden();}catch(e){}
  try{b=v.backgroundColor();}catch(e){}
  saved.push({v:v,a:a,h:h,b:b});}
function hasSpacer(v,d){
  if(!v||d<0)return false;
  if(cname(v)==="CSProminentUISpacerView")return true;
  var s=null;try{s=v.subviews();}catch(e){}
  if(s)for(var i=0;i<s.length;i++)if(hasSpacer(s[i],d-1))return true;
  return false;
}
function apply(){
  if(!enabled)return;
  roots=0;fixed=0;
  var list=null;try{list=views("NCPlatterView");}catch(e){}
  if(list)for(var i=0;i<list.length;i++){
    // Clock platter (CSProminentUISpacerView inside NCPlatterView)
    // must stay untouched: painting it made the grey glitch box
    // behind the lock-screen clock (log-proven 2027-01-01).
    if(hasSpacer(list[i],4))continue;
    roots++;
    var subs=null;try{subs=list[i].subviews();}catch(e){}
    if(!subs)continue;
    for(var j=0;j<subs.length;j++){
      var n=cname(subs[j]);
      if(n==="PLPlatterCustomContentView"){
        remember(subs[j]);
        try{subs[j].setBackgroundColor_(dark(pct()/100));}catch(e){}
        fixed++;
      }else if(n==="MTMaterialView"){
        remember(subs[j]);
        try{subs[j].setHidden_(false);}catch(e){}
        try{subs[j].setAlpha_(1);}catch(e){}
        fixed++;
      }
    }
  }
  var now=Date.now();
  if(now-lastLog>5000){lastLog=now;log("NotifFrost roots="+roots+" fixed="+fixed);}
}
function restore(){for(var i=0;i<saved.length;i++){
  try{saved[i].v.setAlpha_(saved[i].a);}catch(e){}
  try{saved[i].v.setHidden_(saved[i].h);}catch(e){}
  try{saved[i].v.setBackgroundColor_(saved[i].b);}catch(e){}}saved=[];}
onSwitch(function(on){enabled=on;if(on)apply();else restore();});
try{onPrefs(function(){apply();});}catch(e){}
var guard=false;
try{hook("PLPlatterCustomContentView","setBackgroundColor:",function(self,orig,c){
  if(!enabled||guard){orig(c);return;}
  guard=true;try{orig(dark(pct()/100));}catch(e){}guard=false;
});}catch(e){log("notif hook: "+e);}
try{hook("NCPlatterView","layoutSubviews",function(self,orig){orig();after(0.02,apply);});}catch(e){}
after(0.1,apply);every(1,apply);
log("Notification Frosted Blur 1.0.2 loaded");
