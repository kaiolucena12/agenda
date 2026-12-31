import {NextRequest,NextResponse} from 'next/server';
import {admin,authenticate,pushClient} from '@/lib/server';
export const runtime='nodejs';
export async function POST(req:NextRequest){
 try{
  const user=await authenticate(req);
  if(!user)return NextResponse.json({error:'Não autorizado'},{status:401});
  const {endpoint}=await req.json();
  const db=admin();
  const {data,error}=await db.from('push_subscriptions').select('subscription').eq('user_id',user.id).eq('endpoint',endpoint).maybeSingle();
  if(error||!data)return NextResponse.json({error:'Ative as notificações primeiro.'},{status:400});
  await pushClient().sendNotification(data.subscription,JSON.stringify({title:'Argus Planner',body:'Tudo certo! Suas notificações estão habilitadas.',url:'/'}));
  return NextResponse.json({ok:true});
 }catch{return NextResponse.json({error:'Falha ao enviar o teste.'},{status:500});}
}
