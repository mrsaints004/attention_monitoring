import {defineConfig} from '@playwright/test';
import {existsSync} from 'node:fs';
const chrome='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const browserPath=process.env.ATTENTION_BROWSER_PATH || (existsSync(chrome)?chrome:undefined);
export default defineConfig({
  testDir:'./e2e',testMatch:['media.spec.ts','camera-startup.spec.ts'],timeout:45000,workers:1,reporter:'list',
  outputDir:'test-results/media',
  use:{baseURL:'http://localhost:3018',permissions:['camera'],
    launchOptions:{...(browserPath?{executablePath:browserPath}:{}),args:['--use-fake-device-for-media-stream']}},
  webServer:{command:'npm run start -- --hostname 127.0.0.1 --port 3018',url:'http://localhost:3018',reuseExistingServer:!process.env.CI},
});
