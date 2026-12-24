/**
 * Saves a downloaded file (CSV export, invoice PDF) under `filename`.
 * The API doesn't expose `Content-Disposition` to the browser, so the caller picks the name.
 */
export function saveFile(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}
