// Who does what, when: one line for each `who`, and one column for each moment of `when`, "1" or "1-2". Without a
// `when` that can be read, it lasts from the first moment to the last.
import type { Render } from '../index.ts';

const GAP = 0.8;
const WHEN = /^\s*([1-9]\d*)\s*(?:-\s*([1-9]\d*)\s*)?$/;

export const render: Render<{ who: 'text'; when: 'text' }> = (host, { cards }) => {
  const moments = cards.map(card => {
    const [, from, to = from] = WHEN.exec(card.fields.when ?? '') ?? [];
    return from ? [Number(from), Number(to)].sort((a, b) => a - b) : undefined;
  });
  const last = Math.max(1, ...moments.flatMap(moment => moment ?? []));
  const width = 100 / last;
  const tasks: Task[] = [];
  for (const [i, { address, title, fields }] of cards.entries()) {
    const [from = 1, to = last] = moments[i] ?? [];
    const task = { address, title, who: fields.who ?? '', from, to, row: 0 };
    // The same people may do two things at once: each then has a part of the height.
    while (tasks.some(other => meet(other, task))) ++task.row;
    tasks.push(task);
  }
  const namesIn = ({ who }: Task) => who.split(/,\s*/);
  const lanes = [...new Set(tasks.flatMap(namesIn))];
  const height = 100 / lanes.length;

  for (const [i, name] of lanes.entries()) {
    const lane = host.appendChild(document.createElement('div'));
    lane.textContent = name;
    lane.style.cssText = `position:absolute; left:0; right:0; top:${i * height}%; padding-top:6px;
      border-top:3px solid color-mix(in oklab, currentColor 20%, transparent); font-weight:600; font-size:25px`;
  }

  for (const task of tasks) {
    const rows = namesIn(task).map(name => lanes.indexOf(name));
    const [first, end] = [Math.min(...rows), Math.max(...rows) + 1];
    const count = Math.max(...tasks.map(({ who, row }) => (who === task.who ? row + 1 : 1)));
    const link = host.appendChild(document.createElement('a'));
    link.href = `#${task.address}`;
    link.ariaLabel = task.title;
    link.style.cssText = `position:absolute; border-radius:26px;
      left:${(task.from - 1) * width + GAP}%; width:${(task.to - task.from + 1) * width - 2 * GAP}%;
      top:calc(${first * height}% + 44px + (${(end - first) * height}% - 52px) * ${task.row / count});
      height:calc((${(end - first) * height}% - 52px) / ${count} - ${count > 1 ? 6 : 0}px);
      background:color-mix(in oklab, currentColor 9%, transparent)`;
  }
};

interface Task {
  address: string;
  title: string;
  who: string;
  from: number;
  to: number;
  row: number;
}

const meet = (a: Task, b: Task) => a.who === b.who && a.row === b.row && a.from <= b.to && b.from <= a.to;
