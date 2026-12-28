self.addEventListener('push',e=>e.waitUntil(self.registration.showNotification('Lexora',{
 body:'وقت مرور کارت‌هاست.',icon:'/icon-192.png',tag:'review',renotify:true,silent:false
})));
self.addEventListener('notificationclick',e=>{
 e.notification.close();
 e.waitUntil(clients.matchAll({type:'window',includeUncontrolled:true}).then(list=>{
  const app=list.find(c=>new URL(c.url).origin===location.origin);
  return app?app.focus():clients.openWindow('/');
 }));
});
