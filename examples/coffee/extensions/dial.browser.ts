import type { Render } from 'gigogne';

const SVG = 'http://www.w3.org/2000/svg';
const [CX, CY, R] = [400, 380, 300];

/** The point of the dial for a share between 0, on the left, and 1, on the right. */
const point = (share: number, r = R) => {
  const angle = Math.PI * (1 - share);
  return [CX + r * Math.cos(angle), CY - r * Math.sin(angle)] as const;
};
const arc = (from: number, to: number) => `M${point(from)} A${R} ${R} 0 0 1 ${point(to)}`;

export const render: Render = (host, card, { far }) => {
  const {
    least = 0,
    best = 0,
    most = 1,
    unit = '',
  } = card.fields as Record<string, number> & { unit?: string };
  const share = (value: number) => (value - least) / (most - least);

  const svg = host.appendChild(document.createElementNS(SVG, 'svg'));
  svg.setAttribute('viewBox', '0 0 800 520');
  svg.style.cssText =
    'width:100%; height:100%; fill:none; stroke:currentColor; stroke-width:34; stroke-linecap:round';
  const path = (d: string, style = '') => {
    const p = svg.appendChild(document.createElementNS(SVG, 'path'));
    p.setAttribute('d', d);
    p.style.cssText = style;
    return p;
  };
  path(arc(0, 1), 'opacity:.18');
  path(arc(Math.max(0, share(best) - 0.08), Math.min(1, share(best) + 0.08)), 'stroke:var(--accent)');
  const needle = path('', 'stroke-width:16');
  const words = svg.appendChild(document.createElementNS(SVG, 'text'));
  words.setAttribute('x', String(CX));
  words.setAttribute('y', String(CY + 110));
  words.style.cssText = 'fill:currentColor; stroke:none; font-size:64px; font-weight:700; text-anchor:middle';

  const turn = (value: number) => {
    needle.setAttribute('d', `M${CX} ${CY} L${point(share(value), R - 70)}`);
    words.textContent = `${value} ${unit}`;
  };
  turn(best);
  if (far) return;

  const slider = host.appendChild(document.createElement('input'));
  Object.assign(slider, { type: 'range', min: least, max: most, step: (most - least) / 100, value: best });
  slider.ariaLabel = card.title;
  slider.style.cssText =
    'position:absolute; left:20%; width:60%; bottom:0; height:40px; accent-color:var(--accent)';
  slider.oninput = () => turn(Number(slider.value));
};
