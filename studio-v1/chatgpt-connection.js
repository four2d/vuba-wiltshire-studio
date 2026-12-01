/* Vuba Studio · Connections → ChatGPT.
   Shows whether ChatGPT is connected, as whom, with which permissions, the last successful
   interaction and recent activity, and lets staff disconnect. Data comes from the Vuba Order
   staff session (same site); no keys or tokens ever reach the browser. */
(function(){
 const API="/order/staff/integrations/chatgpt";
 const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
 const when=t=>t?new Date(t*1000).toLocaleString("en-GB",{dateStyle:"medium",timeStyle:"short"}):"Never";
 const TOOL_LABELS={create_draft_post:"Created a draft post",create_draft_posts_bulk:"Created draft posts",update_draft_post:"Edited a draft",
  reschedule_post:"Moved a draft",bulk_reschedule_posts:"Moved drafts",archive_draft_post:"Archived a draft",archive_draft_posts_bulk:"Archived drafts",
  create_campaign:"Created a campaign",update_campaign:"Edited a campaign",archive_campaign:"Archived a campaign",upload_media_for_review:"Uploaded an image for review",
  attach_media_to_post:"Attached an image",remove_media_from_post:"Removed an image",create_knowledge_draft:"Drafted Vuba Brain knowledge",update_knowledge_draft:"Edited a Vuba Brain draft"};
 let host=null,state=null,busy=false;
 function mount(){
  const page=document.getElementById("studioConnections");
  if(!page)return null;
  host=document.getElementById("vubaChatGPTConnection");
  if(!host){host=document.createElement("section");host.id="vubaChatGPTConnection";host.className="vc-layout vc-chatgpt";host.setAttribute("aria-label","ChatGPT");page.append(host);}
  return host;
 }
 function render(){
  if(!mount())return;
  if(!state){host.innerHTML='<header class="vc-intro"><div class="vc-kicker">CHATGPT</div><h2>ChatGPT</h2><p>Checking the connection…</p></header>';return;}
  if(state.error){host.innerHTML='<header class="vc-intro"><div class="vc-kicker">CHATGPT</div><h2>ChatGPT</h2><p>'+esc(state.error)+'</p></header>';return;}
  const active=(state.connections||[]).filter(c=>c.active);
  const status=!state.enabled?'<span class="vc-status">Switched off by Vuba admin</span>':active.length?'<span class="vc-status vc-connected">Connected</span>':'<span class="vc-status">Not connected</span>';
  const conns=active.length?active.map(c=>'<div class="vc-chatgpt-conn"><div><strong>'+esc(c.staff_name||"Staff member")+'</strong> <span class="vc-muted">'+esc(c.staff_email||"")+'</span>'+
    '<div class="vc-muted">Connected '+when(c.created_at)+' · last used '+when(c.last_used_at)+'</div>'+
    '<ul class="vc-chatgpt-perms">'+c.scopes.map(s=>'<li>'+esc(s.label)+'</li>').join("")+'</ul></div>'+
    '<button type="button" class="vc-chatgpt-disconnect" data-grant="'+Number(c.id)+'">Disconnect</button></div>').join(""):'<p class="vc-muted">No one has connected ChatGPT yet.</p>';
  const acts=(state.recent_activity||[]).length?'<ol class="vc-chatgpt-activity">'+state.recent_activity.map(a=>'<li><span>'+when(a.at)+'</span> <strong>'+esc(TOOL_LABELS[a.tool]||a.tool.replace(/_/g," "))+'</strong>'+
    (a.record_count?' ('+Number(a.record_count)+')':'')+(a.ok?'':' <em class="vc-chatgpt-failed">refused</em>')+(state.viewer&&state.viewer.manager?' <span class="vc-muted">· '+esc(a.staff_name||"")+'</span>':'')+'</li>').join("")+'</ol>':'<p class="vc-muted">No activity yet.</p>';
  host.innerHTML='<header class="vc-intro"><div class="vc-kicker">VUBA WILTSHIRE · CHATGPT</div><h2>ChatGPT</h2>'+
   '<p>Ask ChatGPT to plan, write and move draft posts. Everything it makes is a draft or a planning campaign; approving and publishing stay with your team.</p>'+status+'</header>'+
   '<div class="vc-chatgpt-grid"><div class="vc-card"><h3>Who is connected</h3>'+conns+
   '<p class="vc-muted">Last successful interaction: <strong>'+when(state.last_successful_interaction)+'</strong></p>'+
   '<button type="button" class="vc-connect-button" id="vubaChatGPTConnect">Connect or authorise ChatGPT</button></div>'+
   '<div class="vc-card"><h3>What ChatGPT can never do</h3><ul class="vc-chatgpt-never"><li>Approve, schedule or publish posts</li><li>Approve images or Vuba Brain knowledge</li>'+
   '<li>Delete anything (it archives drafts, after you confirm)</li><li>Change staff permissions or social account settings</li><li>See FOXON Studio</li></ul></div>'+
   '<div class="vc-card vc-chatgpt-wide"><h3>Recent ChatGPT activity</h3>'+acts+'</div></div><p class="vc-message" id="vubaChatGPTMessage" role="status"></p>';
  host.querySelectorAll(".vc-chatgpt-disconnect").forEach(b=>b.onclick=()=>disconnect(Number(b.dataset.grant)));
  const c=document.getElementById("vubaChatGPTConnect");if(c)c.onclick=showSteps;
 }
 function say(t){const el=document.getElementById("vubaChatGPTMessage");if(el)el.textContent=t;}
 function showSteps(){
  let d=document.getElementById("vubaChatGPTDialog");
  if(!d){d=document.createElement("dialog");d.id="vubaChatGPTDialog";d.className="vuba-connect-dialog";document.body.append(d);}
  const url=esc(state&&state.mcp_url||"https://www.vubawiltshire.co.uk/order/mcp");
  d.innerHTML='<div class="vc-dialog-head"><h2>Connect ChatGPT</h2><button type="button" data-close aria-label="Close">×</button></div><div class="vc-dialog-content">'+
   '<p><strong>One-off setup by the ChatGPT workspace admin</strong> (ChatGPT Business, Enterprise or Edu is needed for ChatGPT to make changes):</p><ol>'+
   '<li>Open <a href="https://chatgpt.com/" target="_blank" rel="noopener noreferrer">chatgpt.com</a> on the web → <strong>Plugins</strong> → <strong>+</strong> → <strong>Add custom MCP server</strong>.</li>'+
   '<li>Name: <strong>Vuba Social Studio</strong>. Server URL: <code>'+url+'</code></li><li>Authentication: <strong>OAuth</strong> (leave client ID and secret empty). Tick the risk notice and choose <strong>Create as a plugin</strong>.</li></ol>'+
   '<p><strong>Each staff member, once:</strong> in a new ChatGPT chat type <strong>@Vuba Social Studio</strong>, ask for something, and when asked choose <strong>Sign in</strong>. You will see the normal Vuba staff login and an Allow page.</p>'+
   '<p class="vc-muted">No passwords, keys or developer settings are needed. You can disconnect here at any time.</p></div>';
  d.querySelector("[data-close]").onclick=()=>d.close();
  if(!d.open)d.showModal();
 }
 async function refresh(){
  if(busy||!mount())return;busy=true;
  try{
   const r=await fetch(API,{credentials:"include",headers:{Accept:"application/json"}});
   state=r.status===401?{error:"Sign in through the Vuba staff login to see the ChatGPT connection."}:await r.json();
   if(state&&state.ok===false&&!state.error)state.error="Could not load the ChatGPT connection.";
  }catch(e){state={error:"Could not reach the Vuba Order system to check ChatGPT."};}
  busy=false;render();
 }
 async function disconnect(id){
  if(!confirm("Disconnect this ChatGPT connection? ChatGPT will immediately lose access to Studio for this person."))return;
  try{
   const r=await fetch(API+"/revoke",{method:"POST",credentials:"include",headers:{"Content-Type":"application/json","X-Requested-With":"VubaStudio",Accept:"application/json"},body:JSON.stringify({grant_id:id})});
   const j=await r.json();
   if(!j.ok)throw new Error(j.error||"Could not disconnect");
   await refresh();say("Disconnected. ChatGPT can no longer reach Studio for that person.");
  }catch(e){say(String(e.message||e));}
 }
 window.VUBAChatGPTConnection={refresh};
 const onRoute=()=>{if((location.hash||"").replace("#","")==="connections")refresh();};
 window.addEventListener("hashchange",onRoute);
 if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",onRoute);else onRoute();
})();
