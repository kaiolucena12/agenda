import { createClient } from '@supabase/supabase-js';
import webpush from 'web-push';
import { NextRequest } from 'next/server';
export function admin(){
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL, key=process.env.SUPABASE_SERVICE_ROLE_KEY;
 if(!url||!key)throw new Error('Configure o Supabase no servidor.');
 return createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
}
export async function authenticate(req:NextRequest){
 const token=req.headers.get('authorization')?.replace(/^Bearer /i,'');
 if(!token)return null;
 const {data,error}=await admin().auth.getUser(token);
 return error?null:data.user;
}
export function pushClient(){
 const pub=process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY, priv=process.env.VAPID_PRIVATE_KEY, subject=process.env.VAPID_SUBJECT;
 if(!pub||!priv||!subject)throw new Error('Configure as chaves VAPID e o contato.');
 webpush.setVapidDetails(subject,pub,priv);
 return webpush;
}
