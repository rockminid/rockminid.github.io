/**
 * Phases with the same composition as a matched mineral. An oxide analysis cannot
 * separate them, however good the match; Raman or diffraction can.
 *
 * High-pressure phases: Tomioka & Miyahara (2017), Meteoritics & Planetary Science
 * 52, 2017-2039, doi:10.1111/maps.12902.
 */
const SAME_COMPOSITION: Array<[RegExp, string[]]> = [
  [/^(monticellite|tephroite)/, []], // olivine group, but none of the phases below
  [/^fayalite/, ['ahrensite (high pressure)']],
  [/olivine|^forsterite/, ['wadsleyite and ringwoodite (high pressure)']],
  [/orthopyroxene|^enstatite/, ['clinoenstatite', 'majorite, akimotoite and bridgmanite (high pressure)']],
  [/^(albite|oligoclase|andesine)/, ['maskelynite (shock glass)', 'lingunite (high pressure)']],
  [/plagioclase|^(labradorite|bytownite|anorthite)/, ['maskelynite (shock glass)']],
  [/^(orthoclase|microcline|sanidine)/, ['orthoclase, microcline and sanidine', 'liebermannite (high pressure)']],
  [/^quartz/, ['tridymite and cristobalite', 'coesite, stishovite and seifertite (high pressure)', 'silica glass']],
  [/^kyanite/, ['kyanite, andalusite and sillimanite']],
  [/^zircon/, ['reidite (high pressure)']],
  [/^ilmenite/, ['wangdaodeite and liuite (high pressure)']],
  [/^chromite/, ['xieite and chenmingite (high pressure)']],
  [/^merrillite/, ['tuite (high pressure)']],
  [/^rutile/, ['anatase and brookite']],
  [/^calcite/, ['aragonite and vaterite']],
];

export function sameCompositionPhases(mineralName: string): string[] {
  const name = mineralName.toLowerCase();
  return SAME_COMPOSITION.find(([re]) => re.test(name))?.[1] ?? [];
}
