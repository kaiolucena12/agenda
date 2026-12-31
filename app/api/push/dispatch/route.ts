import {NextRequest,NextResponse} from 'next/server';
import {admin,pushClient} from '@/lib/server';
import {addDays,dueAt,occurrencesOn,today,type PlannerState} from '@/lib/model';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export async function GET(req:NextRequest){
 const secret=process.env.CRON_SECRET;
 if(!secret||req.headers.get('authorization')!=='Bearer '+secret)return NextResponse.json({error:'Não autorizado'},{status:401});
 try{
  const db=admin(), push=pushClient(), now=Date.now(), day=today();
  const {data:states,error}=await db.from('planner_states').select('user_id,state');
  if(error)throw error;
  let sent=0,failed=0;
  for(const row of states??[]){
   const state=row.state as PlannerState;
   if(!Array.isArray(state?.tasks))continue;
   const {data:subs,error:subError}=await db.from('push_subscriptions').select('endpoint,subscription').eq('user_id',row.user_id);
   if(subError){failed++;continue}
   if(!subs?.length)continue;
   // Look ahead for "one day before"; tolerate scheduler interruptions of up to 20 minutes.
   for(let offset=-1;offset<=2;offset++){
    for(const item of occurrencesOn(state,addDays(day,offset))){
     if(item.continuation||state.completed.includes(item.key))continue;
     const due=dueAt(item.task,item.startDate);
     if(due===null||due>now||due<now-20*60000)continue;
     const delivery_key=item.key+'@'+due;
     for(const sub of subs){
      // Atomic claim prevents duplicate delivery from repeated cron requests.
      const claim=await db.from('push_deliveries').insert({user_id:row.user_id,endpoint:sub.endpoint,delivery_key});
      if(claim.error){if(claim.error.code!=='23505')failed++;continue}
      try{
       await push.sendNotification(sub.subscription,JSON.stringify({title:item.task.title,body:item.task.time?'Compromisso às '+item.task.time:'Compromisso de dia inteiro',url:'/?date='+item.startDate,tag:item.key}),{TTL:1200});
       sent++;
      }catch(e){
       failed++;
       const code=(e as {statusCode?:number}).statusCode;
       if(code===404||code===410)await db.from('push_subscriptions').delete().eq('user_id',row.user_id).eq('endpoint',sub.endpoint);
       else await db.from('push_deliveries').delete().eq('user_id',row.user_id).eq('endpoint',sub.endpoint).eq('delivery_key',delivery_key);
      }
     }
    }
   }
  }
  return NextResponse.json({sent,failed});
 }catch{return NextResponse.json({error:'Falha no disparo; verifique a configuração do servidor.'},{status:500});}
}
