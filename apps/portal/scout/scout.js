"use strict";
const statuses=["new","shortlisted","contacted","replied","not_interested"];
const label=s=>s.replaceAll("_"," ").replace(/^./,c=>c.toUpperCase());
const el=id=>document.getElementById(id);
let people=[],selectedId=null,loading=false,saving=false,connected=false;
function matchingPeople(rows,query,location,status){const term=query.trim().toLowerCase();return rows.filter(p=>(!location||p.location===location)&&(!status||p.status===status)&&[p.name,p.role,p.company,p.location,p.fit].join(" ").toLowerCase().includes(term));}
function safeUrl(value){try{const u=new URL(value);return ["https:","http:"].includes(u.protocol)?u.href:null;}catch{return null;}}
function options(id,values){values.forEach(value=>{const o=document.createElement("option");o.value=value;o.textContent=label(value);el(id).append(o);});}
options("filter-status",statuses);options("edit-status",statuses);
function message(text,error=false){el("connection-message").textContent=text;el("connection-message").classList.toggle("error",error);}
async function api(path,options={}){
 let response;try{response=await fetch("/api/scout/"+path,{credentials:"same-origin",redirect:"error",...options,headers:{"Content-Type":"application/json",...options.headers}});}catch{throw Error("Unable to reach the API. Check your sign-in, wait for deployment if needed, then reload prospects.");}
 if(!response.headers.get("content-type")?.includes("application/json"))throw Error("Sign in again or wait for the API deployment, then reload prospects.");
 const body=await response.json();if(!response.ok)throw Error(body.error||"Request failed. Please retry.");return body;
}
function clearDetails(){selectedId=null;el("detail-title").textContent="Select a prospect";el("detail-subtitle").textContent="Choose a name to review evidence and notes.";el("detail-content").hidden=true;el("save-message").textContent="";}
function showDetails(p){
 selectedId=p.id;el("detail-title").textContent=p.name;el("detail-subtitle").textContent=p.role+" · "+p.company;
 el("detail-fit").textContent=p.fit||"Not recorded";
 el("detail-contact").textContent=[p.email,p.phone].filter(Boolean).join(" · ")||"No public contact details recorded.";
 el("detail-verified").textContent=p.lastVerifiedAt?new Date(p.lastVerifiedAt).toLocaleDateString():"Not verified";
 el("detail-reason").textContent=p.opportunities?.map(o=>o.title+(o.description?" — "+o.description:"")).join("\n")||"No opportunity recorded. Review evidence before outreach.";
 el("detail-evidence").replaceChildren();
 if(!p.evidence?.length)el("detail-evidence").textContent="No source evidence recorded. This prospect is unverified.";
 for(const source of p.evidence||[]){const item=document.createElement("p");item.textContent=source.claim;const url=safeUrl(source.url);if(url){const a=document.createElement("a");a.href=url;a.target="_blank";a.rel="noopener noreferrer";a.textContent=source.title||"Source";item.append(document.createElement("br"),a);}el("detail-evidence").append(item);}
 el("edit-status").value=p.status;el("notes").value=p.notes;el("save-message").textContent="";el("detail-content").hidden=false;
}
function dirty(){const p=people.find(p=>p.id===selectedId);return !!p&&(p.status!==el("edit-status").value||p.notes!==el("notes").value);}
function mayDiscard(){return !dirty()||window.confirm("Discard your unsaved changes?");}
function render(){
 const rows=matchingPeople(people,el("search").value,el("location").value,el("filter-status").value);
 el("prospects").replaceChildren();
 for(const p of rows){const row=document.createElement("tr");if(p.id===selectedId)row.className="selected";
 const cell=document.createElement("td"),button=document.createElement("button"),small=document.createElement("small");button.type="button";button.className="person";button.textContent=p.name;button.disabled=saving;button.setAttribute("aria-pressed",String(p.id===selectedId));button.addEventListener("click",()=>{if(!saving&&(p.id===selectedId||mayDiscard())){if(p.id!==selectedId)showDetails(p);render();}});small.textContent=p.role;cell.append(button,small);row.append(cell);
 for(const value of [p.company,p.location,p.fit||"Not recorded",label(p.status)]){const td=document.createElement("td");td.textContent=value;row.append(td);}el("prospects").append(row);}
 el("count").textContent=loading?"Loading…":rows.length+" of "+people.length+" prospects";
 el("empty").hidden=loading||rows.length!==0;
 el("add-test").disabled=!connected||loading||saving;
 el("empty").textContent=!connected?"Prospects could not be loaded. Resolve the connection error above, then reload.":people.length?"No prospects match these filters.":"No prospects yet. Add the fictional test prospect to verify saving.";
}
async function load(skipPrompt=false){
 if(loading||saving||(!skipPrompt&&!mayDiscard()))return;
 loading=true;el("reload").disabled=true;el("add-test").disabled=true;render();message("Connecting to your database…");
 try{const data=await api("prospects");people=data.prospects;connected=true;clearDetails();const prior=el("location").value;el("location").replaceChildren();const all=document.createElement("option");all.value="";all.textContent="All locations";el("location").append(all);options("location",[...new Set(people.map(p=>p.location).filter(Boolean))].sort());el("location").value=prior;message(data.truncated?"Showing the first 500 prospects. Pagination will be needed for larger lists.":"Connected to Azure SQL. Saved changes persist between visits.");}
 catch(error){connected=false;message(error.message||"Unable to connect. Check your sign-in and Azure API configuration, then reload prospects.",true);}
 finally{loading=false;el("reload").disabled=false;el("add-test").disabled=false;render();}
}
["search","location","filter-status"].forEach(id=>el(id).addEventListener(id==="search"?"input":"change",render));
el("reload").addEventListener("click",()=>load());
el("add-test").addEventListener("click",async()=>{
 if(loading||saving||!mayDiscard())return;
 el("add-test").disabled=true;el("reload").disabled=true;saving=true;
 try{await api("test-prospect",{method:"POST",body:"{}"});saving=false;await load(true);const p=people.find(p=>p.id==="22222222-2222-4222-8222-222222222222");if(p){showDetails(p);render();}}
 catch(error){message(error.message||"Could not add the test prospect. Check configuration and retry.",true);}
 finally{saving=false;el("add-test").disabled=false;el("reload").disabled=false;}
});
el("edit-form").addEventListener("submit",async event=>{
 event.preventDefault();const p=people.find(p=>p.id===selectedId);if(!p||saving||loading)return;
 saving=true;const button=el("save");button.disabled=true;el("reload").disabled=true;el("add-test").disabled=true;el("notes").disabled=true;el("edit-status").disabled=true;render();el("save-message").textContent="Saving…";
 try{const data=await api("prospects/"+encodeURIComponent(p.id),{method:"PATCH",body:JSON.stringify({status:el("edit-status").value,notes:el("notes").value,expected:{status:p.status,notes:p.notes}})});Object.assign(p,data.prospect);el("save-message").textContent="Saved to database.";}
 catch(error){el("save-message").textContent=error.message||"Save failed. Your changes have not been saved.";}
 finally{saving=false;button.disabled=false;el("reload").disabled=false;el("add-test").disabled=false;el("notes").disabled=false;el("edit-status").disabled=false;render();}
});
window.addEventListener("beforeunload",event=>{if(dirty()||saving){event.preventDefault();event.returnValue="";}});
clearDetails();load(true);
