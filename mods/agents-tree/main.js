// Agents in grouped or priority views; parents take their most urgent sub-agent's place.
// agents-tree: cloned from Herdr's agents mod (herdr-app v0.1.20). Added: spaces named `group/name` gathered under foldable group
// headings, sub-agent trees, a tag pill for terminals with labels, and, from the agent's own OSC 7501 report, its
// `title` as the row's name (for a tab nobody named) and its `msg` (what it's doing now) as the name's tooltip.

import { View, div, image, svg } from 'gpui-kit';
import { v_flex, h_flex, v_virtual_list, Scrollbar } from 'gpui-base';
import {
  agents,
  terminals,
  panes,
  focused,
  spaces,
  run,
  theme,
  shared,
  setShared,
  setAgentOrder,
  openOverlay,
  closeOverlay,
  props,
  window,
  layout,
  settings,
  layoutOptions,
} from 'herdr';
// The list as flat items with exact heights, drawn lazily (only the rows on screen), and where a row's parts are.
import { flatten, heightsOf, agentZones, subZones, hit, NEEDS_YOU_W } from './flat.js';
// Switches set by a layout option or a block prop.
import { setting } from './setting.js';
// Name-prefix groups (`group/name`).
import { splitName, sections, tally, heading, foldKey, loadFolds, saveFolds, toggleFold } from './grouping.js';
// Each agent's context-window use, from its terminal's `ctx.percent` label.
import { CTX_KEY, ctxPercent, ctxColor, ctxText, ctxTip, CTX_TEXT_SIZE } from './ctx.js';
// A "tag" pill on rows whose terminal carries labels, and the popup listing them.
import { DEFAULT_EXCLUDE_GLOBS, globsFrom, quietFor, pillTip, pillIcon, popupOverlay, popupView } from './labels.js';

// The label pills and their popup: the layout option `agents_tree_show_labels` when the layout declares it
// (Settings > Look, "Agents tree: show labels"), else the block prop `show_labels`, else on.
const labelsOn = () => setting(layoutOptions().agents_tree_show_labels, props()?.show_labels, true);

// Labels that never earn a pill (listed dimmed in the popup): the block prop `exclude_labels_globs`
// (`"content": { "mod": "agents-tree", "props": { "exclude_labels_globs": ["herdr.*"] } }`), else Herdr's own
// labels and `ctx.percent`, which the row already shows.
const EXCLUDE_DEFAULT = [...DEFAULT_EXCLUDE_GLOBS, CTX_KEY];

function find(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = find(child, id);
    if (found) return found;
  }
  return null;
}

// The sidebar's rail goes by its width, not a flag: dragging its edge narrows it too.
const narrow = () => (find(layout(), 'sidebar')?.size?.px ?? Infinity) < 160;

// To the rail (on macOS wide enough for the traffic lights), or back to the width it had.
function toggleSidebar() {
  const width = find(layout(), 'sidebar')?.size?.px;
  if (!narrow()) setShared('sidebar.width', width);
  // Mods edited before the rail went by width still read the flag.
  setShared('sidebar.collapsed', !narrow());
  run('layout.resize', {
    id: 'sidebar',
    px: narrow() ? (shared('sidebar.width') ?? 268) : window()?.platform === 'macos' ? 76 : 44,
  });
}

// Drops what an agent puts before its title: a status glyph or spinner and the separator
// after it ("✦  Working", "⠋ - Thinking"), and Codex's blinking "[ ! ] " / "[ . ] " mark.
// Stops at an opening bracket or quote, so a title that starts with one ("[web] login") keeps it.
// and at an emoji ("🔴 login", "❤️ deploy"), except for known status marks.
const clean = (s) =>
  (s ?? '')
    .replace(
      /^(?:\[ [!.] \] |[✋⏳]\uFE0F?(?=\s)|(?!(?:\p{Emoji}\uFE0F|[#*]\u20E3))[^\p{L}\p{N}\p{Ps}\p{Pi}\p{Emoji_Presentation}])+/u,
      '',
    )
    .trim();

function leadPanes(all) {
  const leads = new Map();
  for (const p of all) {
    if (!p.terminal) continue;
    const current = leads.get(p.tab);
    // First agent, else first focused terminal, else first terminal in the tab.
    if (!current || (!current.program?.agent && (p.program?.agent || (!current.focused && p.focused))))
      leads.set(p.tab, p);
  }
  return leads;
}

function title(tab, l) {
  const prog = l?.program?.name;
  const live = clean(l?.title);
  // clean() would strip a path's leading ~ or /: test the title with only its status glyph gone.
  const path = /^[~/]|^[A-Za-z]:\\/.test((l?.title ?? '').replace(/^[^\p{L}\p{N}~/]+/u, ''));
  const telling =
    live &&
    live !== (l?.terminal ?? l?.address) &&
    live !== prog &&
    !path &&
    !live.includes('@') &&
    live.toLowerCase() !== l?.program?.key;
  return (tab.name === prog || !tab.named) && telling ? live : tab.name;
}
const RANK = { blocked: 4, done: 3, working: 2, idle: 1 };
// A sub-agent without a pane isn't in agents(): its raw word, error counting as
// blocked. It's never done: it reports to its parent, and the parent's done is the news.
// A kept sub-agent (one with a pane) is in agents() too: it keeps its own status, done included.
const kidStatus = (k, listed) => {
  if (listed.has(k.address)) return listed.get(k.address);
  const s = k.status;
  return s === 'error' ? 'blocked' : s === 'done' ? 'idle' : s;
};
const SORTS = [
  { id: 'priority', label: 'Priority', icon: 'clock' },
  { id: 'grouped', label: 'Grouped by space', icon: 'layers' },
];
const sortOf = () => SORTS.find((s) => s.id === shared('agents.sort')) ?? SORTS[0];

function duration(ms) {
  const m = Math.floor(ms / 60000);
  if (m < 1) return '<1m';
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  return h < 24 ? `${h}h` : `${Math.floor(h / 24)}d`;
}

// The agent's icon from the app's program table: a one-color glyph or a picture.
function icon(p, size, color) {
  if (!p?.icon) return null;
  return p.tint ? svg(p.icon).size(size).flex_none().text_color(color) : image(p.icon).w(size).h(size).flex_none();
}

export default class Agents extends View {
  init(_props, cx) {
    if (props()?.sortMenu || props()?.labelsPopup) return;
    this.folded = new Set();
    // Folded name groups (foldKey(machine, group)), kept in localStorage.
    this.groupFolds = loadFolds(localStorage.getItem('groups.folded'));
    // Each agent's last state and when it changed (ms), kept across restarts.
    try {
      this.changed = JSON.parse(localStorage.getItem('changed') ?? '{}');
    } catch {
      this.changed = {};
    }
    if (!this.changed || typeof this.changed !== 'object' || Array.isArray(this.changed)) this.changed = {};
    try {
      this.pendingPins = JSON.parse(localStorage.getItem('pins') ?? '[]');
    } catch {
      this.pendingPins = [];
    }
    if (!Array.isArray(this.pendingPins)) this.pendingPins = [];
    if (!this.pendingPins.length) localStorage.removeItem('pins');
    this.migratingPins = new Set();
    cx.timer.every(30000, (cx) => cx.notify());
  }

  // Stamps agents whose state changed. Done and idle count as one: looking at a
  // finished agent turns done into idle, and looking isn't the agent doing anything.
  track(list, now) {
    let dirty = false;
    for (const a of list) {
      const s = a.status === 'done' ? 'idle' : a.status;
      if (this.changed[a.address]?.s === s) continue;
      this.changed[a.address] = { s, at: now };
      dirty = true;
    }
    if (!dirty) return;
    // Gone and old: the list alone is empty right after a start.
    const listed = new Set(list.map((a) => a.address));
    for (const [k, c] of Object.entries(this.changed))
      if (!listed.has(k) && now - c.at > 30 * 86400000) delete this.changed[k];
    localStorage.setItem('changed', JSON.stringify(this.changed));
  }

  // Keep offline pins until their terminal returns, and keep each pending until
  // core echoes the label so a failed write doesn't erase the old pin.
  migratePins(all) {
    const listed = new Map(all.filter((t) => t.state === 'live').map((t) => [t.address, t]));
    const pending = this.pendingPins.filter((address) => {
      const terminal = listed.get(address);
      if (!terminal) return true;
      if (terminal.labels?.['herdr.pinned']) return false;
      if (!this.migratingPins.has(address)) {
        this.migratingPins.add(address);
        run('terminal.pin', { terminal: address, pinned: true });
      }
      return true;
    });
    if (pending.length === this.pendingPins.length) return;
    this.pendingPins = pending;
    if (pending.length) localStorage.setItem('pins', JSON.stringify(pending));
    else localStorage.removeItem('pins');
  }

  since(a) {
    return this.changed[a.address]?.at ?? 0;
  }

  rank(a) {
    return RANK[a.status] ?? 0;
  }

  sortMenu(t) {
    const on = sortOf().id;
    return v_flex()
      .w_full()
      .p(5)
      .bg(t.popover)
      .text_size(12.8)
      .child(div().px(8).pt(4).pb(6).text_size(11).text_color(t.dim).child('Sort agents'))
      .children(
        SORTS.map((s) =>
          h_flex()
            .id(`sort-${s.id}`)
            .h(31)
            .px(8)
            .gap(9)
            .rounded(7)
            .items_center()
            .text_color(t.foreground)
            .hover((el) => el.bg(t.hover))
            .on_click(() => {
              setShared('agents.sort', s.id);
              closeOverlay(props().overlay);
            })
            .child(svg(`mods/workspace-chrome/${s.icon}.svg`).size(14).flex_none().text_color(t.muted))
            .child(div().flex_1().child(s.label))
            .when(s.id === on, (el) =>
              el.child(svg('mods/workspace-chrome/check.svg').size(14).flex_none().text_color(t.foreground)),
            ),
        ),
      );
  }

  peek(addr) {
    run('terminal.peek', { terminal: addr });
  }

  // Every click on the lazy list (rows can't carry handlers): `key` names the item, and where the pointer
  // was on the row (this.pointer, from the list box's mouse events) says which part: the program icon or the chevron
  // folds the sub-agents, the pin pins, the tag pill opens the labels popup; anywhere else focuses the agent.
  // pad: the list box's padding either side.
  itemClick(key, pad, cx) {
    const it = this.itemsByKey?.get(key);
    if (!it) return;
    const toggle = (id) => (this.folded.has(id) ? this.folded.delete(id) : this.folded.add(id));
    if (it.kind === 'section' || it.kind === 'spaceHeader') {
      toggle(it.group.id);
      cx.notify();
      return;
    }
    if (it.kind === 'groupHeader') {
      this.groupFolds = toggleFold(this.groupFolds, it.nameKey);
      localStorage.setItem('groups.folded', saveFolds(this.groupFolds));
      cx.notify();
      return;
    }
    const p = this.pointer;
    const width = p ? p.width - 2 * pad - it.indent : 0;
    const x = p ? p.x - pad - it.indent : -1;
    const h = this.hits?.get(key);
    if (it.kind === 'sub') {
      const addr = it.sub.t.address;
      if (h && hit(subZones(width, h), x) === 'pill') {
        openOverlay(popupOverlay('agents-tree', h.title, [addr], this.excludeGlobs));
        return;
      }
      if (this.listed.has(addr)) run('pane.focus', { terminal: addr });
      else this.peek(addr);
      return;
    }
    const a = it.agent;
    const part = it.rail || !h ? null : hit(agentZones(width, h.zone), x);
    if (part === 'iconFold' || part === 'fold') {
      toggle(a.address);
      cx.notify();
      return;
    }
    if (part === 'pin') {
      run('terminal.pin', { terminal: a.address, pinned: !a.pinned });
      return;
    }
    if (part === 'pill') {
      openOverlay(popupOverlay('agents-tree', h.title, [a.address], this.excludeGlobs));
      return;
    }
    run('pane.focus', { pane: a.pane });
  }

  // Live sub-agents of `addr`, depth first, each with the tree lines in front of it.
  // Live children by parent, built once per terminals() list (render reads it a few times per agent; a scan
  // of every terminal each time made a draw slow enough for Herdr to interrupt it on a busy machine).
  kidsOf(all, addr) {
    if (this.kidsIndex?.all !== all) {
      const byParent = new Map();
      for (const k of all)
        if (k.state === 'live' && k.parent)
          (byParent.get(k.parent) ?? byParent.set(k.parent, []).get(k.parent)).push(k);
      this.kidsIndex = { all, byParent };
    }
    return this.kidsIndex.byParent.get(addr) ?? [];
  }

  tree(all, addr, lead = []) {
    const kids = this.kidsOf(all, addr);
    return kids.flatMap((k, i) => {
      const last = i === kids.length - 1;
      return [{ t: k, lines: [...lead, last ? '└' : '├'] }, ...this.tree(all, k.address, [...lead, last ? '' : '│'])];
    });
  }

  // An agent's whole tree, once per terminals() list (render asks for it a few times per agent).
  subsOf(all, addr) {
    if (this.treeMemo?.all !== all) this.treeMemo = { all, by: new Map() };
    const by = this.treeMemo.by;
    if (!by.has(addr)) by.set(addr, this.tree(all, addr));
    return by.get(addr);
  }

  // Built inside the lazy list's renderer, so no handlers here (they throw there): the list's
  // on_item_click does the clicking (itemClick), and `this.hits` keeps what it needs to tell the parts apart.
  subRow(t, s, shown, compact, key) {
    const k = s.t;
    const st = kidStatus(k, this.listed);
    const pic = icon(k.program, 14, t.foreground);
    const on = k.address === shown;
    const title = k.name || k.template || k.program?.name || k.address;
    this.hits.set(key, {
      sub: true,
      address: k.address,
      title,
      status: st,
      compact,
      pill: this.ownLabelCount(k.address) > 0,
    });
    return (
      h_flex()
        .id(`sub-${k.address}`)
        .pl(39)
        .pr(8)
        .rounded(8)
        .h(26)
        .flex_none()
        .gap(0)
        .items_center()
        .text_size(12.5)
        .when(on, (el) => el.bg(t.raised))
        .hover((s) => s.bg(t.hover))
        .children(
          s.lines.map((l) =>
            div()
              .self_start()
              .mt(-4)
              .w(9)
              .h(17)
              .mr(4)
              .flex_none()
              .when(Boolean(l), (el) => el.border_l(1.5).border_color(t.input))
              .when(l === '└' || l === '├', (el) => el.border_b(1.5).rounded_bl(6)),
          ),
        )
        .when(Boolean(pic), (el) => el.child(div().mr(8).child(pic)))
        .child(
          div()
            .flex_1()
            .truncate()
            .text_color(on ? t.foreground : t.muted)
            .child(title),
        )
        // Labels (labels.js).
        .when(true, (el) => this.labelPill(el, k.address, t))
        .child(this.status(t, { status: st }, compact))
    );
  }

  // A "tag" pill on `el` when the terminal at `address` carries a label of its own; clicking it opens the
  // labels popup (itemClick). Only a count of its own labels is needed here (one pass, cached per terminals() list);
  // the sorted list is built when the popup opens. The face is labels.js's pill() without its handlers, which can't
  // be registered inside a lazy list's rows: an 18px box, px(3), the 13px tag in `muted`, `raised` on hover.
  labelPill(el, address, t) {
    const n = this.ownLabelCount(address);
    if (!n) return el;
    return el.child(
      div()
        .id(`label-pill-${address}`)
        .flex_none()
        .h(18)
        .px(3)
        .rounded(4)
        .flex()
        .items_center()
        .justify_center()
        .cursor_pointer()
        .hover((s) => s.bg(t.raised))
        .tooltip(pillTip([{ own: n }]))
        .child(svg(pillIcon('agents-tree')).size(13).flex_none().text_color(t.muted)),
    );
  }

  // The exclude globs from the block's props, read once per render; the test is rebuilt only when they change.
  readExclude() {
    const globs = globsFrom(props()?.exclude_labels_globs, EXCLUDE_DEFAULT);
    const key = JSON.stringify(globs);
    if (key !== this.excludeKey) {
      this.excludeKey = key;
      this.excludeGlobs = globs;
      this.quiet = quietFor(globs);
    }
  }

  ownLabelCount(address) {
    // Off: no row has a pill, so no click zone for one either (flat.js agentZones). Read once per render
    // (this.labelsOn), since rows are built in the lazy list's renderer, where host reads cost every frame.
    if (!this.labelsOn) return 0;
    if (this.ownCounts?.terms !== this.terms || this.ownCounts.quiet !== this.quiet)
      this.ownCounts = { terms: this.terms, quiet: this.quiet, by: new Map() };
    const by = this.ownCounts.by;
    if (by.has(address)) return by.get(address);
    let n = 0;
    const labels = this.terms?.get(address)?.labels;
    if (labels && typeof labels === 'object') for (const k in labels) if (!this.quiet(k)) n++;
    by.set(address, n);
    return n;
  }

  // compact: a ! for blocked where a header already says "Needs you".
  status(t, a, compact = false) {
    const color = t[a.status] ?? t.dim;
    if (a.status === 'working')
      return svg('mods/workspace-chrome/spinner.svg').size(12).mx(1).flex_none().text_color(t.working).spin(900);
    if (a.status === 'blocked' && compact)
      return div()
        .size(14)
        .flex_none()
        .rounded(4)
        .bg(t.blocked + '26')
        .text_size(10.5)
        .font_bold()
        .text_color(t.blocked)
        .flex()
        .items_center()
        .justify_center()
        .child('!');
    // Drawn at a fixed width (its text centred, about its natural width), so a click's place on the row
    // can be told apart into its parts (flat.js agentZones).
    if (a.status === 'blocked')
      return div()
        .flex_none()
        .w(NEEDS_YOU_W)
        .justify_center()
        .h(18)
        .rounded(5)
        .bg(t.blocked + '26')
        .text_size(10.5)
        .font_semibold()
        .text_color(t.blocked)
        .flex()
        .items_center()
        .child('Needs you');
    // Idle: a ring; done: a dot.
    if (a.status === 'idle')
      return div()
        .size(7)
        .mx(3)
        .flex_none()
        .rounded(4)
        .border(1.5)
        .border_color(t.idle ?? t.dim);
    return div()
      .size(7)
      .mx(3)
      .flex_none()
      .rounded(4)
      .bg(a.status === 'done' ? color : t.dim + '00');
  }

  render() {
    const t = theme();
    if (props()?.sortMenu) return this.sortMenu(t);
    // Opened as the labels popup (labels.js), live from terminals().
    const popup = props()?.labelsPopup;
    if (popup) {
      // Labels switched off while the popup is open: close it.
      if (!labelsOn()) {
        closeOverlay(props().overlay);
        return div();
      }
      return popupView(
        popup,
        new Map(terminals().map((x) => [x.address, x])),
        t,
        { div, v_flex, h_flex },
        this.copiedLabel,
        (e, key, value, cx) => {
          cx.write_to_clipboard(value);
          this.copiedLabel = `${e.address}\u0000${key}`;
          cx.notify();
        },
      );
    }
    this.labelsOn = labelsOn();
    this.readExclude();
    const collapsed = narrow();
    const sort = sortOf();
    let list = agents();
    this.listed = new Map(list.map((a) => [a.address, a.status]));
    const all = terminals();
    // Every terminal by address, for the rows' label pills (labelPill).
    this.terms = new Map(all.map((x) => [x.address, x]));
    this.migratePins(all);
    const shown = focused()?.agent;
    const now = Date.now();
    this.track(list, now);
    // A kept sub-agent (one with a pane) is in agents() too: where a tree shows
    // it, it gets no row of its own, unless it's pinned.
    const nested = new Set(collapsed ? [] : list.flatMap((a) => this.subsOf(all, a.address).map((s) => s.t.address)));
    list = list.filter((a) => a.pinned || !nested.has(a.address));
    const tabCounts = new Map();
    for (const a of list) tabCounts.set(a.tab, (tabCounts.get(a.tab) ?? 0) + 1);
    const byPriority = sort.id === 'priority';
    // A helper's done is its own row's news: it doesn't pull a working parent out of Working.
    const kidRank = (k) => {
      const s = kidStatus(k, this.listed);
      return RANK[s === 'done' ? 'idle' : s] ?? 0;
    };
    const urgency = new Map(
      list.map((a) => [a.address, Math.max(this.rank(a), ...this.subsOf(all, a.address).map((s) => kidRank(s.t)))]),
    );
    const rankOf = (a) => urgency.get(a.address);
    if (byPriority)
      list = [...list].sort((x, y) => rankOf(y) - rankOf(x) || this.since(y) - this.since(x) || y.seq - x.seq);
    const pinned = list.filter((a) => a.pinned);
    let rest = list.filter((a) => !a.pinned);
    // Grouped by space, spaces go by name group (`group/name`, grouping.js): ungrouped
    // spaces first, then each group's, in their order. Display only; agent.next follows it.
    // Read spaces() once per draw: every host read copies the whole list into JS.
    const spaceList = spaces();
    const spaceGroup = new Map(
      spaceList.map((s) => [s.id, { ...splitName(s.name, s.named), machine: s.machine ?? null }]),
    );
    const groupSize = new Map();
    for (const g of spaceGroup.values())
      if (g.group != null) {
        const k = foldKey(g.machine, g.group);
        groupSize.set(k, (groupSize.get(k) ?? 0) + 1);
      }
    const nameKey = (a) => {
      const s = spaceGroup.get(a.space);
      return s?.group == null ? null : foldKey(s.machine, s.group);
    };
    if (!byPriority) rest = sections(rest, nameKey).flatMap((sec) => sec.items);
    list = [...pinned, ...rest];
    setAgentOrder(list.map((a) => a.address));

    // The fold chevron; folded, the count too, colored by the most urgent one. Clicked: itemClick.
    const fold = (a, subs) => {
      const sts = subs.map((s) => kidStatus(s.t, this.listed));
      const top = sts.reduce((m, s) => ((RANK[s] ?? 0) > (RANK[m] ?? 0) ? s : m), null);
      const open = !this.folded.has(a.address);
      return div()
        .id(`fold-${a.address}`)
        .h(18)
        .px(3)
        .gap(3)
        .flex()
        .items_center()
        .rounded(4)
        .text_size(11)
        .text_color(open ? t.dim : (t[top] ?? t.dim))
        .cursor_pointer()
        .hover((s) => s.bg(t.hover).text_color(t.foreground))
        .child(
          svg(`mods/workspace-chrome/chevron-${open ? 'down' : 'right'}.svg`)
            .size(11)
            .flex_none(),
        )
        .when(!open, (el) => el.child(String(subs.length)));
    };

    // A row reads "space \u00b7 detail": the detail is a tab someone named or the
    // agent's own title, never an automatic tab number unless two rows would
    // otherwise read the same.
    // Read the pane snapshot once: every host read copies the whole list into JS.
    const leads = leadPanes(panes());
    const tabs = new Map(spaceList.flatMap((s) => s.tabs).map((tab) => [tab.id, tab]));
    // What each agent says about itself in its OSC 7501 report (terminals()[i].report): `title`, a short
    // label, names its row where the tab has no name of its own; `msg`, its current activity, is the tooltip.
    const reported = new Map(
      all.flatMap((x) => {
        const title = typeof x.report?.title === 'string' ? x.report.title.trim() : '';
        const msg = typeof x.report?.msg === 'string' ? x.report.msg.trim() : '';
        return title || msg ? [[x.address, { title, msg }]] : [];
      }),
    );
    const labels = new Map(
      list.map((a) => {
        const tab = tabs.get(a.tab);
        // A tab with several agents names none of them (as in the shipped mod, each row goes by its own
        // terminal), so there each agent's reported title comes first; a tab with one agent keeps a name given by hand.
        const many = tabCounts.get(a.tab) > 1;
        const own = reported.get(a.address)?.title;
        if (own && (many || !tab?.named)) return [a.address, own];
        return [
          a.address,
          tab
            ? title(many ? { ...tab, named: false } : tab, many ? a : leads.get(a.tab))
            : a.title || a.program?.name || '',
        ];
      }),
    );
    const label = (a) => labels.get(a.address);
    const detail = new Map(list.map((a) => [a.address, /^\d+$/.test(label(a)) ? null : label(a)]));
    const seen = {};
    for (const a of list) {
      const k = `${a.space_name}\u0000${detail.get(a.address) ?? ''}`;
      seen[k] = (seen[k] ?? 0) + 1;
    }
    for (const a of list) {
      if (detail.get(a.address) == null && seen[`${a.space_name}\u0000`] > 1) detail.set(a.address, label(a));
    }

    // Built inside the lazy list's renderer: no handlers (itemClick does the clicking); `this.hits` gets
    // what it needs to tell the row's parts apart (flat.js agentZones).
    const row = (a, i, subs, key) => {
      const pic = icon(a.program, 16, t.foreground);
      const more = detail.get(a.address);
      // An agent on another machine (`vps/t7`) says which.
      const machine = a.address.includes('/') ? a.address.split('/')[0] : null;
      // Its context-window use, from its terminal's `ctx.percent` label (ctx.js).
      const ctx = ctxPercent(this.terms?.get(a.address)?.labels);
      if (collapsed) {
        return h_flex()
          .id(`ag-${a.address}`)
          .h(26)
          .mx(6)
          .px(2)
          .rounded(6)
          .flex_none()
          .items_center()
          .gap(4)
          .when(a.focused, (el) => el.bg(t.selected))
          .hover((s) => s.bg(t.hover))
          .child(
            div()
              .flex_1()
              .min_w(0)
              .whitespace_nowrap()
              .text_right()
              .text_color(a.focused ? t.foreground : t.muted)
              .child(String(i + 1)),
          )
          .child(
            h_flex()
              .w(14)
              .flex_none()
              .items_center()
              .justify_center()
              .child(this.status(t, a, true)),
          );
      }
      const when = this.since(a);
      const idle = a.status === 'idle' && !a.focused;
      const isPinned = a.pinned;
      const pin = div()
        .id(`pin-${a.address}`)
        .flex_none()
        .p(2)
        .rounded(4)
        .text_color(t.dim)
        .cursor_pointer()
        .hover((s) => s.bg(t.hover).text_color(t.foreground))
        .tooltip(isPinned ? 'Unpin' : 'Pin to the top')
        .child(svg(`mods/workspace-chrome/${isPinned ? 'pin-off' : 'pin'}.svg`).size(13));
      // Under a space header the space goes without saying; an automatic tab number says nothing.
      // Without a space header above (priority, pinned) the row names its space.
      const full = byPriority || isPinned;
      const name = full
        ? a.space_name || label(a)
        : (more ?? (/^\d+$/.test(label(a)) ? a.program?.name || label(a) : label(a)));
      const compact = byPriority && !isPinned;
      const msg = reported.get(a.address)?.msg;
      this.hits.set(key, {
        agent: a,
        title: full && more ? `${name} · ${more}` : name,
        zone: {
          status: a.status,
          compact,
          age: when ? duration(now - when) : null,
          subs: subs.length,
          foldedSubs: this.folded.has(a.address),
          machine,
          ctx: ctx == null ? null : ctxText(ctx),
          pill: this.ownLabelCount(a.address) > 0,
          icon: Boolean(pic),
        },
      });
      return (
        h_flex()
          .id(`ag-${a.address}`)
          .px(8)
          .h(30)
          .flex_none()
          .rounded(8)
          .items_center()
          .gap(9)
          .when(a.focused, (el) => el.bg(t.selected))
          .cursor_pointer()
          .hover((s) => s.bg(t.hover))
          .when(Boolean(pic), (el) => el.child(div().id(`agent-fold-${a.address}`).child(pic)))
          .child(
            h_flex()
              .id(`ag-name-${a.address}`)
              .flex_1()
              .min_w(0)
              .gap(5)
              .items_center()
              .when(Boolean(msg), (el) => el.tooltip(msg))
              .child(
                div()
                  .min_w(0)
                  .max_w(full && more ? 120 : 200)
                  .truncate()
                  .text_color(idle ? t.muted : t.foreground)
                  .child(name),
              )
              .when(full && Boolean(more), (el) =>
                el.child(div().flex_1().min_w(0).truncate().text_color(t.dim).child(`\u00b7 ${more}`)),
              ),
          )
          // Labels (labels.js).
          .when(true, (el) => this.labelPill(el, a.address, t))
          .when(Boolean(machine), (el) => el.child(div().text_size(10).text_color(t.dim).child(machine)))
          .when(ctx != null, (el) =>
            el.child(
              div()
                .id(`ctx-${a.address}`)
                .flex_none()
                .text_size(CTX_TEXT_SIZE)
                .text_color(t[ctxColor(ctx)])
                .tooltip(ctxTip(ctx))
                .child(ctxText(ctx)),
            ),
          )
          .when(subs.length > 0, (el) => el.child(fold(a, subs)))
          // The age, with the pin drawn over it, invisible until the pointer is on it (a style hover, so no
          // redraw: re-rendering the whole list on every row's hover made drawing slow enough to be interrupted).
          .child(
            div()
              .relative()
              .flex_none()
              .min_w(18)
              .h(18)
              .flex()
              .items_center()
              .justify_end()
              .when(Boolean(when), (el) =>
                el.child(
                  div()
                    .text_size(11)
                    .text_color(t.dim)
                    .child(duration(now - when)),
                ),
              )
              // Solid chrome under the cover, then the focused row's (translucent) selected tint, so the age never shows through.
              .child(
                div()
                  .absolute()
                  .right(0)
                  .top(0)
                  .h(18)
                  .bg(t.chrome)
                  .rounded(4)
                  .opacity(0)
                  .hover((s) => s.opacity(1))
                  .child(
                    div()
                      .h(18)
                      .flex()
                      .items_center()
                      .justify_end()
                      .rounded(4)
                      .when(a.focused, (el) => el.bg(t.selected))
                      .child(pin),
                  ),
              ),
          )
          .child(this.status(t, a, compact))
      );
    };

    // A group's header; it folds the group (itemClick). Folded, it says how many and the most urgent state.
    const header = (g) => {
      const open = !this.folded.has(g.id);
      const top = g.members.reduce((m, a) => ((RANK[a.status] ?? 0) > (RANK[m] ?? 0) ? a.status : m), null);
      return h_flex()
        .id(g.id)
        .px(8)
        .pt(8)
        .h(30)
        .flex_none()
        .gap(6)
        .items_center()
        .text_size(11)
        .font_medium()
        .cursor_pointer()
        .hover((s) => s.text_color(t.foreground))
        .child(
          div()
            .truncate()
            .text_color(t[g.status] ?? t.dim)
            .child(g.label),
        )
        .when(byPriority || !open, (el) => el.child(div().text_color(t.dim).child(String(g.members.length))))
        .child(div().flex_1())
        .when(!open, (el) =>
          el
            .when(!byPriority && top && top !== 'idle', (el) => el.child(this.status(t, { status: top }, true)))
            .child(svg('mods/workspace-chrome/chevron-right.svg').size(11).flex_none().text_color(t.dim)),
        );
    };
    // A name group's heading, "▾ work (3)" (its spaces, as in the Spaces tree), then
    // its agents that need you or are busy ("!1 ✓2 ◐1"), so a folded group still says so. Clicked: itemClick.
    // Its 6px margin above is the item's top padding (flat.js HEIGHTS.groupHeader: 32).
    const nameHeader = (key, members) => {
      const [machine, group] = JSON.parse(key);
      const count = groupSize.get(foldKey(machine, group)) ?? 0;
      const folded = this.groupFolds.has(key);
      const badges = tally(members.map((a) => a.status));
      return h_flex()
        .id(`agent-group-${key}`)
        .px(8)
        .h(26)
        .flex_none()
        .gap(6)
        .items_center()
        .rounded(6)
        .text_size(12)
        .text_color(t.muted)
        .cursor_pointer()
        .hover((s) => s.bg(t.hover).text_color(t.foreground))
        .tooltip(folded ? `Show ${group}` : `Hide ${group}`)
        .child(
          div()
            .flex_1()
            .min_w(0)
            .truncate()
            .font_medium()
            .child(heading(group, count, folded)),
        )
        .children(
          badges.map((b) =>
            div()
              .flex_none()
              .text_size(11)
              .font_medium()
              .text_color(t[b.status] ?? t.dim)
              .child(`${b.glyph}${b.count}`),
          ),
        );
    };
    // The whole list as flat items (flat.js), each with its exact height; the lazy list below builds only
    // the ones on screen. Groups, counts and badges still come from every agent.
    // A space in a name group is headed by its own part of the name ("work/api": "api").
    const items = flatten({
      list,
      pinned,
      rest,
      collapsed,
      byPriority,
      rankOf,
      spaceOf: (a) => ({ short: spaceGroup.get(a.space)?.name ?? a.space_name, nameKey: nameKey(a) }),
      subsOf: (a) => this.subsOf(all, a.address),
      folded: this.folded,
      groupFolds: this.groupFolds,
    });
    this.items = items;
    this.itemsByKey = new Map(items.map((it) => [it.key, it]));
    this.hits = new Map();
    const build = (it) => {
      if (it.kind === 'agent') return row(it.agent, it.index, it.subs, it.key);
      if (it.kind === 'sub') return this.subRow(t, it.sub, shown, byPriority, it.key);
      if (it.kind === 'groupHeader')
        return v_flex().w_full().h(it.height).pt(6).child(nameHeader(it.nameKey, it.members));
      return header(it.group);
    };
    // Called during layout with the rows on screen (twice a frame: to measure one, then to place them).
    const renderRows = (range) => {
      const out = [];
      for (let i = range.start; i < range.end && i < items.length; i++) {
        const it = items[i];
        const el = build(it);
        out.push(it.indent ? v_flex().w_full().h(it.height).pl(it.indent).child(el) : el);
      }
      return out;
    };
    // Where the pointer is on the list (local px), for itemClick to find a row's part.
    const track = (e) => {
      const z = Number(settings()?.zoom) || 1;
      const b = e.bounds;
      const x = e.local_position?.x ?? (b ? e.position.x - b.x : null);
      if (x != null && b) this.pointer = { x: x / z, width: b.width / z };
    };

    return (
      v_flex()
        .size_full()
        .min_h(0)
        .bg(t.chrome)
        .border_t(1)
        .border_color(t.border)
        .text_size(13)
        .when(!collapsed, (el) =>
          el.child(
            h_flex()
              .px(16)
              .h(41)
              .pt(14)
              .pb(5)
              .flex_none()
              .items_center()
              .justify_between()
              .child(div().text_size(11.5).font_medium().text_color(t.dim).child('Agents'))
              .child(
                div()
                  .id('ag-sort')
                  .text_size(11)
                  .text_color(t.dim)
                  .hover((s) => s.text_color(t.foreground))
                  .on_click(() =>
                    openOverlay({
                      mod: 'agents-tree',
                      kind: 'popup',
                      width: 200,
                      height: 140,
                      props: { sortMenu: true },
                    }),
                  )
                  .tooltip(`Sort agents: ${sort.label}`)
                  .child(svg(`mods/workspace-chrome/${sort.icon}.svg`).size(14)),
              ),
          ),
        )
        .when(list.length === 0 && !collapsed, (el) =>
          el.child(
            div()
              .px(12)
              .text_size(12)
              .text_color(t.dim)
              .child(
                'No agent status yet. Agents show up here when they report their status. Older versions and agents inside tmux may not.',
              ),
          ),
        )
        // A lazy list (v_virtual_list) with its scrollbar paired by name. Its box has a definite height: the
        // block's, through size_full and flex_1/min_h(0) (a lazy list in a chain with none lays out at zero).
        .child(
          v_flex()
            .id('ag-list-box')
            .relative()
            .flex_1()
            .min_h(0)
            .px(collapsed ? 0 : 8)
            .on_mouse_down('left', (e) => track(e))
            .on_mouse_move((e) => track(e))
            .child(
              v_virtual_list('ag-list', items.length, heightsOf(items), (i) => items[i].key, renderRows)
                .size_full()
                .on_item_click((key, cx) => this.itemClick(key, collapsed ? 0 : 8, cx)),
            )
            .child(Scrollbar.vertical('ag-list').absolute().inset_0()),
        )
        .when(collapsed, (el) =>
          el.child(
            h_flex()
              .h(28)
              .items_center()
              .justify_center()
              .child(
                div()
                  .id('collapse')
                  .text_size(13)
                  .text_color(t.dim)
                  .hover((s) => s.text_color(t.foreground))
                  .on_click(toggleSidebar)
                  .child('»'),
              ),
          ),
        )
    );
  }
}
