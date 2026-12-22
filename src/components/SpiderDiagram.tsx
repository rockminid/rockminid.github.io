import React, { useRef, useState } from 'react';
import { Download } from 'lucide-react';
import { DiagramExportModal } from './DiagramExportModal';
import { NormalizedPoint } from '../utils/traceElements';

export interface SpiderSeries {
  name: string;
  color: string;
  points: NormalizedPoint[];
}

interface SpiderDiagramProps {
  /** Elements along the x axis, in plotting order. */
  order: readonly string[];
  series: SpiderSeries[];
  yLabel: string;
  /** Caption naming the normalizing composition. */
  caption: string;
}

const W = 640;
const H = 300;
const M = { top: 14, right: 14, bottom: 34, left: 52 };

/**
 * Normalized multi-element ("spider") diagram on a log scale. A line is
 * broken where an element is missing rather than drawn across the gap, so a
 * missing analysis never looks like a smooth pattern.
 */
export const SpiderDiagram: React.FC<SpiderDiagramProps> = ({ order, series, yLabel, caption }) => {
  const svgRef = useRef<SVGSVGElement>(null);
  const [exporting, setExporting] = useState(false);
  const values = series.flatMap((s) => s.points.map((p) => p.value));
  if (values.length === 0) {
    return <p className="text-xs text-stone-500">No trace-element data to plot.</p>;
  }
  const lo = Math.floor(Math.log10(Math.min(...values)));
  const hi = Math.max(lo + 1, Math.ceil(Math.log10(Math.max(...values))));
  // The legend is part of the drawing, so an exported figure carries it too.
  const legend = series.length <= 12 ? series : [];
  const height = H + Math.ceil(legend.length / 4) * 14;
  const pw = W - M.left - M.right;
  const ph = H - M.top - M.bottom;
  const x = (i: number) => M.left + (order.length === 1 ? pw / 2 : (i / (order.length - 1)) * pw);
  const y = (v: number) => M.top + ph - ((Math.log10(v) - lo) / (hi - lo)) * ph;
  const decades = Array.from({ length: hi - lo + 1 }, (_, i) => lo + i);

  return (
    <figure className="space-y-1">
      <svg ref={svgRef} viewBox={`0 0 ${W} ${height}`} className="w-full max-w-3xl mx-auto h-auto" role="img" aria-label={`${yLabel} spider diagram`}>
        {decades.map((d) => (
          <g key={d}>
            <line x1={M.left} x2={W - M.right} y1={y(10 ** d)} y2={y(10 ** d)} stroke="currentColor" strokeOpacity={0.15} />
            <text x={M.left - 6} y={y(10 ** d) + 3} textAnchor="end" fontSize={10} fill="currentColor" fillOpacity={0.7}>
              {10 ** d >= 1 ? (10 ** d).toLocaleString() : (10 ** d).toString()}
            </text>
          </g>
        ))}
        {decades.slice(0, -1).flatMap((d) =>
          [2, 3, 4, 5, 6, 7, 8, 9].map((k) => (
            <line
              key={`${d}-${k}`}
              x1={M.left}
              x2={W - M.right}
              y1={y(k * 10 ** d)}
              y2={y(k * 10 ** d)}
              stroke="currentColor"
              strokeOpacity={0.06}
            />
          ))
        )}
        {order.map((el, i) => (
          <text key={el} x={x(i)} y={H - M.bottom + 14} textAnchor="middle" fontSize={10} fill="currentColor" fillOpacity={0.8}>
            {el}
          </text>
        ))}
        <text
          transform={`translate(12 ${M.top + ph / 2}) rotate(-90)`}
          textAnchor="middle"
          fontSize={10}
          fill="currentColor"
          fillOpacity={0.8}
        >
          {yLabel}
        </text>
        {series.map((s, si) => {
          const idx = new Map(s.points.map((p) => [p.element, p.value]));
          // Split into runs of consecutive elements that are present.
          const runs: Array<Array<[number, number]>> = [];
          let run: Array<[number, number]> = [];
          order.forEach((el, i) => {
            const v = idx.get(el);
            if (v === undefined) {
              if (run.length) runs.push(run);
              run = [];
            } else run.push([x(i), y(v)]);
          });
          if (run.length) runs.push(run);
          return (
            <g key={si} stroke={s.color} fill={s.color}>
              <title>{s.name}</title>
              {runs.map((r, k) =>
                r.length > 1 ? (
                  <polyline key={k} points={r.map((p) => p.join(',')).join(' ')} fill="none" strokeWidth={1.5} />
                ) : null
              )}
              {runs.flat().map(([px, py], k) => (
                <circle key={k} cx={px} cy={py} r={2.5} />
              ))}
            </g>
          );
        })}
        {legend.map((s, i) => (
          <g key={`legend-${i}`} transform={`translate(${M.left + (i % 4) * 145} ${H + 4 + Math.floor(i / 4) * 14})`}>
            <line x1={0} x2={14} y1={-3} y2={-3} stroke={s.color} strokeWidth={2} />
            <text x={19} fontSize={10} fill="currentColor">
              {s.name.length > 22 ? `${s.name.slice(0, 21)}…` : s.name}
            </text>
          </g>
        ))}
      </svg>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <figcaption className="text-[10px] text-stone-500">{caption}</figcaption>
        <button
          type="button"
          onClick={() => setExporting(true)}
          className="px-2.5 py-1 text-xs font-medium rounded-lg bg-stone-800 hover:bg-stone-700 text-stone-200 border border-stone-700 flex items-center gap-1.5 transition-colors"
        >
          <Download className="w-3.5 h-3.5 text-amber-400" />
          Export Figure
        </button>
      </div>
      {exporting && (
        <DiagramExportModal
          isOpen
          onClose={() => setExporting(false)}
          svgRef={svgRef}
          diagramTitle={series.length === 1 ? `${yLabel}: ${series[0].name}` : yLabel}
          defaultFilename="spider_diagram"
        />
      )}
    </figure>
  );
};
