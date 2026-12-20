/**
 * Integration test for the firefox-control library.
 *
 * Runs entirely inside one bash call because the harness bash sandbox tears
 * down its transient systemd scope (and every process in it) when the call
 * returns. The plugin itself does not have that constraint.
 */
import fs from 'node:fs';
import path from 'node:path';
import { FirefoxManager } from '../plugin/lib/firefox.js';
import { Marionette } from '../plugin/lib/marionette.js';

const OUT = '/home/lancetfish/Documents/deepseek-harness/default-workspace/firefox-control/probe';
const PORT = 2829;
const results = [];
const check = (label, ok, detail = '') => {
  results.push({ label, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? ` — ${detail}` : ''}`);
};

const manager = new FirefoxManager({
  port: PORT,
  profileDir: '/tmp/ffc-test-profile',
  logFile: '/tmp/ffc-test-profile/firefox.log',
  windowSize: { width: 1280, height: 800 },
});
const mc = new Marionette({ port: PORT, timeoutMs: 30000, log: () => {} });
const unwrap = (r) => (r && typeof r === 'object' && !Array.isArray(r) && 'value' in r ? r.value : r);

try {
  // --- launch -----------------------------------------------------------
  const t0 = Date.now();
  const info = await manager.launch({});
  check('launch: Firefox started', info.launched === true, `pid ${info.pid} in ${Date.now() - t0} ms`);
  check('launch: executable resolved to real binary', /firefox$/.test(info.executable), info.executable);
  check('launch: marionette port open', await manager.isPortOpen(), `port ${PORT}`);

  // --- session ----------------------------------------------------------
  await mc.connect();
  check('session: NewSession established', typeof mc.sessionId === 'string' && mc.sessionId.length > 0, mc.sessionId);

  // --- navigation -------------------------------------------------------
  await mc.send('WebDriver:Navigate', { url: 'https://example.com/' });
  const title = unwrap(await mc.send('WebDriver:GetTitle', {}));
  const url = unwrap(await mc.send('WebDriver:GetCurrentURL', {}));
  check('navigate: title read back', title === 'Example Domain', JSON.stringify(title));
  check('navigate: url read back', String(url).includes('example.com'), url);

  // --- screenshot -------------------------------------------------------
  const shot = await mc.send('WebDriver:TakeScreenshot', { full: false, hash: false });
  const png = Buffer.from(unwrap(shot), 'base64');
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(path.join(OUT, 'it-example.png'), png);
  const isPng = png.readUInt32BE(0) === 0x89504e47;
  const w = png.readUInt32BE(16);
  const h = png.readUInt32BE(20);
  check('screenshot: valid PNG bytes', isPng && png.length > 1000, `${w}x${h}, ${png.length} bytes`);

  // --- element find + text ---------------------------------------------
  // example.com's current layout has no <h1>; use a paragraph.
  const el = await mc.send('WebDriver:FindElement', { using: 'css selector', value: 'p' });
  const eid = el['element-6066-11e4-a52e-4f735466cecf'] ?? el?.value?.['element-6066-11e4-a52e-4f735466cecf'];
  check('element: FindElement returns a reference', typeof eid === 'string', eid);
  const para = unwrap(await mc.send('WebDriver:GetElementText', { id: eid }));
  check('element: GetElementText', typeof para === 'string' && para.length > 10, JSON.stringify(String(para).slice(0, 60)));

  // --- execute script ---------------------------------------------------
  const scriptRes = unwrap(await mc.send('WebDriver:ExecuteScript', {
    script: 'return { href: location.href, links: document.querySelectorAll("a").length };',
    args: [],
  }));
  check('script: ExecuteScript returns JSON', scriptRes && scriptRes.links >= 1, JSON.stringify(scriptRes));

  // --- keyboard actions (Ctrl+L then Escape) ----------------------------
  await mc.send('WebDriver:PerformActions', {
    actions: [{
      type: 'key',
      id: 'keyboard',
      actions: [
        { type: 'keyDown', value: '\uE009' }, { type: 'keyDown', value: 'l' },
        { type: 'keyUp', value: 'l' }, { type: 'keyUp', value: '\uE009' },
        { type: 'keyDown', value: '\uE00C' }, { type: 'keyUp', value: '\uE00C' },
      ],
    }],
  });
  check('keys: PerformActions accepted (Ctrl+L, Escape)', true);

  // --- tabs -------------------------------------------------------------
  const before = unwrap(await mc.send('WebDriver:GetWindowHandles', {}));
  await mc.send('WebDriver:NewWindow', { type: 'tab' });
  const after = unwrap(await mc.send('WebDriver:GetWindowHandles', {}));
  check('tabs: NewWindow opened a tab', Array.isArray(after) && after.length === before.length + 1, `${before.length} -> ${after.length}`);
  const handles = unwrap(await mc.send('WebDriver:GetWindowHandles', {}));
  await mc.send('WebDriver:SwitchToWindow', { handle: handles[0] });
  const backTitle = unwrap(await mc.send('WebDriver:GetTitle', {}));
  check('tabs: SwitchToWindow restored the first tab', backTitle === 'Example Domain', JSON.stringify(backTitle));

  // --- form typing on a real page ---------------------------------------
  await mc.send('WebDriver:Navigate', { url: 'https://www.wikipedia.org/' });
  const input = await mc.send('WebDriver:FindElement', { using: 'css selector', value: '#searchInput' });
  const iid = input['element-6066-11e4-a52e-4f735466cecf'] ?? input?.value?.['element-6066-11e4-a52e-4f735466cecf'];
  await mc.send('WebDriver:ElementClear', { id: iid });
  await mc.send('WebDriver:ElementSendKeys', { id: iid, text: 'Firefox' });
  const typedValue = unwrap(await mc.send('WebDriver:ExecuteScript', {
    script: 'const el = document.querySelector("#searchInput"); return el ? el.value : null;',
    args: [],
  }));
  check('form: ElementSendKeys typed into a real input', typedValue === 'Firefox', JSON.stringify(typedValue));
  const shot2 = await mc.send('WebDriver:TakeScreenshot', { full: false, hash: false });
  fs.writeFileSync(path.join(OUT, 'it-wikipedia.png'), Buffer.from(unwrap(shot2), 'base64'));
  check('form: second screenshot captured', true);

  // --- persistence across client disconnect ------------------------------
  mc.disconnect();
  await new Promise((r) => setTimeout(r, 1200));
  check('persist: port still open after client disconnect', await manager.isPortOpen());

  // A brand-new client must be able to attach and keep the same page.
  const mc2 = new Marionette({ port: PORT, timeoutMs: 20000, log: () => {} });
  await mc2.connect();
  const url2 = unwrap(await mc2.send('WebDriver:GetCurrentURL', {}));
  check('persist: reattach sees the same page', String(url2).includes('wikipedia'), url2);
  const handles2 = unwrap(await mc2.send('WebDriver:GetWindowHandles', {}));
  check('persist: tabs survived the disconnect', Array.isArray(handles2) && handles2.length >= 1, `${handles2.length} tabs`);

  // --- Firefox must still be alive at the very end ----------------------
  let pidAlive = false;
  try { process.kill(info.pid, 0); pidAlive = true; } catch { pidAlive = false; }
  check('persist: Firefox process alive', pidAlive, `pid ${info.pid}`);
  check('persist: marker written', manager.readMarker()?.pid === info.pid, JSON.stringify(manager.readMarker()?.startedAt));
} catch (error) {
  check('unexpected error', false, `${error?.name}: ${error?.message}`);
  console.error(error);
} finally {
  const failed = results.filter((r) => !r.ok);
  console.log(`\n==== ${results.length - failed.length}/${results.length} checks passed ====`);
  fs.writeFileSync(path.join(OUT, 'integration-results.json'), JSON.stringify(results, null, 2));
  process.exit(failed.length === 0 ? 0 : 1);
}
