import { test as base, expect, type Locator, type Page } from '@playwright/test';

export { expect };

/** Column and row size of every scenario, in px. */
export const COLUMN = 40;
export const ROW = 44;

/** `Intl` separates the time from AM/PM with a narrow no-break space. */
export const plain = (text: string | null) => (text ?? '').replace(/\s/g, ' ');

/** One chart, driven with real input. The scenarios are in `app.tsx`. */
export class GanttPage {
  readonly timeline: Locator;
  readonly list: Locator;

  constructor(readonly page: Page) {
    this.timeline = this.part('timelineBody');
    this.list = this.part('taskListBody');
  }

  async open(scenario: string) {
    await this.page.goto(`/#${scenario}`);
    await expect(this.part('root')).toBeVisible();
    await expect(this.part('taskBar').first()).toBeVisible();
  }

  part(selector: string) {
    return this.page.locator(`.mantine-Gantt-${selector}`);
  }

  bar(id: string) {
    return this.page.locator(`.mantine-Gantt-taskBar[data-task-id="${id}"]`);
  }

  connector(id: string, end: 'start' | 'end') {
    return this.bar(id).locator(`[data-link-end=${end}]`);
  }

  reorderHandle(id: string) {
    return this.page.locator(`[data-reorder-id="${id}"]`);
  }

  /** List row of a task, found by its label. */
  row(id: string) {
    const label = this.part('taskListCell').filter({ hasText: new RegExp(`^${id}$`) });
    return this.part('taskListRow').filter({ has: label });
  }

  async cells(id: string) {
    return (await this.row(id).locator('.mantine-Gantt-taskListCell').allTextContents()).map(plain);
  }

  /** Labels of the list from top to bottom, with a dot per level: `A P .B`. */
  tree() {
    return this.part('taskListRow').evaluateAll((rows) =>
      rows
        .map((row) => {
          const cell = row.querySelector<HTMLElement>('.mantine-Gantt-taskListCell')!;
          const indent = parseInt(cell.style.getPropertyValue('--gantt-indent'), 10) || 0;
          return '.'.repeat(indent / 16) + cell.textContent;
        })
        .join(' ')
    );
  }

  task(id: string) {
    return this.page.evaluate((taskId) => window.tasks.find((t) => t.id === taskId)!, id);
  }

  async start(id: string) {
    return (await this.task(id)).startDate as string;
  }

  /** `<start>+<duration>` */
  async dates(id: string) {
    const { startDate, duration } = await this.task(id);
    return `${startDate}+${duration}`;
  }

  log() {
    return this.page.evaluate(() => window.log);
  }

  scrollTop(pane: Locator) {
    return pane.evaluate((node) => node.scrollTop);
  }

  async box(target: Locator) {
    const box = (await target.boundingBox())!;
    return {
      ...box,
      right: box.x + box.width,
      bottom: box.y + box.height,
      cx: box.x + box.width / 2,
      cy: box.y + box.height / 2,
    };
  }

  /** Off the chart, so that nothing stays hovered. */
  async leave() {
    await this.page.mouse.move(700, 650);
  }

  /** Press at a point, move by an offset, and release unless told to hold. */
  async drag(x: number, y: number, dx: number, dy = 0, { hold = false } = {}) {
    const { mouse } = this.page;
    await mouse.move(x, y);
    await mouse.down();
    await mouse.move(x + dx, y + dy, { steps: 8 });
    if (!hold) {
      await mouse.up();
      await this.leave();
    }
  }

  async dragBar(id: string, dx: number, options?: { hold?: boolean }) {
    const { cx, cy } = await this.box(this.bar(id));
    await this.drag(cx, cy, dx, 0, options);
  }

  async resizeBar(id: string, end: 'start' | 'end', dx: number, options?: { hold?: boolean }) {
    const bar = await this.box(this.bar(id));
    await this.drag(end === 'end' ? bar.right - 2 : bar.x + 2, bar.cy, dx, 0, options);
  }

  /** Drag a row by its handle to a height (0-1) inside another row. */
  async dragRow(id: string, to: string, height: number, options?: { hold?: boolean }) {
    const handle = await this.box(this.reorderHandle(id));
    const target = await this.box(this.row(to));
    // The level of the drop does not follow the pointer's x, only its height in the row.
    const dy = target.y + target.height * height - handle.cy;
    await this.drag(handle.cx, handle.cy, 30, dy, options);
  }

  async undo(times = 1) {
    for (let i = 0; i < times; i++) {
      await this.page.keyboard.press('Control+z');
    }
  }
}

/** Every test also fails on an exception or a warning in the console. */
export const test = base.extend<{ gantt: GanttPage }>({
  gantt: async ({ page }, use) => {
    const problems: string[] = [];
    page.on('pageerror', (error) => problems.push(error.message));
    page.on('console', (message) => {
      // Firefox notes that the panes are synced on scroll.
      if (/^(error|warning)$/.test(message.type()) && !message.text().includes('scroll-linked')) {
        problems.push(message.text());
      }
    });
    await use(new GanttPage(page));
    expect(problems).toEqual([]);
  },
});
