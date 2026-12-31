import {NextRequest,NextResponse} from 'next/server';
import {admin,authenticate} from '@/lib/server';
export const runtime='nodejs';
export async function POST(req:NextRequest){
 try{
  const user=await authenticate(req);
  if(!user)return NextResponse.json({error:'Não autorizado'},{status:401});
  const sub=await req.json();
  // Restrict outbound targets to major browser push services (prevents arbitrary server URLs).
  const url=new URL(sub.endpoint);
  const host=url.hostname;
  const allowed=['fcm.googleapis.com','updates.push.services.mozilla.com','web.push.apple.com','notify.windows.com'];
  if(url.protocol!=='https:'||url.port||url.username||url.password||!allowed.some(x=>host===x||host.endsWith('.'+x))||typeof sub.keys?.auth!=='string'||typeof sub.keys?.p256dh!=='string')return NextResponse.json({error:'Inscrição inválida ou provedor não suportado'},{status:400});
  const {error}=await admin().from('push_subscriptions').upsert({user_id:user.id,endpoint:sub.endpoint,subscription:sub});
  if(error)throw error;
  return NextResponse.json({ok:true});
 }catch(e){return NextResponse.json({error:'Não foi possível registrar notificações.'},{status:500});}
}
export async function DELETE(req:NextRequest){
 try{
  const user=await authenticate(req);
  if(!user)return NextResponse.json({error:'Não autorizado'},{status:401});
  const {endpoint}=await req.json();
  const {error}=await admin().from('push_subscriptions').delete().eq('user_id',user.id).eq('endpoint',endpoint);
  if(error)throw error;
  return NextResponse.json({ok:true});
 }catch{return NextResponse.json({error:'Não foi possível remover notificações.'},{status:500});}
}
