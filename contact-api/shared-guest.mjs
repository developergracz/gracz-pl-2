import { fileURLToPath } from 'node:url';

const RELEASE = new URL('../guest-v11/', import.meta.url);
const unavailable = res => res.writeHead(503, {'cache-control':'no-store'}).end();
const guestHost = req => ['graj.gracz.pl','graj.gracz.pl:443'].includes(req.headers.host);
const guestPath = req => typeof req.url === 'string' && req.url.startsWith('/api/guest/');

// No new public listener. Contact remains independent from guest startup failure.
// Same-service OS isolation is NOT guaranteed by an environment allowlist.
export function mountSharedGuest({server, env=process.env, loadRelease=defaultRelease, logger=console}) {
  if (env.GRACZ_SHARED_GUEST_ENABLED !== '1') return {start:async()=>{},close:async()=>{}};
  const requests=server.listeners('request'), upgrades=server.listeners('upgrade');
  if(requests.length!==1 || upgrades.length!==1) throw Error('SHARED_GUEST_LISTENER_CONTRACT');
  server.removeListener('request',requests[0]);
  server.removeListener('upgrade',upgrades[0]);
  let dispatcher, profiles, disconnect, stopping=false, ready=false, starting, timer;
  let activeHttp=0, activeWs=0, checking=false;
  const sockets=new Set();
  server.on('request',(req,res)=>{
    if(!guestHost(req)) {
      if(guestPath(req)) return res.writeHead(404).end();
      return requests[0].call(server,req,res);
    }
    if(!ready || stopping || !dispatcher) return unavailable(res);
    if(activeHttp>=8) return res.writeHead(429,{'cache-control':'no-store'}).end();
    activeHttp++;
    res.once('close',()=>activeHttp--);
    return dispatcher.request(req,res);
  });
  server.on('upgrade',(req,socket,head)=>{
    if(!guestHost(req)) {
      if(guestPath(req)) return socket.destroy();
      return upgrades[0].call(server,req,socket,head);
    }
    if(!ready || stopping || !dispatcher || activeWs>=32) return socket.destroy();
    activeWs++;
    sockets.add(socket);
    socket.once('close',()=>{activeWs--;sockets.delete(socket);});
    return dispatcher.upgrade(req,socket,head);
  });
  async function check() {
    if(stopping || checking || !profiles) return;
    checking=true;
    try{ready=(await profiles.ready())===true && !stopping;}
    catch{ready=false;}
    finally{checking=false;}
  }
  async function launch(){
    try{
      const release=await loadRelease();
      if(stopping)return;
      // Do not hand Contact API credentials, Resend secrets or other service
      // variables to the guest supervisor. Workers further filter their env.
      const allowed=Object.fromEntries(Object.entries(env).filter(([k])=>
        /^(RENDER|RENDER_SERVICE_ID|GRACZ_ENV|GRACZ_SERVICE_VERSION|GRACZ_GUEST_(DB_PROFILE|ORIGIN|PROXY_MODE|RENDER_PEERS|RENDER_EDGE_CIDRS|RENDER_INTERNAL_CIDRS|HMAC_KEY|READY_TIMEOUT_MS|PLATFORM_PORT|GATEWAY_PORT)|GRACZ_DB_(PLATFORM_API_URL|GAME_RUNTIME_URL|MAX_CONNECTIONS|SYSTEM_RESERVED_CONNECTIONS|OPERATOR_RESERVE_CONNECTIONS|MIGRATION_ALLOWANCE_CONNECTIONS))$/.test(k)));
      if(allowed.GRACZ_GUEST_DB_PROFILE!=='r4-shared-v11' || allowed.GRACZ_ENV!=='production')
        throw Error('SHARED_GUEST_PROFILE_REQUIRED');
      profiles=await release.startGuestProfiles(allowed);
      if(stopping){await profiles.stop();profiles=undefined;return;}
      const mounted=release.createGuestIngress(profiles,release.assets);
      disconnect=mounted.disconnect;
      dispatcher=release.createSharedGuestDispatcher({guestIngress:mounted.ingress,
        contactRequest:requests[0].bind(server),contactUpgrade:upgrades[0].bind(server),ready:()=>ready&&!stopping});
      for(const child of profiles.children) child.once('exit',()=>{ready=false;});
      await check();
      timer=setInterval(()=>void check(),5000);timer.unref();
    }catch{
      ready=false;
      disconnect?.();
      if(profiles) await profiles.stop().catch(()=>{});
      profiles=undefined;
      logger.error('SHARED_GUEST_START_HOLD');
    }
  }
  return {
    start(){if(!starting&&!stopping) starting=launch();return starting??Promise.resolve();},
    async close(){stopping=true;ready=false;clearInterval(timer);disconnect?.();
      for(const socket of sockets) socket.destroy();
      await starting;
      if(profiles)await profiles.stop();
    },
  };
}

async function defaultRelease(){
  const serving=await import(new URL('tooling/serving/guest-profiles.mjs',RELEASE));
  const dispatch=await import(new URL('tooling/serving/guest-shared-dispatch.mjs',RELEASE));
  return {...serving,...dispatch,assets:fileURLToPath(new URL('apps/web/out/',RELEASE))};
}
