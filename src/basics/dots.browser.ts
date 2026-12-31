// How many: one group of dots for each card inside.
import type { Render } from '../index.ts';

export const render: Render<{ count: 'number' }> = (host, { cards }) => {
  const most = Math.max(1, ...cards.map(card => card.fields.count ?? 0));
  const height = 100 / cards.length;
  const size = Math.min(
    30,
    (host.clientHeight * height) / 200,
    (host.clientWidth * 0.74) / Math.min(most, 40),
  );

  for (const [i, card] of cards.entries()) {
    const link = host.appendChild(document.createElement('a'));
    link.href = `#${card.address}`;
    link.ariaLabel = card.title;
    link.style.cssText = `position:absolute; left:0; top:${i * height + 1}%; width:22%; height:${height - 2}%`;

    const dots = host.appendChild(document.createElement('div'));
    dots.style.cssText = `position:absolute; right:0; top:${(i + 0.1) * height}%; height:${height * 0.8}%; width:76%;
      display:flex; flex-wrap:wrap; gap:${size * 0.3}px; align-content:center`;
    for (let n = 0; n < (card.fields.count ?? 0); ++n) {
      const dot = dots.appendChild(document.createElement('i'));
      dot.style.cssText = `width:${size * 0.7}px; height:${size * 0.7}px; border-radius:50%; background:currentColor`;
    }
  }
};
