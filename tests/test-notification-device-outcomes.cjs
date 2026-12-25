const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {webcrypto,createECDH,randomBytes}=require('node:crypto');
test('les tests Apple et Google enregistrent le résultat sans annoncer une réception prouvée',async()=>{
  const previousFetch=globalThis.fetch,previousDeno=globalThis.Deno;
  let handler,current,attempts=0;
  const uid='11111111-1111-4111-8111-111111111111';
  const keys=await webcrypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']);
  const vapid={public_key:Buffer.from(await webcrypto.subtle.exportKey('raw',keys.publicKey)).toString('base64url'),
    private_jwk:await webcrypto.subtle.exportKey('jwk',keys.privateKey)};
  const device=createECDH('prime256v1');device.generateKeys();
  const auth=randomBytes(16).toString('base64url');
  const ece=(await import('../supabase/functions/agai-notifications/vendor/http-ece.mjs')).default;
  globalThis.Deno={env:{get:k=>({SUPABASE_URL:'https://fixture.invalid',SUPABASE_ANON_KEY:'fixture-public',SUPABASE_SERVICE_ROLE_KEY:'fixture-service'})[k]||''},serve:fn=>{handler=fn;}};
  globalThis.fetch=async(url,init={})=>{
    const u=new URL(url),method=init.method||'GET';
    if(u.hostname!=='fixture.invalid'){
      assert.equal(url,current.endpoint);attempts++;
      assert.match(init.headers.Authorization,/^vapid t=/);
      assert.equal(init.headers['Content-Encoding'],'aes128gcm');
      assert.deepEqual(JSON.parse(ece.decrypt(Buffer.from(init.body),{
        version:'aes128gcm',privateKey:device,authSecret:auth}).toString()),{v:1,type:'device_test'});
      if(current.http===0)throw Error('Network fixture');
      return new Response(null,{status:current.http});
    }
    if(u.pathname==='/auth/v1/user')return new Response(JSON.stringify({id:uid}));
    if(u.pathname.endsWith('/rpc/agai_notification_actor'))return new Response(JSON.stringify({can_login:true,login:'agent.test',caserne_id:'CIS05'}));
    if(u.pathname.endsWith('/agai_notification_vapid_keys'))return new Response(JSON.stringify([vapid]));
    if(u.pathname.endsWith('/agai_notification_subscriptions')){
      assert.equal(u.searchParams.get('user_id'),'eq.'+uid);
      assert.equal(u.searchParams.get('endpoint'),'eq.'+current.endpoint);
      if(method==='PATCH'){Object.assign(current,JSON.parse(init.body));return new Response(null,{status:204});}
      if(method==='DELETE'){current.deleted=true;return new Response(null,{status:204});}
      return new Response(JSON.stringify(current.deleted?[]:[current]));
    }
    throw Error('Unexpected database URL '+u.pathname);
  };
  try{
    await import('../supabase/functions/agai-notifications/index.mjs?device-observability');
    for(const provider of ['https://web.push.apple.com','https://fcm.googleapis.com']){
      for(const status of [201,202,403,410,0]){
        current={endpoint:provider+'/push/fixture-123456789012345678901234567890',http:status,
          p256dh:device.getPublicKey().toString('base64url'),auth_secret:auth,
          test_requested_at:null,last_delivery_status:null};
        const response=await handler(new Request('https://fixture.invalid/functions/v1/agai-notifications',{
          method:'POST',headers:{Authorization:'Bearer fixture-session','Content-Type':'application/json'},
          body:JSON.stringify({action:'test',endpoint:current.endpoint})}));
        const body=await response.json();
        assert.equal(response.status,[201,202].includes(status)?200:502);
        assert.equal(body.sent,[201,202].includes(status));
        assert.equal(current.last_delivery_status,[201,202].includes(status)?'accepted':'http-'+status);
        assert.ok(current.last_delivery_at);
        assert.equal(current.deleted===true,status===410);
        if(status===201){
          const again=await handler(new Request('https://fixture.invalid/',{method:'POST',
            headers:{Authorization:'Bearer fixture-session','Content-Type':'application/json'},
            body:JSON.stringify({action:'test',endpoint:current.endpoint})}));
          assert.equal(again.status,429);
        }
      }
    }
    assert.equal(attempts,10);
    const ui=fs.readFileSync(path.join(__dirname,'../modules/33-notifications-js.js'),'utf8');
    assert.ok(ui.includes('Test accepté par le service. Vérifiez la notification sur cet appareil.'));
    assert.doesNotMatch(ui,/Notification de test envoyée à cet appareil/);
  }finally{globalThis.fetch=previousFetch;if(previousDeno)globalThis.Deno=previousDeno;else delete globalThis.Deno;}
});
