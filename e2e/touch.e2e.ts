import type { Page } from '@playwright/test';
import { COLUMN, expect, test as base, type GanttPage } from './gantt-page';

type TouchType = 'touchStart' | 'touchMove' | 'touchEnd' | 'touchCancel';
type Send = (type: TouchType, x: number, y: number) => Promise<unknown>;

/**
 * Playwright can only tap, so gestures go to the browser's own protocol. Outside Chromium it is
 * reached through Playwright's internals: an update can break this function.
 */
async function touchscreen(page: Page, browserName: string): Promise<Send> {
  if (browserName === 'chromium') {
    const session = await page.context().newCDPSession(page);
    return (type, x, y) =>
      session.send('Input.dispatchTouchEvent', {
        type,
        // The size of a fingertip: Chrome looks for a target under all of it.
        touchPoints: /End|Cancel/.test(type) ? [] : [{ x, y, radiusX: 12, radiusY: 12 }],
      });
  }
  const { delegate } = (page as any)._connection.toImpl(page);
  return (type, x, y) => {
    const params = { type, touchPoints: [{ x: Math.round(x), y: Math.round(y) }], modifiers: 0 };
    return browserName === 'firefox'
      ? delegate._session.send('Page.dispatchTouchEvent', params)
      : delegate._pageProxySession.send('Input.dispatchTouchEvent', params);
  };
}

interface Swipe {
  dx?: number;
  dy?: number;
  /** ms to rest before moving; a bar needs 300. */
  hold?: number;
  end?: 'touchEnd' | 'touchCancel' | null;
}

const test = base.extend<{
  touch: Send;
  swipe: (from: { cx: number; cy: number }, swipe: Swipe) => Promise<void>;
}>({
  hasTouch: true,
  // Firefox does not support it.
  isMobile: ({ browserName }, use) => use(browserName !== 'firefox'),
  touch: async ({ page, browserName }, use) => use(await touchscreen(page, browserName)),
  swipe: async ({ page, touch }, use) =>
    use(async ({ cx, cy }, { dx = 0, dy = 0, hold = 0, end = 'touchEnd' }) => {
      await touch('touchStart', cx, cy);
      await page.waitForTimeout(hold);
      for (let i = 1; i <= 8; i++) {
        await touch('touchMove', cx + (dx * i) / 8, cy + (dy * i) / 8);
        await page.waitForTimeout(16);
      }
      if (end) {
        await touch(end, cx + dx, cy + dy);
        await page.waitForTimeout(100);
      }
    }),
});

const LONG_PRESS = 400;

const edge = async (gantt: GanttPage, id: string, end: 'start' | 'end') => {
  const { x, right, cy } = await gantt.box(gantt.bar(id));
  return { cx: end === 'end' ? right - 3 : x + 3, cy };
};

test.describe('touch', () => {
  test.beforeEach(({ gantt }) => gantt.open('basic'));

  test('a tap opens the task, a quick swipe does nothing', async ({ gantt, page, swipe }) => {
    const bar = await gantt.box(gantt.bar('X'));
    await page.touchscreen.tap(bar.cx, bar.cy);
    await expect.poll(() => gantt.log()).toEqual(['click:X']);
    await swipe(bar, { dx: 2 * COLUMN });
    expect(await gantt.log()).toEqual(['click:X']);
  });

  test('a long press picks the bar up', async ({ gantt, swipe }) => {
    const bar = await gantt.box(gantt.bar('X'));
    await swipe(bar, { hold: LONG_PRESS, end: null });
    await expect(gantt.bar('X')).toHaveAttribute('data-dragging', 'true');
  });

  test('a long press moves the bar', async ({ gantt, swipe }) => {
    const bar = await gantt.box(gantt.bar('X'));
    await swipe(bar, { dx: 2 * COLUMN, hold: LONG_PRESS, end: 'touchCancel' });
    expect(await gantt.log(), 'cancelled').toEqual([]);
    await swipe(bar, { dx: 2 * COLUMN, hold: LONG_PRESS });
    await expect.poll(() => gantt.dates('X')).toBe('2026-02-08+2');
    expect(await gantt.log()).toEqual(['move']);
  });

  // Chrome used to give these touches to the link connector next to the edge.
  test('a long press on an edge resizes the bar', async ({ gantt, swipe }) => {
    await swipe(await edge(gantt, 'X', 'end'), { dx: 2 * COLUMN, hold: LONG_PRESS });
    await expect.poll(() => gantt.dates('X')).toBe('2026-02-06+4');
    await swipe(await edge(gantt, 'X', 'start'), { dx: -COLUMN, hold: LONG_PRESS });
    await expect.poll(() => gantt.dates('X')).toBe('2026-02-05+5');
  });

  test('a long press on a connector links', async ({ gantt, swipe }) => {
    const source = await gantt.box(gantt.connector('A', 'end'));
    const target = await gantt.box(gantt.bar('X'));
    const to = { dx: target.cx - source.cx, dy: target.cy - source.cy };
    await swipe(source, to);
    expect(await gantt.log(), 'a quick swipe').toEqual([]);
    await swipe(source, { ...to, hold: LONG_PRESS });
    await expect.poll(async () => (await gantt.task('X')).dependencies).toEqual(['P', 'A']);
  });

  test('rows, progress and the divider follow at once', async ({ gantt, swipe }) => {
    await expect(gantt.reorderHandle('X')).toHaveCSS('opacity', '1');
    const handle = await gantt.box(gantt.reorderHandle('X'));
    const dy = (await gantt.box(gantt.row('A'))).y + 4 - handle.cy;
    await swipe(handle, { dy, end: 'touchCancel' });
    expect(await gantt.log(), 'cancelled').toEqual([]);
    await swipe(handle, { dy });
    await expect.poll(() => gantt.tree()).toBe('X A P .B .C M');

    await swipe(await gantt.box(gantt.part('progressHandle').nth(1)), { dx: 24 });
    await expect.poll(async () => (await gantt.task('A')).progress).toBe(60);

    const { width } = await gantt.box(gantt.list);
    await swipe(await gantt.box(gantt.part('panelHandle')), { dx: -30 });
    await expect.poll(async () => (await gantt.box(gantt.list)).width).toBe(width - 30);
  });
});

test('a touch drag outlives its row in a long list', async ({ gantt, page, swipe, touch }) => {
  await gantt.open('long');
  const list = await gantt.box(gantt.list);
  const handle = await gantt.box(gantt.reorderHandle('T0'));
  await swipe(handle, { dy: list.bottom - 4 - handle.cy, end: null });
  await expect.poll(() => gantt.scrollTop(gantt.list), { timeout: 15000 }).toBeGreaterThan(900);
  await expect(gantt.reorderHandle('T0')).toHaveCount(0);
  await touch('touchMove', handle.cx, list.cy);
  await page.waitForTimeout(100);
  await touch('touchEnd', handle.cx, list.cy);
  await expect.poll(() => gantt.log()).toEqual(['reorder']);
});
