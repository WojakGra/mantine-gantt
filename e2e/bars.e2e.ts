import { COLUMN, expect, test } from './gantt-page';

test('bars are moved and resized with the mouse', async ({ gantt, page }) => {
  await gantt.open('basic');
  await gantt.dragBar('X', 2 * COLUMN);
  await expect.poll(() => gantt.dates('X')).toBe('2026-02-08+2');
  await gantt.resizeBar('X', 'end', 2 * COLUMN);
  await expect.poll(() => gantt.dates('X')).toBe('2026-02-08+4');
  await gantt.resizeBar('X', 'start', -COLUMN);
  await expect.poll(() => gantt.dates('X')).toBe('2026-02-07+5');

  await gantt.dragBar('X', 2 * COLUMN, { hold: true });
  await page.keyboard.press('Escape');
  await page.mouse.up();
  expect(await gantt.log(), 'Escape drops the drag').toEqual(['move', 'resize', 'resize']);

  await page.waitForTimeout(100);
  await gantt.bar('A').click();
  await expect.poll(async () => (await gantt.log()).at(-1)).toBe('click:A');
});

test('progress and the task list width are dragged', async ({ gantt }) => {
  await gantt.open('basic');
  const progress = await gantt.box(gantt.part('progressHandle').first());
  await gantt.drag(progress.cx, progress.cy, 24);
  await expect.poll(async () => (await gantt.task('A')).progress).toBe(60);

  const { width } = await gantt.box(gantt.list);
  const divider = await gantt.box(gantt.part('panelHandle'));
  await gantt.drag(divider.cx, divider.cy, -30);
  await expect.poll(async () => (await gantt.box(gantt.list)).width).toBe(width - 30);
});

// The browser would drag the selected text instead, and never report the release.
test.describe('with the page selected', () => {
  test.beforeEach(async ({ gantt, page }) => {
    await gantt.open('basic');
    await page.keyboard.press('ControlOrMeta+a');
  });

  test('a bar is dragged', async ({ gantt }) => {
    await gantt.dragBar('X', 2 * COLUMN);
    await expect.poll(() => gantt.log()).toEqual(['move']);
  });

  test('a bar is resized', async ({ gantt }) => {
    await gantt.resizeBar('X', 'end', 2 * COLUMN);
    await expect.poll(() => gantt.log()).toEqual(['resize']);
  });

  test('a row is dragged', async ({ gantt }) => {
    await gantt.dragRow('X', 'A', 0.1);
    await expect.poll(() => gantt.log()).toEqual(['reorder']);
  });

  test('progress is dragged', async ({ gantt }) => {
    const handle = await gantt.box(gantt.part('progressHandle').nth(1));
    await gantt.drag(handle.cx, handle.cy, 24);
    await expect.poll(() => gantt.log()).toEqual(['progress']);
  });

  test('the divider is dragged', async ({ gantt }) => {
    const { width } = await gantt.box(gantt.list);
    const divider = await gantt.box(gantt.part('panelHandle'));
    await gantt.drag(divider.cx, divider.cy, -30);
    await expect.poll(async () => (await gantt.box(gantt.list)).width).toBe(width - 30);
  });
});

test('a right click opens the browser menu', async ({ gantt, page }) => {
  await gantt.open('basic');
  await page.evaluate(() => {
    document.addEventListener('contextmenu', (e) => window.log.push(`menu:${!e.defaultPrevented}`));
  });
  await gantt.bar('X').click({ button: 'right' });
  await page.keyboard.press('Escape');
  await gantt.reorderHandle('X').click({ button: 'right' });
  await page.keyboard.press('Escape');
  expect(await gantt.log()).toEqual(['menu:true', 'menu:true']);
});

for (const [from, to, type, start] of [
  ['end', 'start', 'FS', '2026-02-07'],
  ['start', 'start', 'SS', '2026-02-02'],
  ['end', 'end', 'FF', '2026-02-04'],
  ['start', 'end', 'SF', '2026-02-02'],
] as const) {
  test(`dragging from the ${from} to the ${to} makes an ${type} link`, async ({ gantt, page }) => {
    await gantt.open('links');
    await gantt.bar('A').hover();
    const source = await gantt.box(gantt.connector('A', from));
    // In small steps: the connector shows only while the pointer stays on the bar or beside it.
    await page.mouse.move(source.cx, source.cy, { steps: 40 });
    await expect(gantt.connector('A', from)).toHaveCSS('opacity', '1');
    await page.mouse.down();
    const target = await gantt.box(gantt.connector('B', to));
    await page.mouse.move(target.cx, target.cy, { steps: 10 });
    await page.mouse.up();
    await expect
      .poll(async () => (await gantt.task('B')).dependencies)
      .toEqual([type === 'FS' ? 'A' : { taskId: 'A', type }]);
    expect(await gantt.start('B'), 'auto-scheduled').toBe(start);
  });
}

test('links are deleted at the arrowhead and made with the keyboard', async ({ gantt, page }) => {
  await gantt.open('links');
  await gantt.leave();
  const target = await gantt.box(gantt.bar('C'));
  await page.mouse.click(target.x - 6, target.cy);
  await expect.poll(async () => (await gantt.task('C')).dependencies).toEqual([]);

  await gantt.bar('A').focus();
  await page.keyboard.press('Shift+L');
  await gantt.bar('B').focus();
  await page.keyboard.press('Shift+Enter');
  await expect
    .poll(async () => (await gantt.task('B')).dependencies)
    .toEqual([{ taskId: 'A', type: 'SF' }]);
});

test('a link that closes a cycle through a group is refused', async ({ gantt, page }) => {
  await gantt.open('cycle');
  await gantt.bar('B').hover();
  const source = await gantt.box(gantt.connector('B', 'end'));
  await page.mouse.move(source.cx, source.cy, { steps: 20 });
  await page.mouse.down();
  const target = await gantt.box(gantt.bar('A'));
  await page.mouse.move(target.cx, target.cy, { steps: 10 });
  await page.mouse.up();
  await expect(page.locator('[aria-live]')).toContainText('circular');
  expect(await gantt.log()).toEqual([]);
});

test('tasks with unusable dates keep their rows', async ({ gantt }) => {
  await gantt.open('badDates');
  expect(await gantt.tree()).toBe('ok empty bad typing');
  await expect(gantt.part('taskBar')).toHaveCount(1);
  await gantt.dragRow('bad', 'ok', 0.1);
  await expect.poll(() => gantt.tree()).toBe('bad ok empty typing');
});

test('a group covers the milestone that closes it', async ({ gantt }) => {
  await gantt.open('groupMilestone');
  const [group, milestone] = [await gantt.box(gantt.bar('P')), await gantt.box(gantt.bar('M'))];
  expect(group.right).toBeCloseTo(milestone.right, 0);
});

test('the critical path goes through a group', async ({ gantt, page }) => {
  await gantt.open('criticalPath');
  const critical = page.locator('.mantine-Gantt-taskBar[data-critical]');
  await expect(critical).toHaveCount(2);
  await expect(critical.first()).toHaveAttribute('data-task-id', 'A');
  await expect(critical.last()).toHaveAttribute('data-task-id', 'B');
});

test('a pinch zooms in proportion, a wheel notch by 10%', async ({ gantt, page }) => {
  await gantt.open('basic');
  const { x, y } = await gantt.box(gantt.timeline);
  await page.mouse.move(x + 200, y + 200);
  await page.keyboard.down('Control');
  for (let i = 0; i < 15; i++) {
    await page.mouse.wheel(0, -1);
    await page.waitForTimeout(16);
  }
  const width = () => page.evaluate(() => window.columnWidth!);
  await expect.poll(width).toBeGreaterThanOrEqual(45);
  await page.waitForTimeout(100);
  const pinched = await width();
  expect(pinched).toBeLessThanOrEqual(48);
  await page.mouse.wheel(0, -100);
  await expect.poll(width).toBe(Math.round(pinched * 1.1));
  await page.keyboard.up('Control');
});
