importScripts('https://cdn.onesignal.com/sdks/web/v16/OneSignalSDK.sw.js');
const C="hs-shell-v3",A=["./"];
self.addEventListener("install",e=>{e.waitUntil(caches.open(C).then(c=>c.addAll(A)).then(()=>self.skipWaiting()))});
self.addEventListener("activate",e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!==C).map(x=>caches.delete(x)))).then(()=>self.clients.claim()))});
self.addEventListener("fetch",e=>{
  const u=new URL(e.request.url);
  if(u.origin!==location.origin||e.request.method!=="GET")return;
  e.respondWith(fetch(e.request).then(r=>{const c=r.clone();caches.open(C).then(x=>x.put(e.request,c));return r}).catch(()=>caches.match(e.request)));
});
self.addEventListener("push",e=>{
  let d={};
  try{d=e.data?e.data.json():{}}catch(x){try{d={title:e.data.text()}}catch(y){d={}}}
  const title=d.title||"هاشم سبورت";
  const opts={body:d.body||"",dir:"rtl",lang:"ar",tag:d.tag||"hs",renotify:true,data:{url:d.url||"./"}};
  if(d.icon)opts.icon=d.icon;
  e.waitUntil(self.registration.showNotification(title,opts));
});
self.addEventListener("notificationclick",e=>{
  e.notification.close();
  const url=(e.notification.data&&e.notification.data.url)||"./";
  e.waitUntil(self.clients.matchAll({type:"window",includeUncontrolled:true}).then(l=>{
    for(const c of l){if(c.url.indexOf(url.split("#")[0])>=0&&"focus" in c)return c.focus()}
    for(const c of l){if("focus" in c){c.navigate(url);return c.focus()}}
    return self.clients.openWindow(url)}));
});
