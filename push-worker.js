self.addEventListener('push', event=>{
 let m={title:'CUBE 알림',body:'대시보드에서 확인하세요.'};try{m=event.data.json()}catch{}
 event.waitUntil(self.registration.showNotification(m.title,{body:m.body,tag:m.tag||undefined}));
});
self.addEventListener('notificationclick',event=>{
 event.notification.close();event.waitUntil(clients.openWindow(new URL('./',self.registration.scope).href));
});