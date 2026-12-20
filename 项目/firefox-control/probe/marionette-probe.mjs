// Probe: can we drive system Firefox over its native Marionette protocol,
// with no geckodriver, and leave it running?
import net from 'node:net';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const PROFILE = '/home/lancetfish/Documents/deepseek-harness/default-workspace/firefox-control/probe/profile';
const PORT = 2828;
const FF = '/usr/lib64/firefox/firefox';

fs.mkdirSync(PROFILE, { recursive: true });
// Minimal profile marker so Firefox treats it as a complete profile.
fs.writeFileSync(path.join(PROFILE, 'user.js'),
  'user_pref("marionette.port", ' + PORT + ');\n' +
  'user_pref("browser.shell.checkDefaultBrowser", false);\n' +
  'user_pref("datareporting.policy.dataSubmissionEnabled", false);\n' +
  'user_pref("toolkit.telemetry.enabled", false);\n');

const child = spawn(FF, [
  '--marionette',
  '--no-remote',
  '--profile', PROFILE,
  'about:blank',
], { detached: true, stdio: 'ignore' });
child.unref();
console.log('spawned pid', child.pid);

function connect() {
  return new Promise((resolve, reject) => {
    const deadline = Date.now() + 45000;
    const tryOnce = () => {
      const sock = net.connect({ host: '127.0.0.1', port: PORT });
      sock.once('connect', () => resolve(sock));
      sock.once('error', () => {
        sock.destroy();
        if (Date.now() > deadline) reject(new Error('marionette port never opened'));
        else setTimeout(tryOnce, 400);
      });
    };
    tryOnce();
  });
}

class Marionette {
  constructor(sock) {
    this.sock = sock;
    this.buf = Buffer.alloc(0);
    this.waiters = [];
    this.nextId = 1;
    this.pending = new Map();
    sock.on('data', (d) => {
      this.buf = Buffer.concat([this.buf, d]);
      this.pump();
    });
  }
  pump() {
    for (;;) {
      const colon = this.buf.indexOf(0x3a);
      if (colon < 0) return;
      const len = parseInt(this.buf.subarray(0, colon).toString(), 10);
      if (!Number.isFinite(len)) return;
      if (this.buf.length < colon + 1 + len) return;
      const body = this.buf.subarray(colon + 1, colon + 1 + len).toString();
      this.buf = this.buf.subarray(colon + 1 + len);
      this.deliver(JSON.parse(body));
    }
  }
  deliver(msg) {
    const w = this.waiters.shift();
    if (w) w(msg);
    else console.log('[unsolicited]', JSON.stringify(msg).slice(0, 200));
  }
  read() {
    return new Promise((r) => this.waiters.push(r));
  }
  async send(name, params = {}) {
    const id = this.nextId++;
    const payload = JSON.stringify([0, id, name, params]);
    this.sock.write(`${Buffer.byteLength(payload)}:${payload}`);
    const reply = await this.read();
    return reply;
  }
}

const sock = await connect();
const mc = new Marionette(sock);
const hello = await mc.read();
console.log('HANDSHAKE:', JSON.stringify(hello));

const session = await mc.send('WebDriver:NewSession', { capabilities: {} });
console.log('NEWSESSION ok:', JSON.stringify(session).slice(0, 300));

await mc.send('WebDriver:Navigate', { url: 'https://example.com/' });
console.log('NAVIGATE ok');

const shot = await mc.send('WebDriver:TakeScreenshot', { full: false, hash: false });
const b64 = shot?.value ?? shot?.result?.value;
if (b64) {
  fs.writeFileSync('/home/lancetfish/Documents/deepseek-harness/default-workspace/firefox-control/probe/shot.png', Buffer.from(b64, 'base64'));
  console.log('SCREENSHOT saved, bytes=', Buffer.from(b64, 'base64').length);
} else {
  console.log('SCREENSHOT unexpected reply:', JSON.stringify(shot).slice(0, 300));
}

const title = await mc.send('WebDriver:GetTitle', {});
console.log('TITLE:', JSON.stringify(title));

console.log('--- deliberately NOT quitting: firefox should still be running ---');
process.exit(0);
