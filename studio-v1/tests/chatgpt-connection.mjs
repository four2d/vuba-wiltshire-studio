// Static checks for Connections → ChatGPT and archived filtering (no browser needed).
import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const js=read("chatgpt-connection.js"), html=read("index.html");
const fail=m=>{console.error("FAIL: "+m);process.exit(1);};
if(!html.includes("chatgpt-connection.js")||!html.includes("chatgpt-connection.css"))fail("index.html must load the ChatGPT connection files");
if(!js.includes('credentials:"include"'))fail("must use the same-site staff session");
if(!js.includes('"X-Requested-With":"VubaStudio"'))fail("disconnect must send the Studio header");
if(/sb_secret|service_role|sk-[A-Za-z0-9]{10}|client_secret/i.test(js))fail("no secrets in browser code");
for(const label of ["Connected","Not connected","Last successful interaction","Disconnect","Recent ChatGPT activity","Connect or authorise ChatGPT"])
 if(!js.includes(label))fail("missing UI label: "+label);
for(const f of ["app.js","shell.js","workspace.js","marketing.js","marketing-hq.js","studio-upgrades.js"]){
 const s=read(f);const sel=[...s.matchAll(/db\.from\("studio_(posts|campaigns)"\)\.select\("[^"]*"\)(\.is\("archived_at",null\))?/g)];
 if(sel.some(m=>!m[2]))fail(f+": every post/campaign list must hide archived rows");
}
console.log("ChatGPT connection UI and archive filter checks passed");
