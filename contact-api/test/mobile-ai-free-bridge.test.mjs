import test from 'node:test';
import assert from 'node:assert/strict';
import {createGomokuAiChatRoute} from '../routes/gomoku-ai-chat-route.mjs';

const origin='https://gracz-next-mobile-panel.onrender.com';
const url=slug=>new URL('https://gracz-contact-api.onrender.com/api/mobile-ai/'+slug);
function req(method='POST',site=origin,body={message:'Cześć'}){
 return {method,headers:{origin:site,host:'gracz-contact-api.onrender.com','content-type':'application/json'},
 socket:{remoteAddress:'198.51.100.42'},async *[Symbol.asyncIterator](){yield Buffer.from(JSON.stringify(body));}};
}
function res(){
 return {status:0,headers:{},payload:null,setHeader(k,v){this.headers[k]=v;},
 writeHead(status,headers){this.status=status;Object.assign(this.headers,headers);},
 end(body){if(body)this.payload=JSON.parse(body);}};
}
test('Mobile bridge is disabled unless operator confirms Free plan',async()=>{
 let calls=0;
 const handle=createGomokuAiChatRoute({apiKey:'mock',mobileFreeConfirmed:false,fetchImpl:async()=>{calls++;throw Error('must not call');}});
 const r=res();await handle(req(),r,url('szachy'));
 assert.equal(r.status,503);assert.equal(r.payload.error.code,'AI_FREE_NOT_CONFIRMED');assert.equal(calls,0);
});
test('Approved origins, preflight and all three games; attacker rejected; no cookies',async()=>{
 let calls=0;
 const handle=createGomokuAiChatRoute({apiKey:'mock',mobileFreeConfirmed:true,fetchImpl:async(_url,options)=>{
  calls++;assert.equal(options.headers.Authorization,'Bearer mock');
  return {ok:true,json:async()=>({choices:[{message:{content:'Witaj!'}}]})};
 }});
 for(const game of ['szachy','warcaby','gomoku']){
  const pre=res();await handle(req('OPTIONS'),pre,url(game));
  assert.equal(pre.status,204);assert.equal(pre.headers['Access-Control-Allow-Origin'],origin);
  const post=res();await handle(req(),post,url(game));
  assert.equal(post.status,200);assert.equal(post.payload.answer,'Witaj!');
  assert.equal(post.headers['Access-Control-Allow-Credentials'],undefined);
 }
 const rejected=res();await handle(req('POST','https://attacker.invalid'),rejected,url('szachy'));
 assert.equal(rejected.status,403);assert.equal(calls,3);
});
test('Mobile chat shares server request caps and returns provider quota error',async()=>{
 let calls=0;
 const handle=createGomokuAiChatRoute({apiKey:'mock',mobileFreeConfirmed:true,fetchImpl:async()=>{calls++;return {ok:false,status:429};}});
 const r=res();await handle(req(),r,url('szachy'));
 assert.equal(r.status,429);assert.equal(r.payload.error.code,'AI_PROVIDER_LIMIT');
 for(let i=0;i<9;i++)await handle(req(),res(),url('gomoku'));
 const capped=res();await handle(req(),capped,url('warcaby'));
 assert.equal(capped.status,429);assert.equal(capped.payload.error.code,'AI_LIMIT');assert.equal(calls,10);
});

test('Conversation cap uses actual completion usage, clamps final request, blocks more calls and permits new chat',async()=>{
 const caps=[];
 const handle=createGomokuAiChatRoute({apiKey:'mock',mobileFreeConfirmed:true,fetchImpl:async(_url,options)=>{
  const cap=JSON.parse(options.body).max_completion_tokens;caps.push(cap);
  return {ok:true,json:async()=>({usage:{completion_tokens:cap},choices:[{message:{content:'Odpowiedź'}}]})};
 }});
 const id='12345678-1234-4234-8234-123456789abc';
 for(let i=0;i<5;i++){
  const r=res();await handle(req('POST',origin,{message:'Test',conversationId:id}),r,url('szachy'));
  assert.equal(r.status,200);assert.equal(r.payload.conversationExhausted,i===4);
  assert.equal(r.payload.remainingCompletionTokens,Math.max(0,4000-(i+1)*850));
 }
 assert.deepEqual(caps,[850,850,850,850,600]);
 const blocked=res();await handle(req('POST',origin,{message:'Test',conversationId:id}),blocked,url('szachy'));
 assert.equal(blocked.status,429);assert.equal(blocked.payload.error.code,'AI_CONVERSATION_LIMIT');assert.equal(caps.length,5);
 const fresh=res();await handle(req('POST',origin,{message:'Test',conversationId:'22345678-1234-4234-8234-123456789abc'}),fresh,url('szachy'));
 assert.equal(fresh.status,200);assert.equal(fresh.payload.remainingCompletionTokens,3150);
});
test('Actual usage below reserved maximum restores unused tokens; missing usage is conservatively reserved',async()=>{
 let count=0;
 const handle=createGomokuAiChatRoute({apiKey:'mock',mobileFreeConfirmed:true,fetchImpl:async()=>({
  ok:true,json:async()=>({...(++count===1?{usage:{completion_tokens:100}}:{}),choices:[{message:{content:'OK'}}]})
 })});
 const body={message:'Test',conversationId:'32345678-1234-4234-8234-123456789abc'};
 const a=res();await handle(req('POST',origin,body),a,url('gomoku'));assert.equal(a.payload.remainingCompletionTokens,3900);
 const b=res();await handle(req('POST',origin,body),b,url('gomoku'));assert.equal(b.payload.remainingCompletionTokens,3050);
});
