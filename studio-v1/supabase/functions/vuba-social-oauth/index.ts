// Vuba Wiltshire direct social OAuth, server-only. No social credentials in GitHub Pages.
// Not a publishing endpoint. Accounts are connected only after provider verification.
import { createClient } from "npm:@supabase/supabase-js@2.58.0";
const allowedOrigins=new Set([
 "https://www.vubawiltshire.co.uk",
 "https://vubawiltshire.co.uk",
 "https://four2d.github.io",
]);
const liveReturn="https://www.vubawiltshire.co.uk/studio/?social_connect=done#connections";
const pagesReturn="https://four2d.github.io/vuba-wiltshire-studio/studio-v1/?social_connect=done#connections";
const env=(key:string)=>Deno.env.get(key)||"";
/** Prefer VUBA_* secrets; fall back to STUDIO_* (shared studio-connect names already on this project). */
const secret=(primary:string,fallback:string)=>env(primary)||env(fallback);
const tokenKeyB64=()=>secret("VUBA_SOCIAL_TOKEN_KEY_B64","STUDIO_SOCIAL_TOKEN_KEY_B64");
const base=env("SUPABASE_URL");
const endpoint=base+"/functions/v1/vuba-social-oauth";
const config={
 Facebook:{client:secret("VUBA_META_APP_ID","STUDIO_META_APP_ID"),secret:secret("VUBA_META_APP_SECRET","STUDIO_META_APP_SECRET"),auth:"https://www.facebook.com/v24.0/dialog/oauth",scope:"pages_show_list,pages_read_engagement,pages_manage_posts"},
 Instagram:{client:secret("VUBA_META_APP_ID","STUDIO_META_APP_ID"),secret:secret("VUBA_META_APP_SECRET","STUDIO_META_APP_SECRET"),auth:"https://www.facebook.com/v24.0/dialog/oauth",scope:"pages_show_list,pages_read_engagement,instagram_basic,instagram_content_publish"},
 LinkedIn:{client:secret("VUBA_LINKEDIN_CLIENT_ID","STUDIO_LINKEDIN_CLIENT_ID"),secret:secret("VUBA_LINKEDIN_CLIENT_SECRET","STUDIO_LINKEDIN_CLIENT_SECRET"),auth:"https://www.linkedin.com/oauth/v2/authorization",scope:"w_organization_social r_organization_social rw_organization_admin"}
};
function corsFor(req:Request){
 const origin=req.headers.get("Origin")||"";
 const allow=allowedOrigins.has(origin)?origin:"https://www.vubawiltshire.co.uk";
 return {"Access-Control-Allow-Origin":allow,"Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info","Access-Control-Allow-Methods":"POST, OPTIONS","Vary":"Origin","Cache-Control":"no-store"};
}
function returnUrlFor(req:Request){
 const origin=req.headers.get("Origin")||"";
 if(origin==="https://four2d.github.io")return pagesReturn;
 return liveReturn;
}
const respond=(req:Request,body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{...corsFor(req),"Content-Type":"application/json"}});
const redirect=(req:Request,status:string)=>Response.redirect(returnUrlFor(req).replace("social_connect=done","social_connect="+encodeURIComponent(status)),302);
const toBase64=(arr:Uint8Array)=>btoa(String.fromCharCode(...arr));
const fromBase64=(s:string)=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
async function sha256(v:string){return [...new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(v)))].map(x=>x.toString(16).padStart(2,"0")).join("");}
async function encrypt(token:string){
 const b64=tokenKeyB64();
 const raw=fromBase64(b64);if(raw.length!==32)throw Error("encryption_setup_missing");
 const key=await crypto.subtle.importKey("raw",raw,"AES-GCM",false,["encrypt"]);
 const iv=crypto.getRandomValues(new Uint8Array(12));
 const enc=new Uint8Array(await crypto.subtle.encrypt({name:"AES-GCM",iv},key,new TextEncoder().encode(token)));
 return {token_ciphertext:toBase64(enc),token_iv:toBase64(iv)};
}
function secretsConfigured(p:"Facebook"|"Instagram"|"LinkedIn"){
 try{return Boolean(config[p].client&&config[p].secret&&fromBase64(tokenKeyB64()).length===32);}catch{return false;}
}
function adminClient(){
 const secret=env("SUPABASE_SERVICE_ROLE_KEY")||(JSON.parse(env("SUPABASE_SECRET_KEYS")||"{}").default||"");
 if(!base||!secret)throw Error("backend_not_ready");
 return createClient(base,secret,{auth:{persistSession:false,autoRefreshToken:false}});
}
async function checkedAdmin(req:Request,db:ReturnType<typeof createClient>){
 const auth=req.headers.get("Authorization")||"";
 if(!auth.startsWith("Bearer "))return null;
 const {data:{user},error}=await db.auth.getUser(auth.slice(7));
 if(error||!user)return null;
 const member=await db.from("studio_members").select("role").eq("user_id",user.id).maybeSingle();
 if(member.error||member.data?.role!=="admin")return null;
 return user.id;
}
async function saveVerified(db:ReturnType<typeof createClient>,platform:string,id:string,name:string,owner:string,token:string,expires:number|null){
 if(!id||!name||!token)return false;
 const enc=await encrypt(token);
 const status="connected";
 const existing=await db.from("studio_social_accounts").select("created_by").eq("platform",platform).eq("external_account_id",id).maybeSingle();
 if(existing.error)throw Error("account_lookup_failed");
 if(existing.data&&existing.data.created_by!==owner)return false;
 const info={platform,external_account_id:id,display_name:name,connection_status:status,connected_at:new Date().toISOString(),last_checked_at:new Date().toISOString(),last_error:null,created_by:owner,updated_at:new Date().toISOString()};
 const result=await db.from("studio_social_accounts").upsert(info,{onConflict:"platform,external_account_id"}).select("id").single();
 if(result.error||!result.data?.id)throw Error("account_save_failed");
 const meta=await db.from("_vuba_social_tokens").upsert({social_account_id:result.data.id,...enc,token_expires_at:expires?new Date(Date.now()+expires*1000).toISOString():null,updated_at:new Date().toISOString()},{onConflict:"social_account_id"});
 if(meta.error){await db.from("studio_social_accounts").update({connection_status:"error",last_error:"Token storage failed"}).eq("id",result.data.id);throw Error("credential_save_failed");}
 return true;
}
async function fetchJson(url:string,headers:Record<string,string>={}){
 const res=await fetch(url,{headers});
 if(!res.ok)throw Error("provider_api_denied");
 return await res.json();
}
async function readMetaSchedule(db:ReturnType<typeof createClient>){
 const pages=await db.from("studio_social_accounts")
  .select("id,external_account_id,display_name")
  .eq("platform","Facebook").eq("connection_status","connected");
 if(pages.error)throw Error("calendar_accounts_unavailable");
 const raw=fromBase64(tokenKeyB64());
 const accounts=pages.data||[];
 if(!accounts.length)return {account_count:0,posts:[],unavailable_pages:[]};
 const key=await crypto.subtle.importKey("raw",raw,"AES-GCM",false,["decrypt"]);
 const results=await Promise.all(accounts.map(async page=>{
  try{
   if(!/^\d+$/.test(page.external_account_id))throw Error("invalid_page_id");
   const stored=await db.from("_vuba_social_tokens").select("token_ciphertext,token_iv,token_expires_at").eq("social_account_id",page.id).single();
   const tokenRow=stored.data;
   if(stored.error||!tokenRow||(tokenRow.token_expires_at&&Date.parse(tokenRow.token_expires_at)<=Date.now()))throw Error("page_reconnect_required");
   const token=new TextDecoder().decode(await crypto.subtle.decrypt({name:"AES-GCM",iv:fromBase64(tokenRow.token_iv)},key,fromBase64(tokenRow.token_ciphertext)));
   const scheduled=new Map<string,{id:string;page:string;message:string;scheduled_at:string}>();
   const endpoint=new URL("https://graph.facebook.com/v24.0/"+page.external_account_id+"/scheduled_posts");
   endpoint.searchParams.set("fields","id,message,scheduled_publish_time");
   endpoint.searchParams.set("limit","100");
   const visited=new Set<string>();
   while(true){
    const response=await fetch(endpoint,{headers:{Authorization:"Bearer "+token},redirect:"error",signal:AbortSignal.timeout(10000)});
    if(!response.ok)throw Error("meta_schedule_unavailable");
    const result=await response.json();
    if(!Array.isArray(result.data))throw Error("meta_schedule_invalid");
    for(const entry of result.data){
     const value=entry.scheduled_publish_time;
     const ms=/^\d+$/.test(String(value))?Number(value)*1000:typeof value==="string"?Date.parse(value):NaN;
     if(typeof entry.id!=="string"||!Number.isFinite(ms)||ms<=Date.now())continue;
     scheduled.set(entry.id,{id:entry.id,page:page.display_name,message:typeof entry.message==="string"?entry.message.slice(0,2000):"",scheduled_at:new Date(ms).toISOString()});
    }
    if(!result.paging?.next)return {posts:[...scheduled.values()]};
    const cursor=result.paging?.cursors?.after;
    if(typeof cursor!=="string"||visited.has(cursor)||visited.size>=10)return {posts:[...scheduled.values()],unavailable:page.display_name};
    visited.add(cursor);
    endpoint.searchParams.set("after",cursor);
   }
  }catch{return {posts:[],unavailable:page.display_name};}
 }));
 return {account_count:accounts.length,posts:results.flatMap(r=>r.posts),unavailable_pages:results.flatMap(r=>r.unavailable?[r.unavailable]:[])};
}
async function exchangeMeta(code:string,platform:"Facebook"|"Instagram",db:ReturnType<typeof createClient>,owner:string){
 const c=config[platform],url=new URL("https://graph.facebook.com/v24.0/oauth/access_token");
 url.search=new URLSearchParams({client_id:c.client,client_secret:c.secret,redirect_uri:endpoint,code}).toString();
 const tokenResult=await fetchJson(url.toString());
 if(!tokenResult.access_token)throw Error("meta_token_missing");
 // Long-lived user token is exchanged server-side. Page tokens are stored encrypted.
 const longUrl=new URL("https://graph.facebook.com/v24.0/oauth/access_token");
 longUrl.search=new URLSearchParams({grant_type:"fb_exchange_token",client_id:c.client,client_secret:c.secret,fb_exchange_token:tokenResult.access_token}).toString();
 const long=await fetchJson(longUrl.toString());
 const userToken=long.access_token||tokenResult.access_token;
 const pages=new URL("https://graph.facebook.com/v24.0/me/accounts");
 const fields=platform==="Instagram"
  ?"id,name,access_token,instagram_business_account{id,username}"
  :"id,name,access_token";
 pages.search=new URLSearchParams({fields,access_token:userToken}).toString();
 const pagesWithTokens=[];
 const visited=new Set<string>();
 let nextPage=pages.toString();
 while(nextPage){
  const pageUrl=new URL(nextPage);
  if(pageUrl.origin!=="https://graph.facebook.com"||visited.has(nextPage))throw Error("invalid_meta_pagination");
  visited.add(nextPage);
  const result=await fetchJson(nextPage);
  pagesWithTokens.push(...(result.data||[]).filter((page:{id?:string;name?:string;access_token?:string})=>page.id&&page.name&&page.access_token));
  nextPage=result.paging?.next||"";
 }
 let total=0;
 for(const page of pagesWithTokens){
  if(platform==="Facebook"&&page.id&&page.name){
   if(await saveVerified(db,"Facebook",page.id,page.name,owner,page.access_token,null))total++;
  }
  if(platform==="Instagram"&&page.instagram_business_account?.id){
   const ig=page.instagram_business_account;
   if(await saveVerified(db,"Instagram",ig.id,ig.username||"Instagram "+ig.id,owner,page.access_token,null))total++;
  }
 }
 if(!total)throw Error("no_eligible_meta_pages");
 return total;
}
async function exchangeLinkedIn(code:string,db:ReturnType<typeof createClient>,owner:string){
 const c=config.LinkedIn;
 const body=new URLSearchParams({grant_type:"authorization_code",code,redirect_uri:endpoint,client_id:c.client,client_secret:c.secret});
 const res=await fetch("https://www.linkedin.com/oauth/v2/accessToken",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body});
 if(!res.ok)throw Error("linkedin_token_exchange_denied");
 const token=await res.json();if(!token.access_token)throw Error("linkedin_token_missing");
 const headers={Authorization:"Bearer "+token.access_token,"Linkedin-Version":"202606","X-Restli-Protocol-Version":"2.0.0"};
 const acl=await fetchJson("https://api.linkedin.com/rest/organizationAcls?q=roleAssignee&role=ADMINISTRATOR&state=APPROVED",headers);
 const ids=[...new Set((acl.elements||[]).map((v:any)=>String(v.organizationTarget||v.organization||"").match(/urn:li:organization:(\d+)/)?.[1]).filter(Boolean))];
 let count=0;
 for(const id of ids){
  const org=await fetchJson("https://api.linkedin.com/rest/organizations/"+id,headers);
  const name=org.localizedName||org.name;
  if(!name)continue;
  await saveVerified(db,"LinkedIn",id,String(name),owner,token.access_token,token.expires_in||null);count++;
 }
 if(!count)throw Error("linkedin_organisation_access_required");
 return count;
}
Deno.serve(async req=>{
 if(req.method==="OPTIONS")return new Response(null,{headers:corsFor(req)});
 const url=new URL(req.url);
 try{
  const db=adminClient();
  if(req.method==="GET"&&url.searchParams.has("state")){
   const state=url.searchParams.get("state")||"",code=url.searchParams.get("code")||"";
   if(!state||!code)return redirect(req,"cancelled");
   const hash=await sha256(state);
   const record=await db.from("_vuba_social_oauth_state").select("platform,requester,expires_at,consumed_at").eq("state_hash",hash).maybeSingle();
   const r=record.data;
   if(record.error||!r||r.consumed_at||new Date(r.expires_at).getTime()<Date.now())return redirect(req,"expired");
   const used=await db.from("_vuba_social_oauth_state").update({consumed_at:new Date().toISOString()}).eq("state_hash",hash).is("consumed_at",null).select("state_hash").maybeSingle();
   if(used.error||!used.data)return redirect(req,"expired");
   if(!secretsConfigured(r.platform as "Facebook"|"Instagram"|"LinkedIn"))return redirect(req,"not_configured");
   try{
    if(r.platform==="LinkedIn")await exchangeLinkedIn(code,db,r.requester);
    else await exchangeMeta(code,r.platform as "Facebook"|"Instagram",db,r.requester);
    return redirect(req,"connected");
   }catch(e){return redirect(req,String(e instanceof Error?e.message:"provider_error").slice(0,70));}
  }
  if(req.method!=="POST")return respond(req,{error:"method_not_allowed"},405);
  const origin=req.headers.get("Origin")||"";
  if(origin&&!allowedOrigins.has(origin))return respond(req,{error:"origin_not_allowed"},403);
  const userId=await checkedAdmin(req,db);
  if(!userId)return respond(req,{error:"admin_authorisation_required"},403);
  const input=await req.json().catch(()=>({}));
  if(input.action==="calendar_schedule")return respond(req,await readMetaSchedule(db));
  if(input.action==="status"){
   const accountsResult=await db.from("studio_social_accounts").select("id,platform,display_name,connection_status").eq("connection_status","connected");
   if(accountsResult.error)return respond(req,{error:"status_unavailable"},503);
   return respond(req,{
    providers:Object.fromEntries(Object.keys(config).map(k=>[k,secretsConfigured(k as keyof typeof config)])),
    accounts:accountsResult.data||[],
    redirect_uri:endpoint
   });
  }
  if(input.action!=="begin")return respond(req,{error:"unknown_action"},400);
  const platform=input.platform;
  if(!Object.hasOwn(config,platform))return respond(req,{error:"unknown_platform"},400);
  if(!secretsConfigured(platform as "Facebook"|"Instagram"|"LinkedIn"))return respond(req,{error:"developer_app_setup_required"},409);
  const raw=toBase64(crypto.getRandomValues(new Uint8Array(32))).replaceAll("+","-").replaceAll("/","_").replaceAll("=","");
  const hash=await sha256(raw);
  const stored=await db.from("_vuba_social_oauth_state").insert({state_hash:hash,requester:userId,platform,expires_at:new Date(Date.now()+600000).toISOString()});
  if(stored.error)return respond(req,{error:"oauth_state_setup_failed"},500);
  const c=config[platform as keyof typeof config];
  const auth=new URL(c.auth);auth.search=new URLSearchParams({response_type:"code",client_id:c.client,redirect_uri:endpoint,state:raw,scope:c.scope}).toString();
  return respond(req,{authorization_url:auth.toString()});
 }catch(_e){return respond(req,{error:"social_connector_unavailable"},503);}
});
