// Terminal labels (`hc label`) in the sidebars. An agent row or a tab row whose terminal has a label of
// its own (not a quiet one: by default Herdr's `herdr.*` and `where`) gets a small tag-icon pill; clicking it opens a
// popup listing every label of that row's terminals, the quiet ones too (dimmed, last). Clicking a label in the popup copies its value.
// Pure: no herdr or gpui import (the builders are handed the elements they draw with), so Node tests load it.

// The pill's face: a one-color tag outline (Lucide "tag"), drawn in the theme's `muted` color. svg() paths are the app
// home's: mods/<mod>/tag.svg.
export const pillIcon = (mod) => `mods/${mod}/tag.svg`;
const ICON_SIZE = 13;
export const POPUP = { width: 380, height: 460 };
// The popup's list scrolls past this height (max_h + overflow_y_scroll: the wheel works).
const LIST_MAX_H = 400;

// Quiet labels are listed in the popup (dimmed, last) but never earn a pill. Which ones: the block prop
// `exclude_labels_globs`, a list of globs matched against the whole key, where `*` is any run of characters
// (dots included) and everything else is literal. By default the labels Herdr sets on the terminals it shows:
// `herdr.*`, and `where` ("space / tab", set when Herdr adopts one).
export const DEFAULT_EXCLUDE_GLOBS = ['herdr.*', 'where'];

/** The globs to use from a prop value: an array's nonempty strings, a single string, else `fallback`. */
export function globsFrom(value, fallback = DEFAULT_EXCLUDE_GLOBS) {
  if (typeof value === 'string') return value === '' ? [] : [value];
  if (Array.isArray(value)) return value.filter((g) => typeof g === 'string' && g !== '');
  return [...fallback];
}

// The characters a RegExp gives a meaning to outside a character class.
const REGEX_SPECIAL = new Set('\\^$.|?*+()[]{}/');

/** A glob as an anchored RegExp: `*` matches anything, every other character only itself. */
export function globRegExp(glob) {
  let src = '';
  for (const ch of String(glob)) src += ch === '*' ? '.*' : REGEX_SPECIAL.has(ch) ? `\\${ch}` : ch;
  return new RegExp(`^${src}$`);
}

/** A key -> quiet? test for a list of globs. No globs: nothing is quiet. */
export function quietFor(globs) {
  const res = (globs ?? []).map(globRegExp);
  return (key) => res.some((re) => re.test(String(key)));
}

/** The default test: Herdr's own labels. */
export const isQuiet = quietFor(DEFAULT_EXCLUDE_GLOBS);

const byKey = (a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0);

/** A terminal's labels as [key, value] pairs: its own sorted by key, then the quiet ones sorted by key. */
export function labelList(labels, quiet = isQuiet) {
  if (!labels || typeof labels !== 'object' || Array.isArray(labels)) return [];
  const pairs = Object.entries(labels).map(([k, v]) => [k, v == null ? '' : String(v)]);
  return [...pairs.filter(([k]) => !quiet(k)).sort(byKey), ...pairs.filter(([k]) => quiet(k)).sort(byKey)];
}

/** How many of a terminal's labels are its own (not quiet): any at all earns its row a pill. */
export const ownCount = (labels, quiet = isQuiet) => labelList(labels, quiet).filter(([k]) => !quiet(k)).length;

/** A tab's terminal addresses, in pane order, from panes(). */
export function tabTerminals(tabId, ps) {
  return [...new Set((ps ?? []).filter((p) => p.tab === tabId && p.terminal).map((p) => p.terminal))];
}

/**
 * The terminals among `addresses` (deduplicated, in order) that have a label of their own, from `terms`
 * (a Map of address -> terminals() entry), with `quiet` (quietFor) deciding which labels are not their own:
 * [{ address, name, labels: [[key, value]], own }].
 */
export function labelled(addresses, terms, quiet = isQuiet) {
  const out = [];
  for (const address of new Set(addresses ?? [])) {
    const term = terms?.get(address);
    const labels = labelList(term?.labels, quiet);
    const own = labels.filter(([k]) => !quiet(k)).length;
    if (own > 0) out.push({ address, name: term?.name || term?.program?.name || '', labels, own });
  }
  return out;
}

/** The pill's tooltip: "3 labels · click to show". */
export function pillTip(entries) {
  const n = entries.reduce((sum, e) => sum + e.own, 0);
  return `${n} label${n === 1 ? '' : 's'} · click to show`;
}

/**
 * The tag pill, or null when no entry has a label of its own: quiet until hovered, like the program icons
 * beside it: the tag icon in `muted` with no background; on hover, `raised` behind it (the icon keeps its color).
 * ui: { div, svg, icon } (icon: pillIcon(mod)). onOpen(cx) opens the popup.
 * Its own press and click stop there, so the row under it doesn't also select or focus.
 */
export function pill(id, entries, t, ui, onOpen) {
  if (!entries.length) return null;
  return ui
    .div()
    .id(id)
    .flex_none()
    .h(18)
    .px(3)
    .rounded(4)
    .flex()
    .items_center()
    .justify_center()
    .cursor_pointer()
    .hover((s) => s.bg(t.raised))
    .tooltip(pillTip(entries))
    .on_mouse_down('left', (_e, cx) => cx.stop_propagation())
    .on_click((_e, cx) => {
      cx.stop_propagation();
      onOpen(cx);
    })
    .child(ui.svg(ui.icon).size(ICON_SIZE).flex_none().text_color(t.muted));
}

/**
 * openOverlay's argument for the popup, drawn by `mod` itself when its props carry `labelsPopup`. `globs`, the
 * block's exclude globs, go with it: the popup is a separate instance and doesn't see the block's props.
 */
export function popupOverlay(mod, title, addresses, globs = DEFAULT_EXCLUDE_GLOBS) {
  return {
    mod,
    kind: 'popup',
    width: POPUP.width,
    height: POPUP.height,
    props: { labelsPopup: { title: String(title ?? ''), terminals: [...addresses], exclude: [...globs] } },
  };
}

/**
 * The popup's content. spec: props().labelsPopup (its `exclude` globs say which labels are quiet); terms: a Map of address -> terminals() entry (read live, so a
 * label set while it's open shows up). ui: { div, v_flex, h_flex }. copied: the "address\0key" last copied.
 * onCopy(entry, key, value, cx) copies one value.
 */
export function popupView(spec, terms, t, ui, copied, onCopy) {
  const quiet = quietFor(globsFrom(spec?.exclude));
  const entries = labelled(spec?.terminals ?? [], terms, quiet);
  const many = entries.length > 1;
  const row = (e, [key, value]) => {
    const dim = quiet(key);
    const done = copied === `${e.address}\u0000${key}`;
    return ui
      .v_flex()
      .id(`label-${e.address}-${key}`)
      .flex_none()
      .px(8)
      .py(4)
      .gap(1)
      .rounded(6)
      .cursor_pointer()
      .hover((s) => s.bg(t.hover))
      .tooltip(done ? 'Copied' : 'Click to copy the value')
      .on_click((_e, cx) => onCopy(e, key, value, cx))
      .child(
        ui
          .h_flex()
          .gap(6)
          .items_center()
          .child(
            ui
              .div()
              .flex_1()
              .min_w(0)
              .truncate()
              .text_size(11)
              .font_medium()
              .text_color(dim ? t.dim : t.muted)
              .child(key),
          )
          .when(done, (el) => el.child(ui.div().flex_none().text_size(10.5).text_color(t.accent).child('Copied'))),
      )
      .child(
        ui
          .div()
          .text_size(12)
          .text_color(dim ? t.dim : t.foreground)
          .child(value === '' ? '(empty)' : value),
      );
  };
  const section = (e) => [
    ...(many
      ? [
          ui
            .div()
            .flex_none()
            .px(8)
            .pt(8)
            .pb(2)
            .text_size(11)
            .font_medium()
            .text_color(t.dim)
            .child(e.name ? `${e.name} · ${e.address}` : e.address),
        ]
      : []),
    ...e.labels.map((l) => row(e, l)),
  ];
  return ui
    .v_flex()
    .w_full()
    .p(5)
    .bg(t.popover)
    .text_size(12.5)
    .child(
      ui
        .div()
        .px(8)
        .pt(4)
        .pb(6)
        .text_size(11)
        .text_color(t.dim)
        .truncate()
        .child(spec?.title ? `Labels · ${spec.title}` : 'Labels'),
    )
    .when(!entries.length, (el) =>
      el.child(ui.div().px(8).pb(6).text_size(12).text_color(t.dim).child('No labels any more.')),
    )
    .child(ui.v_flex().id('labels-list').max_h(LIST_MAX_H).overflow_y_scroll().children(entries.flatMap(section)));
}
