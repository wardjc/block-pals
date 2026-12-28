import type { ClockTime } from '../core/dinoPuzzles';
import type { Puzzle } from '../core/puzzles';

function span(cls: string, text?: string): HTMLSpanElement {
  const e = document.createElement('span');
  e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

function counters(n: number, picture: string): HTMLElement {
  const group = span('dino-counters');
  group.appendChild(span('dino-number', String(n)));
  const pile = span('dino-pile');
  pile.setAttribute('aria-hidden', 'true');
  for (let i = 0; i < n; i++) pile.appendChild(span('dino-counter', picture));
  group.appendChild(pile);
  return group;
}

function clockFace({ hour, minute }: ClockTime): SVGSVGElement {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 120 120');
  svg.setAttribute('class', 'dino-clock');
  svg.setAttribute('aria-hidden', 'true');
  const rim = document.createElementNS(ns, 'circle');
  rim.setAttribute('cx', '60');
  rim.setAttribute('cy', '60');
  rim.setAttribute('r', '57');
  svg.appendChild(rim);
  for (let n = 1; n <= 12; n++) {
    const label = document.createElementNS(ns, 'text');
    label.setAttribute('x', String(60 + 45 * Math.sin(n * Math.PI / 6)));
    label.setAttribute('y', String(60 - 45 * Math.cos(n * Math.PI / 6)));
    label.textContent = String(n);
    svg.appendChild(label);
  }
  for (const [length, angle, width] of [[26, (hour + minute / 60) * 30, 5], [39, minute * 6, 3]]) {
    const hand = document.createElementNS(ns, 'line');
    hand.setAttribute('x1', '60');
    hand.setAttribute('x2', '60');
    hand.setAttribute('y1', '60');
    hand.setAttribute('y2', String(60 - length));
    hand.setAttribute('stroke-width', String(width));
    hand.setAttribute('transform', `rotate(${angle} 60 60)`);
    svg.appendChild(hand);
  }
  return svg;
}

function scale(left: number[], right: number[]): HTMLElement {
  const beam = span('dino-scale');
  for (const side of [left.map(String), [...right.map(String), '?']]) {
    const pan = span('dino-pan');
    for (const n of side) pan.appendChild(span('dino-weight', n));
    beam.appendChild(pan);
  }
  return beam;
}

export function coinCards(values: number[]): HTMLElement {
  const row = span('dino-coins');
  row.setAttribute('role', 'img');
  row.setAttribute('aria-label', values.map(n => `${n}p`).join(' + '));
  for (const n of values) row.appendChild(span(`dino-coin coin-${n}`, `${n}p`));
  return row;
}

export function dinosaurPrompt(p: Puzzle): HTMLElement | SVGSVGElement | null {
  switch (p.kind) {
    case 'story': {
      if (!p.story || !p.picture) return null;
      const row = span('dino-story');
      for (const { n, sign } of p.story) {
        if (sign) row.appendChild(span('dino-number', sign));
        row.appendChild(counters(n, p.picture.image));
      }
      row.appendChild(span('dino-number', '= ?'));
      return row;
    }
    case 'share': {
      if (!p.share || !p.picture) return null;
      const row = span('dino-story');
      row.append(counters(p.share.total, p.picture.image), span('dino-number', '→'));
      const dinos = span('dino-share');
      for (let i = 0; i < p.share.between; i++) dinos.appendChild(span('dino-share-place', '🦕 ?'));
      row.appendChild(dinos);
      return row;
    }
    case 'balance': return p.balance ? scale(p.balance.left, p.balance.right) : null;
    case 'clock': return clockFace(p.clock);
    case 'coins': return span('dino-number', `${p.amount}p = ?`);
    case 'tale': {
      const lines = span('dino-tale');
      p.speech.forEach((line, i) => lines.appendChild(span(i === p.speech.length - 1 ? 'dino-tale-question' : '', line)));
      return lines;
    }
    default: return null;
  }
}
