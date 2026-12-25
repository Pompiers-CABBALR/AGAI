const test=require('node:test');
const assert=require('node:assert/strict');
const {createECDH,randomBytes,webcrypto,createHash}=require('node:crypto');
const fs=require('node:fs');
const path=require('node:path');
test('le contenu Web Push respecte l’exemple public RFC 8291',async()=>{
  const {webPushExample:f}=await import('./fixtures/web-push-rfc8291.mjs');
  const ece=(await import('../supabase/functions/agai-notifications/vendor/http-ece.mjs')).default;
  const device=createECDH('prime256v1');device.setPrivateKey(Buffer.from(f.receiverPrivate,'base64url'));
  assert.equal(ece.decrypt(Buffer.from(f.body,'base64url'),{version:'aes128gcm',privateKey:device,authSecret:f.authSecret}).toString(),f.plaintext);
  const base=path.join(__dirname,'../supabase/functions/agai-notifications/vendor');
  const lock=JSON.parse(fs.readFileSync(path.join(base,'http-ece.lock.json'),'utf8'));
  assert.equal(createHash('sha256').update(fs.readFileSync(path.join(base,'http-ece.mjs'))).digest('hex'),lock.vendoredFileSha256);
});
test('les motifs sont chiffrés pour le bon appareil sans détails personnels ni nouveaux secrets serveur',async()=>{
  const previousDeno=globalThis.Deno,previousFetch=globalThis.fetch;
  globalThis.Deno={env:{get:()=>''},serve:()=>{}};
  try{
    const {sendPush,notificationPushPayload}=await import('../supabase/functions/agai-notifications/index.mjs');
    const ece=(await import('../supabase/functions/agai-notifications/vendor/http-ece.mjs')).default;
    const keys=await webcrypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']);
    const vapid={public_key:Buffer.from(await webcrypto.subtle.exportKey('raw',keys.publicKey)).toString('base64url'),
      private_jwk:await webcrypto.subtle.exportKey('jwk',keys.privateKey)};
    const device=createECDH('prime256v1');device.generateKeys();
    const auth=randomBytes(16).toString('base64url');
    let attempts=0;
    for(const provider of ['https://web.push.apple.com','https://fcm.googleapis.com']){
      const subscription={endpoint:provider+'/push/fictitious-local-fixture-only',p256dh:device.getPublicKey().toString('base64url'),auth_secret:auth};
      for(const type of ['dispo_reminder','week_validation_reminder','piquet_validation_reminder','common_event_reminder']){
        globalThis.fetch=async(url,init)=>{
          attempts++;assert.equal(url,subscription.endpoint);assert.equal(init.method,'POST');
          assert.equal(init.headers['Content-Encoding'],'aes128gcm');assert.ok(init.body.length<4096);
          assert.doesNotMatch(Buffer.from(init.body).toString(),new RegExp(type));
          assert.deepEqual(JSON.parse(ece.decrypt(Buffer.from(init.body),{version:'aes128gcm',privateKey:device,authSecret:auth}).toString()),{v:1,type,eventId:42});
          const token=init.headers.Authorization.match(/t=([^,]+)/)[1],parts=token.split('.');
          const claims=JSON.parse(Buffer.from(parts[1],'base64url'));
          assert.equal(claims.aud,provider);assert.ok(claims.exp>Date.now()/1000);
          assert.ok(await webcrypto.subtle.verify({name:'ECDSA',hash:'SHA-256'},keys.publicKey,Buffer.from(parts[2],'base64url'),Buffer.from(parts[0]+'.'+parts[1])));
          return new Response(null,{status:201});
        };
        assert.equal(await sendPush(subscription,vapid,type,42),201);
      }
    }
    assert.equal(attempts,8);
    assert.deepEqual(JSON.parse(notificationPushPayload('inconnu',-1)),{v:1,type:'generic'});
    await assert.rejects(sendPush({endpoint:'https://attacker.invalid/push/example'},vapid,'dispo_reminder'),/push_endpoint_invalid/);
    assert.equal(attempts,8);
  }finally{globalThis.fetch=previousFetch;if(previousDeno)globalThis.Deno=previousDeno;else delete globalThis.Deno;}
});
