import assert from 'node:assert/strict';
import {createECDH,randomBytes} from 'node:crypto';
import {Buffer} from 'node:buffer';
import ece from '../../supabase/functions/agai-notifications/vendor/http-ece.mjs';
import {webPushExample} from '../fixtures/web-push-rfc8291.mjs';
const originalServe=Deno.serve;
Deno.serve=()=>{};
const {sendPush}=await import('../../supabase/functions/agai-notifications/index.mjs');
Deno.serve=originalServe;
Deno.test('Deno Node compatibility: published Web Push example',()=>{
  const receiver=createECDH('prime256v1');receiver.setPrivateKey(Buffer.from(webPushExample.receiverPrivate,'base64url'));
  assert.equal(ece.decrypt(Buffer.from(webPushExample.body,'base64url'),{
    version:'aes128gcm',privateKey:receiver,authSecret:webPushExample.authSecret}).toString(),webPushExample.plaintext);
});
Deno.test('Deno sends encrypted motifs using existing VAPID keys and fictitious Apple/Google devices',async()=>{
  const originalFetch=globalThis.fetch;
  const receiver=createECDH('prime256v1');receiver.generateKeys();
  const auth=randomBytes(16).toString('base64url');
  const signing=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']);
  const keys={public_key:Buffer.from(await crypto.subtle.exportKey('raw',signing.publicKey)).toString('base64url'),
    private_jwk:await crypto.subtle.exportKey('jwk',signing.privateKey)};
  try{
    for(const provider of ['https://web.push.apple.com','https://fcm.googleapis.com']){
      const endpoint=provider+'/push/fictitious-local-only-no-external-network';
      globalThis.fetch=async(url,init)=>{
        assert.equal(url,endpoint);assert.equal(init.headers['Content-Encoding'],'aes128gcm');
        assert.deepEqual(JSON.parse(ece.decrypt(Buffer.from(init.body),{
          version:'aes128gcm',privateKey:receiver,authSecret:auth}).toString()),{v:1,type:'piquet_validation_reminder',eventId:42});
        return new Response(null,{status:201});
      };
      assert.equal(await sendPush({endpoint,p256dh:receiver.getPublicKey().toString('base64url'),auth_secret:auth},keys,'piquet_validation_reminder',42),201);
    }
  }finally{globalThis.fetch=originalFetch;}
});
