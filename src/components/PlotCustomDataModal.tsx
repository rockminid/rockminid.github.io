import React, { useState } from 'react';
import { Plus, X, Sparkles, MapPin, Layers, Check, Trash2 } from 'lucide-react';
import { OxideComposition } from '../types/geochem';
import { useDialogKeys } from '../hooks/useDialogKeys';

export interface CustomPlottedPoint {
  id: string;
  name: string;
  color: string;
  oxides?: OxideComposition;
  directCoords?: { a: number; b: number; c: number };
  /** Ternary system the direct A, B, C values were entered for; they mean nothing in another. */
  system?: string;
  tasCoords?: { sio2: number; totalAlkalis: number };
  category?: string;
}

interface PlotCustomDataModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAddPoint: (point: CustomPlottedPoint) => void;
  diagramType: 'ternary' | 'tas';
  activeDiagramName: string;
}

const PRESET_COLORS = [
  ['#f59e0b', 'Amber'],
  ['#38bdf8', 'Sky Blue'],
  ['#10b981', 'Emerald'],
  ['#f43f5e', 'Rose'],
  ['#a855f7', 'Purple'],
  ['#eab308', 'Yellow'],
  ['#06b6d4', 'Cyan'],
  ['#ffffff', 'White'],
];

export const PlotCustomDataModal: React.FC<PlotCustomDataModalProps> = ({
  isOpen,
  onClose,
  onAddPoint,
  diagramType,
  activeDiagramName,
}) => {
  const [sampleName, setSampleName] = useState<string>('My Sample 1');
  const [selectedColor, setSelectedColor] = useState<string>('#f59e0b');
  const [entryMode, setEntryMode] = useState<'oxides' | 'direct'>('oxides');

  // Oxide inputs
  const [sio2, setSio2] = useState<string>('52.5');
  const [tio2, setTio2] = useState<string>('1.2');
  const [al2o3, setAl2o3] = useState<string>('15.8');
  const [feot, setFeot] = useState<string>('9.4');
  const [mgo, setMgo] = useState<string>('6.5');
  const [cao, setCao] = useState<string>('9.8');
  const [na2o, setNa2o] = useState<string>('2.8');
  const [k2o, setK2o] = useState<string>('0.9');

  // Direct inputs
  const [coordA, setCoordA] = useState<string>('33.3');
  const [coordB, setCoordB] = useState<string>('33.3');
  const [coordC, setCoordC] = useState<string>('33.4');
  const [directSio2, setDirectSio2] = useState<string>('54.0');
  const [directAlk, setDirectAlk] = useState<string>('4.5');

  useDialogKeys(isOpen, onClose);
  if (!isOpen) return null;

  const oxideFields = { SiO2: sio2, TiO2: tio2, Al2O3: al2o3, FeOT: feot, MgO: mgo, CaO: cao, Na2O: na2o, K2O: k2o };
  // What the diagram needs to place a point: silica for TAS, anything at all for a ternary.
  const entered =
    entryMode === 'oxides'
      ? diagramType === 'tas' ? [sio2] : Object.values(oxideFields)
      : diagramType === 'tas' ? [directSio2] : [coordA, coordB, coordC];
  const hasValues = entered.some((v) => parseFloat(v) > 0);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const id = `custom-user-point-${Date.now()}`;

    if (entryMode === 'oxides') {
      // A blank field is not measured, which is not the same as zero.
      const oxides: OxideComposition = {};
      for (const [key, v] of Object.entries(oxideFields)) if (v !== '') oxides[key] = parseFloat(v);

      onAddPoint({
        id,
        name: sampleName || 'User Sample',
        color: selectedColor,
        oxides,
        category: 'Custom Plotted Specimen',
      });
    } else {
      if (diagramType === 'ternary') {
        const a = parseFloat(coordA) || 0;
        const b = parseFloat(coordB) || 0;
        const c = parseFloat(coordC) || 0;
        const sum = a + b + c || 1;
        onAddPoint({
          id,
          name: sampleName || 'User Sample',
          color: selectedColor,
          directCoords: {
            a: (a / sum) * 100,
            b: (b / sum) * 100,
            c: (c / sum) * 100,
          },
          category: 'Direct Barycentric Coordinates',
        });
      } else {
        onAddPoint({
          id,
          name: sampleName || 'User Sample',
          color: selectedColor,
          tasCoords: {
            sio2: parseFloat(directSio2) || 0,
            totalAlkalis: parseFloat(directAlk) || 0,
          },
          category: 'Direct TAS Coordinates',
        });
      }
    }

    onClose();
  };

  return (
    <div role="dialog" aria-labelledby="plot-dialog-title" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-150">
      <div className="bg-stone-900 border border-stone-800 rounded-2xl max-w-lg w-full p-6 shadow-2xl space-y-5">
        {/* Header */}
        <div className="flex items-center justify-between pb-3 border-b border-stone-800">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-400">
              <MapPin className="w-5 h-5" />
            </div>
            <div>
              <h2 id="plot-dialog-title" className="text-sm font-bold text-stone-100">Plot Custom Data on Diagram</h2>
              <p className="text-xs text-stone-400">Target Diagram: {activeDiagramName}</p>
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="Close"
            className="p-1.5 text-stone-400 hover:text-white rounded-lg hover:bg-stone-800 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="space-y-4 text-xs">
          {/* Sample Name & Color */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-stone-300 mb-1">Sample ID / Label</label>
              <input aria-label="Sample ID / Label"
                type="text"
                required
                value={sampleName}
                onChange={(e) => setSampleName(e.target.value)}
                className="w-full bg-stone-950 border border-stone-800 rounded-lg px-3 py-1.5 text-stone-100 focus:outline-none focus:border-amber-500"
                placeholder="e.g. My Basalt 01"
              />
            </div>
            <div>
              <label className="block font-semibold text-stone-300 mb-1">Plot Marker Color</label>
              <div className="flex items-center gap-1.5 mt-1">
                {PRESET_COLORS.map(([col, colorName]) => (
                  <button
                    key={col}
                    type="button"
                    onClick={() => setSelectedColor(col)}
                    aria-label={colorName}
                    title={colorName}
                    aria-pressed={selectedColor === col}
                    className={`w-6 h-6 rounded-full border-2 transition-transform ${
                      selectedColor === col ? 'scale-125 border-white' : 'border-transparent hover:scale-110'
                    }`}
                    style={{ backgroundColor: col }}
                  />
                ))}
              </div>
            </div>
          </div>

          {/* Mode Switcher */}
          <div className="flex items-center gap-2 pt-2 border-t border-stone-800">
            <button
              type="button"
              onClick={() => setEntryMode('oxides')}
              aria-pressed={entryMode === 'oxides'}
              className={`px-3 py-1.5 rounded-lg font-medium transition-all ${
                entryMode === 'oxides'
                  ? 'bg-amber-600 text-white'
                  : 'bg-stone-800 text-stone-400 hover:text-stone-200'
              }`}
            >
              Major Oxides (wt%)
            </button>
            <button
              type="button"
              onClick={() => setEntryMode('direct')}
              aria-pressed={entryMode === 'direct'}
              className={`px-3 py-1.5 rounded-lg font-medium transition-all ${
                entryMode === 'direct'
                  ? 'bg-amber-600 text-white'
                  : 'bg-stone-800 text-stone-400 hover:text-stone-200'
              }`}
            >
              Direct Diagram Coordinates
            </button>
          </div>

          {/* Oxides Inputs */}
          {entryMode === 'oxides' ? (
            <div className="space-y-2">
              <p className="text-[11px] text-stone-400">
                Enter whole-rock oxides (wt%). The engine will automatically project onto the active ternary or TAS diagram.
              </p>
              <div className="grid grid-cols-4 gap-2">
                <div>
                  <label className="text-[10px] text-stone-400 block">SiO₂</label>
                  <input aria-label="SiO₂"
                    type="number" inputMode="decimal"
                    min="0" step="any"
                    value={sio2}
                    onChange={(e) => setSio2(e.target.value)}
                    className="w-full bg-stone-950 border border-stone-800 rounded px-2 py-1 text-stone-200"
                  />
                </div>
                <div>
                  <label className="text-[10px] text-stone-400 block">TiO₂</label>
                  <input aria-label="TiO₂"
                    type="number" inputMode="decimal"
                    min="0" step="any"
                    value={tio2}
                    onChange={(e) => setTio2(e.target.value)}
                    className="w-full bg-stone-950 border border-stone-800 rounded px-2 py-1 text-stone-200"
                  />
                </div>
                <div>
                  <label className="text-[10px] text-stone-400 block">Al₂O₃</label>
                  <input aria-label="Al₂O₃"
                    type="number" inputMode="decimal"
                    min="0" step="any"
                    value={al2o3}
                    onChange={(e) => setAl2o3(e.target.value)}
                    className="w-full bg-stone-950 border border-stone-800 rounded px-2 py-1 text-stone-200"
                  />
                </div>
                <div>
                  <label className="text-[10px] text-stone-400 block">FeO*</label>
                  <input aria-label="FeO* (total iron)"
                    type="number" inputMode="decimal"
                    min="0" step="any"
                    value={feot}
                    onChange={(e) => setFeot(e.target.value)}
                    className="w-full bg-stone-950 border border-stone-800 rounded px-2 py-1 text-stone-200"
                  />
                </div>
                <div>
                  <label className="text-[10px] text-stone-400 block">MgO</label>
                  <input aria-label="MgO"
                    type="number" inputMode="decimal"
                    min="0" step="any"
                    value={mgo}
                    onChange={(e) => setMgo(e.target.value)}
                    className="w-full bg-stone-950 border border-stone-800 rounded px-2 py-1 text-stone-200"
                  />
                </div>
                <div>
                  <label className="text-[10px] text-stone-400 block">CaO</label>
                  <input aria-label="CaO"
                    type="number" inputMode="decimal"
                    min="0" step="any"
                    value={cao}
                    onChange={(e) => setCao(e.target.value)}
                    className="w-full bg-stone-950 border border-stone-800 rounded px-2 py-1 text-stone-200"
                  />
                </div>
                <div>
                  <label className="text-[10px] text-stone-400 block">Na₂O</label>
                  <input aria-label="Na₂O"
                    type="number" inputMode="decimal"
                    min="0" step="any"
                    value={na2o}
                    onChange={(e) => setNa2o(e.target.value)}
                    className="w-full bg-stone-950 border border-stone-800 rounded px-2 py-1 text-stone-200"
                  />
                </div>
                <div>
                  <label className="text-[10px] text-stone-400 block">K₂O</label>
                  <input aria-label="K₂O"
                    type="number" inputMode="decimal"
                    min="0" step="any"
                    value={k2o}
                    onChange={(e) => setK2o(e.target.value)}
                    className="w-full bg-stone-950 border border-stone-800 rounded px-2 py-1 text-stone-200"
                  />
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              {diagramType === 'ternary' ? (
                <div>
                  <p className="text-[11px] text-stone-400 mb-2">
                    Enter direct normalized barycentric percentages (Top Apex A, Bottom-Left B, Bottom-Right C):
                  </p>
                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="text-[10px] text-stone-400 block">Apex A (Top %)</label>
                      <input aria-label="Apex A (Top %)"
                        type="number" inputMode="decimal"
                        min="0" step="any"
                        value={coordA}
                        onChange={(e) => setCoordA(e.target.value)}
                        className="w-full bg-stone-950 border border-stone-800 rounded px-2 py-1 text-stone-200"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] text-stone-400 block">Apex B (Bottom-Left %)</label>
                      <input aria-label="Apex B (Bottom-Left %)"
                        type="number" inputMode="decimal"
                        min="0" step="any"
                        value={coordB}
                        onChange={(e) => setCoordB(e.target.value)}
                        className="w-full bg-stone-950 border border-stone-800 rounded px-2 py-1 text-stone-200"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] text-stone-400 block">Apex C (Bottom-Right %)</label>
                      <input aria-label="Apex C (Bottom-Right %)"
                        type="number" inputMode="decimal"
                        min="0" step="any"
                        value={coordC}
                        onChange={(e) => setCoordC(e.target.value)}
                        className="w-full bg-stone-950 border border-stone-800 rounded px-2 py-1 text-stone-200"
                      />
                    </div>
                  </div>
                </div>
              ) : (
                <div>
                  <p className="text-[11px] text-stone-400 mb-2">
                    Enter direct TAS coordinates (SiO₂ wt% and Total Alkalis Na₂O + K₂O wt%):
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="text-[10px] text-stone-400 block">SiO₂ (wt%)</label>
                      <input aria-label="SiO₂ (wt%)"
                        type="number" inputMode="decimal"
                        min="0" step="any"
                        value={directSio2}
                        onChange={(e) => setDirectSio2(e.target.value)}
                        className="w-full bg-stone-950 border border-stone-800 rounded px-2 py-1 text-stone-200"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] text-stone-400 block">Na₂O + K₂O (wt%)</label>
                      <input aria-label="Na₂O + K₂O (wt%)"
                        type="number" inputMode="decimal"
                        min="0" step="any"
                        value={directAlk}
                        onChange={(e) => setDirectAlk(e.target.value)}
                        className="w-full bg-stone-950 border border-stone-800 rounded px-2 py-1 text-stone-200"
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Footer Actions */}
          <div className="flex items-center justify-end gap-2 pt-4 border-t border-stone-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-stone-400 hover:text-white rounded-lg hover:bg-stone-800 transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!hasValues}
              title={hasValues ? undefined : diagramType === 'tas' ? 'Enter SiO₂ first' : 'Enter at least one value first'}
              className="disabled:opacity-50 disabled:cursor-not-allowed px-4 py-2 bg-amber-600 hover:bg-amber-500 text-white font-semibold rounded-lg shadow transition-colors flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              <span>Plot on Diagram</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
