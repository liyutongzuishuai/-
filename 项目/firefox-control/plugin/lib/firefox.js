/**
 * Firefox process manager.
 *
 * Owns exactly one persistent, visible Firefox instance driven over
 * Marionette. Three rules shape this file:
 *
 *  1. **Firefox is never closed automatically.** There is no shutdown on
 *     plugin unload, no shutdown on session end, and no idle timeout. The
 *     only path that terminates Firefox is an explicit `firefox_close` call
 *     with `confirm: true`.
 *  2. **Reuse over relaunch.** If a controllable Firefox is already
 *     listening, the manager attaches to it instead of starting a second one,
 *     so the browser survives harness restarts and keeps its tabs.
 *  3. **Detach as hard as the environment allows.** `detach: 'auto'` prefers a
 *     transient systemd user unit, which outlives the harness process
 *     entirely, and transparently falls back to a plain detached spawn.
 */
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Candidate Firefox binaries, most specific first (avoids the /usr/bin wrapper). */
const EXECUTABLE_CANDIDATES = [
  '/usr/lib64/firefox/firefox',
  '/usr/lib/firefox/firefox',
  '/opt/firefox/firefox',
  '/usr/local/bin/firefox',
  '/usr/bin/firefox',
];

/** Environment variables a detached Firefox needs to reach the desktop session. */
const SESSION_ENV_KEYS = [
  'DISPLAY',
  'WAYLAND_DISPLAY',
  'XDG_RUNTIME_DIR',
  'DBUS_SESSION_BUS_ADDRESS',
  'XAUTHORITY',
  'XDG_SESSION_TYPE',
  'MOZ_ENABLE_WAYLAND',
];

/** Preferences that keep an automation profile quiet and deterministic. */
function profilePrefs(port) {
  return [
    ['marionette.enabled', true],
    ['marionette.port', port],
    ['browser.shell.checkDefaultBrowser', false],
    ['browser.startup.homepage_override.mstone', 'ignore'],
    ['browser.aboutwelcome.enabled', false],
    ['browser.startup.page', 0],
    ['browser.sessionstore.resume_from_crash', false],
    ['datareporting.policy.dataSubmissionEnabled', false],
    ['datareporting.healthreport.uploadEnabled', false],
    ['toolkit.telemetry.enabled', false],
    ['toolkit.telemetry.reportingpolicy.firstRun', false],
    ['app.update.auto', false],
    ['app.update.enabled', false],
    ['extensions.update.enabled', false],
    ['browser.tabs.warnOnClose', false],
    ['browser.tabs.warnOnCloseOtherTabs', false],
    ['browser.warnOnQuit', false],
    ['browser.tabs.closeWindowWithLastTab', false],
  ];
}

export function defaultProfileDir() {
  const base =
    process.env.XDG_DATA_HOME && process.env.XDG_DATA_HOME.trim() !== ''
      ? process.env.XDG_DATA_HOME
      : path.join(os.homedir(), '.local', 'share');
  return path.join(base, 'dsh-firefox-control', 'profile');
}

export class FirefoxManager {
  constructor(config = {}) {
    this.config = config;
    this.port = Number(config.port ?? 2828);
    this.host = config.host ?? '127.0.0.1';
    this.profileDir = config.profileDir ?? defaultProfileDir();
    this.executablePath = config.executablePath ?? null;
    this.headless = config.headless === true;
    this.extraArgs = Array.isArray(config.extraArgs) ? config.extraArgs : [];
    this.windowSize = config.windowSize ?? { width: 1600, height: 1000 };
    this.launchTimeoutMs = Number(config.launchTimeoutMs ?? 60_000);
    this.env = config.env ?? {};
    this.detach = config.detach ?? 'auto';
    this.unitName = config.unitName ?? 'dsh-firefox-control';
    this.logFile = config.logFile ?? path.join(this.profileDir, 'firefox.log');
    this.markerFile = path.join(this.profileDir, 'dsh-firefox-control.json');
    this.lastLaunch = null;
    this.log = config.log ?? (() => {});
  }

  /** Resolve a real Firefox binary, preferring the unwrapped one. */
  resolveExecutable() {
    if (this.executablePath) return this.executablePath;
    for (const candidate of EXECUTABLE_CANDIDATES) {
      try {
        fs.accessSync(candidate, fs.constants.X_OK);
        return candidate;
      } catch {
        /* keep looking */
      }
    }
    return 'firefox';
  }

  readMarker() {
    try {
      return JSON.parse(fs.readFileSync(this.markerFile, 'utf8'));
    } catch {
      return null;
    }
  }

  writeMarker(data) {
    try {
      fs.mkdirSync(this.profileDir, { recursive: true });
      fs.writeFileSync(this.markerFile, JSON.stringify(data, null, 2));
    } catch {
      /* status reporting is best-effort */
    }
  }

  /** True when something is listening on the Marionette port. */
  isPortOpen(timeoutMs = 700) {
    return new Promise((resolve) => {
      const sock = net.connect({ host: this.host, port: this.port });
      let settled = false;
      const done = (value) => {
        if (settled) return;
        settled = true;
        sock.removeAllListeners();
        sock.destroy();
        resolve(value);
      };
      sock.setTimeout(timeoutMs, () => done(false));
      sock.once('connect', () => done(true));
      sock.once('error', () => done(false));
    });
  }

  /** Process-liveness check for the pid we recorded at launch time. */
  markerPidAlive() {
    const marker = this.readMarker();
    if (!marker?.pid) return null;
    try {
      process.kill(marker.pid, 0);
      return marker.pid;
    } catch {
      return null;
    }
  }

  ensureProfile() {
    fs.mkdirSync(this.profileDir, { recursive: true });
    const lines = profilePrefs(this.port)
      .map(([key, value]) => `user_pref(${JSON.stringify(key)}, ${JSON.stringify(value)});`)
      .join('\n');
    fs.writeFileSync(path.join(this.profileDir, 'user.js'), `${lines}\n`);
  }

  buildArgs(url) {
    const args = ['--marionette', '--no-remote', '--profile', this.profileDir];
    if (this.headless) args.push('--headless');
    if (Number.isFinite(this.windowSize?.width)) args.push('--width', String(this.windowSize.width));
    if (Number.isFinite(this.windowSize?.height)) args.push('--height', String(this.windowSize.height));
    args.push(...this.extraArgs);
    args.push(url && url.trim() !== '' ? url : 'about:blank');
    return args;
  }

  mergedEnv() {
    return { ...process.env, ...this.env };
  }

  displayInfo() {
    const env = this.mergedEnv();
    return {
      DISPLAY: env.DISPLAY ?? null,
      WAYLAND_DISPLAY: env.WAYLAND_DISPLAY ?? null,
      XDG_SESSION_TYPE: env.XDG_SESSION_TYPE ?? null,
    };
  }

  /** Launch Firefox detached so it outlives every tool call and this process. */
  spawnFirefox(url) {
    this.ensureProfile();
    const executable = this.resolveExecutable();
    const args = this.buildArgs(url);
    const env = this.mergedEnv();

    fs.mkdirSync(path.dirname(this.logFile), { recursive: true });
    const logFd = fs.openSync(this.logFile, 'a');
    const child = spawn(executable, args, { detached: true, stdio: ['ignore', logFd, logFd], env });
    child.unref();
    try {
      fs.closeSync(logFd);
    } catch {
      /* the child keeps its own descriptor */
    }

    return { mode: 'spawn', pid: child.pid, executable, args };
  }

  /**
   * Launch Firefox as a transient systemd user unit. The unit belongs to the
   * user manager rather than to the harness, so the browser survives even a
   * full harness restart. Throws when the user bus is unreachable, which is
   * the signal for `detach: 'auto'` to fall back to a plain spawn.
   */
  spawnSystemdFirefox(url) {
    this.ensureProfile();
    const executable = this.resolveExecutable();
    const args = this.buildArgs(url);
    const env = this.mergedEnv();

    const setenv = SESSION_ENV_KEYS.filter((key) => env[key] !== undefined).map(
      (key) => `--setenv=${key}=${env[key]}`,
    );

    const res = spawnSync(
      'systemd-run',
      ['--user', '--unit', this.unitName, '--collect', '--quiet', ...setenv, '--', executable, ...args],
      { encoding: 'utf8', timeout: 20_000 },
    );

    if (res.error) throw new Error(`systemd-run unavailable: ${res.error.message}`);
    if (res.status !== 0) {
      const detail = (res.stderr || res.stdout || '').trim();
      throw new Error(`systemd-run failed (exit ${res.status}): ${detail}`);
    }
    return { mode: 'systemd-run', unit: this.unitName, pid: null, executable, args };
  }

  /** MainPID of the transient unit, when it is running. */
  unitMainPid() {
    const res = spawnSync('systemctl', ['--user', 'show', '-p', 'MainPID', '--value', this.unitName], {
      encoding: 'utf8',
      timeout: 5000,
    });
    if (res.status !== 0) return null;
    const pid = Number.parseInt(String(res.stdout).trim(), 10);
    return Number.isFinite(pid) && pid > 0 ? pid : null;
  }

  unitActive() {
    const res = spawnSync('systemctl', ['--user', 'is-active', this.unitName], {
      encoding: 'utf8',
      timeout: 5000,
    });
    return String(res.stdout).trim() === 'active';
  }

  stopUnit() {
    try {
      spawnSync('systemctl', ['--user', 'stop', this.unitName], { encoding: 'utf8', timeout: 10_000 });
    } catch {
      /* nothing to stop */
    }
  }

  readLogTail(maxBytes = 2000) {
    try {
      const stat = fs.statSync(this.logFile);
      const start = Math.max(0, stat.size - maxBytes);
      const fd = fs.openSync(this.logFile, 'r');
      const buf = Buffer.alloc(stat.size - start);
      fs.readSync(fd, buf, 0, buf.length, start);
      fs.closeSync(fd);
      return buf.toString('utf8').trim();
    } catch {
      return '';
    }
  }

  /** Start Firefox using the configured detach strategy. */
  startFirefox(url) {
    if (this.detach === 'systemd-run') return this.spawnSystemdFirefox(url);
    if (this.detach === 'auto') {
      try {
        const started = this.spawnSystemdFirefox(url);
        this.log('launched Firefox as a systemd user unit');
        return started;
      } catch (error) {
        this.log(`systemd-run unavailable (${error.message}); using a detached spawn`);
      }
    }
    return this.spawnFirefox(url);
  }

  /** Poll for the Marionette port, failing fast if the launcher died. */
  async waitForPort(started, timeoutMs = this.launchTimeoutMs) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      if (await this.isPortOpen()) return { ok: true };
      if (started.mode === 'spawn') {
        let alive = true;
        try {
          process.kill(started.pid, 0);
        } catch {
          alive = false;
        }
        if (!alive) {
          return {
            ok: false,
            reason:
              `Firefox exited immediately after launch (pid ${started.pid}).\n` +
              `Log tail:\n${this.readLogTail() || '(no output)'}\n` +
              'If this is a headless server, set config.headless = true; if a display is missing, set config.env.DISPLAY or config.env.WAYLAND_DISPLAY.',
          };
        }
      } else if (!this.unitActive()) {
        return { ok: false, reason: `systemd unit ${this.unitName} is not active.\nLog tail:\n${this.readLogTail() || '(no output)'}` };
      }
      await sleep(250);
    }
    return {
      ok: false,
      reason:
        `Firefox was started (${started.mode}) but Marionette never opened ${this.host}:${this.port} within ${timeoutMs} ms.\n` +
        `Log tail:\n${this.readLogTail() || '(no output)'}`,
    };
  }

  /**
   * Ensure a controllable Firefox is running and return launch metadata.
   * Reuses an already-listening instance when possible.
   */
  async launch({ url } = {}) {
    if (await this.isPortOpen()) {
      const marker = this.readMarker();
      return {
        launched: false,
        reused: true,
        pid: this.markerPidAlive() ?? marker?.pid ?? null,
        executable: marker?.executable ?? this.resolveExecutable(),
        port: this.port,
        profileDir: this.profileDir,
        mode: marker?.mode ?? 'unknown',
      };
    }

    let started = this.startFirefox(url);
    let waited = await this.waitForPort(started);

    // A systemd launch that never came up is retried as a plain spawn, so a
    // half-working user bus can never leave the user without a browser.
    if (!waited.ok && started.mode === 'systemd-run') {
      this.log(`systemd launch did not come up; retrying with a detached spawn`);
      this.stopUnit();
      started = this.spawnFirefox(url);
      waited = await this.waitForPort(started);
    }

    if (!waited.ok) throw new Error(waited.reason);

    const pid = started.mode === 'systemd-run' ? this.unitMainPid() : started.pid;
    const record = {
      pid,
      mode: started.mode,
      unit: started.unit ?? null,
      executable: started.executable,
      args: started.args,
      startedAt: new Date().toISOString(),
      port: this.port,
      profileDir: this.profileDir,
      display: this.displayInfo(),
    };
    this.lastLaunch = record;
    this.writeMarker(record);

    return {
      launched: true,
      reused: false,
      pid,
      executable: started.executable,
      port: this.port,
      profileDir: this.profileDir,
      mode: started.mode,
      display: record.display,
    };
  }

  /**
   * Terminate Firefox. Only ever called from an explicit, confirmed
   * `firefox_close`; nothing in this plugin calls it on unload or idle.
   */
  async quit({ marionette } = {}) {
    const marker = this.readMarker();
    try {
      if (marionette) await marionette.sendRaw('Marionette:Quit', { flags: ['eForceQuit'] });
    } catch {
      /* fall through to signalling */
    }

    const deadline = Date.now() + 8000;
    while (Date.now() < deadline) {
      if (!(await this.isPortOpen(400))) break;
      await sleep(250);
    }

    if (await this.isPortOpen(400)) {
      const pid = this.markerPidAlive() ?? marker?.pid;
      if (pid) {
        try {
          process.kill(pid, 'SIGTERM');
        } catch {
          /* already gone */
        }
      }
    }

    if (marker?.mode === 'systemd-run' || this.unitActive()) this.stopUnit();
    return { ok: true };
  }
}
