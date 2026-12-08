// Exported figures serialize SVG attributes, so the modern look's CSS recolouring
// is not in them. Swap the same accents here so exports match what is on screen.
const MODERN_ACCENTS: [RegExp, string][] = [
  [/#f59e0b|#fbbf24/gi, '#007aff'], // amber sample point and curves -> systemBlue
  [/#38bdf8/gi, '#30b0c7'], // other samples: sky -> systemTeal
];

export function matchExportColors(svg: string, modern = document.documentElement.classList.contains('apple')): string {
  return modern ? MODERN_ACCENTS.reduce((s, [re, to]) => s.replace(re, to), svg) : svg;
}
