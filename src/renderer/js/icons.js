/** Minimal stroke icon set (24×24, 1.6 stroke). Returns SVG elements. */
const NS = 'http://www.w3.org/2000/svg';

const PATHS = {
  radar: ['M12 12 L19 5', 'M12 3a9 9 0 1 0 9 9', 'M12 7a5 5 0 1 0 5 5', 'circle:12,12,1.2'],
  sparkle: ['M12 3v4', 'M12 17v4', 'M3 12h4', 'M17 12h4', 'M12 8l1.5 2.5L16 12l-2.5 1.5L12 16l-1.5-2.5L8 12l2.5-1.5z'],
  clock: ['circle:12,12,9', 'M12 7v5l3 2'],
  sliders: ['M4 6h10', 'M18 6h2', 'circle:16,6,2', 'M4 12h4', 'M12 12h8', 'circle:10,12,2', 'M4 18h12', 'M20 18h0', 'circle:18,18,2'],
  users: ['circle:9,8,3.5', 'M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6', 'M16 4.5a3.5 3.5 0 0 1 0 7', 'M18 14c2.2.6 3.5 2.7 3.5 6'],
  bookmark: ['M6 3h12v18l-6-4-6 4z'],
  bookmarkFill: ['fill:M6 3h12v18l-6-4-6 4z'],
  bell: ['M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z', 'M10 21h4'],
  settings: ['circle:12,12,3', 'M12 2.5v3', 'M12 18.5v3', 'M2.5 12h3', 'M18.5 12h3', 'M5.3 5.3l2.1 2.1', 'M16.6 16.6l2.1 2.1', 'M5.3 18.7l2.1-2.1', 'M16.6 7.4l2.1-2.1'],
  plus: ['M12 5v14', 'M5 12h14'],
  x: ['M6 6l12 12', 'M18 6L6 18'],
  external: ['M14 4h6v6', 'M20 4l-9 9', 'M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5'],
  thumbDown: ['M10 14H5a2 2 0 0 1-2-2.3l1.2-6A2 2 0 0 1 6.2 4H15v10l-3.5 6.5A1.8 1.8 0 0 1 8.2 19z', 'M15 4h4v10h-4'],
  archive: ['M3 4h18v4H3z', 'M5 8v12h14V8', 'M10 12h4'],
  eyeOff: ['M3 3l18 18', 'M10.6 6.1A10 10 0 0 1 12 6c5 0 9 6 9 6a17 17 0 0 1-3.2 3.8', 'M6.4 7.6A17 17 0 0 0 3 12s4 6 9 6a9 9 0 0 0 3.9-.9', 'M9.9 10a3 3 0 0 0 4.1 4.1'],
  undo: ['M9 14L4 9l5-5', 'M4 9h10a6 6 0 0 1 0 12h-3'],
  trash: ['M4 7h16', 'M9 7V4h6v3', 'M6 7l1 13h10l1-13'],
  edit: ['M4 20h4L19 9l-4-4L4 16z', 'M13.5 6.5l4 4'],
  copy: ['M9 9h11v11H9z', 'M5 15H4V4h11v1'],
  image: ['M3 5h18v14H3z', 'circle:8.5,10,1.5', 'M21 16l-5-5-9 8'],
  check: ['M5 12.5l4.5 4.5L19 7'],
  link: ['M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1', 'M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1'],
  info: ['circle:12,12,9', 'M12 11v5', 'M12 7.5v.5'],
  alert: ['M12 3l10 18H2z', 'M12 10v4', 'M12 17v.5'],
  search: ['circle:11,11,6.5', 'M16 16l4.5 4.5'],
  upload: ['M12 16V4', 'M7 9l5-5 5 5', 'M4 20h16'],
  pause: ['M8 5v14', 'M16 5v14'],
  play: ['M7 5l12 7-12 7z'],
  refresh: ['M20 11a8 8 0 0 0-14.6-4.5L4 8', 'M4 4v4h4', 'M4 13a8 8 0 0 0 14.6 4.5L20 16', 'M20 20v-4h-4'],
  folder: ['M3 6h6l2 2h10v11H3z'],
  download: ['M12 4v12', 'M7 11l5 5 5-5', 'M4 20h16'],
  flask: ['M9 3h6', 'M10 3v6L4.5 19A1.5 1.5 0 0 0 5.8 21h12.4a1.5 1.5 0 0 0 1.3-2L14 9V3', 'M7 15h10'],
  chevronRight: ['M9 6l6 6-6 6'],
  dot: ['circle:12,12,3'],
};

export function icon(name, cls) {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.6');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  if (cls) svg.setAttribute('class', cls);
  for (const d of PATHS[name] || []) {
    if (d.startsWith('circle:')) {
      const [cx, cy, r] = d.slice(7).split(',');
      const c = document.createElementNS(NS, 'circle');
      c.setAttribute('cx', cx);
      c.setAttribute('cy', cy);
      c.setAttribute('r', r);
      svg.appendChild(c);
    } else if (d.startsWith('fill:')) {
      const p = document.createElementNS(NS, 'path');
      p.setAttribute('d', d.slice(5));
      p.setAttribute('fill', 'currentColor');
      svg.appendChild(p);
    } else {
      const p = document.createElementNS(NS, 'path');
      p.setAttribute('d', d);
      svg.appendChild(p);
    }
  }
  return svg;
}
