/* أكوافينا طنطا — PWA: كاش أوفلاين لهيكل التطبيق + تنبيهات Push */
var CACHE = "aquafina-tanta-2026-12-27-4";
var META = "aquafina-push-meta";
var SHELL = ["./", "./index.html", "./manifest.webmanifest", "./icon-192.png", "./icon-512.png", "./apple-touch-icon-180.png", "./favicon.svg"];
self.addEventListener("install", function(e){
  /* ملف واحد ناقص ما يفشّلش التركيب: كل ملف لوحده، واللي يفشل بيتساب للشبكة بعدين */
  e.waitUntil(caches.open(CACHE).then(function(c){
    return Promise.all(SHELL.map(function(u){ return c.add(u).catch(function(){}); }));
  }).then(function(){ return self.skipWaiting(); }));
});
self.addEventListener("activate", function(e){
  e.waitUntil(caches.keys().then(function(keys){
    return Promise.all(keys.filter(function(k){ return k !== CACHE && k !== META; }).map(function(k){ return caches.delete(k); }));
  }).then(function(){ return self.clients.claim(); }));
});
self.addEventListener("fetch", function(e){
  var req = e.request;
  if(req.method !== "GET") return;
  var url = new URL(req.url);
  if(url.origin !== self.location.origin) return; /* الباك إند والخطوط من الشبكة دايمًا */
  if(url.pathname.endsWith("/version.json")) return; /* فحص النسخة من الشبكة دايمًا */
  if(req.mode === "navigate"){
    /* الشبكة أولًا عشان أحدث نسخة، والكاش لو النت قطع */
    e.respondWith(fetch(req).then(function(res){
      var copy = res.clone();
      caches.open(CACHE).then(function(c){ c.put("./index.html", copy); });
      return res;
    }).catch(function(){ return caches.match("./index.html"); }));
    return;
  }
  e.respondWith(caches.match(req).then(function(hit){
    var net = fetch(req).then(function(res){
      if(res && res.ok){ var copy = res.clone(); caches.open(CACHE).then(function(c){ c.put(req, copy); }); }
      return res;
    }).catch(function(){ return hit; });
    return hit || net;
  }));
});
self.addEventListener("notificationclick", function(e){
  e.notification.close();
  e.waitUntil(clients.matchAll({ type:"window", includeUncontrolled:true }).then(function(list){
    for(var i=0;i<list.length;i++){ if("focus" in list[i]){ if(list[i].navigate) list[i].navigate("./?go=board").catch(function(){}); return list[i].focus(); } }
    if(clients.openWindow) return clients.openWindow("./?go=board");
  }));
});

/* ===== Web Push من الباك إند (من غير حمولة) =====
   التنبيه بيوصل والموبايل مقفول والتطبيق مش مفتوح. السيرفر بيسجّل «آخر تنبيه»
   قبل ما يبعت، والـService Worker بيقراه عشان يعرض الخط والماكينة الصح —
   مش أول عطل في القايمة زي الأول. */
var PUSH_BACKEND = "https://script.google.com/macros/s/AKfycbyMCDy9HwnAzw2CunQrRSGze_6c8hdyfb0ZT2-7d0CXM0YIKfVyIgH7Qct9uXqLdBAZ/exec";

function metaGet(key){
  return caches.open(META).then(function(c){ return c.match(key); })
    .then(function(r){ return r ? r.text() : ""; }).catch(function(){ return ""; });
}
function metaSet(key, value){
  return caches.open(META).then(function(c){ return c.put(key, new Response(String(value || ""))); }).catch(function(){});
}
function backend(body){
  return fetch(PUSH_BACKEND, { method:"POST", headers:{ "Content-Type":"text/plain;charset=utf-8" },
    body: JSON.stringify(body) }).then(function(r){ return r.json(); });
}
/* عربي مظبوط: ١ ساعة، ٢ ساعتين، ٣-١٠ ساعات، ١١+ ساعة */
function numText(n, one, two, few, many){
  if(n === 1) return one;
  if(n === 2) return two;
  if(n >= 3 && n <= 10) return n + " " + few;
  return n + " " + many;
}
function openText(min){
  min = Math.max(0, Math.round(Number(min) || 0));
  if(min < 60) return numText(min, "دقيقة", "دقيقتين", "دقايق", "دقيقة");
  var h = Math.floor(min / 60), m = min % 60;
  var hs = numText(h, "ساعة", "ساعتين", "ساعات", "ساعة");
  if(!m) return hs;
  return hs + " و" + numText(m, "دقيقة", "دقيقتين", "دقايق", "دقيقة");
}
/* أربع حالات، وكل واحدة ليها نصها:
   new      أول تنبيه عن عطل
   done     «اشتغلنا»
   update   ملاحظة جديدة على عطل لسه مفتوح
   reminder العطل لسه واقف بعد ٣ ساعات */
function showFault(kind, ev){
  ev = ev || {};
  var line = ev.line ? ("خط " + ev.line) : "";
  var machine = ev.machine || "الماكينة";
  var title, body, tag, vib;
  if(kind === "done"){
    title = "اشتغلنا — " + (line || machine);
    body = [ev.machine, ev.fault].filter(function(x){ return !!x; }).join(" — ");
    tag = "aq-done-" + (ev.id || Date.now()); vib = [200,100,200];
  } else if(kind === "update"){
    title = "تحديث — " + machine + (line ? " (" + line + ")" : "");
    body = "واقف من " + openText(ev.openMinutes) + (ev.note ? " · آخر ملاحظة: " + ev.note : "");
    tag = "aq-upd-" + (ev.id || "x"); vib = [300,200,300];
  } else if(kind === "reminder"){
    title = "لسه واقفة — " + machine + (line ? " (" + line + ")" : "");
    body = "واقف من " + openText(ev.openMinutes) + (ev.fault ? " · " + ev.fault : "");
    tag = "aq-upd-" + (ev.id || "x"); vib = [300,200,300];
  } else {
    title = "عطل جديد — " + (line || machine);
    body = [ev.machine, ev.fault].filter(function(x){ return !!x; }).join(" — ");
    tag = "aq-new-" + (ev.id || Date.now()); vib = [400,150,400,150,600];
  }
  return self.registration.showNotification(title, {
    body: body || "افتح التطبيق",
    tag: tag, renotify: true,
    icon: "./icon-192.png", badge: "./icon-192.png", vibrate: vib,
    data: { id: ev.id || "", kind: kind || "new" }
  });
}
function showGeneric(){
  return self.registration.showNotification("أكوافينا طنطا — عطل جديد", {
    body: "فيه عطل جديد، افتح التطبيق", tag: "aquafina-fault", renotify: true,
    icon: "./icon-192.png", badge: "./icon-192.png", vibrate: [400,150,400,150,600]
  });
}
/* خطة الاحتياط: لو السيرفر ما عندهوش push_context (نسخة قديمة)، نختار أحدث عطل مشافهوش */
function showFromList(){
  return backend({ action:"list", limit:10, actorName:"مراقب التنبيهات", actorRole:"مراقب سيستم" })
    .then(function(d){
      var items = (d && (d.items || d.records)) || [];
      if(!items.length) return showGeneric();
      return metaGet("lastId").then(function(lastId){
        var pick = items[0];
        for(var i=0;i<items.length;i++){
          if(!items[i] || !items[i].id) continue;
          if(String(items[i].id) === String(lastId)){ break; }
          pick = items[i];
        }
        if(pick && pick.id) return metaSet("lastId", pick.id).then(function(){ return showFault(pick.open === false || pick.restartedAt ? "done" : "new", pick); });
        return showGeneric();
      });
    })
    .catch(function(){ return showGeneric(); });
}
/* تنبيه واحد بس لكل Push: لو السيرفر اتأخر أكتر من ٨ ثواني بنعرض نص عام
   بدل ما نسيب Chrome يلغي التنبيه (الـPush من غير حمولة لازم يعرض حاجة). */
var aqShown = false;
function handlePush(){
  aqShown = false;
  function once(fn){ if(aqShown) return Promise.resolve(); aqShown = true; return fn(); }
  var timer = setTimeout(function(){ once(showGeneric); }, 8000);
  var work = backend({ action:"push_context", actorName:"مراقب التنبيهات", actorRole:"مراقب سيستم" })
    .then(function(d){
      var ev = d && d.event;
      if(ev && (ev.id || ev.kind === "reminder" || ev.kind === "update")){
        return metaSet("lastId", ev.id || "").then(function(){ return once(function(){ return showFault(ev.kind, ev); }); });
      }
      return showFromList();
    })
    .catch(function(){ return showFromList(); });
  return work.then(function(r){ clearTimeout(timer); return r; },
                   function(e){ clearTimeout(timer); return once(showGeneric); });
}
self.addEventListener("push", function(e){ e.waitUntil(handlePush()); });

/* المتصفح بيجدد الاشتراك لوحده أحيانًا — نبلّغ الصفحات المفتوحة عشان تعيد التسجيل */
self.addEventListener("pushsubscriptionchange", function(e){
  e.waitUntil(self.clients.matchAll({ type:"window", includeUncontrolled:true }).then(function(list){
    list.forEach(function(c){ if(c.postMessage) c.postMessage({ type:"push-subscription-changed" }); });
  }));
});
