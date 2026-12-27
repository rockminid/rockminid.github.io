/** Saves a Blob as a download and releases its object URL afterwards. */
export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/** The byte-order mark makes Excel read UTF-8, so Åkermanite keeps its Å; the importer strips it. */
export const downloadCSV = (csv: string, filename: string) =>
  downloadBlob(new Blob(['\ufeff', csv], { type: 'text/csv;charset=utf-8;' }), filename);
