
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
import { chromium } from 'playwright-core';
const HTML_DIR = path.resolve(import.meta.dirname, '..', 'html');
const MIME = { '.html':'text/html;charset=utf-8', '.js':'text/javascript;charset=utf-8', '.css':'text/css;charset=utf-8', '.json':'application/json;charset=utf-8' };
const srv = http.createServer((req,res)=>{ const u=decodeURIComponent((req.url||'/').split('?')[0]); const f=path.join(HTML_DIR, u==='/'?'index.html':u);
  fs.readFile(f,(e,b)=>{ if(e){res.writeHead(404);res.end('nf');return;} res.writeHead(200,{'content-type':MIME[path.extname(f)]||'application/octet-stream'}); res.end(b); }); });
await new Promise(r=>srv.listen(0,'127.0.0.1',r));
const port=srv.address().port;
const b = await chromium.launch({ executablePath:'/usr/bin/google-chrome', args:['--no-sandbox','--disable-dev-shm-usage','--font-render-hinting=none','--force-color-profile=srgb'] });
const p = await b.newPage({ viewport:{width:1920,height:1080}, deviceScaleFactor:1 });
await p.goto('http://127.0.0.1:'+port+'/index.html');
await p.waitForFunction('window.__ready===true',null,{timeout:30000});
const cdp = await p.context().newCDPSession(p);
const dir = path.resolve(import.meta.dirname,'.lossless'); fs.mkdirSync(dir,{recursive:true});
for (const t of [0, 63000, 144000]) {
  await p.evaluate((tt)=>window.__seek(tt),t);
  await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(1)))));
  const fast = Buffer.from((await cdp.send('Page.captureScreenshot',{format:'png',optimizeForSpeed:true,captureBeyondViewport:false})).data,'base64');
  const slow = Buffer.from((await cdp.send('Page.captureScreenshot',{format:'png',captureBeyondViewport:false})).data,'base64');
  fs.writeFileSync(path.join(dir,'fast_'+t+'.png'), fast);
  fs.writeFileSync(path.join(dir,'slow_'+t+'.png'), slow);
  console.log('t='+t, 'fast='+fast.length, 'slow='+slow.length);
}
await b.close(); srv.close();
