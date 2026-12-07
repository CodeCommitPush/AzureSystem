"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const vm=require("node:vm");
const fs=require("node:fs");
const path=require("node:path");
const script=fs.readFileSync(path.join(__dirname,"../../../portal/scout/scout.js"),"utf8");
class Element {
 constructor(){this.value="";this.children=[];this.handlers={};this.hidden=false;this.textContent="";this.classList={toggle(){}};}
 append(...items){this.children.push(...items);}
 replaceChildren(){this.children=[];}
 setAttribute(){}
 addEventListener(name,fn){this.handlers[name]=fn;}
}
const ids=["filter-status","edit-status","connection-message","detail-title","detail-subtitle","detail-content","save-message","detail-fit","detail-contact","detail-verified","detail-reason","detail-evidence","notes","search","location","prospects","count","empty","reload","add-test","save","edit-form"];
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function mount(fetch){const els=Object.fromEntries(ids.map(id=>[id,new Element()]));vm.runInNewContext(script,{document:{getElementById:id=>els[id],createElement:()=>new Element()},window:{confirm:()=>true,addEventListener(){}},fetch,URL,console});return els;}
function response(body,status=200){return {ok:status<400,headers:new Headers({"content-type":"application/json"}),json:async()=>body};}
test("UI loads SQL records, saves edits, and reloads persisted values",async()=>{
 const row={id:"22222222-2222-4222-8222-222222222222",name:"TEST",role:"Manager",company:"TEST COMPANY",location:"Lund, SE",fit:"Yocto",status:"new",notes:"",evidence:[],opportunities:[]};let calls=0;
 const els=mount(async(url,options)=>{calls++;if(options.method==="PATCH"){const b=JSON.parse(options.body);row.notes=b.notes;row.status=b.status;return response({prospect:{id:row.id,status:row.status,notes:row.notes}});}return response({prospects:[{...row}],truncated:false});});
 await tick();assert.equal(els.prospects.children.length,1);assert.match(els["connection-message"].textContent,/Connected/);
 els.prospects.children[0].children[0].children[0].handlers.click();els.notes.value="Keep after reload";els["edit-status"].value="shortlisted";
 await els["edit-form"].handlers.submit({preventDefault(){}});assert.equal(els["save-message"].textContent,"Saved to database.");
 await els.reload.handlers.click();await tick();els.prospects.children[0].children[0].children[0].handlers.click();assert.equal(els.notes.value,"Keep after reload");assert.equal(els["edit-status"].value,"shortlisted");assert.equal(calls,3);
});
test("UI reports connection errors instead of falling back to fictional demo data",async()=>{
 const els=mount(async()=>response({error:"Backend setup incomplete"},503));await tick();assert.equal(els.prospects.children.length,0);assert.equal(els["connection-message"].textContent,"Backend setup incomplete");
});
test("UI preserves unsaved input when a database edit fails",async()=>{
 const row={id:"22222222-2222-4222-8222-222222222222",name:"TEST",role:"Manager",company:"TEST",location:"Lund",fit:"C++",status:"new",notes:"",evidence:[],opportunities:[]};
 const els=mount(async(url,options)=>options.method==="PATCH"?response({error:"Conflict: reload first"},409):response({prospects:[row],truncated:false}));await tick();els.prospects.children[0].children[0].children[0].handlers.click();els.notes.value="Unsaved";
 await els["edit-form"].handlers.submit({preventDefault(){}});assert.equal(els.notes.value,"Unsaved");assert.equal(els["save-message"].textContent,"Conflict: reload first");assert.equal(els.save.disabled,false);
});
