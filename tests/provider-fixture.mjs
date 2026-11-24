import assert from 'node:assert/strict';
export const fixture = {FIREBASE_API_KEY:'fixture-key',FIREBASE_PROJECT_ID:'vaultbrief-fixture',
    FIREBASE_APP_ID:'1:123456789:web:abcdef1234567890',FIREBASE_AUTH_DOMAIN:'vaultbrief-fixture.firebaseapp.com',
    FIREBASE_MESSAGING_SENDER_ID:'123456789',FIREBASE_APPCHECK_DEBUG_TOKEN:'fixture-debug-token',FIREBASE_ALLOW_CLOUD:'true'};
const token = Buffer.from(JSON.stringify({alg:'none',typ:'JWT'})).toString('base64url')+'.'+
    Buffer.from(JSON.stringify({sub:'test-user',user_id:'test-user',iat:Math.floor(Date.now()/1000),exp:Math.floor(Date.now()/1000)+3600})).toString('base64url')+'.x';
export function providerReply(url, requestBody, modelBodies) {
  const u = new URL(url);
    if (u.hostname === 'firebaseappcheck.googleapis.com') return {token:'fixture-appcheck-token',ttl:'3600s'};
    if (u.hostname === 'identitytoolkit.googleapis.com') return {localId:'test-user',idToken:token,refreshToken:'fixture-refresh',expiresIn:'3600',users:[{localId:'test-user'}]};
    if (u.hostname === 'firebaseinstallations.googleapis.com') return {fid:'c123456789123456789123',refreshToken:'fixture-refresh',authToken:{token:'fixture-installation',expiresIn:'604800s'}};
    if (u.hostname === 'firebaseremoteconfig.googleapis.com') return {state:'NO_CHANGE',entries:{}};
    if (u.hostname === 'firebasevertexai.googleapis.com' && u.pathname.includes(':generateContent')) {
      const envelope = JSON.parse(JSON.parse(requestBody).contents[0].parts[0].text);
      assert.ok(envelope.document.includes('['),'Expected a masked SDK input');
      modelBodies.push({kind:envelope.kind,body:requestBody});
      return {candidates:[{index:0,content:{role:'model',parts:[{text:JSON.stringify({summary:'Fixture model reviewed the masked document.',clauses:[]})}]},finishReason:'STOP'}]};
    }

  throw Error('Unexpected provider fixture destination: '+u.hostname+u.pathname);
}
