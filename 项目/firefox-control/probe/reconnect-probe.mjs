// Probe 2: reconnect to the ALREADY RUNNING Firefox and grab a screenshot.
// Proves the persistent-session loop: connect -> session -> act -> disconnect, browser survives.
import net from 'node:net';
import fs from 'node:fs';

const PORT = 2828;

function connect() {
  return new Promise((resolve, reject) => {
    const sock = net.connect({ host: '127.0.0.1', port: PORT });
    sock.once('connect', () => resolve(sock));
    sock.once('error', reject);
  });
}

class Marionette {
  constructor(sock) {
    this.sock = sock;
    this.buf = Buffer.alloc(0);
    this.waiters = [];
    this.nextId = 1;
    sock.on('data', (d) => { this.buf = Buffer.concat([this.buf, d]); this.pump(); });
  }
  pump() {
    for (;;) {
      const colon = this.buf.indexOf(0x3a);
      if (colon < 0) return;
      const len = parseInt(this.buf.subarray(0, colon).toString(), 10);
      if (!Number.isFinite(len) || this.buf.length < colon + 1 + len) return;
      const body = this.buf.subarray(colon + 1, colon + 1 + len).toString();
      this.buf = this.buf.subarray(colon + 1 + len);
      const w = this.waiters.shift();
      if (w) w(JSON.parse(body));
    }
  }
  read() { return new Promise((r) => this.waiters.push(r)); }
  async send(name, params = {}) {
    const id = this.nextId++;
    const payload = JSON.stringify([0, id, name, params]);
    this.sock.write(`${Buffer.byteLength(payload)}:${payload}`);
    const reply = await this.read();
    const [type, rid, err, res] = reply;
    if (err) throw new Error(`${name} failed: ${JSON.stringify(err)}`);
    return res;
  }
}

const sock = await connect();
const mc = new Marionette(sock);
console.log('HANDSHAKE:', JSON.stringify(await mc.read()));

const session = await mc.send('WebDriver:NewSession', { capabilities: {} });
console.log('NEWSESSION:', session.sessionId);

console.log('URL:', (await mc.send('WebDriver:GetCurrentURL', {})).value);
console.log('TITLE:', (await mc.send('WebDriver:GetTitle', {})).value);

const res = await mc.send('WebDriver:TakeScreenshot', { full: false, hash: false });
const b64 = res.value;
fs.writeFileSync('/home/lancetfish/Documents/deepseek-harness/default-workspace/firefox-control/probe/shot.png', Buffer.from(b64, 'base64'));
console.log('SCREENSHOT bytes=', Buffer.from(b64, 'base64').length);

// Find the page body text to prove element queries work.
const el = await mc.send('WebDriver:FindElement', { using: 'css selector', value: 'h1' });
console.log('FIND h1 ->', JSON.stringify(el));
const txt = await mc.send('WebDriver:GetElementText', { id: el['element-6066-11e4-a52e-4f735466cecf'] });
console.log('H1 TEXT:', JSON.stringify(txt));

// Disconnect WITHOUT DeleteSession / quit -> browser must stay alive.
sock.destroy();
console.log('disconnected (no quit sent)');
process.exit(0);
