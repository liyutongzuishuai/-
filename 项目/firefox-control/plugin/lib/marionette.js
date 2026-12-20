/**
 * Minimal Marionette client for Firefox.
 *
 * Firefox speaks the Marionette protocol natively (the same protocol
 * geckodriver proxies). Talking to it directly means the plugin needs **no
 * geckodriver, no Playwright, and no npm dependency at all** — just `node:net`.
 *
 * Protocol framing: `<byteLength>:<json>` where the payload is a 4-element
 * array `[type, messageId, error, result]`. The server opens the connection
 * with a bare handshake object such as
 * `{"applicationType":"gecko","marionetteProtocol":3}`.
 *
 * Deliberate design choice: this client NEVER sends `WebDriver:DeleteSession`
 * or `Marionette:Quit`. Dropping the socket leaves Firefox running, which is
 * the entire point of this plugin.
 */
import net from 'node:net';

export class MarionetteError extends Error {
  constructor(message, info = {}) {
    super(message);
    this.name = 'MarionetteError';
    this.command = info.command;
    this.status = info.status;
    this.stacktrace = info.stacktrace;
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export class Marionette {
  /**
   * @param {{host?: string, port?: number, timeoutMs?: number, connectTimeoutMs?: number, log?: (msg: string) => void}} options
   */
  constructor(options = {}) {
    this.host = options.host ?? '127.0.0.1';
    this.port = options.port ?? 2828;
    this.timeoutMs = options.timeoutMs ?? 30_000;
    this.connectTimeoutMs = options.connectTimeoutMs ?? 10_000;
    this.log = options.log ?? (() => {});

    this.socket = null;
    this.buffer = Buffer.alloc(0);
    this.waiters = [];
    this.nextId = 1;
    this.sessionId = null;
    this.handshake = null;
    this.connectPromise = null;
    /** Serializes commands: Marionette serves one session at a time. */
    this.queue = Promise.resolve();
    this.closed = false;
  }

  get connected() {
    return this.socket !== null && this.socket.destroyed === false;
  }

  /** Drop the transport without telling Firefox to quit. */
  disconnect() {
    if (this.socket) {
      this.socket.removeAllListeners();
      this.socket.destroy();
    }
    this.socket = null;
    this.sessionId = null;
    this.buffer = Buffer.alloc(0);
    const pending = this.waiters.splice(0);
    for (const w of pending) w.reject(new MarionetteError('Marionette connection closed'));
  }

  /** Permanently release this client (used only on plugin unload, never to quit Firefox). */
  dispose() {
    this.closed = true;
    this.disconnect();
  }

  async connect() {
    if (this.closed) throw new MarionetteError('Marionette client was disposed');
    if (this.connected && this.sessionId) return;
    if (this.connectPromise) return this.connectPromise;

    this.connectPromise = (async () => {
      if (!this.connected) {
        this.socket = await this.#openSocket();
        this.buffer = Buffer.alloc(0);
        this.#attach(this.socket);
        this.handshake = await this.#readFrame(this.connectTimeoutMs);
        this.log(`handshake: ${JSON.stringify(this.handshake)}`);
      }
      if (!this.sessionId) await this.#newSession();
    })().finally(() => {
      this.connectPromise = null;
    });

    return this.connectPromise;
  }

  #openSocket() {
    return new Promise((resolve, reject) => {
      const sock = net.connect({ host: this.host, port: this.port });
      const timer = setTimeout(() => {
        sock.destroy();
        reject(new MarionetteError(`Timed out connecting to Marionette at ${this.host}:${this.port}`));
      }, this.connectTimeoutMs);
      sock.once('connect', () => {
        clearTimeout(timer);
        sock.setNoDelay(true);
        resolve(sock);
      });
      sock.once('error', (err) => {
        clearTimeout(timer);
        sock.destroy();
        reject(new MarionetteError(`Cannot reach Marionette at ${this.host}:${this.port}: ${err.message}`));
      });
    });
  }

  #attach(sock) {
    sock.on('data', (chunk) => {
      this.buffer = Buffer.concat([this.buffer, chunk]);
      this.#pump();
    });
    sock.on('error', (err) => {
      this.log(`socket error: ${err.message}`);
      this.#failAll(new MarionetteError(`Marionette socket error: ${err.message}`));
    });
    sock.on('close', () => {
      this.sessionId = null;
      this.#failAll(new MarionetteError('Marionette connection closed by Firefox'));
    });
  }

  #failAll(error) {
    const pending = this.waiters.splice(0);
    for (const w of pending) w.reject(error);
  }

  #pump() {
    for (;;) {
      const colon = this.buffer.indexOf(0x3a);
      if (colon < 0) return;
      const length = Number.parseInt(this.buffer.subarray(0, colon).toString('ascii'), 10);
      if (!Number.isFinite(length) || length < 0) {
        this.buffer = Buffer.alloc(0);
        return;
      }
      if (this.buffer.length < colon + 1 + length) return;
      const body = this.buffer.subarray(colon + 1, colon + 1 + length).toString('utf8');
      this.buffer = this.buffer.subarray(colon + 1 + length);

      let parsed;
      try {
        parsed = JSON.parse(body);
      } catch {
        continue;
      }
      this.#deliver(parsed);
    }
  }

  #deliver(message) {
    // Unsolicited event frames carry a null message id; ignore them.
    if (Array.isArray(message) && message[1] === null) return;
    const waiter = this.waiters.shift();
    if (waiter) waiter.resolve(message);
    else this.log(`unmatched frame: ${JSON.stringify(message).slice(0, 200)}`);
  }

  #readFrame(timeoutMs) {
    return new Promise((resolve, reject) => {
      const waiter = {
        resolve: (msg) => {
          clearTimeout(timer);
          // A bare handshake object is not a command reply.
          resolve(msg);
        },
        reject: (err) => {
          clearTimeout(timer);
          reject(err);
        },
      };
      const timer = setTimeout(() => {
        const idx = this.waiters.indexOf(waiter);
        if (idx >= 0) this.waiters.splice(idx, 1);
        reject(new MarionetteError('Timed out waiting for Marionette handshake'));
      }, timeoutMs);
      this.waiters.push(waiter);
    });
  }

  async #newSession() {
    const reply = await this.#rawSend('WebDriver:NewSession', { capabilities: {} });
    const [, , error, result] = reply;
    if (error) {
      const message = String(error.message ?? JSON.stringify(error));
      // A previous client may still hold the single Marionette session.
      if (/already started|session is already/i.test(message)) {
        this.log('a stale Marionette session exists; retrying after disconnect');
        this.disconnect();
        await sleep(700);
        this.socket = await this.#openSocket();
        this.buffer = Buffer.alloc(0);
        this.#attach(this.socket);
        this.handshake = await this.#readFrame(this.connectTimeoutMs);
        const retry = await this.#rawSend('WebDriver:NewSession', { capabilities: {} });
        if (retry[2]) throw new MarionetteError(`Cannot start a Marionette session: ${retry[2].message}`, { command: 'WebDriver:NewSession' });
        this.sessionId = retry[3]?.sessionId ?? null;
        return;
      }
      throw new MarionetteError(`Cannot start a Marionette session: ${message}`, { command: 'WebDriver:NewSession' });
    }
    this.sessionId = result?.sessionId ?? null;
  }

  #rawSend(command, params) {
    const id = this.nextId++;
    const payload = JSON.stringify([0, id, command, params ?? {}]);
    const frame = `${Buffer.byteLength(payload, 'utf8')}:${payload}`;
    const sock = this.socket;
    if (!sock) return Promise.reject(new MarionetteError('Marionette is not connected'));

    return new Promise((resolve, reject) => {
      const waiter = {
        resolve: (msg) => {
          clearTimeout(timer);
          resolve(msg);
        },
        reject: (err) => {
          clearTimeout(timer);
          reject(err);
        },
      };
      const timer = setTimeout(() => {
        const idx = this.waiters.indexOf(waiter);
        if (idx >= 0) this.waiters.splice(idx, 1);
        reject(new MarionetteError(`Marionette command timed out: ${command}`, { command }));
      }, this.timeoutMs);
      this.waiters.push(waiter);
      sock.write(frame, (err) => {
        if (!err) return;
        clearTimeout(timer);
        const idx = this.waiters.indexOf(waiter);
        if (idx >= 0) this.waiters.splice(idx, 1);
        reject(new MarionetteError(`Failed writing ${command}: ${err.message}`, { command }));
      });
    });
  }

  /**
   * Send one Marionette command and return its `result`, throwing on error.
   * Commands are serialized through a queue so parallel tool calls cannot
   * interleave on the single Firefox session.
   */
  async send(command, params = {}) {
    const run = async () => {
      await this.connect();
      const reply = await this.#rawSend(command, params);
      const [, , error, result] = reply;
      if (error) {
        throw new MarionetteError(error.message ?? `Marionette command failed: ${command}`, {
          command,
          status: error.error,
          stacktrace: error.stacktrace,
        });
      }
      return result;
    };

    const next = this.queue.then(run, run);
    // Keep the chain alive even when a command rejects.
    this.queue = next.then(
      () => undefined,
      () => undefined,
    );
    return next;
  }

  /** Send a command without an existing session (used only for explicit quit). */
  async sendRaw(command, params = {}) {
    await this.connect().catch(() => {});
    if (!this.socket) throw new MarionetteError('Marionette is not connected');
    const reply = await this.#rawSend(command, params);
    const [, , error, result] = reply;
    if (error) throw new MarionetteError(error.message ?? `${command} failed`, { command });
    return result;
  }
}
