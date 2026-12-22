// Logos from simple-icons; a simple line icon when simple-icons has none.
import * as simpleIcons from 'simple-icons';

const slugKey = (slug) => 'si' + slug.charAt(0).toUpperCase() + slug.slice(1);

// Line icons drawn on a 24x24 box (stroke only).
const LINE = {
  linkedin:
    '<rect x="2.5" y="2.5" width="19" height="19" rx="3"/><path d="M7.5 10.5v6M7.5 7.4v.2M11.5 16.5v-6M11.5 13c0-1.6 1.1-2.6 2.5-2.6s2.5 1 2.5 2.6v3.5"/>',
  email: '<rect x="2.5" y="5" width="19" height="14" rx="2"/><path d="M3 6.5l9 6.5 9-6.5"/>',
  mail: '<rect x="2.5" y="5" width="19" height="14" rx="2"/><path d="M3 6.5l9 6.5 9-6.5"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
  box: '<rect x="3.5" y="3.5" width="17" height="17" rx="3"/><path d="M8 12h8M12 8v8"/>',
};

export function hasSimpleIcon(slug) {
  return Boolean(simpleIcons[slugKey(slug)]);
}

/** Icon at (x,y) with the given size and colour. */
export function icon(slug, x, y, size, color) {
  const si = simpleIcons[slugKey(slug)];
  const s = size / 24;
  if (si) return `<path transform="translate(${x} ${y}) scale(${s})" fill="${color}" d="${si.path}"/>`;
  const line = LINE[slug] ?? LINE.box;
  return `<g transform="translate(${x} ${y}) scale(${s})" fill="none" stroke="${color}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${line}</g>`;
}
