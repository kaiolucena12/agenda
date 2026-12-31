self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
self.addEventListener('push',e=>{
 let data={title:'Argus Planner',body:'Você tem um compromisso.',url:'/'};
 try{data={...data,...e.data.json()}}catch{}
 e.waitUntil(self.registration.showNotification(data.title,{body:data.body,icon:'/icon-192.png',badge:'/icon-192.png',tag:data.tag||undefined,data:{url:data.url}}));
});
self.addEventListener('notificationclick',e=>{
 e.notification.close();
 const target=new URL(e.notification.data?.url||'/',self.location.origin);
 if(target.origin!==self.location.origin)return;
 e.waitUntil(self.clients.matchAll({type:'window',includeUncontrolled:true}).then(async clients=>{
  for(const client of clients){await client.navigate(target.href);return client.focus()}
  return self.clients.openWindow(target.href);
 }));
});
