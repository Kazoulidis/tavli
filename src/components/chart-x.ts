/**
 * Horizontal layout shared by the Elo charts. Points sit at percentages of the plot's
 * width, which SVG lines, circles and text accept directly, so a chart fills whatever
 * box it is in from the first paint, with no measuring and no script. Only hovering
 * reads sizes, at the moment of the pointer event.
 */

/** Where point `i` of `n` sits, as an SVG length: 0% for the first, 100% for the last. */
export const chartX = (i: number, n: number) => `${n > 1 ? (i / (n - 1)) * 100 : 50}%`;

/** Index pairs of consecutive points, one line segment each (an SVG path cannot use percentages). */
export const segments = (values: unknown[]) => values.slice(1).map((_, i) => [i, i + 1] as const);

/**
 * The point under the pointer, from 1 (the first match; 0 is the starting rating and has no
 * tooltip), and where a tooltip `tipWidth` wide goes inside `box` so it stays within it.
 */
export function hoverAt(clientX: number, box: HTMLElement, plot: SVGSVGElement, n: number, tipWidth: number) {
  const outer = box.getBoundingClientRect();
  const inner = plot.getBoundingClientRect();
  if (n < 2 || inner.width <= 0) return null;
  const i = Math.round(((clientX - inner.left) / inner.width) * (n - 1));
  if (i < 1 || i >= n) return null;
  const at = inner.left - outer.left + (i / (n - 1)) * inner.width;
  return { i, left: Math.min(Math.max(at - tipWidth / 2, 0), outer.width - tipWidth) };
}
