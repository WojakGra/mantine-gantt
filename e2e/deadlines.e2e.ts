import { COLUMN, expect, test, type GanttPage } from './gantt-page';

/** What is drawn, in days from Feb 2. */
const drawn = (gantt: GanttPage) =>
  gantt.page.evaluate(() => {
    const all = (selector: string) =>
      Array.from(document.querySelectorAll<HTMLElement>(`.mantine-Gantt-${selector}`));
    const box = (node: Element) => node.getBoundingClientRect();
    const bars = all('taskBar');
    // One day long, from Feb 2.
    const unit = box(bars.find((bar) => bar.dataset.taskId === 'far')!);
    const day = (x: number) => Math.round((x - unit.left) / unit.width);
    const middle = (node: Element) => box(node).top + box(node).height / 2;
    const taskOf = (node: Element) =>
      bars.find((bar) => Math.abs(middle(bar) - middle(node)) < 4)!.dataset.taskId!;
    const late = (node: Element) => node.hasAttribute('data-overdue');
    return {
      slack: Object.fromEntries(
        all('slackBar').map((bar) => [taskOf(bar), [day(box(bar).left), day(box(bar).right)]])
      ),
      deadlines: Object.fromEntries(
        all('deadline').map((mark) => [
          taskOf(mark),
          [day(box(mark).left + box(mark).width / 2), late(mark)],
        ])
      ),
      overdueBars: bars.filter(late).map((bar) => bar.dataset.taskId),
      overdueRows: all('taskListRow')
        .filter(late)
        .map((row) => row.querySelector<HTMLElement>('[data-reorder-id]')!.dataset.reorderId),
    };
  });

const START = {
  slack: { B: [7, 9], E: [8, 16], far: [1, 17], bad: [1, 17] },
  deadlines: { B: [9, false], D: [15, true], M: [19, false], far: [120, false] },
  overdueBars: ['D'],
  overdueRows: ['D'],
};

test('slack and deadlines follow the tasks', async ({ gantt, page }) => {
  await gantt.open('deadlines');
  await expect.poll(() => drawn(gantt)).toEqual(START);

  await gantt.dragBar('B', 2 * COLUMN);
  await expect.poll(() => gantt.start('B')).toBe('2026-02-08');
  const onTime = await drawn(gantt);
  expect(onTime.slack.B, 'ends on its deadline').toBeUndefined();
  expect(onTime.overdueBars).toEqual(['D']);

  await gantt.dragBar('B', COLUMN);
  await expect
    .poll(() => drawn(gantt))
    .toMatchObject({
      overdueBars: ['B', 'D'],
      overdueRows: ['B', 'D'],
      deadlines: { B: [9, true] },
    });
  await expect(gantt.bar('B')).toHaveAttribute('aria-label', /Overdue, deadline Feb 10, 2026/);
  await gantt.bar('B').hover();
  await expect(page.getByRole('tooltip')).toContainText('Overdue, deadline Feb 10, 2026');

  await gantt.leave();
  await gantt.bar('B').focus();
  await gantt.undo(2);
  await expect.poll(() => drawn(gantt)).toEqual(START);

  await gantt.bar('D').focus();
  await page.keyboard.press('ArrowLeft');
  await expect
    .poll(() => drawn(gantt))
    .toMatchObject({ overdueBars: [], deadlines: { D: [15, false] } });
});

test('slack and deadlines keep their days in every view', async ({ gantt, page }) => {
  await gantt.open('deadlines');
  for (const mode of ['week', 'month'] as const) {
    await page.evaluate((viewMode) => window.setViewMode(viewMode), mode);
    await expect.poll(() => drawn(gantt), mode).toEqual(START);
  }
});

test('slack and deadlines let clicks through to the links', async ({ gantt }) => {
  await gantt.open('deadlines');
  for (const mark of [
    ...(await gantt.part('slackBar').all()),
    ...(await gantt.part('deadline').all()),
  ]) {
    await expect(mark).toHaveCSS('pointer-events', 'none');
  }
});
