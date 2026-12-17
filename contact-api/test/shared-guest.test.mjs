import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {mountSharedGuest} from '../shared-guest.mjs';

function fixture(enabled=true, failure=false){
  const server=new EventEmitter(), calls=[];
  server.on('request',(req,res)=>calls.push(['contact',req.url]));
  server.on('upgrade',(req,socket,head)=>calls.push(['gomoku',req.url]));
  let supplied;
  const release={
    async startGuestProfiles(env){supplied=env;if(failure)throw Error('fixture');return {children:[],ready:async()=>true,stop:async()=>calls.push(['stop'])};},
    createGuestIngress(){return {ingress:{},disconnect:()=>calls.push(['disconnect'])};},
    createSharedGuestDispatcher(){return {request:(req,res)=>calls.push(['guest',req.url]),upgrade:(req,socket)=>calls.push(['guestWs',req.url])};},
    assets:'fixture'
  };
  const shared=mountSharedGuest({server,env:{GRACZ_SHARED_GUEST_ENABLED:enabled?'1':'0',GRACZ_ENV:'production',GRACZ_GUEST_DB_PROFILE:'r4-shared-v11',DATABASE_URL:'admin-secret',RESEND_API_KEY:'mail-secret'},loadRelease:async()=>release,logger:{error:()=>{}}});
  function http(host,url){const res=new EventEmitter();res.writeHead=code=>{calls.push(['status',code]);return res};res.end=()=>res.emit('close');server.emit('request',{headers:{host},url},res);return res;}
  function ws(host,url){const s=new EventEmitter();s.destroy=()=>{calls.push(['destroy']);s.emit('close')};server.emit('upgrade',{headers:{host},url},s,Buffer.alloc(0));return s;}
  return {shared,calls,http,ws,supplied:()=>supplied};
}
test('disabled leaves contact listeners and routes untouched',async()=>{
 const f=fixture(false);await f.shared.start();f.http('gracz.pl','/health');f.ws('gracz.pl','/legacy');assert.deepEqual(f.calls,[['contact','/health'],['gomoku','/legacy']]);assert.equal(f.supplied(),undefined);
});
test('enabled routes guest HTTP/WSS without replacing legacy routes or forwarding admin secrets',async()=>{
 const f=fixture();f.http('graj.gracz.pl','/');assert.deepEqual(f.calls,[['status',503]]);
 await f.shared.start();f.http('gracz.pl','/health');f.ws('gracz.pl','/legacy');f.http('graj.gracz.pl','/api/guest/session');f.ws('graj.gracz.pl','/api/guest/realtime');
 assert.deepEqual(f.calls.slice(1),[['contact','/health'],['gomoku','/legacy'],['guest','/api/guest/session'],['guestWs','/api/guest/realtime']]);
 assert.equal(f.supplied().DATABASE_URL,undefined);assert.equal(f.supplied().RESEND_API_KEY,undefined);
 await f.shared.close();
});
test('failed guest startup leaves contact available',async()=>{
 const f=fixture(true,true);await f.shared.start();f.http('graj.gracz.pl','/');f.http('gracz.pl','/health');assert.deepEqual(f.calls,[['status',503],['contact','/health']]);await f.shared.close();
});
