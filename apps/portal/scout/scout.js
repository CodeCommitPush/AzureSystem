"use strict";
const statuses=["new","shortlisted","contacted","replied","not_interested"];
const label=s=>s.replaceAll("_"," ").replace(/^./,c=>c.toUpperCase());
const seed=[
{id:"demo-1",name:"Alex Example",role:"Embedded Software Manager",company:"Fictional Nordic Devices",location:"Lund, Sweden",fit:"C++, Embedded Linux, Yocto",status:"new",notes:"",reason:"Fictional vacancy mentions growing an embedded Linux team.",claim:"Example job advertisement mentions Yocto.",url:"https://example.com/scout-demo/linux-team"},
{id:"demo-2",name:"Kim Sample",role:"R&D Manager",company:"Fictional Sound Systems",location:"Copenhagen, Denmark",fit:"Bluetooth, audio DSP, firmware",status:"shortlisted",notes:"",reason:"Fictional announcement describes a new wireless audio platform.",claim:"Example announcement describes Bluetooth firmware development.",url:"https://example.com/scout-demo/audio"},
{id:"demo-3",name:"Robin Demo",role:"Technical Project Manager",company:"Fictional Medtech Labs",location:"Malmö, Sweden",fit:"C, RTOS, medical devices",status:"contacted",notes:"Example only; nobody has been contacted.",reason:"Fictional consulting request describes a medical firmware project.",claim:"Example brief asks for embedded C and RTOS.",url:"https://example.com/scout-demo/medical"}
];
function matchingPeople(people,query,location,status){
const term=query.trim().toLowerCase();
return people.filter(p=>(!location||p.location===location)&&(!status||p.status===status)&&[p.name,p.role,p.company,p.location,p.fit].join(" ").toLowerCase().includes(term));
}
function safeSourceUrl(value){
return /^https?:\/\/[a-z0-9.-]+(?::[0-9]+)?(?:[/?#]|$)/i.test(value)&&!/[\u0000-\u0020]/.test(value)?value:null;
}
// DOM initialization
let people=seed.map(p=>({...p})), selectedId=null;
const el=id=>document.getElementById(id);
function options(id,values){values.forEach(value=>{const o=document.createElement("option");o.value=value;o.textContent=label(value);el(id).append(o);});}
options("location",[...new Set(people.map(p=>p.location))].sort());
options("filter-status",statuses);options("edit-status",statuses);
function clearDetails(){selectedId=null;el("detail-title").textContent="Select a prospect";el("detail-subtitle").textContent="Choose a name to review evidence and demo notes.";el("detail-content").hidden=true;el("save-message").textContent="";}
function selectPerson(id){
const p=people.find(p=>p.id===id);if(!p)return;selectedId=id;
el("detail-title").textContent=p.name;el("detail-subtitle").textContent=p.role+" · "+p.company;
el("detail-fit").textContent=p.fit;el("detail-reason").textContent=p.reason;el("detail-evidence").textContent=p.claim;
const url=safeSourceUrl(p.url);el("detail-source").hidden=!url;
if(url)el("detail-source").href=url;else el("detail-source").removeAttribute("href");
el("edit-status").value=p.status;el("notes").value=p.notes;el("save-message").textContent="";el("detail-content").hidden=false;render();
}
function render(){
const filtered=matchingPeople(people,el("search").value,el("location").value,el("filter-status").value);
if(selectedId&&!filtered.some(p=>p.id===selectedId))clearDetails();
el("prospects").replaceChildren();
filtered.forEach(p=>{
const row=document.createElement("tr");if(p.id===selectedId)row.className="selected";
const cell=document.createElement("td"),button=document.createElement("button"),small=document.createElement("small");
button.type="button";button.className="person";button.textContent=p.name;button.setAttribute("aria-pressed",String(p.id===selectedId));
button.addEventListener("click",()=>selectPerson(p.id));small.textContent=p.role;cell.append(button,small);row.append(cell);
[p.company,p.location,p.fit,label(p.status)].forEach(value=>{const td=document.createElement("td");td.textContent=value;row.append(td);});el("prospects").append(row);
});
el("count").textContent=filtered.length+" of "+people.length+" demo prospects";el("empty").hidden=filtered.length!==0;
}
["search","location","filter-status"].forEach(id=>el(id).addEventListener(id==="search"?"input":"change",render));
el("edit-form").addEventListener("submit",event=>{
event.preventDefault();const p=people.find(p=>p.id===selectedId);if(!p||!statuses.includes(el("edit-status").value))return;
p.status=el("edit-status").value;p.notes=el("notes").value;render();
if(selectedId)el("save-message").textContent="Applied in this tab only. Reloading discards demo changes.";
});
el("reset").addEventListener("click",()=>{people=seed.map(p=>({...p}));["search","location","filter-status"].forEach(id=>{el(id).value="";});clearDetails();render();});
clearDetails();render();
