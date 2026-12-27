/* أكوافينا طنطا — PWA: كاش أوفلاين لهيكل التطبيق + تنبيهات Push */
var CACHE = "aquafina-tanta-2026-12-27-3";
var META = "aquafina-push-meta";
var SHELL = ["./", "./index.html", "./manifest.webmanifest", "./icon-192.png", "./icon-512.png", "./apple-touch-icon-180.png", "./favicon.svg"];
self.addEventListener("install", function(e){
  e.waitUntil(caches.open(CACHE).then(function(c){ return c.addAll(SHELL); }).then(function(){ return self.skipWaiting(); }));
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
function showFault(kind, ev){
  var k = kind === "done" ? "done" : "new";
  var title = k === "done" ? ("اشتغلنا — خط " + (ev.line || "")) : ("عطل جديد — خط " + (ev.line || ""));
  var body = [ev.machine || "", ev.fault || ""].filter(function(x){ return !!x; }).join(" — ");
  return self.registration.showNotification(title, {
    body: body || "فيه عطل جديد، افتح التطبيق",
    tag: "aquafina-fault-" + (ev.id || Date.now()), renotify: true,
    icon: "./icon-192.png", badge: "./icon-192.png", vibrate: [400,150,400,150,600],
    data: { id: ev.id || "" }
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
function handlePush(){
  return backend({ action:"push_context", actorName:"مراقب التنبيهات", actorRole:"مراقب سيستم" })
    .then(function(d){
      var ev = d && d.event;
      if(ev && ev.id){
        return metaSet("lastId", ev.id).then(function(){ return showFault(ev.kind, ev); });
      }
      return showFromList();
    })
    .catch(function(){ return showFromList(); });
}
self.addEventListener("push", function(e){ e.waitUntil(handlePush()); });

/* المتصفح بيجدد الاشتراك لوحده أحيانًا — نبلّغ الصفحات المفتوحة عشان تعيد التسجيل */
self.addEventListener("pushsubscriptionchange", function(e){
  e.waitUntil(self.clients.matchAll({ type:"window", includeUncontrolled:true }).then(function(list){
    list.forEach(function(c){ if(c.postMessage) c.postMessage({ type:"push-subscription-changed" }); });
  }));
});
