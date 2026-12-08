"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { makeHandlers } = require("../src/handlers");
const id = "22222222-2222-4222-8222-222222222222";
const origin = "https://scout.example.com";
function request(overrides={}) {
  const principal = overrides.principal === undefined ? { identityProvider:"aad", userId:"owner", userRoles:["authenticated","workspace"] } : overrides.principal;
  const headers = new Headers({ "content-type":"application/json", origin });
  if(principal) headers.set("x-ms-client-principal",Buffer.from(JSON.stringify(principal)).toString("base64"));
  for(const [k,v] of Object.entries(overrides.headers || {})) v === null ? headers.delete(k) : headers.set(k,v);
  return { headers, params:{id:overrides.id || id}, text:async()=>overrides.raw ?? JSON.stringify(overrides.body ?? {status:"contacted",notes:"new notes",expected:{status:"new",notes:""}}) };
}
function setup(repo={}) {
  const calls=[];
  const handlers=makeHandlers({list:async()=>{calls.push("list");return {prospects:[],truncated:false};},update:async(id,body)=>{calls.push(body);return {id,status:body.status,notes:body.notes};},ensureTestProspect:async()=>{calls.push("test");return {id};},...repo},{SCOUT_SITE_ORIGIN:origin});
  return {handlers,calls};
}
test("unauthenticated requests cannot touch the database",async()=>{
 const {handlers,calls}=setup();for(const handler of Object.values(handlers))assert.equal((await handler(request({principal:null}))).status,403);assert.deepEqual(calls,[]);
});
test("a signed-in account without workspace role is rejected",async()=>{
 const {handlers,calls}=setup();assert.equal((await handlers.list(request({principal:{identityProvider:"aad",userId:"user",userRoles:["authenticated"]}}))).status,403);assert.equal(calls.length,0);
});
test("GitHub principals and malformed principal headers are rejected",async()=>{
 const {handlers}=setup();assert.equal((await handlers.list(request({principal:{identityProvider:"github",userId:"owner",userRoles:["authenticated","workspace"]}}))).status,403);assert.equal((await handlers.list(request({headers:{"x-ms-client-principal":"bad-json"}}))).status,403);
});
test("invited Microsoft user can list prospects",async()=>{
 const {handlers,calls}=setup();const res=await handlers.list(request());assert.equal(res.status,200);assert.equal(res.headers["Cache-Control"],"no-store");assert.deepEqual(calls,["list"]);
});
test("cross-origin mutations, missing origin and wrong content type are rejected",async()=>{
 const {handlers,calls}=setup();for(const headers of [{origin:"https://attacker.example"},{origin:null},{"content-type":"text/plain"}])assert.equal((await handlers.update(request({headers}))).status,403);assert.equal(calls.length,0);
});
test("missing site origin fails closed",async()=>{
 const h=makeHandlers({},{});assert.equal((await h.testProspect(request())).status,503);
});
test("invalid IDs, malformed JSON, unknown statuses and long notes do not reach SQL",async()=>{
 const {handlers,calls}=setup();
 const inputs=[{id:"not-a-uuid"},{raw:"{"},{body:{status:"admin",notes:"",expected:{status:"new",notes:""}}},{body:{status:"new",notes:"x".repeat(4001),expected:{status:"new",notes:""}}},{body:{status:"new",notes:""}},{raw:"x".repeat(40001)}];
 for(const input of inputs){const r=await handlers.update(request(input));assert.ok([400,413].includes(r.status));}assert.equal(calls.length,0);
});
test("valid edit preserves Unicode and sends expected values to repository",async()=>{
 const {handlers,calls}=setup();const body={status:"replied",notes:"Malmö — 'quoted'",expected:{status:"new",notes:""}};
 const r=await handlers.update(request({body}));assert.equal(r.status,200);assert.deepEqual(calls,[body]);assert.equal(r.jsonBody.prospect.notes,body.notes);
});
test("conflicting edits produce 409 without claiming success",async()=>{
 const {handlers}=setup({update:async()=>null});assert.equal((await handlers.update(request())).status,409);
});
test("database failures return safe actionable errors without secrets",async()=>{
 const {handlers}=setup({list:async()=>{throw Object.assign(Error("SECRET CONNECTION STRING"),{code:"ELOGIN"});}});const r=await handlers.list(request(),{error(){}});assert.equal(r.status,503);assert.ok(!JSON.stringify(r).includes("SECRET CONNECTION STRING"));
});
test("test prospect requires authorization and same-origin JSON",async()=>{
 const {handlers,calls}=setup();assert.equal((await handlers.testProspect(request())).status,200);assert.deepEqual(calls,["test"]);
});

test("database diagnostics identify missing setting names without disclosing values",()=>{
 const {databaseFailure}=require("../src/handlers");
 const result=databaseFailure(Error("RAW SECRET"),{SCOUT_SQL_SERVER:"example.database.windows.net"});
 assert.equal(result.code,"CONFIG_MISSING");assert.ok(result.error.includes("SCOUT_CLIENT_ID"));
 assert.ok(!JSON.stringify(result).includes("example.database.windows.net"));assert.ok(!JSON.stringify(result).includes("RAW SECRET"));
});
test("database diagnostics classify known driver failures without echoing raw messages",()=>{
 const {databaseFailure}=require("../src/handlers");
 const env=Object.fromEntries(["SCOUT_SQL_SERVER","SCOUT_SQL_DATABASE","SCOUT_TENANT_ID","SCOUT_CLIENT_ID","SCOUT_CLIENT_SECRET"].map(k=>[k,"private-value"]));
 for(const [error,code] of [
 [{code:"ELOGIN",message:"AADSTS7000215 private-value"},"CLIENT_SECRET"],
 [{code:"ELOGIN",message:"AADSTS700016 private-value"},"APP_IDENTITY"],
 [{code:"EREQUEST",originalError:{info:{number:229}}},"SQL_PERMISSION"],
 [{code:"EREQUEST",number:208},"SQL_SCHEMA"],
 [{code:"ELOGIN",number:40615},"SQL_FIREWALL"],
 [{code:"ELOGIN"},"SQL_LOGIN"],
 [{code:"ETIMEOUT"},"SQL_CONNECTION"],
 [{code:"EREQUEST",number:156},"SQL_QUERY"],
 [Error("private-value"),"DATABASE_ERROR"]
 ]){const result=databaseFailure(error,env);assert.equal(result.code,code);assert.ok(!JSON.stringify(result).includes("private-value"));}
});

test("nested driver AggregateError exposes only the safe Entra classification",()=>{
 const {databaseFailure}=require('../src/handlers');
 const env=Object.fromEntries(['SCOUT_SQL_SERVER','SCOUT_SQL_DATABASE','SCOUT_TENANT_ID','SCOUT_CLIENT_ID','SCOUT_CLIENT_SECRET'].map(k=>[k,'private-value']));
 const error={originalError:new AggregateError([{code:'EFEDAUTH'},new AggregateError([Error('AADSTS7000215 private-value')])])};
 const result=databaseFailure(error,env);assert.equal(result.code,'CLIENT_SECRET');assert.ok(!JSON.stringify(result).includes('private-value'));
 const unknown=databaseFailure({originalError:new AggregateError([{code:'EFEDAUTH'},Error('AADSTS7000218 private-value')])},env);
 assert.equal(unknown.code,'ENTRA_TOKEN');assert.ok(unknown.error.includes('AADSTS7000218'));assert.ok(!JSON.stringify(unknown).includes('private-value'));
 const cycle={};cycle.cause=cycle;assert.equal(databaseFailure(cycle,env).code,'DATABASE_ERROR');
});
