export type CrmExportFormat = "excel" | "pdf";

export function crmExportFilename(name: string, extension: string, now = new Date()) {
  const datePart = [now.getFullYear(), String(now.getMonth() + 1).padStart(2, "0"), String(now.getDate()).padStart(2, "0")].join("");
  const timePart = [String(now.getHours()).padStart(2, "0"), String(now.getMinutes()).padStart(2, "0")].join("");
  return `${name}_${datePart}_${timePart}.${extension}`;
}

/** 补齐服务端分页结果，避免导出只包含当前列表页。 */
export async function collectCrmExportRows<T>(input: {
  initialRows: T[];
  total: number;
  fetchPage: (page: number, pageSize: number) => Promise<{ rows: T[]; total?: number }>;
  maxRows?: number;
}): Promise<{ rows: T[]; truncated: boolean }> {
  const maxRows = input.maxRows ?? 10000;
  if (input.total <= input.initialRows.length) return { rows: input.initialRows, truncated: false };

  const pageSize = 100;
  const rows: T[] = [];
  const totalPages = Math.ceil(Math.min(input.total, maxRows) / pageSize);
  for (let page = 1; page <= totalPages; page += 1) {
    const result = await input.fetchPage(page, pageSize);
    if (!result.rows.length) break;
    rows.push(...result.rows);
    if (rows.length >= maxRows || (result.total !== undefined && rows.length >= result.total)) break;
  }
  return { rows: rows.slice(0, maxRows), truncated: input.total > maxRows };
}

function base64FromBytes(bytes: Uint8Array) {
  let binary = "";
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
  }
  return btoa(binary);
}

export async function saveCrmExcel(input: {
  filename: string;
  sheetName: string;
  headers: string[];
  rows: Array<Array<string | number>>;
}) {
  const XLSX = await import("xlsx");
  const worksheet = XLSX.utils.aoa_to_sheet([input.headers, ...input.rows]);
  worksheet["!cols"] = input.headers.map((header, index) => {
    const longestCell = input.rows.reduce((max, row) => Math.max(max, String(row[index] ?? "").length), header.length);
    return { wch: Math.min(36, Math.max(12, longestCell + 2)) };
  });
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, input.sheetName);
  const bytes = XLSX.write(workbook, { bookType: "xlsx", type: "array" });
  const result = await window.dachuan.saveFile({
    name: input.filename,
    base64: base64FromBytes(new Uint8Array(bytes)),
    mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  if (result.error) throw new Error(result.error);
  return result.saved;
}

export function exportDate(value?: string | null) {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleDateString("zh-CN");
}
