export type FigureBackground = 'white' | 'dark' | 'transparent';
export const FIGURE_BACKGROUND: Record<FigureBackground, string | null> = {
  white: '#ffffff',
  dark: '#0c0a09',
  transparent: null,
};

const BAKED = [
  'fill', 'fill-opacity', 'stroke', 'stroke-width', 'stroke-opacity', 'stroke-dasharray', 'opacity',
  'font-family', 'font-size', 'font-weight', 'font-style', 'letter-spacing', 'text-anchor', 'dominant-baseline',
  'paint-order',
];

/** Mixed colours are reported as color(srgb 0.2 0.4 0.6 / 0.5), which drawing programs cannot read. */
export const plainColor = (value: string) =>
  value.replace(/color\(srgb ([\d.e-]+) ([\d.e-]+) ([\d.e-]+)(?: \/ ([\d.]+))?\)/g, (_, r, g, b, a) => {
    const rgb = [r, g, b].map((c) => Math.round(Number(c) * 255)).join(', ');
    return a === undefined ? `rgb(${rgb})` : `rgba(${rgb}, ${a})`;
  });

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
