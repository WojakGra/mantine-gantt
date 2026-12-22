import type { Locator } from '@playwright/test';
import { COLUMN, expect, plain, test, type GanttPage } from './gantt-page';

/** Text wider than its cell. */
const clipped = (cells: Locator) =>
  cells.evaluateAll((nodes) =>
    nodes.filter((node) => node.scrollWidth > node.clientWidth + 1).map((node) => node.textContent)
  );

/** Drag, and read the label shown before the release. */
async function labelOf(gantt: GanttPage, drag: () => Promise<void>) {
  await drag();
  const label = plain(await gantt.part('dragLabel').first().textContent());
  await gantt.page.mouse.up();
  await gantt.leave();
  return label;
}

test.describe('hour scale', () => {
  test.beforeEach(({ gantt }) => gantt.open('hours'));

  test('bars and the list skip the hours off', async ({ gantt }) => {
    const [a, b, c] = await Promise.all(['A', 'B', 'C'].map((id) => gantt.box(gantt.bar(id))));
    expect(a.width).toBeCloseTo(4 * COLUMN, 0);
    expect((b.x - a.x) / COLUMN, 'starts at 12:00').toBeCloseTo(4, 1);
    expect(b.width / COLUMN, 'crosses the night, until 10:00').toBeCloseTo(22, 1);
    expect((c.x - a.x) / COLUMN, 'starts at 9:30').toBeCloseTo(1.5, 1);

    expect(await gantt.cells('B')).toEqual(['B', 'Feb 2, 12:00 PM', 'Feb 3, 10:00 AM', '6h']);
    expect((await gantt.cells('F'))[2], 'crosses the weekend').toBe('Feb 9, 10:00 AM');
    expect((await gantt.cells('P')).slice(1)).toEqual(['Feb 2, 8:00 AM', 'Feb 3, 10:00 AM', '10h']);
    expect(await clipped(gantt.part('taskListCell'))).toEqual([]);
    expect(await clipped(gantt.part('timelineHeaderCell'))).toEqual([]);
  });

  test('a move by hours pushes the successors', async ({ gantt, page }) => {
    const starts = () => Promise.all(['A', 'B', 'M'].map((id) => gantt.start(id)));
    const label = await labelOf(gantt, () => gantt.dragBar('A', 2 * COLUMN, { hold: true }));
    expect(label).toBe('Feb 2, 10:00 AM → Feb 2, 2:00 PM');
    await expect.poll(starts).toEqual(['2026-02-02T10:00', '2026-02-02T14:00', '2026-02-03T12:00']);
    await expect(gantt.bar('B'), 'ends on its deadline').not.toHaveAttribute('data-overdue');

    await gantt.dragBar('A', COLUMN);
    await expect(gantt.bar('B')).toHaveAttribute('data-overdue', 'true');

    await gantt.bar('A').focus();
    await gantt.undo(2);
    await expect.poll(starts).toEqual(['2026-02-02T08:00', '2026-02-02T12:00', '2026-02-03T10:00']);
    await page.keyboard.press('ArrowLeft');
    await expect.poll(() => gantt.start('A'), 'the last hour of Friday').toBe('2026-01-30T15:00');
  });

  test('a resize keeps the half hour of the start', async ({ gantt }) => {
    await gantt.resizeBar('C', 'end', 2 * COLUMN);
    await expect.poll(() => gantt.dates('C')).toBe('2026-02-02T09:30+4');
  });

  test('the name of the day stays in view', async ({ gantt }) => {
    await gantt.timeline.evaluate((node) => {
      node.scrollLeft += 500;
    });
    const { x } = await gantt.box(gantt.timeline);
    await expect
      .poll(async () => {
        const names = await gantt.page.locator('.mantine-Gantt-weekHeaderCell > span').all();
        const boxes = await Promise.all(names.map((name) => gantt.box(name)));
        return boxes.some((box) => box.x >= x && box.x < x + 20);
      })
      .toBe(true);
  });

  test('labels thin out when zoomed out', async ({ gantt, page }) => {
    const { x, y } = await gantt.box(gantt.timeline);
    await page.mouse.move(x + 300, y + 200);
    await page.keyboard.down('Control');
    for (let i = 0; i < 9; i++) {
      await page.mouse.wheel(0, 100);
      await page.waitForTimeout(30);
    }
    await page.keyboard.up('Control');
    await expect.poll(() => page.evaluate(() => window.columnWidth)).toBeLessThan(20);
    await page.waitForTimeout(100);
    const column = await page.evaluate(() => window.columnWidth!);
    const cell = await gantt.box(gantt.part('timelineHeaderCell').nth(1));
    expect([3, 6]).toContain(Math.round(cell.width) / column);
    // The first and last cells are cut by the edge of the timeline.
    expect((await clipped(gantt.part('timelineHeaderCell'))).length).toBeLessThanOrEqual(2);
  });

  for (const view of ['Week', 'Month']) {
    test(`the ${view} view shows days, with milestones that can be grabbed`, async ({
      gantt,
      page,
    }) => {
      await page.getByRole('button', { name: view, exact: true }).click();
      await expect(gantt.part('timelineHeaderCell').filter({ hasText: /AM|PM/ })).toHaveCount(0);
      const milestone = await gantt.box(gantt.part('milestone'));
      expect(milestone.width).toBeCloseTo(milestone.height, 0);
      const before = await gantt.start('M');
      await gantt.drag(milestone.cx + 7, milestone.cy, 80);
      await expect.poll(async () => (await gantt.start('M')) > before).toBe(true);
    });
  }

  test('Fit leaves nothing to scroll', async ({ gantt, page }) => {
    await page.getByRole('button', { name: 'Fit' }).first().click();
    await expect
      .poll(() => gantt.timeline.evaluate((node) => node.scrollWidth - node.clientWidth))
      .toBeLessThanOrEqual(1);
  });
});

test('snapMinutes={15}: tasks move and grow by a quarter', async ({ gantt, page }) => {
  await gantt.open('quarters');
  const all = () =>
    page.evaluate(() => window.tasks.map((t) => `${String(t.startDate).slice(8)}+${t.duration}`));
  const width = async (id: string) => Math.round((await gantt.box(gantt.bar(id))).width);
  expect(await width('B'), 'half an hour is half a column').toBe(COLUMN / 2);

  const label = await labelOf(gantt, () => gantt.resizeBar('A', 'end', 11, { hold: true }));
  expect(label).toBe('Feb 6, 3:15 PM (1.25h)');
  await expect.poll(all).toEqual(['06T14:00+1.25', '06T15:15+0.5', '06T15:45+0', '09T08:00+1']);
  await gantt.resizeBar('A', 'end', 12);
  await expect
    .poll(all, 'a milestone right at closing time')
    .toEqual(['06T14:00+1.5', '06T15:30+0.5', '06T16:00+0', '09T08:00+1']);
  await gantt.resizeBar('A', 'end', 8);
  await expect
    .poll(all, 'over closing time')
    .toEqual(['06T14:00+1.75', '06T15:45+0.5', '09T08:15+0', '09T08:15+1']);
  expect(await width('B'), 'spans the weekend').toBe(64.5 * COLUMN);

  await gantt.bar('A').focus();
  await gantt.undo(3);
  await expect.poll(all).toEqual(['06T14:00+1', '06T15:00+0.5', '06T15:30+0', '09T08:00+1']);
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('Shift+ArrowLeft');
  await expect.poll(async () => (await all())[0]).toBe('06T13:45+0.75');

  await gantt.resizeBar('A', 'end', -200, { hold: true });
  await expect.poll(() => width('A'), 'stops at one step').toBe(COLUMN / 4);
  await page.mouse.up();
  await gantt.leave();
  await expect.poll(async () => (await all())[0]).toBe('06T13:45+0.25');
  expect(await gantt.cells('A')).toEqual(['A', 'Feb 6, 1:45 PM', 'Feb 6, 2:00 PM', '0.25h']);
  await gantt.dragBar('A', -11);
  await expect.poll(async () => (await all())[0]).toBe('06T13:30+0.25');
});

test('working hours can start and end between full hours', async ({ gantt, page }) => {
  await gantt.open('halves');
  const bar = await gantt.box(gantt.bar('A'));
  /** Screen x of an hour of Feb 6; the bar starts at 11:00. */
  const x = (hour: number) => Math.round(bar.x + (hour - 11) * COLUMN);
  expect(Math.round(bar.right), 'spans the break').toBe(x(13.5));

  const shaded = await gantt.part('weekendBackground').evaluateAll((nodes) =>
    nodes.map((node) => {
      const { left, right } = node.getBoundingClientRect();
      return [Math.round(left), Math.round(right)];
    })
  );
  expect(shaded).toContainEqual([x(7), x(7.5)]);
  expect(shaded).toContainEqual([x(12.25), x(12.75)]);
  expect(shaded).toContainEqual([x(16.5), x(17)]);
  expect(shaded.filter(([left, right]) => left < x(16.4) && right > x(16.1))).toEqual([]);

  expect((await gantt.cells('B'))[2]).toBe('Feb 9, 8:00 AM');
  await gantt.bar('B').focus();
  for (const [key, start] of [
    ['ArrowRight', '2026-02-06T16:00'],
    ['ArrowRight', '2026-02-09T07:30'],
    ['ArrowLeft', '2026-02-06T16:00'],
  ]) {
    await page.keyboard.press(key);
    await expect.poll(() => gantt.start('B')).toBe(start);
  }
  await gantt.dragBar('A', 1.5 * COLUMN);
  await expect.poll(() => gantt.start('A'), 'dropped in the break').toBe('2026-02-06T12:45');
});
