import { capsule, countUp, haptic, initFx, initSegmented, reducedMotion, spring } from './fx.js';
import { addYears, countdownText, formatDate, isRecurring, isValidDate, parts, todayLocal } from './dates.js';
import { buildCalendar } from './ics.js';
import {
  CATEGORIES,
  COMMON_CURRENCIES,
  DEFAULT_REMINDERS,
  REMINDER_PRESETS,
  TEMPLATES,
  currencyForLocale,
  dueForNotification,
  formatMoney,
  markRenewed,
  matchesFilter,
  optionToRepeat,
  reminderWindow,
  repeatLabel,
  rollForward,
  sortByUrgency,
  summarize,
  templateDraft,
  yearlyCost,
} from './items.js';
import { STORAGE_KEY, UNREADABLE_KEY, createStore, exportData, mergeItems, normalizeItem, validateImport } from './store.js';
import { compactCountdown, dateAtX, ringFraction, ringTone, timelineLayout } from './view.js';

initFx();
if (location.protocol === 'app:') document.documentElement.classList.add('is-desktop');

const locale = navigator.language || 'en';
const $ = (sel) => document.querySelector(sel);
const motion = () => (reducedMotion() ? 'auto' : 'smooth');

// ---------------------------------------------------------------- icons (inline SVG, 24px grid)

const SVG_NS = 'http://www.w3.org/2000/svg';
const ICONS = {
  plus: '<path d="M12 5v14M5 12h14"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  calendar: '<rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
  edit: '<path d="M4 20h4L19 9a2.83 2.83 0 0 0-4-4L4 16v4z"/><path d="M13.5 6.5l4 4"/>',
  trash: '<path d="M4.5 7h15M10 11v6M14 11v6M6 7l1 12.2A2 2 0 0 0 9 21h6a2 2 0 0 0 2-1.8L18 7M9 7V4.5h6V7"/>',
  bell: '<path d="M6 9a6 6 0 0 1 12 0c0 6 2.5 7.5 2.5 7.5h-17S6 15 6 9z"/><path d="M10 20a2.2 2.2 0 0 0 4 0"/>',
  auto: '<path d="M20 11.5A8 8 0 0 0 6 6.3L4 8.5M4 4v4.5h4.5"/><path d="M4 12.5a8 8 0 0 0 14 5.2l2-2.2M20 20v-4.5h-4.5"/>',
  money: '<rect x="3" y="6" width="18" height="13" rx="3"/><circle cx="12" cy="12.5" r="2.5"/>',
  warn: '<path d="M12 3l9.5 17h-19L12 3z"/><path d="M12 10v4M12 17.5h.01"/>',
  // categories
  id: '<rect x="3" y="5" width="18" height="14" rx="3"/><circle cx="9" cy="11" r="2.2"/><path d="M5.8 16c.6-1.6 1.8-2.4 3.2-2.4s2.6.8 3.2 2.4M15 10h3M15 13.5h3"/>',
  shield: '<path d="M12 3l7 3v5.2c0 4.4-3 8.1-7 9.8-4-1.7-7-5.4-7-9.8V6l7-3z"/><path d="M9 12l2 2 4-4"/>',
  wrench: '<path d="M14.7 6.3a4 4 0 0 0-5.3 5.2L4 17v3h3l5.4-5.4a4 4 0 0 0 5.2-5.3l-2.4 2.4-2.6-.6-.6-2.6 2.7-2.2z"/>',
  repeat: '<path d="M17 2.5l3 3-3 3"/><path d="M4 11V9.5a4 4 0 0 1 4-4h12"/><path d="M7 21.5l-3-3 3-3"/><path d="M20 13v1.5a4 4 0 0 1-4 4H4"/>',
  card: '<rect x="3" y="5" width="18" height="14" rx="3"/><path d="M12 8.5l1.2 2.4 2.6.4-1.9 1.8.5 2.6-2.4-1.3-2.4 1.3.5-2.6-1.9-1.8 2.6-.4z"/>',
  car: '<path d="M4 16.5V12l2-5h12l2 5v4.5"/><path d="M4 12h16"/><circle cx="7.5" cy="16.5" r="1.8"/><circle cx="16.5" cy="16.5" r="1.8"/><path d="M4 16.5v2M20 16.5v2"/>',
  home: '<path d="M4 11l8-7 8 7"/><path d="M6 9.5V20h12V9.5"/><path d="M10 20v-5h4v5"/>',
  heart: '<path d="M20.5 8.8A4.9 4.9 0 0 0 12 5.6a4.9 4.9 0 0 0-8.5 3.2c0 5.3 8.5 10.7 8.5 10.7s8.5-5.4 8.5-10.7z"/>',
  tag: '<path d="M20.6 13.4l-7.2 7.2a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8z"/><circle cx="7.5" cy="7.5" r="1.4"/>',
  // templates
  passport: '<rect x="5" y="2.5" width="14" height="19" rx="2.5"/><circle cx="12" cy="10" r="3.2"/><path d="M8.8 10h6.4M12 6.8c1 1 1.4 2 1.4 3.2s-.4 2.2-1.4 3.2M12 6.8c-1 1-1.4 2-1.4 3.2s.4 2.2 1.4 3.2M9 17h6"/>',
  phone: '<rect x="7" y="2.5" width="10" height="19" rx="2.5"/><path d="M11 18.5h2"/>',
  play: '<rect x="3" y="5" width="18" height="13" rx="3"/><path d="M10 9v5l4.2-2.5L10 9z"/><path d="M8 21h8"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.6 3.7 5.6 3.7 9s-1.2 6.4-3.7 9M12 3c-2.5 2.6-3.7 5.6-3.7 9s1.2 6.4 3.7 9"/>',
  dumbbell: '<path d="M6.5 7v10M17.5 7v10M3.5 9.5v5M20.5 9.5v5M6.5 12h11"/>',
};

function svgIcon(name, stroke = 2) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', String(stroke));
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = ICONS[name] || ICONS.tag;
  return svg;
}

const CAT = {
  'ID & documents': { icon: 'id', cls: 'c-id' },
  Insurance: { icon: 'shield', cls: 'c-ins' },
  Warranty: { icon: 'wrench', cls: 'c-war' },
  Subscription: { icon: 'repeat', cls: 'c-sub' },
  Membership: { icon: 'card', cls: 'c-mem' },
  Vehicle: { icon: 'car', cls: 'c-veh' },
  'Home & utilities': { icon: 'home', cls: 'c-home' },
  Health: { icon: 'heart', cls: 'c-health' },
  Other: { icon: 'tag', cls: 'c-other' },
};
const catOf = (c) => CAT[c] || CAT.Other;

const TEMPLATE_ICON = {
  passport: 'passport',
  licence: 'id',
  'car-insurance': 'car',
  'health-insurance': 'heart',
  'phone-warranty': 'phone',
  streaming: 'play',
  domain: 'globe',
  gym: 'dumbbell',
};

// ---------------------------------------------------------------- storage

function pickStorage() {
  let s = null;
  try {
    s = window.localStorage;
    const probe = '__renewly_probe__';
    s.setItem(probe, '1');
    s.removeItem(probe);
    return { storage: s, persistent: true };
  } catch {
    // Full (the quota is shared with other apps on this origin) or blocked. A saved list is still shown;
    // saving then reports the error instead of the list looking empty.
    try {
      if (s && s.getItem(STORAGE_KEY) !== null) return { storage: s, persistent: false };
    } catch {
      /* blocked: fall back to memory */
    }
    const mem = new Map();
    return {
      storage: { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)) },
      persistent: false,
    };
  }
}

const { storage, persistent } = pickStorage();
const state = { items: [], meta: {} };
let store;

function defaultCurrency() {
  return state.meta.currency || currencyForLocale(locale);
}

function load() {
  store = createStore(storage, { defaultCurrency: currencyForLocale(locale) });
  const data = store.read();
  state.items = data.items;
  state.meta = data.meta;
  if (data.unreadable) {
    capsule.show('Some saved data could not be read. A copy is kept: see the message at the top.', { tone: 'warn', duration: 8000 });
  }
  showRecovery();
  const rolled = rollForward(state.items, todayLocal());
  if (rolled.changed) {
    state.items = rolled.items;
    save();
  }
}

function save() {
  try {
    store.write(state);
    return true;
  } catch {
    // After the caller's own message ("… added"), which would otherwise replace this one straight away.
    setTimeout(() => capsule.show('Could not save. Browser storage may be full or blocked.', { tone: 'danger', duration: 6000 }));
    return false;
  }
}

// ---------------------------------------------------------------- tiny DOM helper

function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === false || v === null || v === undefined) continue;
    if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = v;
    else if (k.startsWith('data-') || k.startsWith('aria-') || k === 'role' || k === 'for' || k === 'title') el.setAttribute(k, v);
    else el[k] = v;
  }
  for (const child of children.flat()) {
    if (child === null || child === undefined || child === false) continue;
    el.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return el;
}

// ---------------------------------------------------------------- labels

function reminderLabel(n) {
  if (n === 0) return 'On the day';
  if (n === 1) return '1 day';
  if (n % 7 === 0 && n <= 21) return n === 7 ? '1 week' : `${n / 7} weeks`;
  return `${n} days`;
}

function reminderSummary(list) {
  if (!list.length) return 'No reminders';
  const nums = [...list].sort((a, b) => b - a);
  if (nums.length === 1) return nums[0] === 0 ? 'On the day' : `${nums[0]} ${nums[0] === 1 ? 'day' : 'days'} before`;
  return `${nums.slice(0, -1).join(', ')} & ${nums.at(-1)} days before`;
}

function stateLabel(st) {
  if (st.state === 'overdue') return 'Overdue';
  if (st.state === 'soon') return st.days === 0 ? 'Due today' : 'Due soon';
  return 'Upcoming';
}

function verbFor(item) {
  if (!isRecurring(item.repeat)) return 'Expires';
  return item.autoRenew ? 'Renews' : 'Due';
}

const longDate = (d) => formatDate(d, locale, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });

function ringLabel(status) {
  const when = countdownText(status.days, locale);
  return status.days < 0 ? `Overdue, due ${when}` : `Due ${when}`;
}

// ---------------------------------------------------------------- countdown rings

const RING_C = 2 * Math.PI * 42;
const ringMemory = new Map(); // key -> last fraction shown, so rings animate only when something changed
const pendingRings = [];
const ringIO =
  'IntersectionObserver' in window
    ? new IntersectionObserver(
        (entries) => {
          for (const en of entries) {
            if (!en.isIntersecting) continue;
            ringIO.unobserve(en.target);
            en.target._play?.();
          }
        },
        { threshold: 0.35 },
      )
    : null;

function setRing(bar, f) {
  const v = Math.max(0, Math.min(1, f));
  bar.style.strokeDashoffset = (RING_C * (1 - v)).toFixed(2);
}

/** A ring for an item. The bar springs from the last value shown (or empty) once it is on screen. */
function ring(key, item, status, size = '') {
  const tone = ringTone(status.state);
  const frac = ringFraction(status.days, reminderWindow(item));
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 100 100');
  svg.setAttribute('aria-hidden', 'true');
  const track = document.createElementNS(SVG_NS, 'circle');
  const bar = document.createElementNS(SVG_NS, 'circle');
  for (const c of [track, bar]) {
    c.setAttribute('cx', '50');
    c.setAttribute('cy', '50');
    c.setAttribute('r', '42');
  }
  track.setAttribute('class', 'ring-track');
  bar.setAttribute('class', 'ring-bar');
  bar.setAttribute('transform', 'rotate(-90 50 50)');
  bar.setAttribute('stroke-dasharray', RING_C.toFixed(2));
  svg.append(track, bar);

  const cd = compactCountdown(status.days);
  const num = h('b', { class: `ring-num${/\d/.test(cd.num) ? '' : ' word'}`, text: cd.num });
  const center = h('div', { class: 'ring-center' }, num, cd.unit ? h('span', { class: 'ring-unit', text: cd.unit }) : null);
  const wrap = h('div', { class: `ring-wrap ${size} tone-${tone}`, role: 'img', 'aria-label': ringLabel(status) }, svg, center);

  const from = ringMemory.has(key) ? ringMemory.get(key) : 0;
  ringMemory.set(key, frac);
  setRing(bar, from);
  if (from !== frac) {
    wrap._play = () => {
      wrap._play = null;
      spring(from, frac, (v) => setRing(bar, v), { stiffness: 90, damping: 13 });
      if (size === 'xl' && /^\d+$/.test(cd.num)) countUp(num, Number(cd.num), { from: 0, duration: 1000, format: (n) => String(Math.round(n)) });
    };
    pendingRings.push(wrap);
  }
  return wrap;
}

/** Call after new rings are in the document. */
function flushRings() {
  while (pendingRings.length) {
    const wrap = pendingRings.shift();
    if (ringIO) ringIO.observe(wrap);
    else wrap._play?.();
  }
}

// ---------------------------------------------------------------- shared bits for cards

function tagsFor(item) {
  const tags = [h('span', { class: 'tag' }, svgIcon(catOf(item.category).icon), item.category)];
  tags.push(h('span', { class: 'tag' }, svgIcon(item.autoRenew && isRecurring(item.repeat) ? 'auto' : 'repeat'), item.autoRenew && isRecurring(item.repeat) ? `${repeatLabel(item.repeat)}, automatic` : repeatLabel(item.repeat)));
  if (typeof item.cost === 'number' && item.cost > 0) {
    const cur = item.currency || defaultCurrency();
    const per = yearlyCost(item);
    const text = per && periodSuffix(item.repeat) ? `${formatMoney(item.cost, cur, locale)}${periodSuffix(item.repeat)}` : formatMoney(item.cost, cur, locale);
    tags.push(h('span', { class: 'tag' }, svgIcon('money'), text));
  }
  if (item.remindBefore.length) {
    tags.push(h('span', { class: 'tag', title: `Reminders: ${item.remindBefore.map(reminderLabel).join(', ')} before` }, svgIcon('bell'), item.remindBefore.map(reminderLabel).join(', ')));
  }
  return h('div', { class: 'tags' }, tags);
}

function periodSuffix(repeat) {
  if (!isRecurring(repeat)) return '';
  if (repeat.unit === 'month' && repeat.interval === 1) return ' / month';
  if ((repeat.unit === 'year' && repeat.interval === 1) || (repeat.unit === 'month' && repeat.interval === 12)) return ' / year';
  return ` / ${repeatLabel(repeat).replace(/^Every /, '')}`;
}

const canRenewByHand = (item) => !(item.autoRenew && isRecurring(item.repeat));

function actionBtn(action, label, iconName, cls = 'btn act plain icon') {
  const b = h('button', { type: 'button', class: cls, 'data-action': action, 'aria-label': label, title: label }, svgIcon(iconName));
  return b;
}

// ---------------------------------------------------------------- next up (hero)

let heroSig = '';

function renderNextUp(sorted) {
  const el = $('#nextup');
  const top = sorted[0];
  const then = sorted.slice(1, 3);
  const sig = JSON.stringify([top, then.map((x) => [x.item.id, x.item.name, x.status.days])]);
  if (sig === heroSig) return;
  heroSig = sig;
  const { item, status } = top;
  const tone = ringTone(status.state);
  el.className = `glass nextup tone-${tone}`;
  el.dataset.id = item.id;

  const actions = [];
  if (canRenewByHand(item)) {
    actions.push(h('button', { type: 'button', class: 'btn primary', 'data-action': 'renew' }, svgIcon('check', 2.4), 'Mark renewed'));
  } else {
    actions.push(h('span', { class: 'auto-note' }, svgIcon('auto'), 'Renews automatically'));
  }
  actions.push(h('button', { type: 'button', class: 'btn liquid', 'data-action': 'ics', 'aria-label': `Add ${item.name} to calendar` }, svgIcon('calendar'), 'Calendar'));
  actions.push(h('button', { type: 'button', class: 'btn plain', 'data-action': 'edit', 'aria-label': `Edit ${item.name}` }, 'Edit'));

  const thenEl = then.length
    ? h(
        'p',
        { class: 'nu-then' },
        'Then: ',
        then.flatMap(({ item: it, status: st }, i) => [
          i ? ' · ' : '',
          h('button', { type: 'button', class: 'link-btn', 'data-action': 'jump', 'data-target': it.id, text: it.name }),
          ` ${countdownText(st.days, locale)}`,
        ]),
      )
    : null;

  el.replaceChildren(
    ring(`hero:${item.id}`, item, status, 'xl'),
    h(
      'div',
      { class: 'nu-main' },
      h('div', { class: 'nu-top' }, h('p', { class: 'eyebrow', text: 'Next up' }), h('span', { class: `chip ${tone}`, text: stateLabel(status) })),
      h('h2', { class: 'nu-name', text: item.name }),
      h('p', { class: 'nu-when' }, h('strong', { text: countdownText(status.days, locale) }), ` · ${verbFor(item)} ${longDate(status.date)}`),
      tagsFor(item),
    ),
    h('div', { class: 'nu-actions' }, actions),
    ...(thenEl ? [thenEl] : []),
  );
}

// ---------------------------------------------------------------- summary tiles

function renderSummary(today) {
  const s = summarize(state.items, today);
  const int = { format: (n) => String(Math.round(n)) };
  countUp($('#t-overdue'), s.overdue, int);
  countUp($('#t-soon'), s.next30, int);
  countUp($('#t-total'), s.total, int);
  const costs = Object.entries(s.yearly).sort((a, b) => b[1] - a[1]);
  // A count-up keeps writing to its element until it ends, so other text goes into a fresh element.
  const costEl = $('#t-cost');
  const fresh = (cur = '') => {
    const el = h('span', { 'data-cur': cur });
    costEl.replaceChildren(el);
    return el;
  };
  if (!costs.length) {
    fresh().textContent = '–';
  } else if (costs.length === 1) {
    const [cur, amount] = costs[0];
    const el = costEl.firstElementChild?.dataset.cur === cur ? costEl.firstElementChild : fresh(cur);
    countUp(el, amount, { format: (n) => formatMoney(n, cur, locale) });
  } else {
    fresh().textContent = costs.map(([cur, amount]) => formatMoney(amount, cur, locale)).join(' + ');
  }
  document.querySelector('.tile-overdue').classList.toggle('alert', s.overdue > 0);
  document.querySelector('.tile-soon').classList.toggle('alert', s.next30 > 0);
}

// ---------------------------------------------------------------- 12-month timeline

const tl = {
  layout: null,
  sorted: [],
  width: 0,
  rectLeft: 0,
  scrollLeft: 0,
  maxScroll: 0,
  hovering: false,
  drag: null,
  suppressClick: false,
  lens: null,
  lensTimer: 0,
  near: null,
};

const LANE_H = 52;
const LANES_TOP = 84; // the top row is kept clear for the floating date lens

function renderTimeline(sorted, today) {
  const scroller = $('#tl-scroller');
  const track = $('#tl-track');
  const width = scroller.clientWidth;
  if (!width) return;
  tl.sorted = sorted;
  tl.width = width;
  const narrow = width < 560;
  const gutter = narrow ? 66 : 92;
  const pxPerDay = Math.max(3, Math.min(6, (width - 2 * gutter) / 183)); // about six months in view
  const entries = sorted.map(({ item, status }) => ({ id: item.id, date: status.date, days: status.days, item, status }));
  const L = timelineLayout(entries, today, { pxPerDay, gutter, bubble: 46, maxLanes: 4 });
  tl.layout = L;

  const axisY = LANES_TOP + L.lanes * LANE_H + 8;
  const height = axisY + 40;
  track.style.width = `${L.width}px`;
  track.style.setProperty('--h', `${height}px`);

  const nodes = [];
  L.months.forEach((m, i) => {
    const band = h('div', { class: `tl-band${i % 2 ? ' alt' : ''}` });
    band.style.left = `${m.x}px`;
    band.style.width = `${m.width}px`;
    const showYear = i === 0 || m.month === 1;
    const label = h('span', {
      class: `tl-month${i === 0 ? ' now' : ''}`,
      text: formatDate(m.date, locale, showYear ? { month: 'short', year: 'numeric' } : { month: 'short' }),
    });
    label.style.left = `${m.x}px`;
    nodes.push(band, label);
  });

  const over = h('div', { class: 'tl-gutter overdue', text: 'Overdue' });
  over.style.width = `${L.x0}px`;
  const later = h('div', { class: 'tl-gutter later', text: 'Later' });
  later.style.width = `${L.width - L.x0 - L.rangeWidth}px`;
  nodes.push(over, later);

  const axis = h('div', { class: 'tl-axis' });
  axis.style.top = `${axisY}px`;
  nodes.push(axis);

  const todayEl = h('div', { class: 'tl-today' }, h('span', { class: 'tl-today-pill liquid tinted pill', text: 'Today' }));
  todayEl.style.left = `${L.todayX}px`;
  todayEl.style.height = `${height - 34 - 6}px`;
  nodes.push(todayEl);

  const bubbles = [...L.bubbles].sort((a, b) => a.x - b.x || a.lane - b.lane);
  for (const b of bubbles) {
    const tone = ringTone(b.status.state);
    const top = LANES_TOP + (L.lanes - 1 - b.lane) * LANE_H;
    const dot = h('span', { class: `tl-dot tone-${tone}` });
    dot.style.left = `${b.x}px`;
    dot.style.top = `${axisY + 1}px`;
    const btn = h(
      'button',
      {
        type: 'button',
        class: `tl-bubble tone-${tone}`,
        'data-id': b.id,
        'aria-label': `${b.item.name}: ${verbFor(b.item).toLowerCase()} ${longDate(b.status.date)}, ${countdownText(b.status.days, locale)}`,
      },
      svgIcon(catOf(b.item.category).icon),
    );
    btn.style.left = `${b.x}px`;
    btn.style.top = `${top}px`;
    btn.style.setProperty('--stem', `${Math.max(0, axisY - top - 44)}px`);
    nodes.push(dot, btn);
  }

  tl.lens = h(
    'div',
    { class: 'tl-lens', 'aria-hidden': 'true' },
    h('div', { class: 'tl-lens-pill liquid tinted pill' }, h('span', { class: 'dot' }), h('span', { class: 'tl-lens-text' })),
  );
  nodes.push(tl.lens);
  track.replaceChildren(...nodes);

  tl.rectLeft = scroller.getBoundingClientRect().left;
  tl.maxScroll = Math.max(0, L.width - width);
  tl.scrollLeft = scroller.scrollLeft;
  $('#tl-help').textContent = narrow ? 'Swipe to see the year. Tap an item to jump to it.' : 'Drag, scroll or use the arrow keys. Choose an item to jump to it.';
}

function lensShow(x, text, tone, snap = false) {
  const lens = tl.lens;
  if (!lens) return;
  lens.classList.toggle('instant', !snap && !!tl.drag);
  lens.style.transform = `translateX(${Math.round(x)}px)`;
  lens.querySelector('.tl-lens-text').textContent = text;
  lens.style.setProperty('--tone', tone ? `var(--tone-${tone})` : 'var(--accent)');
  lens.classList.add('show');
}

function lensHide() {
  tl.lens?.classList.remove('show');
  tl.near?.classList.remove('near');
  tl.near = null;
}

/** Shows the lens for track position x: snaps to a nearby item, otherwise shows the date. */
function lensAt(x) {
  const L = tl.layout;
  if (!L) return;
  let best = null;
  for (const b of L.bubbles) {
    const d = Math.abs(b.x - x);
    if (d <= 24 && (!best || d < Math.abs(best.x - x))) best = b;
  }
  const btn = best ? $(`#tl-track .tl-bubble[data-id="${CSS.escape(best.id)}"]`) : null;
  if (tl.near && tl.near !== btn) tl.near.classList.remove('near');
  tl.near = btn;
  btn?.classList.add('near');
  if (best) {
    lensShow(best.x, `${best.item.name} · ${formatDate(best.status.date, locale, { day: 'numeric', month: 'short', year: 'numeric' })}`, ringTone(best.status.state), true);
  } else if (x < L.x0) {
    lensShow(x, 'Overdue', 'danger');
  } else if (x > L.x0 + L.rangeWidth) {
    lensShow(x, 'More than a year away');
  } else {
    lensShow(x, longDate(dateAtX(L, x)));
  }
}

function setupTimeline() {
  const scroller = $('#tl-scroller');

  scroller.addEventListener('pointerenter', (e) => {
    if (e.pointerType === 'mouse') tl.hovering = true;
  });
  scroller.addEventListener('pointerleave', () => {
    tl.hovering = false;
    if (!tl.drag) lensHide();
  });
  scroller.addEventListener(
    'pointermove',
    (e) => {
      if (e.pointerType !== 'mouse' || !tl.layout) return;
      if (tl.drag) {
        const dx = e.clientX - tl.drag.x;
        if (!tl.drag.moved && Math.abs(dx) > 4) {
          // Capture only once it is a real drag, so a plain click still reaches the bubble under it.
          tl.drag.moved = true;
          scroller.setPointerCapture(tl.drag.id);
          scroller.classList.add('dragging');
        }
        if (tl.drag.moved) {
          const left = Math.max(0, Math.min(tl.maxScroll, tl.drag.left - dx));
          scroller.scrollLeft = left;
          tl.scrollLeft = left;
        }
      }
      lensAt(e.clientX - tl.rectLeft + tl.scrollLeft);
    },
    { passive: true },
  );
  scroller.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'mouse' || e.button !== 0) return;
    tl.drag = { x: e.clientX, left: tl.scrollLeft, moved: false, id: e.pointerId };
  });
  const endDrag = () => {
    if (!tl.drag) return;
    if (tl.drag.moved) {
      tl.suppressClick = true;
      setTimeout(() => (tl.suppressClick = false), 0);
    }
    tl.drag = null;
    scroller.classList.remove('dragging');
    if (!tl.hovering) lensHide();
  };
  scroller.addEventListener('pointerup', endDrag);
  scroller.addEventListener('pointercancel', endDrag);
  scroller.addEventListener(
    'click',
    (e) => {
      if (tl.suppressClick) {
        e.stopPropagation();
        e.preventDefault();
        return;
      }
      const b = e.target.closest('.tl-bubble');
      if (b) {
        haptic(6);
        jumpTo(b.dataset.id);
      }
    },
    true,
  );

  // Touch, keyboard and buttons scroll the strip: the lens then sits in the middle and reads the date there.
  scroller.addEventListener(
    'scroll',
    () => {
      tl.scrollLeft = scroller.scrollLeft;
      if (tl.hovering || tl.drag || !tl.layout || reducedMotion()) return;
      if (document.activeElement?.classList.contains('tl-bubble')) return;
      lensAt(tl.scrollLeft + tl.width / 2);
      clearTimeout(tl.lensTimer);
      tl.lensTimer = setTimeout(lensHide, 1100);
    },
    { passive: true },
  );

  scroller.addEventListener('focusin', (e) => {
    const b = e.target.closest?.('.tl-bubble');
    if (!b || !tl.layout) return;
    const data = tl.layout.bubbles.find((x) => x.id === b.dataset.id);
    if (data) lensAt(data.x);
  });
  scroller.addEventListener('focusout', (e) => {
    if (!scroller.contains(e.relatedTarget)) lensHide();
  });

  scroller.addEventListener('keydown', (e) => {
    const L = tl.layout;
    if (!L) return;
    const bubble = e.target.closest?.('.tl-bubble');
    if (bubble && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) {
      const all = [...scroller.querySelectorAll('.tl-bubble')];
      const i = all.indexOf(bubble);
      const next = all[i + (e.key === 'ArrowRight' ? 1 : -1)];
      if (next) next.focus();
      e.preventDefault();
      return;
    }
    if (e.target !== scroller) return;
    const month = 30.4 * L.pxPerDay;
    const moves = { ArrowRight: month, ArrowLeft: -month, PageDown: month * 3, PageUp: -month * 3 };
    if (e.key in moves) scroller.scrollBy({ left: moves[e.key], behavior: motion() });
    else if (e.key === 'Home') scroller.scrollTo({ left: 0, behavior: motion() });
    else if (e.key === 'End') scroller.scrollTo({ left: tl.maxScroll, behavior: motion() });
    else return;
    e.preventDefault();
  });

  const byMonth = (dir) => () => {
    if (!tl.layout) return;
    scroller.scrollBy({ left: dir * 30.4 * tl.layout.pxPerDay * 2, behavior: motion() });
  };
  $('#tl-prev').addEventListener('click', byMonth(-1));
  $('#tl-next').addEventListener('click', byMonth(1));
  $('#tl-today').addEventListener('click', () => {
    if (!tl.layout) return;
    scroller.scrollTo({ left: Math.max(0, tl.layout.todayX - tl.width / 3), behavior: motion() });
  });

  // Re-lay out when the strip changes width (rotation, window resize).
  let raf = 0;
  new ResizeObserver(() => {
    if (raf) return;
    raf = requestAnimationFrame(() => {
      raf = 0;
      const w = scroller.clientWidth;
      if (w && Math.abs(w - tl.width) > 24 && tl.sorted.length) renderTimeline(tl.sorted, todayLocal());
    });
  }).observe(scroller);
  addEventListener('resize', () => (tl.rectLeft = scroller.getBoundingClientRect().left), { passive: true });
}

// ---------------------------------------------------------------- item cards (keyed, so unchanged cards stay put)

const cardCache = new Map(); // id -> { sig, el }
let firstListRender = true;

function itemCard(item, status, enterIndex) {
  const tone = ringTone(status.state);
  const actions = [];
  if (canRenewByHand(item)) {
    actions.push(h('button', { type: 'button', class: 'btn act', 'data-action': 'renew', 'aria-label': `Mark ${item.name} renewed` }, svgIcon('check', 2.4), 'Renewed'));
  } else {
    actions.push(h('span', { class: 'auto-note small' }, svgIcon('auto'), 'Automatic'));
  }
  actions.push(h('span', { class: 'spacer' }));
  actions.push(actionBtn('ics', `Add ${item.name} to calendar`, 'calendar'));
  actions.push(actionBtn('edit', `Edit ${item.name}`, 'edit'));
  actions.push(actionBtn('delete', `Delete ${item.name}`, 'trash', 'btn act plain icon danger'));

  const el = h(
    'article',
    { class: `glass thin item tone-${tone}${enterIndex >= 0 ? ' enter' : ''}`, 'data-id': item.id, 'aria-label': item.name },
    ring(item.id, item, status),
    h(
      'div',
      { class: 'item-body' },
      h('div', { class: 'item-top' }, h('h3', { class: 'item-name', text: item.name }), h('span', { class: `chip ${tone}`, text: stateLabel(status) })),
      h('p', { class: 'item-when' }, `${verbFor(item)} ${formatDate(status.date, locale)} · `, h('strong', { text: countdownText(status.days, locale) })),
      tagsFor(item),
      item.notes ? h('p', { class: 'item-notes', text: item.notes }) : null,
    ),
    h('div', { class: 'item-actions' }, actions),
  );
  if (enterIndex >= 0) {
    el.style.setProperty('--i', String(Math.min(enterIndex, 10)));
    el.addEventListener('animationend', () => el.classList.remove('enter'), { once: true });
  }
  return el;
}

function renderList(visible) {
  const list = $('#list');
  const seen = new Set();
  let entering = 0;
  const els = visible.map(({ item, status }) => {
    seen.add(item.id);
    const sig = JSON.stringify([item, status.date, status.days, status.state]);
    const cached = cardCache.get(item.id);
    if (cached && cached.sig === sig) return cached.el;
    const el = itemCard(item, status, cached && !firstListRender ? -1 : entering++);
    cardCache.set(item.id, { sig, el });
    return el;
  });
  for (const id of [...cardCache.keys()]) if (!seen.has(id)) cardCache.delete(id);
  firstListRender = false;

  if (!visible.length) {
    const what = ui.query.trim() ? `Nothing matches "${ui.query.trim()}"` : 'Nothing in this category';
    els.push(
      h(
        'div',
        { class: 'glass no-match' },
        h('p', { text: `${what}.` }),
        h('button', { type: 'button', class: 'btn', 'data-action': 'clear-filter', text: 'Show all items' }),
      ),
    );
  }
  list.replaceChildren(...els);
}

// ---------------------------------------------------------------- category chips

const ui = { query: '', cat: 'all' };

function renderCatChips() {
  const counts = new Map();
  for (const i of state.items) counts.set(i.category, (counts.get(i.category) || 0) + 1);
  if (ui.cat !== 'all' && !counts.has(ui.cat)) ui.cat = 'all';
  const cats = CATEGORIES.filter((c) => counts.has(c));
  const wrap = $('#cat-chips');
  wrap.hidden = cats.length < 2;
  const chip = (value, label, n, iconName) =>
    h(
      'button',
      { type: 'button', class: 'cat-chip', 'data-cat': value, 'aria-pressed': String(ui.cat === value) },
      iconName ? svgIcon(iconName) : null,
      label,
      h('span', { class: 'n', text: String(n) }),
    );
  wrap.replaceChildren(chip('all', 'All', state.items.length), ...cats.map((c) => chip(c, c, counts.get(c), catOf(c).icon)));
}

// ---------------------------------------------------------------- render

function render() {
  const today = todayLocal();
  const has = state.items.length > 0;
  $('#empty').hidden = has;
  $('#dash').hidden = !has;
  $('#timeline').hidden = !has;
  $('#items-section').hidden = !has;
  $('#ics-all').disabled = !has;
  $('#ics-all-2').disabled = !has;
  $('#export-btn').disabled = !has;

  if (!has) {
    heroSig = '';
    cardCache.clear();
    $('#list').replaceChildren();
    return;
  }

  const sorted = sortByUrgency(state.items, today);
  renderNextUp(sorted);
  renderSummary(today);
  renderTimeline(sorted, today);
  renderCatChips();
  $('#items-count').textContent = String(state.items.length);

  const visible = sorted.filter(({ item }) => matchesFilter(item, ui.query, ui.cat));
  renderList(visible);
  const status = $('#list-status');
  status.textContent = visible.length && visible.length !== state.items.length ? `Showing ${visible.length} of ${state.items.length} items.` : '';
  flushRings();
}

function clearFilters() {
  ui.query = '';
  ui.cat = 'all';
  $('#search').value = '';
}

/** Scrolls to an item's card and highlights it. */
function jumpTo(id) {
  let card = $(`#list .item[data-id="${CSS.escape(id)}"]`);
  if (!card) {
    clearFilters();
    render();
    card = $(`#list .item[data-id="${CSS.escape(id)}"]`);
  }
  if (!card) return;
  card.querySelector('.item-actions button')?.focus({ preventScroll: true });
  card.scrollIntoView({ block: 'center', behavior: motion() });
  card.classList.remove('flash');
  void card.offsetWidth;
  card.classList.add('flash');
  clearTimeout(card._flashTimer);
  card._flashTimer = setTimeout(() => card.classList.remove('flash'), 1900);
}

// ---------------------------------------------------------------- downloads

function download(filename, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = h('a', { href: url, download: filename });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

function slug(s) {
  return (
    s
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 40) || 'item'
  );
}

function exportCalendar(items, filename) {
  const text = buildCalendar(items, { locale });
  download(filename, text, 'text/calendar;charset=utf-8');
  if (items.length === 1) {
    const n = new Set(items[0].remindBefore).size;
    capsule.show(n ? `Calendar file ready: open it to add the date and ${n} ${n === 1 ? 'reminder' : 'reminders'}` : 'Calendar file ready: open it to add the date', { tone: 'ok', duration: 4200 });
  } else {
    capsule.show(`Calendar file with ${items.length} items ready: open it to import`, { tone: 'ok', duration: 4200 });
  }
}

// ---------------------------------------------------------------- sheets

let lastFocus = null;

function setupDialog(dialog) {
  dialog.addEventListener('click', (e) => {
    if (e.target === dialog) dialog.close('cancel');
    else if (e.target.closest('[data-close]')) dialog.close('cancel');
  });
  dialog.addEventListener('close', () => {
    if (dialog.returnValue !== 'saved' && lastFocus && document.contains(lastFocus)) lastFocus.focus();
  });
}

const itemDialog = $('#item-dialog');
const form = $('#item-form');
let editingId = null;
let repeatSeg;

function fillSelect(select, options) {
  select.replaceChildren(...options.map(([value, label]) => h('option', { value, text: label })));
}

function renderReminderChips(selected) {
  const values = [...new Set([...REMINDER_PRESETS, ...selected])].sort((a, b) => b - a);
  $('#f-reminders').replaceChildren(
    ...values.map((n) => {
      const id = `rem-${n}`;
      const on = selected.includes(n);
      const input = h('input', { type: 'checkbox', id, value: String(n), checked: on });
      const label = h('label', { class: `rem-chip${on ? ' on' : ''}`, for: id }, input, svgIcon('check', 2.6), h('span', { text: reminderLabel(n) }));
      input.addEventListener('change', () => label.classList.toggle('on', input.checked));
      return label;
    }),
  );
}

function selectedReminders() {
  return [...$('#f-reminders').querySelectorAll('input:checked')].map((i) => Number(i.value));
}

function repeatValue() {
  return $('#f-repeat').querySelector('button[aria-selected="true"]')?.dataset.value || 'none';
}

function syncRepeatUI() {
  const v = repeatValue();
  for (const b of $('#f-repeat').querySelectorAll('button')) b.setAttribute('aria-checked', String(b.getAttribute('aria-selected') === 'true'));
  $('#custom-repeat').hidden = v !== 'custom';
  $('#f-interval').max = $('#f-unit').value === 'years' ? '50' : '120';
  $('#auto-wrap').hidden = v === 'none';
  if (v === 'none') $('#f-auto').checked = false;
}

function setRepeat(repeat) {
  let v = 'none';
  let unit = 'months';
  let n = 3;
  if (isRecurring(repeat)) {
    if (repeat.unit === 'month' && repeat.interval === 1) v = 'month';
    else if (repeat.unit === 'year' && repeat.interval === 1) v = 'year';
    else {
      v = 'custom';
      unit = repeat.unit === 'year' ? 'years' : 'months';
      n = repeat.interval;
    }
  }
  repeatSeg.select(v);
  $('#f-unit').value = unit;
  $('#f-interval').value = String(n);
  syncRepeatUI();
}

function readRepeat() {
  const v = repeatValue();
  if (v === 'month') return optionToRepeat('month-1');
  if (v === 'year') return optionToRepeat('year-1');
  if (v === 'custom') return optionToRepeat($('#f-unit').value === 'years' ? 'custom-years' : 'custom-months', $('#f-interval').value);
  return optionToRepeat('none');
}

function fillForm(draft) {
  $('#f-name').value = draft.name || '';
  $('#f-category').value = CATEGORIES.includes(draft.category) ? draft.category : 'Other';
  $('#f-date').value = draft.date || '';
  setRepeat(draft.repeat);
  $('#f-auto').checked = !!draft.autoRenew && isRecurring(draft.repeat);
  $('#f-cost').value = typeof draft.cost === 'number' ? String(draft.cost) : '';
  $('#f-currency').value = draft.currency || defaultCurrency();
  renderReminderChips(draft.remindBefore || DEFAULT_REMINDERS);
  $('#f-custom-rem').value = '';
  $('#f-notes').value = draft.notes || '';
  $('#form-error').hidden = true;
}

function openItemDialog(item, draft) {
  lastFocus = document.activeElement;
  editingId = item ? item.id : null;
  $('#dlg-title').textContent = item ? `Edit ${item.name}` : 'Add item';
  $('#save-btn').textContent = item ? 'Save changes' : 'Add item';
  $('#quick-wrap').hidden = !!item;
  itemDialog.returnValue = '';
  fillForm(
    item ||
      draft || {
        name: '',
        category: 'ID & documents',
        date: '',
        repeat: { unit: 'none', interval: 0 },
        remindBefore: DEFAULT_REMINDERS,
      },
  );
  itemDialog.showModal();
  if (draft && !item) $('#f-date').focus();
  else $('#f-name').focus();
}

function formError(message, field) {
  const el = $('#form-error');
  el.textContent = message;
  el.hidden = false;
  if (field) field.focus();
  return null;
}

function readForm() {
  const name = $('#f-name').value.trim();
  if (!name) return formError('Please give this item a name.', $('#f-name'));
  const date = $('#f-date').value;
  if (!isValidDate(date)) return formError('Please choose a date.', $('#f-date'));
  const repeat = readRepeat();
  const costText = $('#f-cost').value.trim();
  const cost = costText === '' ? null : Number(costText);
  if (cost !== null && !(Number.isFinite(cost) && cost >= 0)) {
    return formError('Cost must be a number, or leave it empty.', $('#f-cost'));
  }
  const currency = $('#f-currency').value.trim().toUpperCase() || defaultCurrency();
  if (!/^[A-Z]{3}$/.test(currency)) {
    return formError('Currency must be a 3-letter code such as USD, EUR or INR.', $('#f-currency'));
  }
  const existing = state.items.find((i) => i.id === editingId);
  const anchorDay = existing && existing.date === date ? existing.anchorDay : parts(date).d;
  return {
    id: existing?.id,
    name,
    category: $('#f-category').value,
    date,
    anchorDay,
    repeat,
    autoRenew: $('#f-auto').checked,
    cost,
    currency,
    remindBefore: selectedReminders(),
    notes: $('#f-notes').value.trim(),
    createdAt: existing?.createdAt,
    updatedAt: Date.now(),
  };
}

form.addEventListener('submit', (e) => {
  e.preventDefault();
  const raw = readForm();
  if (!raw) return;
  const { item, error } = normalizeItem(raw, { defaultCurrency: defaultCurrency() });
  if (!item) return formError(`Could not save: ${error}.`);
  const wasEditing = !!editingId;
  const idx = state.items.findIndex((i) => i.id === item.id);
  if (idx >= 0) state.items[idx] = item;
  else state.items.push(item);
  // Auto-renewing items entered with a past date move to their next date right away.
  state.items = rollForward(state.items, todayLocal()).items;
  state.meta.currency = item.currency;
  save();
  itemDialog.close('saved');
  render();
  haptic(10);
  capsule.show(wasEditing ? `${item.name} updated` : `${item.name} added`, { tone: 'ok' });
  jumpTo(item.id);
});

$('#f-unit').addEventListener('change', syncRepeatUI);

$('#add-rem').addEventListener('click', () => {
  const input = $('#f-custom-rem');
  const n = Math.round(Number(input.value));
  if (input.value === '' || !Number.isFinite(n) || n < 0 || n > 365) {
    formError('A reminder must be between 0 and 365 days before.', input);
    return;
  }
  $('#form-error').hidden = true;
  renderReminderChips([...new Set([...selectedReminders(), n])]);
  input.value = '';
  $(`#rem-${n}`).focus();
});

$('#f-custom-rem').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    $('#add-rem').click();
  }
});

// Renew sheet for one-time items.
const renewDialog = $('#renew-dialog');
let renewingId = null;

function openRenewDialog(item) {
  lastFocus = document.activeElement;
  renewingId = item.id;
  const today = todayLocal();
  $('#renew-title').textContent = `${item.name} renewed`;
  $('#renew-date').value = addYears(item.date < today ? today : item.date, 1);
  $('#renew-error').hidden = true;
  const quick = $('#renew-quick');
  quick.replaceChildren(
    h('span', { class: 'label', text: 'From today:' }),
    ...[1, 2, 5, 10].map((n) =>
      h('button', { type: 'button', class: 'qchip', 'data-years': String(n), text: n === 1 ? '1 year' : `${n} years` }),
    ),
  );
  renewDialog.returnValue = '';
  renewDialog.showModal();
  $('#renew-date').focus();
}

$('#renew-quick').addEventListener('click', (e) => {
  const b = e.target.closest('[data-years]');
  if (!b) return;
  $('#renew-date').value = addYears(todayLocal(), Number(b.dataset.years));
  for (const x of $('#renew-quick').querySelectorAll('.qchip')) x.classList.toggle('on', x === b);
});

$('#renew-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const date = $('#renew-date').value;
  if (!isValidDate(date)) {
    $('#renew-error').textContent = 'Please choose the new date.';
    $('#renew-error').hidden = false;
    $('#renew-date').focus();
    return;
  }
  const item = state.items.find((i) => i.id === renewingId);
  renewDialog.close('saved');
  if (item) applyRenewal(item, date);
});

function applyRenewal(item, newDate) {
  const before = { ...item };
  const renewed = markRenewed(item, todayLocal(), newDate);
  replaceItem(renewed);
  haptic(10);
  offerUndo(`${item.name} renewed: next ${formatDate(renewed.date, locale)}`, { tone: 'ok' }, () => {
    replaceItem(before);
    jumpTo(before.id);
  });
  jumpTo(item.id);
}

function replaceItem(item) {
  const idx = state.items.findIndex((i) => i.id === item.id);
  if (idx >= 0) state.items[idx] = item;
  save();
  render();
}

function deleteItem(id) {
  const idx = state.items.findIndex((i) => i.id === id);
  if (idx < 0) return;
  const card = $(`#list .item[data-id="${CSS.escape(id)}"]`);
  const nextId = card?.nextElementSibling?.dataset?.id || card?.previousElementSibling?.dataset?.id;
  const [removed] = state.items.splice(idx, 1);
  save();
  render();
  const next = nextId && $(`#list .item[data-id="${CSS.escape(nextId)}"] .item-actions button`);
  (next || $('#add-btn')).focus({ preventScroll: true });
  offerUndo(`${removed.name} deleted`, { tone: 'info', duration: 6000 }, () => {
    state.items.splice(Math.min(idx, state.items.length), 0, removed);
    save();
    render();
    jumpTo(removed.id);
  });
}

// ---------------------------------------------------------------- item actions (cards and hero)

function onItemAction(e) {
  const btn = e.target.closest('button[data-action]');
  if (!btn) return;
  const action = btn.dataset.action;
  if (action === 'clear-filter') {
    clearFilters();
    render();
    $('#search').focus();
    return;
  }
  if (action === 'jump') {
    jumpTo(btn.dataset.target);
    return;
  }
  const id = btn.closest('[data-id]')?.dataset.id;
  const item = state.items.find((i) => i.id === id);
  if (!item) return;
  if (action === 'edit') openItemDialog(item);
  else if (action === 'delete') deleteItem(item.id);
  else if (action === 'ics') exportCalendar([item], `${slug(item.name)}.ics`);
  else if (action === 'renew') {
    lastFocus = btn;
    if (isRecurring(item.repeat)) applyRenewal(item);
    else openRenewDialog(item);
  }
}

// ---------------------------------------------------------------- templates

function templateHint(t) {
  return `${repeatLabel(t.repeat)} · ${reminderSummary(t.remindBefore)}`;
}

function templateIcon(t, small = false) {
  return h('span', { class: `tpl-icon ${catOf(t.category).cls}` }, svgIcon(TEMPLATE_ICON[t.key] || catOf(t.category).icon, small ? 2.2 : 2));
}

function onTemplate(e) {
  const btn = e.target.closest('[data-template]');
  if (!btn) return;
  const draft = templateDraft(btn.dataset.template, todayLocal());
  draft.currency = defaultCurrency();
  if (itemDialog.open) {
    fillForm(draft);
    $('#f-date').focus();
  } else {
    openItemDialog(null, draft);
  }
}

// ---------------------------------------------------------------- backup

$('#export-btn').addEventListener('click', () => {
  download(`renewly-backup-${todayLocal()}.json`, exportData(state.items), 'application/json');
  capsule.show('Backup downloaded. Keep it somewhere safe.', { tone: 'ok' });
});

const pickBackup = () => $('#import-file').click();
$('#import-btn').addEventListener('click', pickBackup);
$('#restore-empty').addEventListener('click', pickBackup);

$('#import-file').addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  e.target.value = '';
  if (!file) return;
  let data;
  try {
    if (file.size > 5 * 1024 * 1024) throw new Error('too big');
    data = JSON.parse(await file.text());
  } catch {
    capsule.show('That file could not be read. Choose a Renewly backup (.json).', { tone: 'danger', duration: 5000 });
    return;
  }
  const { items, errors } = validateImport(data, { defaultCurrency: defaultCurrency() });
  if (!items.length) {
    capsule.show(errors[0] || 'No items found in that file.', { tone: 'danger', duration: 5000 });
    return;
  }
  const result = mergeItems(state.items, items);
  state.items = rollForward(result.items, todayLocal()).items;
  save();
  render();
  const counts = [`${result.added} added`, `${result.updated} updated`, `${result.unchanged} unchanged`];
  if (errors.length) counts.push(`${errors.length} skipped`);
  capsule.show(`Backup restored: ${counts.join(', ')}`, { tone: 'ok', duration: 5000 });
});

// ---------------------------------------------------------------- saved data that could not be read

// The message is built here, not in index.html, so a page from an older cached copy never lacks it.
let recover = null;
let copyDownloaded = false;

function showRecovery() {
  const copy = store.unreadableCopy();
  if (!copy) {
    recover?.el.remove();
    recover = null;
    return;
  }
  if (!recover) {
    const text = h('span');
    const get = h('button', { type: 'button', class: 'btn sm', text: 'Download the copy' });
    const del = h('button', { type: 'button', class: 'btn sm plain', text: 'Delete the copy' });
    get.addEventListener('click', downloadCopy);
    del.addEventListener('click', deleteCopy);
    const el = h('div', { class: 'banner glass', role: 'status' }, svgIcon('warn'), h('div', {}, text, h('div', { class: 'row' }, get, del)));
    $('#storage-warning').after(el);
    recover = { el, text, del };
  }
  recover.text.textContent =
    'Some data saved in this browser could not be read, so items may be missing from your list. A copy of it is kept here.' +
    (store.canSave() ? '' : ' There is no room to keep it, so changes are not saved until you download it.');
  recover.del.hidden = !copyDownloaded; // deleting is offered once the user has the file
}

function downloadCopy() {
  const copy = store.unreadableCopy();
  if (!copy) return;
  download(`renewly-unreadable-data-${todayLocal()}.json`, copy, 'application/json');
  copyDownloaded = true;
  store.release();
  showRecovery();
  capsule.show('Copy downloaded. Restore from backup brings back any items in it that can be read.', { tone: 'ok', duration: 6000 });
}

function deleteCopy() {
  const copy = store.unreadableCopy();
  store.discardUnreadable();
  showRecovery();
  $('#add-btn').focus({ preventScroll: true });
  offerUndo('Copy deleted', { tone: 'info', duration: 6000 }, () => {
    store.keepUnreadable(copy);
    showRecovery();
  });
}

// ---------------------------------------------------------------- undo

// The capsule's Undo button is last in the tab order and hides after a few seconds, so Ctrl+Z (⌘Z) undoes too.
// Undo offered in the status capsule. fx.js runs it on Ctrl+Z / Cmd+Z too (not while typing or under an open
// dialog) and makes the button unreachable once the capsule hides, so an expired undo can't run.
function offerUndo(text, options, onUndo) {
  let used = false;
  capsule.show(text, {
    ...options,
    action: {
      label: 'Undo',
      onClick: () => {
        if (used) return;
        used = true;
        onUndo();
      },
    },
  });
}

// ---------------------------------------------------------------- notifications

const canNotify = 'Notification' in window;

function updateNotifyUI() {
  const sw = $('#notify-switch');
  const text = $('#notify-text');
  if (!canNotify) {
    sw.disabled = true;
    sw.checked = false;
    text.textContent = 'This browser cannot show notifications. The calendar file still works.';
    return;
  }
  const p = Notification.permission;
  sw.disabled = p === 'denied';
  sw.checked = p === 'granted' && !state.meta.notifyOff;
  if (p === 'denied') text.textContent = 'Notifications are blocked for this site in your browser settings. The calendar file still works.';
  else if (sw.checked) text.textContent = 'On. Renewly notifies you once a day, when you open it and something is coming up.';
  else text.textContent = 'When you open Renewly and something is inside its reminder window.';
}

function runNotifications() {
  if (!canNotify || Notification.permission !== 'granted' || state.meta.notifyOff) return;
  const today = todayLocal();
  const last = { ...(state.meta.lastNotified || {}) };
  const due = dueForNotification(state.items, today, last);
  if (!due.length) return;
  for (const item of due.slice(0, 5)) {
    const st = sortByUrgency([item], today)[0].status;
    const when = countdownText(st.days, locale);
    try {
      new Notification(item.name, {
        body: st.days < 0 ? `Overdue: was due ${when}.` : `Due ${when} (${formatDate(st.date, locale)}).`,
        icon: 'icons/icon-192.png',
        tag: `renewly-${item.id}`,
      });
    } catch {
      // Some mobile browsers only allow notifications from a service worker; the calendar file still works.
    }
  }
  for (const item of due) last[item.id] = today;
  for (const id of Object.keys(last)) if (!state.items.some((i) => i.id === id)) delete last[id];
  state.meta.lastNotified = last;
  save();
}

$('#notify-switch').addEventListener('change', async (e) => {
  const sw = e.target;
  if (!sw.checked) {
    state.meta.notifyOff = true;
    save();
    updateNotifyUI();
    capsule.show('Notifications off', { tone: 'info' });
    return;
  }
  if (Notification.permission !== 'granted') {
    try {
      await Notification.requestPermission();
    } catch {
      /* older Safari uses a callback; permission is read below either way */
    }
  }
  if (Notification.permission === 'granted') {
    state.meta.notifyOff = false;
    save();
    updateNotifyUI();
    capsule.show('Notifications on', { tone: 'ok' });
    runNotifications();
  } else {
    updateNotifyUI();
    if (Notification.permission === 'denied') capsule.show('Notifications are blocked in your browser settings', { tone: 'warn' });
  }
});

// ---------------------------------------------------------------- wiring

function scheduleMidnight() {
  const now = new Date();
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 5);
  setTimeout(() => {
    const rolled = rollForward(state.items, todayLocal());
    if (rolled.changed) {
      state.items = rolled.items;
      save();
    }
    render();
    scheduleMidnight();
  }, next - now);
}

function init() {
  if (!persistent) $('#storage-warning').hidden = false;

  fillSelect($('#f-category'), CATEGORIES.map((c) => [c, c]));
  $('#currency-list').replaceChildren(...COMMON_CURRENCIES.map((c) => h('option', { value: c })));

  $('#templates').replaceChildren(
    ...TEMPLATES.map((t) =>
      h(
        'button',
        { type: 'button', class: 'tpl', 'data-template': t.key },
        templateIcon(t),
        h('span', {}, h('span', { class: 'tpl-name', text: t.name }), h('span', { class: 'tpl-hint', text: templateHint(t) })),
      ),
    ),
  );
  $('#quick-templates').replaceChildren(
    ...TEMPLATES.map((t) => h('button', { type: 'button', class: 'qchip', 'data-template': t.key }, templateIcon(t, true), t.name)),
  );
  $('#templates').addEventListener('click', onTemplate);
  $('#quick-templates').addEventListener('click', onTemplate);

  repeatSeg = initSegmented($('#f-repeat'), (value) => {
    syncRepeatUI();
    if (value !== 'none' && $('#f-category').value === 'Subscription') $('#f-auto').checked = true;
  });

  [itemDialog, renewDialog].forEach(setupDialog);

  $('#add-btn').addEventListener('click', () => openItemDialog(null));
  $('#add-own').addEventListener('click', () => openItemDialog(null));
  $('#list').addEventListener('click', onItemAction);
  $('#nextup').addEventListener('click', onItemAction);

  $('#search').addEventListener('input', (e) => {
    ui.query = e.target.value;
    render();
  });
  $('#cat-chips').addEventListener('click', (e) => {
    const b = e.target.closest('[data-cat]');
    if (!b) return;
    ui.cat = b.dataset.cat;
    render();
    $(`#cat-chips [data-cat="${CSS.escape(ui.cat)}"]`)?.focus();
  });

  const exportAll = () => {
    if (!state.items.length) return;
    exportCalendar(state.items, 'renewly-reminders.ics');
  };
  $('#ics-all').addEventListener('click', exportAll);
  $('#ics-all-2').addEventListener('click', exportAll);

  setupTimeline();

  // Another tab changed the data.
  window.addEventListener('storage', (e) => {
    if (e.key === UNREADABLE_KEY) showRecovery();
    if (e.key !== STORAGE_KEY) return;
    load();
    render();
  });

  // The date may have changed while the page sat in the background.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    const rolled = rollForward(state.items, todayLocal());
    if (rolled.changed) {
      state.items = rolled.items;
      save();
    }
    render();
    runNotifications();
  });

  load();
  render();
  updateNotifyUI();
  runNotifications();
  scheduleMidnight();

  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
}

init();
