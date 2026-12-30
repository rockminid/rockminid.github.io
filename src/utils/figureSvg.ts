export type FigureBackground = 'white' | 'dark' | 'transparent';
export const FIGURE_BACKGROUND: Record<FigureBackground, string | null> = {
  white: '#ffffff',
  dark: '#0c0a09',
  transparent: null,
};

const BAKED = [
  'fill', 'fill-opacity', 'stroke', 'stroke-width', 'stroke-opacity', 'stroke-dasharray', 'opacity',
  'font-size', 'font-weight', 'font-style', 'letter-spacing', 'text-anchor',
];

/** The screen fonts are system aliases that drawing programs do not know; journals ask for these. */
const FONT = 'Arial, Helvetica, sans-serif';

/** Mixed colours are reported as color(srgb 0.2 0.4 0.6 / 0.5), which drawing programs cannot read. */
export const plainColor = (value: string) =>
  value.replace(/color\(srgb ([\d.e-]+) ([\d.e-]+) ([\d.e-]+)(?: \/ ([\d.]+))?\)/g, (_, r, g, b, a) => {
    const rgb = [r, g, b].map((c) => Math.round(Number(c) * 255)).join(', ');
    return a === undefined ? `rgb(${rgb})` : `rgba(${rgb}, ${a})`;
  });

/**
 * A paint and its opacity as separate values. SVG 1.1, which Illustrator, CorelDRAW and PDF
 * converters follow, has no rgba(): they paint it solid black, over the data.
 */
export function splitPaint(value: string, opacity: string): { paint: string; opacity: string } {
  const m = plainColor(value).match(/^rgba\((\d+, \d+, \d+), ([\d.]+)\)$/);
  if (!m) return { paint: plainColor(value), opacity };
  const alpha = Number(m[2]) * Number(opacity || 1);
  return alpha === 0 ? { paint: 'none', opacity: '1' } : { paint: `rgb(${m[1]})`, opacity: String(Number(alpha.toFixed(3))) };
}

/**
 * A diagram as a standalone SVG file. On the page its colours and fonts come from
 * theme variables and classes, which do not exist outside it: exported as they are,
 * the plot area turns black and hides the fields. So the computed styles are written
 * into the copy, taken from the light theme for white and transparent figures and
 * from the dark theme for dark ones, whichever is on screen.
 */
export function figureSvg(svg: SVGSVGElement, background: FigureBackground, width = 800): { data: string; width: number; height: number } {
  const { width: vw, height: vh } = svg.viewBox.baseVal;
  const height = Math.round((width * vh) / vw);
  const copy = svg.cloneNode(true) as SVGSVGElement;

  const root = document.documentElement;
  const wasDark = root.classList.contains('dark');
  const from = [svg, ...svg.querySelectorAll<SVGElement>('*')];
  const to = [copy, ...copy.querySelectorAll<SVGElement>('*')];
  // Elements with a colour transition would otherwise still report the old theme.
  // Set per element: the content security policy blocks an injected <style>.
  const transitions = from.map((el) => el.style.transition);
  from.forEach((el) => { el.style.transition = 'none'; });
  try {
    // Switched and switched back before the browser paints, so nothing flickers.
    root.classList.toggle('dark', background === 'dark');
    from.forEach((el, i) => {
      const cs = getComputedStyle(el);
      to[i].removeAttribute('class');
      to[i].removeAttribute('style');
      for (const p of BAKED) to[i].setAttribute(p, plainColor(cs.getPropertyValue(p)));
      for (const p of ['fill', 'stroke']) {
        const { paint, opacity } = splitPaint(cs.getPropertyValue(p), cs.getPropertyValue(`${p}-opacity`));
        to[i].setAttribute(p, paint);
        to[i].setAttribute(`${p}-opacity`, opacity);
      }
      if (el.tagName !== 'text') return;
      to[i].setAttribute('font-family', FONT);
      // Vertical centring is a browser feature too: move the baseline by half the x-height instead.
      if (el.getAttribute('dominant-baseline') === 'middle') {
        to[i].removeAttribute('dominant-baseline');
        to[i].setAttribute('y', String(Number(el.getAttribute('y') ?? 0) + 0.26 * parseFloat(cs.fontSize)));
      }
    });
  } finally {
    root.classList.toggle('dark', wasDark);
    from.forEach((el) => void getComputedStyle(el).fill); // settle the theme before transitions return
    from.forEach((el, i) => { el.style.transition = transitions[i]; });
  }

  copy.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  copy.setAttribute('width', String(width));
  copy.setAttribute('height', String(height));
  const color = FIGURE_BACKGROUND[background];
  if (color) {
    const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
    rect.setAttribute('width', String(vw));
    rect.setAttribute('height', String(vh));
    rect.setAttribute('fill', color);
    copy.prepend(rect);
  }
  return { data: new XMLSerializer().serializeToString(copy), width, height };
}
