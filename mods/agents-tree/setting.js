// A switch that can come from either place a layout can set it: a layout option (a Settings > Look switch, when the
// layout declares it) or the mod block's props (fixed in the layout file). Pure, so Node tests load it.

/**
 * The switch's value: the layout option when the layout declares it (layoutOptions() only returns declared keys),
 * else the block prop when it's a boolean, else `fallback`.
 */
export const setting = (option, prop, fallback) =>
  typeof option === 'boolean' ? option : typeof prop === 'boolean' ? prop : fallback;
