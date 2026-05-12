/**
 * Minimal CSV exporter. Quotes any cell that contains a comma, double-quote, or
 * newline; doubles up embedded double-quotes. Sufficient for spreadsheet apps
 * (Excel, Numbers, Google Sheets); we don't need full RFC 4180.
 */
function escapeCsv(value: unknown): string {
  if (value === null || value === undefined) return "";
  const s = String(value);
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export function downloadCsv(filename: string, rows: Record<string, unknown>[]): void {
  if (rows.length === 0) return;
  const headers = Object.keys(rows[0]!);
  const lines = [
    headers.join(","),
    ...rows.map((row) => headers.map((h) => escapeCsv(row[h])).join(",")),
  ];
  // BOM so Excel auto-detects UTF-8.
  const blob = new Blob(["﻿" + lines.join("\n")], {
    type: "text/csv;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  // Defer revoke so Safari still has time to start the download.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function isoForFilename(): string {
  return new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
}
