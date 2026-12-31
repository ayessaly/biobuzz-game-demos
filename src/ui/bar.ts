/** The bar at the top of every page: name, the four pages, tools, language. And the line about the site, with its credits. */
import { isLocalCopy } from '../data';
import { button, el, ltr } from './dom';
import type { Key } from './i18n';

export type Page = 'demos' | 'lab' | 'match' | 'referee';
/** Slides name these pages and link to them. */
const PAGES: [Page, Key, string][] = [['demos', 'pmDemos', '#tour'], ['lab', 'codeButton', '#lab'], ['match', 'matchTitle', '#match'], ['referee', 'refTitle', '#referee']];

const LOGO = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 1.6 21 6.800v10.400L12 22.400 3 17.200V6.800z" fill="#ffc31f"/><path d="M12 7.200l4.200 2.400v4.800L12 16.800l-4.200-2.400V9.600z" fill="#14202b"/></svg>';
const DOWNLOAD_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10.5 3h3v8.5H18l-6 6-6-6h4.5zM4 19h16v2.5H4z"/></svg>';
const ROBOT_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M11 2h2v3h6v12H5V5h6zM8 9v3h3V9zm5 0v3h3V9zM3 19h18v2.5H3z" fill-rule="evenodd"/></svg>';

/** One file with the whole site, made by scripts/single.mjs next to index.html. */
const DOWNLOAD = 'BIOBUZZ-all-demos.html';
/** The Control Hub's own web page, reachable only on the robot's Wi-Fi. SDK 12.0: port 8080, no CORS headers, so a page can open it but not talk to it. */
const ROBOT_PAGE = 'http://192.168.43.1:8080/';

/** How a page keeps its words in the chosen language: `t` fills an element, `name` labels it. */
export interface Words { t<E extends HTMLElement>(e: E, key: Key): E; name<E extends HTMLElement>(e: E, key: Key): E }

/** `manual`: where the page writes which manual the rules come from. */
export function siteBar(page: Page, { t, name }: Words, langBtn: HTMLElement, manual: HTMLElement) {
  const icon = (svg: string) => { const i = el('i'); i.innerHTML = svg; return i; };
  const nav = name(el('nav', 'pages', ...PAGES.map(([id, key, hash]) => {
    const a = t(el('a'), key);
    a.href = hash;
    if (id === page) a.setAttribute('aria-current', 'page');
    return a;
  })), 'pages');

  const tools = el('div', 'tools');
  if (!isLocalCopy) {
    const save = name(el('a', 'tool', icon(DOWNLOAD_ICON), t(el('span'), 'download')), 'downloadHint');
    save.href = DOWNLOAD;
    save.download = DOWNLOAD;
    // Browsers download from the network, not from the saved copy. Once the site is saved, hand the file over ourselves: works without internet.
    save.addEventListener('click', (e) => {
      if (!navigator.serviceWorker?.controller || save.href.startsWith('blob:')) return;
      e.preventDefault();
      void fetch(DOWNLOAD).then((r) => r.blob()).then((b) => {
        save.href = URL.createObjectURL(b);
        save.click();
        const used = save.href;
        save.href = DOWNLOAD;
        setTimeout(() => URL.revokeObjectURL(used), 60_000);
      });
    });
    tools.append(save);
  }
  const robotLink = (cls: string, ...content: Node[]) => {
    const a = el('a', cls, ...content);
    a.href = ROBOT_PAGE;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    return a;
  };
  // One press opens the robot's page. The help stays behind in this tab, for when that page does not load.
  const robot = name(robotLink('tool', icon(ROBOT_ICON), t(el('span'), 'robotPage')), 'robotHint');
  tools.append(robot, langBtn);

  const dialog = (opener: HTMLElement, title: Key, ...content: HTMLElement[]) => {
    const close = t(button(), 'close');
    const d = name(el('dialog', 'panel', t(el('h2'), title), ...content, close), title);
    opener.addEventListener('click', () => d.showModal());
    close.addEventListener('click', () => d.close());
    d.addEventListener('click', (e) => { if (e.target === d) d.close(); });
    d.addEventListener('keydown', (e) => e.stopPropagation());
    return d;
  };
  const about = t(button('about'), 'unofficial'), offline = el('p', 'small');
  about.setAttribute('aria-haspopup', 'dialog');
  const robotPanel = dialog(robot, 'robotPage', t(el('p'), 'robotIntro'), el('ol', '', t(el('li'), 'robotStep1'), t(el('li'), 'robotStep2')), el('p', 'go', robotLink('tool primary', t(el('span'), 'robotOpen')), ltr(ROBOT_PAGE)), t(el('p', 'small'), 'robotNote'), ...(isLocalCopy ? [] : [t(offline, 'offlineNot')]));
  const aboutPanel = dialog(about, 'about', t(el('p'), 'about1'), t(el('p'), 'about2'), el('ul', '', t(el('li'), 'creditFirst'), t(el('li'), 'creditGobilda'), t(el('li'), 'creditRev')));

  const header = el('header', 'bar', el('div', 'brand', icon(LOGO), t(el('h1'), 'title')), nav, tools, robotPanel, aboutPanel);
  return { header, note: el('p', 'note', about, ' · ', manual), offline };
}
