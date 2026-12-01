/* eslint-disable @typescript-eslint/no-require-imports -- Isolate network and LiveKit while exercising the real connection code. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

function fixture({payload={token:'test-token',url:'wss://media.example.org'},response,connect}={}) {
  const rooms=[];
  const requests=[];
  class Room {
    constructor(){this.disconnections=0;rooms.push(this);}
    on(){return this;}
    async connect(url,token){this.address=url;this.token=token;await connect?.();}
    async disconnect(){this.disconnections++;}
  }
  const filename=path.resolve(__dirname,'../src/lib/webrtc/mediaManager.ts');
  const code=ts.transpileModule(fs.readFileSync(filename,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText;
  const fixtureModule={exports:{}};
  vm.runInNewContext(`(function(require,module,exports){${code}\n})`,{
    process:{env:{NEXT_PUBLIC_API_URL:'https://api.example.org/'}},location:{protocol:'https:'},AbortController,URL,
    fetch:async(url,options)=>{requests.push({url,options});return response || {ok:true,json:async()=>payload};},
  })(name=>name==='livekit-client'?{Room,RoomEvent:{TrackSubscribed:'subscribed'}}:{authHeaders:()=>({Authorization:'Bearer test-only'})},fixtureModule,fixtureModule.exports);
  return {manager:new fixtureModule.exports.MediaManager(),rooms,requests};
}

test('lecture uses the backend LiveKit address and authorised token instead of localhost',async()=>{
  const f=fixture();
  await f.manager.connect('session','lecturer',true);
  assert.equal(f.rooms[0].address,'wss://media.example.org');
  assert.equal(f.rooms[0].token,'test-token');
  assert.equal(f.requests[0].url,'https://api.example.org/api/sessions/session/rtc-token?identity=lecturer&instructor=true');
  assert.equal(f.requests[0].options.headers.Authorization,'Bearer test-only');
});

test('missing or insecure production media configuration reports an actionable error',async()=>{
  for(const payload of [{token:'t'},{token:'t',url:'ws://localhost:7880'}]) {
    const f=fixture({payload});
    await assert.rejects(f.manager.connect('s','student',false),/not configured|secure LiveKit/);
    assert.equal(f.rooms.length,0);
  }
});

test('server access errors survive instead of being replaced with a generic error',async()=>{
  const f=fixture({response:{ok:false,json:async()=>({detail:'Session is unavailable'})}});
  await assert.rejects(f.manager.connect('s','student',false),/Session is unavailable/);
});

test('a connection completed after unmount is disconnected and cannot leak camera access',async()=>{
  let complete;
  const f=fixture({connect:()=>new Promise(resolve=>{complete=resolve;})});
  const pending=f.manager.connect('s','lecturer',true);
  await new Promise(resolve=>setImmediate(resolve));
  f.manager.disconnect();complete();
  await assert.rejects(pending,/cancelled/);
  assert.ok(f.rooms[0].disconnections>=1);
  assert.equal(f.requests[0].options.signal.aborted,true);
});
