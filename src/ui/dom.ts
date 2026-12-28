/** Small helpers to make page elements. */
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', ...children: (Node | string)[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  e.append(...children);
  return e;
}
export const button = (cls = '') => { const b = el('button', cls); b.type = 'button'; return b; };
/** Text that stays left-to-right inside Arabic. */
export const ltr = (s: string) => { const b = el('bdi', '', s); b.dir = 'ltr'; return b; };
