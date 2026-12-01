import {test,expect} from '@playwright/test';
import {readFileSync,mkdirSync} from 'node:fs';
import {resolve} from 'node:path';
import {createRequire} from 'node:module';
const require=createRequire(resolve('package.json'));
const bundle=resolve('test-results/media-fixture/lecture.js');
test.beforeAll(async()=>{
  mkdirSync(resolve('test-results/media-fixture'),{recursive:true});
  const {webpack}=require('next/dist/compiled/webpack/webpack');
  await new Promise<void>((done,reject)=>webpack({mode:'development',devtool:false,entry:resolve('e2e/fixtures/lecture-harness.jsx'),
    output:{path:resolve('test-results/media-fixture'),filename:'lecture.js'},
    resolve:{extensions:['.tsx','.ts','.jsx','.js'],alias:{'@':resolve('src'),'livekit-client':resolve('e2e/fixtures/livekit-fixture.js')}},
    module:{rules:[{test:/\.[jt]sx?$/,exclude:/node_modules/,use:resolve('e2e/fixtures/typescript-loader.cjs')}]},
    plugins:[new webpack.DefinePlugin({'process.env.NEXT_PUBLIC_API_URL':JSON.stringify('http://localhost:8000')})],
  },(error: Error,stats: {hasErrors:()=>boolean;toString:()=>string})=>error?reject(error):stats.hasErrors()?reject(new Error(stats.toString())):done()));
});
async function openFixture(page:import('@playwright/test').Page,role:string){
  await page.route('**/__media_test*',route=>route.fulfill({contentType:'text/html',body:'<main id="root"></main><script src="/__media_fixture.js"></script>'}));
  await page.route('**/__media_fixture.js',route=>route.fulfill({contentType:'text/javascript',body:readFileSync(bundle)}));
  await page.route('**/api/sessions/media-test/rtc-token?*',route=>route.fulfill({json:{token:'controlled-test-token',url:'wss://fixture.example.org'}}));
  await page.goto(`/__media_test?role=${role}`);
}
test('lecturer connection starts video, camera toggles and screen-share switches back cleanly',async({page})=>{
  await openFixture(page,'instructor');
  await page.getByRole('button',{name:'Connect broadcast',exact:true}).click();
  const video=page.getByLabel('Lecture video',{exact:true});
  await expect.poll(()=>video.evaluate((v:HTMLVideoElement)=>v.videoWidth)).toBeGreaterThan(0);
  await expect(page.getByRole('button',{name:'Stop video',exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Stop video',exact:true}).click();
  await expect(video).toHaveCount(0);
  await expect(page.getByText('Camera is off.',{exact:false})).toBeVisible();
  await page.getByRole('button',{name:'Enable camera',exact:true}).click();
  await page.getByRole('button',{name:'Share slides / screen',exact:true}).click();
  await expect.poll(()=>video.evaluate((v:HTMLVideoElement)=>(v.srcObject as MediaStream)?.getVideoTracks().length)).toBe(1);
  await page.getByRole('button',{name:'Stop sharing',exact:true}).click();
  await expect.poll(()=>video.evaluate((v:HTMLVideoElement)=>v.videoWidth)).toBeGreaterThan(0);
  await page.getByRole('button',{name:'Disconnect media',exact:true}).click();
  await expect(page.getByRole('button',{name:'Connect broadcast',exact:true})).toBeVisible();
});
test('student receives video, handles lecturer mute/unmute and recovers from disconnect',async({page})=>{
  await openFixture(page,'student');
  await page.getByRole('button',{name:'Join lecture audio and video',exact:true}).click();
  const video=page.getByLabel('Lecture video',{exact:true});
  await expect.poll(()=>video.evaluate((v:HTMLVideoElement)=>v.videoWidth)).toBeGreaterThan(0);
  await expect(page.getByRole('button',{name:'Stop video',exact:true})).toHaveCount(0);
  await page.evaluate('window.mediaFixture.muteRemote(true)');
  await expect(video).toHaveCount(0);
  await page.evaluate('window.mediaFixture.muteRemote(false)');
  await expect.poll(()=>video.evaluate((v:HTMLVideoElement)=>v.videoWidth)).toBeGreaterThan(0);
  await page.evaluate('window.mediaFixture.disconnect()');
  await expect(page.getByRole('alert')).toContainText('disconnected');
  await page.getByRole('button',{name:'Join lecture audio and video',exact:true}).click();
  await expect.poll(()=>video.evaluate((v:HTMLVideoElement)=>v.videoWidth)).toBeGreaterThan(0);
});
test('camera permission failure keeps broadcast controls available for retry',async({page})=>{
  await openFixture(page,'instructor');
  await page.evaluate('window.denyCamera=true');
  await page.getByRole('button',{name:'Connect broadcast',exact:true}).click();
  await expect(page.getByRole('alert')).toContainText('Allow camera access');
  await expect(page.getByRole('button',{name:'Enable camera',exact:true})).toBeEnabled();
  await page.evaluate('window.denyCamera=false');
  await page.getByRole('button',{name:'Enable camera',exact:true}).click();
  await expect.poll(()=>page.getByLabel('Lecture video',{exact:true}).evaluate((v:HTMLVideoElement)=>v.videoWidth)).toBeGreaterThan(0);
});

test('blocked autoplay exposes a working play button instead of a blank video',async({page})=>{
  await openFixture(page,'student');
  await page.evaluate(()=>{
    const original=HTMLMediaElement.prototype.play;
    let blocked=true;
    HTMLMediaElement.prototype.play=function(){
      if(this instanceof HTMLVideoElement && blocked){blocked=false;this.autoplay=false;this.pause();return Promise.reject(new DOMException('Playback requires a gesture','NotAllowedError'));}
      return original.call(this);
    };
  });
  await page.getByRole('button',{name:'Join lecture audio and video',exact:true}).click();
  await page.getByRole('button',{name:'Play lecture video',exact:true}).click();
  await expect.poll(()=>page.getByLabel('Lecture video',{exact:true}).evaluate((v:HTMLVideoElement)=>v.videoWidth)).toBeGreaterThan(0);
});

test('media authentication errors are visible and can be retried',async({page})=>{
  await openFixture(page,'student');
  await page.route('**/api/sessions/media-test/rtc-token?*',route=>route.fulfill({status:403,json:{detail:'Student access required'}}));
  await page.getByRole('button',{name:'Join lecture audio and video',exact:true}).click();
  await expect(page.getByRole('alert')).toHaveText('Student access required');
  await expect(page.getByRole('button',{name:'Join lecture audio and video',exact:true})).toBeEnabled();
});
