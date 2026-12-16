/* Vuba Wiltshire Connections: choose which Pages Studio may use.
   After Meta/LinkedIn sign-in, tick the Pages you want. No client secrets. */
import {createStudioClient,getStudioUser,onStudioAuth} from "./staff-auth.js";
const config=window.VUBA_CONFIG||{};
if(config.supabaseUrl&&config.supabaseAnonKey){
 const db=createStudioClient();
 const sharedEndpoint="https://iwituhhojivokiueekdb.supabase.co/functions/v1/studio-connect";
 const $=id=>document.getElementById(id);
 const escapeHtml=value=>String(value??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
 const providers=[
  {id:"Facebook",name:"Facebook",kind:"Facebook Pages",symbol:"f",intro:"Pick exactly which Pages Studio can target. Connecting Facebook alone is not enough — choose the Pages below."},
  {id:"Instagram",name:"Instagram",kind:"Instagram Professional",symbol:"◎",intro:"Uses Pages linked to an Instagram Professional account. Select the ones you want Studio to use."},
  {id:"LinkedIn",name:"LinkedIn",kind:"LinkedIn Company Pages",symbol:"in",intro:"Choose the company Pages Studio should use for trade updates."}
 ];
 let user=null,role="",accounts=[],busy=false,dialog=null,setupReady={Facebook:false,Instagram:false,LinkedIn:false};
 let sharedProviders={},sharedAccounts=[],sharedCandidates=[];

 function root(){return $("vubaConnectionWorkspace");}
 function say(text){const el=$("vubaConnectionMessage");if(el)el.textContent=text||"";}
 function showDialog(title,content,actions=""){
  if(!dialog){dialog=document.createElement("dialog");dialog.id="vubaConnectDialog";dialog.className="vuba-connect-dialog";document.body.append(dialog);}
  dialog.innerHTML='<div class="vc-dialog-head"><h2>'+escapeHtml(title)+'</h2><button type="button" data-close aria-label="Close">×</button></div><div class="vc-dialog-content">'+content+'</div>'+actions;
  dialog.querySelector("[data-close]").onclick=()=>dialog.close();
  if(!dialog.open)dialog.showModal();
 }
 function connected(platform){
  return [
   ...accounts.filter(a=>a.platform===platform),
   ...sharedAccounts.filter(a=>a.platform===platform)
  ];
 }
 function candidates(platform){
  return sharedCandidates.filter(a=>a.platform===platform);
 }
 function usesShared(platform){return sharedProviders[platform]===true;}

 async function sharedApi(action,params={}){
  const {data:{session}}=await db.auth.getSession();
  if(!session?.access_token)throw Error("Sign in to Studio first");
  const response=await fetch(sharedEndpoint,{
   method:"POST",mode:"cors",
   headers:{"Content-Type":"application/json","Authorization":"Bearer "+session.access_token},
   body:JSON.stringify({tenant:"vuba",action,...params})
  });
  const json=await response.json().catch(()=>({}));
  if(!response.ok||json.error)throw Error(json.error||"Connection unavailable");
  return json;
 }

 function render(){
  const host=root();if(!host||!user)return;
  const pendingAny=sharedCandidates.length>0;
  const count=providers.reduce((n,p)=>n+Number(connected(p.id).length>0),0);
  const pageCount=providers.reduce((n,p)=>n+connected(p.id).length,0);
  host.innerHTML='<section class="vc-layout" id="vubaSimpleConnections">'+
   '<header class="vc-intro"><div class="vc-kicker">VUBA WILTSHIRE · SOCIAL ACCOUNTS</div>'+
   '<h2>Choose which Pages Studio targets</h2>'+
   '<p>Sign in with Facebook once, then <strong>tick the Pages</strong> you want. Studio only uses the Pages you select — not every Page your Meta login can see.</p>'+
   '<div class="vc-summary" aria-label="Connection summary"><span class="vc-summary-dot"></span><strong>'+pageCount+'</strong> page'+(pageCount===1?"":"s")+' selected · <strong>'+count+' of 3</strong> networks</div></header>'+
   (pendingAny?'<p class="vc-banner-select" role="status">Sign-in worked. Tick the Pages below, then choose <strong>Connect selected Pages</strong>.</p>':'')+
   '<div class="vc-cards">'+providers.map(p=>{
    const list=connected(p.id),pending=candidates(p.id),isConnected=list.length>0;
    const ready=setupReady[p.id];
    return '<article class="vc-card'+(pending.length?" vc-card-pending":"")+'" data-provider="'+p.id+'">'+
     '<div class="vc-card-head"><span class="vc-provider-mark vc-'+p.id.toLowerCase()+'" aria-hidden="true">'+p.symbol+'</span>'+
     '<span class="vc-status'+(isConnected?" vc-connected":"")+'">'+(isConnected?(list.length+" page"+(list.length===1?"":"s")):"Not connected")+'</span></div>'+
     '<h3>'+p.name+'</h3><p class="vc-account-kind">'+escapeHtml(p.kind)+'</p><p>'+escapeHtml(p.intro)+'</p>'+
     (list.length?'<ul class="vc-page-list" aria-label="Selected '+p.name+' Pages">'+list.map(a=>
      '<li class="vc-page-row"><span class="vc-page-name">'+escapeHtml(a.display_name||p.kind)+'</span>'+
      (a._shared?'<button type="button" class="vc-page-remove" data-disconnect="'+escapeHtml(a.id)+'">Remove</button>':'')+
      '</li>'
     ).join("")+'</ul>':'')+
     (pending.length?
      '<fieldset class="vc-page-pick"><legend>Select the Pages you want</legend>'+
      pending.map(a=>'<label class="vc-page-option"><input type="checkbox" name="vc-pick-'+p.id+'" value="'+escapeHtml(a.id)+'" checked><span>'+escapeHtml(a.display_name||"Page")+'</span></label>').join("")+
      '</fieldset>'+
      '<button type="button" class="vc-connect-button" data-save="'+p.id+'">Connect selected Pages</button>'+
      '<button type="button" class="vc-secondary-button" data-connect="'+p.id+'">Sign in again for more Pages</button>'
      :
      '<button type="button" data-connect="'+p.id+'" class="vc-connect-button"'+(ready?"":" disabled")+'>'+
       (isConnected?"Add or change Pages":"Add "+p.name+" Pages")+
      '</button>'+
      (!ready?'<p class="vc-setup-hint">Meta / LinkedIn credentials are not in Vuba’s Supabase secrets yet. Open <strong>Studio owner settings</strong> below for the exact names to add.</p>':'')
     )+
     '</article>';
   }).join("")+'</div>'+
   '<p id="vubaConnectionMessage" class="vc-message" role="status" aria-live="polite"></p>'+
   '<p class="vc-footnote">Your password stays with Facebook, Instagram or LinkedIn. Selecting Pages does not publish anything. When publishing is enabled, Studio will only offer the Pages listed here.</p>'+
   (role==="admin"?'<details class="vc-owner" '+(providers.some(p=>!setupReady[p.id])?"open":"")+'><summary>Studio owner settings</summary>'+
    '<p>Creating a Meta developer app is only the first step. Studio stays on <strong>Provider setup required</strong> until the App ID, App Secret and token key are stored as Edge Function secrets in Vuba’s Supabase project.</p>'+
    '<ol class="vc-setup-steps">'+
    '<li>Open <a href="https://supabase.com/dashboard/project/iwituhhojivokiueekdb/functions/secrets" target="_blank" rel="noopener">Vuba Supabase → Edge Functions → Secrets</a>.</li>'+
    '<li>Add <code>VUBA_META_APP_ID</code> and <code>VUBA_META_APP_SECRET</code> from the Meta developer app (or the shared names <code>STUDIO_META_APP_ID</code> / <code>STUDIO_META_APP_SECRET</code>).</li>'+
    '<li>Add <code>VUBA_SOCIAL_TOKEN_KEY_B64</code> — a random 32-byte key as standard base64 (Terminal: <code>openssl rand -base64 32</code>). Or use <code>STUDIO_SOCIAL_TOKEN_KEY_B64</code>.</li>'+
    '<li>In the Meta app, set the OAuth redirect URI to exactly <code>https://iwituhhojivokiueekdb.supabase.co/functions/v1/vuba-social-oauth</code> (and the studio-connect URI if you use the shared connector).</li>'+
    '<li>Return here and choose <strong>Check setup</strong>. Facebook should flip to Ready, then <strong>Add Facebook Pages</strong> unlocks.</li>'+
    '</ol>'+
    '<p>Never paste App Secrets or token keys into chat, GitHub or screenshots.</p>'+
    '<div class="vc-owner-grid">'+providers.map(p=>'<div><strong>'+p.name+'</strong><span>'+(setupReady[p.id]?"Ready to connect":"Provider setup required")+'</span></div>').join("")+'</div>'+
    '<button type="button" id="vcCheckSetup">Check setup</button></details>':'')+
   '</section>';

  host.querySelectorAll("[data-connect]").forEach(b=>b.onclick=()=>beginConnect(b.dataset.connect));
  host.querySelectorAll("[data-save]").forEach(b=>b.onclick=()=>saveSelection(b.dataset.save));
  host.querySelectorAll("[data-disconnect]").forEach(b=>b.onclick=()=>disconnectPage(b.dataset.disconnect));
  $("vcCheckSetup")?.addEventListener("click",()=>refresh(true));
 }

 async function beginConnect(platform){
  const p=providers.find(x=>x.id===platform);if(!p)return;
  if(!setupReady[platform]){
   showDialog('Add '+p.name,
    '<p>Vuba Wiltshire is not yet authorised to connect '+p.name+' accounts.</p>'+
    '<p>Once the one-off owner setup is completed, everyone can choose <strong>Add '+p.name+' Pages</strong>, sign in, and tick the right Pages.</p>');
   return;
  }
  if(busy)return;
  busy=true;say('Opening '+p.name+' sign-in…');
  try{
   if(usesShared(platform)){
    const data=await sharedApi("begin",{platform});
    const u=new URL(data.authorization_url);
    if(u.protocol!=="https:"||!["www.facebook.com","www.linkedin.com"].includes(u.hostname))throw Error("Invalid authorisation address");
    window.location.assign(u.href);
    return;
   }
   const {data,error}=await db.functions.invoke("vuba-social-oauth",{body:{action:"begin",platform}});
   if(error||data?.error)throw Error(data?.error||error?.message||"Connection unavailable");
   const u=new URL(data.authorization_url);
   if(u.protocol!=="https:"||!["www.facebook.com","www.linkedin.com"].includes(u.hostname))throw Error("Invalid authorisation address");
   window.location.assign(u.href);
  }catch(e){
   say((e&&e.message)||(p.name+' connection is not ready yet. Your existing Vuba posts are unaffected.'));
  }finally{busy=false;}
 }

 async function saveSelection(platform){
  const host=root();if(!host)return;
  const ids=[...host.querySelectorAll('input[name="vc-pick-'+platform+'"]:checked')].map(el=>el.value);
  if(!ids.length){say("Select at least one Page first.");return;}
  if(busy)return;
  busy=true;say("Saving Page selection…");
  try{
   const result=await sharedApi("select",{platform,ids});
   await refresh(false);
   say("Connected "+(result.connected||ids.length)+" "+platform+" Page"+(ids.length===1?"":"s")+". Studio will only target these.");
   window.StudioSharedConnect?.refresh?.();
  }catch(e){
   say(e.message||"Could not save Page selection. Try signing in again.");
  }finally{busy=false;}
 }

 async function disconnectPage(id){
  if(!id)return;
  if(!confirm("Remove this Page from Studio? It will not delete the Page on Facebook / Instagram / LinkedIn."))return;
  if(busy)return;
  busy=true;say("Removing Page…");
  try{
   await sharedApi("disconnect",{id});
   await refresh(false);
   say("Page removed from Studio.");
   window.StudioSharedConnect?.refresh?.();
  }catch(e){
   say(e.message||"Could not remove that Page.");
  }finally{busy=false;}
 }

 async function refresh(notify=false){
  if(!user)return;
  const currentUser=user;
  const [legacy,shared]=await Promise.allSettled([
   db.functions.invoke("vuba-social-oauth",{body:{action:"status"}}),
   sharedApi("status").then(data=>({data})).catch(error=>({error}))
  ]);
  if(user!==currentUser)return;
  const legacyOk=legacy.status==="fulfilled"&&!legacy.value.error?legacy.value.data:null;
  const sharedOk=shared.status==="fulfilled"&&!shared.value.error?shared.value.data:null;
  accounts=(legacyOk?.accounts||[]).filter(a=>a.connection_status==="connected").map(a=>({...a,_shared:false}));
  sharedAccounts=(sharedOk?.accounts||[]).filter(a=>a.status==="connected").map(a=>({...a,_shared:true}));
  sharedCandidates=sharedOk?.candidates||[];
  sharedProviders=sharedOk?.providers||{};
  for(const p of providers)setupReady[p.id]=sharedProviders[p.id]===true||legacyOk?.providers?.[p.id]===true;
  render();
  const flag=new URL(location.href).searchParams.get("studio_connect");
  if(flag==="select_pages"){
   say("Sign-in complete. Tick the Pages you want, then choose Connect selected Pages.");
   const pendingCard=root()?.querySelector(".vc-card-pending");
   pendingCard?.scrollIntoView({block:"nearest",behavior:"smooth"});
  }else if(flag&&flag!=="done"){
   say("The social network returned: "+flag.replace(/_/g," ")+".");
  }else if(notify){
   say("Vuba provider setup checked. "+(providers.some(p=>setupReady[p.id])?"Connections are available — choose which Pages to target.":"Initial provider setup is still required."));
  }
 }

 async function init(next){
  if(user?.id!==next?.id){
   sharedAccounts=[];sharedCandidates=[];sharedProviders={};accounts=[];setupReady={};
  }
  user=next||null;
  if(!user){$("vubaSimpleConnections")?.remove();dialog?.close();dialog?.remove();dialog=null;return;}
  const m=await db.from("studio_members").select("role").eq("user_id",user.id).maybeSingle();
  if(m.error||!m.data)return;
  role=m.data.role;
  for(let n=0;n<45&&!root();n++)await new Promise(resolve=>setTimeout(resolve,100));
  render();await refresh();
  window.VUBASocialAccounts={refresh};
 }
 onStudioAuth((user)=>setTimeout(()=>init(user||null),0));
 getStudioUser().then((user)=>init(user||null));
}
