import { expect, ROW, test } from './gantt-page';

test('rows are reordered and reparented with the mouse', async ({ gantt, page }) => {
  await gantt.open('basic');
  expect(await gantt.tree()).toBe('A P .B .C M X');
  const drops: [id: string, to: string, height: number, result: string][] = [
    ['X', 'A', 0.1, 'X A P .B .C M'],
    ['X', 'C', 0.9, 'A P .B .C .X M'],
    ['A', 'P', 0.5, 'P .B .C .X .A M'],
    ['P', 'M', 0.9, 'M P .B .C .X .A'],
    ['B', 'A', 0.1, 'M P .C .X .B .A'],
  ];
  for (const [id, to, height, result] of drops) {
    await gantt.dragRow(id, to, height);
    await expect.poll(() => gantt.tree(), `${id} to ${to}`).toBe(result);
  }

  const { length } = await gantt.log();
  await gantt.dragRow('A', 'M', 0.5);
  await expect(page.locator('[aria-live]')).toHaveText('Task not moved');
  await gantt.dragRow('P', 'C', 0.5);
  await gantt.dragRow('A', 'C', 0.1, { hold: true });
  await expect(gantt.part('dropIndicator')).toHaveAttribute('data-side', 'before');
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await expect(gantt.part('dropIndicator')).toHaveCount(0);
  expect(await gantt.log(), 'refused and cancelled drops change nothing').toHaveLength(length);

  // The empty area below the rows is the end of the top level.
  const handle = await gantt.box(gantt.reorderHandle('C'));
  await gantt.drag(handle.cx, handle.cy, 20, 400 - handle.cy);
  await expect.poll(() => gantt.tree()).toBe('M P .X .B .A C');

  const tops = (selector: string) =>
    gantt
      .part(selector)
      .evaluateAll((rows) =>
        rows.map((row) => Math.round(row.getBoundingClientRect().top)).sort((a, b) => a - b)
      );
  expect(await tops('timelineRow'), 'panes stay aligned').toEqual(await tops('taskListRow'));

  await gantt.bar('A').focus();
  await gantt.undo(6);
  await expect.poll(() => gantt.tree()).toBe('A P .B .C M X');
  await page.keyboard.press('Control+y');
  await expect.poll(() => gantt.tree()).toBe('X A P .B .C M');
});

test('a drop into a collapsed group opens it', async ({ gantt }) => {
  await gantt.open('basic');
  await gantt.part('expandChevron').click();
  await expect.poll(() => gantt.tree()).toBe('A P M X');
  await gantt.dragRow('A', 'P', 0.5);
  await expect.poll(() => gantt.tree()).toBe('P .B .C .A M X');
});

test('rows are moved with the arrow keys and keep focus', async ({ gantt, page }) => {
  await gantt.open('basic');
  await gantt.reorderHandle('X').focus();
  for (const [key, result] of [
    ['ArrowUp', 'A P .B .C X M'],
    ['ArrowUp', 'A X P .B .C M'],
    ['ArrowRight', 'A .X P .B .C M'],
    ['ArrowLeft', 'A X P .B .C M'],
    ['ArrowDown', 'A P .B .C X M'],
    ['ArrowRight', 'A P .B .C .X M'],
    ['ArrowUp', 'A P .B .X .C M'],
    ['ArrowLeft', 'A P .B .C X M'],
  ]) {
    await page.keyboard.press(key);
    await expect.poll(() => gantt.tree(), key).toBe(result);
    await expect(gantt.reorderHandle('X')).toBeFocused();
  }
});

test('a drag scrolls a long list past the rendered rows', async ({ gantt, page }) => {
  await gantt.open('long');
  const list = await gantt.box(gantt.list);
  const handle = await gantt.box(gantt.reorderHandle('T0'));
  await gantt.drag(handle.cx, handle.cy, 0, list.bottom - 4 - handle.cy, { hold: true });
  await expect.poll(() => gantt.scrollTop(gantt.list), { timeout: 15000 }).toBeGreaterThan(900);
  await expect(gantt.reorderHandle('T0'), 'its row is no longer rendered').toHaveCount(0);

  await page.mouse.move(handle.cx, list.cy, { steps: 3 });
  await page.waitForTimeout(100);
  await page.mouse.up();
  const scrollTop = await gantt.scrollTop(gantt.list);
  await expect.poll(() => gantt.log()).toEqual(['reorder']);
  const index = await page.evaluate(() => window.tasks.findIndex((task) => task.id === 'T0'));
  expect(Math.abs(index - (scrollTop + list.height / 2) / ROW)).toBeLessThan(1.5);
  expect(await gantt.scrollTop(gantt.timeline)).toBe(scrollTop);
});

test('a jump over a large group keeps the row in view and focused', async ({ gantt, page }) => {
  await gantt.open('long');
  await gantt.list.evaluate((node) => {
    node.scrollTop = node.scrollHeight;
  });
  await gantt.reorderHandle('Z').focus();
  await page.keyboard.press('ArrowUp');
  await expect.poll(() => gantt.log()).toEqual(['reorder']);
  await expect(gantt.reorderHandle('Z')).toBeFocused();
  await expect(gantt.reorderHandle('Z')).toBeInViewport({ ratio: 1 });
});

test('a new parent reschedules its successors, and the toolbar undoes both', async ({
  gantt,
  page,
}) => {
  await gantt.open('autoSchedule');
  const state = async () => [await gantt.tree(), await gantt.start('X')];
  await gantt.dragRow('L', 'P', 0.5);
  await expect.poll(state).toEqual(['P .B .L X', '2026-02-12']);
  expect(await gantt.log()).toEqual(['reorder']);

  const undo = page.getByRole('button', { name: 'Undo' });
  await undo.click();
  await expect.poll(state).toEqual(['P .B L X', '2026-02-04']);
  await expect(undo).toHaveAttribute('aria-disabled', 'true');
  // Safari does not focus a clicked button.
  await undo.focus();
  await page.keyboard.press('Control+y');
  await expect.poll(state).toEqual(['P .B .L X', '2026-02-12']);
  await undo.click();
  await page.getByRole('button', { name: 'Redo' }).click();
  await expect.poll(state).toEqual(['P .B .L X', '2026-02-12']);
});

for (const pane of ['list', 'timeline'] as const) {
  // Safari used to stop after some 300 px: the panes pulled each other back.
  test(`the wheel scrolls both panes from the ${pane}`, async ({ gantt, page }) => {
    await gantt.open('long');
    const { x, y } = await gantt.box(gantt[pane]);
    await page.mouse.move(x + 100, y + 100);
    for (let i = 0; i < 20; i++) {
      await page.mouse.wheel(0, 300);
      await page.waitForTimeout(16);
    }
    await expect
      .poll(() => Promise.all([gantt.list, gantt.timeline].map((node) => gantt.scrollTop(node))))
      .toEqual([6000, 6000]);
  });
}
