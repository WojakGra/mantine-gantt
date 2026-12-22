import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { connect, type Socket } from 'node:net';
import { test as base, firefox } from '@playwright/test';
import { COLUMN, expect } from './gantt-page';

/**
 * Events sent to the page skip the browser's own gestures: scrolling and the long-press menu.
 * Firefox can take a finger at the level of the system, through its Marionette protocol.
 */
class NativeFirefox {
  private id = 0;
  private buffer = Buffer.alloc(0);
  private readonly pending = new Map<number, (error: unknown, value: any) => void>();
  private origin = [0, 0];

  constructor(private readonly socket: Socket) {
    // Messages are `<length>:[1, id, error, result]`; the greeting is a plain object.
    socket.on('data', (data) => {
      this.buffer = Buffer.concat([this.buffer, data]);
      for (;;) {
        const colon = this.buffer.indexOf(':');
        const end = colon + 1 + Number(this.buffer.subarray(0, Math.max(colon, 0)));
        if (colon === -1 || this.buffer.length < end) {
          return;
        }
        const message = JSON.parse(this.buffer.subarray(colon + 1, end).toString());
        this.buffer = this.buffer.subarray(end);
        if (Array.isArray(message)) {
          this.pending.get(message[1])?.(message[2], message[3]);
        }
      }
    });
  }

  private send(command: string, params: object = {}) {
    return new Promise<any>((resolve, reject) => {
      const id = ++this.id;
      this.pending.set(id, (error, value) =>
        error ? reject(new Error(JSON.stringify(error))) : resolve(value)
      );
      const message = JSON.stringify([0, id, command, params]);
      this.socket.write(`${Buffer.byteLength(message)}:${message}`);
    });
  }

  async run(script: string, args: unknown[] = []) {
    return (await this.send('WebDriver:ExecuteScript', { script, args })).value;
  }

  startSession() {
    return this.send('WebDriver:NewSession');
  }

  async open(url: string) {
    await this.send('WebDriver:Navigate', { url });
    await expect
      .poll(() => this.run(`return document.querySelectorAll('.mantine-Gantt-taskBar').length`))
      .toBeGreaterThan(0);
    this.origin = await this.run('return [mozInnerScreenX, mozInnerScreenY]');
  }

  state(): Promise<{ log: string[]; scrollTop: number }> {
    return this.run(`
      const { log } = window.wrappedJSObject ?? window;
      const { scrollTop } = document.querySelector('.mantine-Gantt-timelineBody');
      return { log: [...log], scrollTop: Math.round(scrollTop) };
    `);
  }

  async swipe(selector: string, dx: number, dy: number, hold = 0) {
    const [x, y] = await this.run(
      `const r = document.querySelector(arguments[0]).getBoundingClientRect();
       return [r.x + r.width / 2, r.y + r.height / 2];`,
      [selector]
    );
    const touch = async (state: number, left: number, top: number) => {
      await this.send('Marionette:SetContext', { value: 'chrome' });
      await this.run('window.windowUtils.sendNativeTouchPoint(0, ...arguments, 1, 90, null)', [
        state,
        Math.round(left + this.origin[0]),
        Math.round(top + this.origin[1]),
      ]);
      await this.send('Marionette:SetContext', { value: 'content' });
    };
    const [contact, remove] = [2, 4];
    await touch(contact, x, y);
    await new Promise((resolve) => setTimeout(resolve, hold));
    for (let i = 1; i <= 10; i++) {
      await touch(contact, x + (dx * i) / 10, y + (dy * i) / 10);
      await new Promise((resolve) => setTimeout(resolve, 16));
    }
    await touch(remove, x + dx, y + dy);
  }
}

// A fixture, so that the browser is closed after a timeout too.
const test = base.extend<{ native: NativeFirefox }>({
  native: async ({ browserName }, use, testInfo) => {
    test.skip(browserName !== 'firefox', 'only Firefox takes native touches');
    const port = 29300 + testInfo.workerIndex;
    const profile = testInfo.outputPath('profile');
    await mkdir(profile, { recursive: true });
    await writeFile(
      `${profile}/user.js`,
      `user_pref("marionette.port", ${port});\nuser_pref("dom.w3c_touch_events.enabled", 1);\n`
    );
    const browser = spawn(
      firefox.executablePath(),
      ['--headless', '--marionette', '-no-remote', '-profile', profile, '--window-size=1400,800'],
      // Native input needs access to the browser's own window.
      { stdio: 'ignore', env: { ...process.env, MOZ_REMOTE_ALLOW_SYSTEM_ACCESS: '1' } }
    );
    let socket: Socket | undefined;
    const connected = async () => {
      socket = await new Promise<Socket | undefined>((resolve) => {
        const attempt = connect(port, '127.0.0.1', () => resolve(attempt));
        attempt.on('error', () => resolve(undefined));
      });
      return !!socket;
    };
    try {
      await expect.poll(connected, { timeout: 20000 }).toBe(true);
      const native = new NativeFirefox(socket!);
      await native.startSession();
      await use(native);
    } finally {
      socket?.destroy();
      browser.kill();
    }
  },
});

test('native touch: a swipe scrolls, a long press drags', async ({ native, baseURL }) => {
  await native.open(`${baseURL}/#basic`);
  const bar = '[data-task-id="X"]';
  await native.swipe(bar, 2 * COLUMN, 0, 400);
  await expect.poll(() => native.state()).toEqual({ log: ['move'], scrollTop: 0 });
  // Past 500 ms the browser's menu used to open and cancel the drag.
  await native.swipe(bar, COLUMN, 0, 1200);
  await expect.poll(() => native.state()).toEqual({ log: ['move', 'move'], scrollTop: 0 });
  await native.swipe('[data-reorder-id="X"]', 0, -120, 1200);
  await expect
    .poll(() => native.state())
    .toEqual({ log: ['move', 'move', 'reorder'], scrollTop: 0 });

  await native.open(`${baseURL}/?long#long`);
  await native.swipe('[data-task-id="T5"]', 0, -120);
  await expect.poll(async () => (await native.state()).scrollTop).toBeGreaterThan(80);
  expect((await native.state()).log, 'and moves nothing').toEqual([]);
});
