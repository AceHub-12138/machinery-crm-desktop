import { useCallback, useEffect, useMemo, useState } from "react";
import { Download, Printer, Search } from "lucide-react";
import { api, isPreview } from "../../lib/api";
import { collectPrintRows, formatMovementTime, formatSignedQty, stockMovementDocumentHref, stockMovementTypeLabel } from "../../lib/erp";
import { navigate } from "../../lib/navigation";
import { Empty, ErrorTip, PageHeader, showToast, Spinner } from "../../components/ui";
import { ErpPrintArea, type ErpPrintContent } from "./print-sheet";
import type { ErpStockMovementLedgerResponse, ErpStockMovementLedgerRow } from "../../types";

const PAGE_SIZE = 50;
const qty = (value: number | string) => Number(value || 0).toLocaleString("zh-CN", { maximumFractionDigits: 2 });
const initialMonth = () => {
  if (isPreview()) return { from: "2026-09-01", to: "2026-09-30" };
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Shanghai" });
  return { from: `${today.slice(0, 7)}-01`, to: today };
};

export default function StockMovementsPage() {
  const initial = initialMonth();
  const [dateFrom, setDateFrom] = useState(initial.from);
  const [dateTo, setDateTo] = useState(initial.to);
  const [type, setType] = useState("");
  const [warehouseId, setWarehouseId] = useState("");
  const [search, setSearch] = useState("");
  const [warehouses, setWarehouses] = useState<Array<{ id: string; name: string }>>([]);
  const [data, setData] = useState<ErpStockMovementLedgerResponse | null>(null);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [printContent, setPrintContent] = useState<ErpPrintContent | null>(null);

  const filters = useMemo(() => ({ dateFrom, dateTo, type, warehouseId, search }), [dateFrom, dateTo, type, warehouseId, search]);
  const buildQuery = useCallback((targetPage: number, pageSize = PAGE_SIZE) => ({
    page: String(targetPage), pageSize: String(pageSize), dateFrom: filters.dateFrom || undefined, dateTo: filters.dateTo || undefined,
    warehouseId: filters.warehouseId || undefined, search: filters.search.trim() || undefined,
    ...(filters.type === "VOID" ? { type: "STOCK_OUT", refType: "StockInVoid" } : { type: filters.type || undefined }),
  }), [filters]);

  const load = useCallback(async (targetPage: number) => {
    setLoading(true);
    setError("");
    try { setData(await api<ErpStockMovementLedgerResponse>("/api/erp/stock-movements", { query: buildQuery(targetPage) })); }
    catch (loadError) { setData(null); setError(loadError instanceof Error ? loadError.message : "库存月报加载失败"); }
    finally { setLoading(false); }
  }, [buildQuery]);

  useEffect(() => { api<Array<{ id: string; name: string }>>("/api/erp/warehouses", { query: { onlyActive: "1" } }).then((rows) => setWarehouses(Array.isArray(rows) ? rows : [])).catch(() => setWarehouses([])); }, []);
  useEffect(() => { void load(page); }, [load, page]);

  const collectAll = async () => collectPrintRows<ErpStockMovementLedgerRow>(async (targetPage, pageSize) => {
    const result = await api<ErpStockMovementLedgerResponse>("/api/erp/stock-movements", { query: buildQuery(targetPage, pageSize) });
    return { items: result.items || [], pagination: result.pagination };
  });
  const headers = ["时间", "物料编码", "物料名称", "规格", "仓库", "类型", "单据编号", "数量变化", "变动前 → 变动后", "操作人", "备注"];
  const rowsOf = (rows: ErpStockMovementLedgerRow[]) => rows.map((row) => [formatMovementTime(row.createdAt), row.material?.code || "", row.material?.name || "", row.material?.spec || "", row.warehouseName || row.warehouse?.name || "", row.typeLabel || stockMovementTypeLabel(row.type, row.refType), row.documentNo || "", formatSignedQty(row.quantity), `${qty(row.beforeQty)} → ${qty(row.afterQty)}`, row.operatorName || "", row.remark || "—"]);

  const exportExcel = async () => {
    setBusy(true);
    try {
      const result = await collectAll();
      if (result.truncated) showToast("筛选结果超过 1000 条，仅导出前 1000 条，请缩小筛选范围", "info");
      const XLSX = await import("xlsx");
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([headers, ...rowsOf(result.items)]), "库存流水");
      XLSX.writeFile(workbook, `库存出入库月报_${dateFrom || "全部"}_${dateTo || "全部"}.xlsx`);
    } catch (exportError) { showToast(exportError instanceof Error ? exportError.message : "导出失败", "error"); }
    finally { setBusy(false); }
  };
  const print = async () => {
    setBusy(true);
    try {
      const result = await collectAll();
      setPrintContent({ title: "库存出入库月报", subtitle: `期间 ${dateFrom || "全部"} 至 ${dateTo || "全部"} · 当前筛选共 ${data?.pagination.total || 0} 条`, headers, rows: rowsOf(result.items) });
      if (result.truncated) showToast("筛选结果超过 1000 条，仅打印前 1000 条，请缩小筛选范围", "info");
    } catch (printError) { showToast(printError instanceof Error ? printError.message : "打印准备失败", "error"); }
    finally { setBusy(false); }
  };
  const change = (setter: (value: string) => void, value: string) => { setter(value); setPage(1); };
  const summary = data?.periodSummary;

  return <div className="flex h-full min-w-0 flex-1 flex-col overflow-y-auto p-5 lg:p-7">
    <PageHeader title="库存出入库月报" sub="按库存流水统计有实际数量变动的物料"><button className="btn-secondary" disabled={busy || loading} onClick={() => void exportExcel()}><Download size={15} />导出 Excel</button><button className="btn-secondary" disabled={busy || loading} onClick={() => void print()}><Printer size={15} />打印</button></PageHeader>
    <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{[["变动物料", summary?.materialCount ?? "—", "种"], ["入库总量", summary ? qty(summary.inboundTotal) : "—", ""], ["出库总量", summary ? qty(summary.outboundTotal) : "—", ""], ["净变化", summary ? formatSignedQty(summary.netChange) : "—", ""]].map(([label, value, unit]) => <div key={label} className="card p-4"><div className="text-xs text-dim">{label}</div><div className="mt-2 text-xl font-semibold tabular-nums text-ink">{value}<span className="ml-1 text-xs font-normal text-faint">{unit}</span></div></div>)}</div>
    <div className="mt-4 flex flex-wrap items-center gap-2 rounded-xl border border-line bg-panel p-3">
      <label className="field-label">开始<input className="input mt-1 !w-40" type="date" value={dateFrom} onChange={(event) => change(setDateFrom, event.target.value)} /></label>
      <label className="field-label">结束<input className="input mt-1 !w-40" type="date" value={dateTo} onChange={(event) => change(setDateTo, event.target.value)} /></label>
      <select className="input !w-36" aria-label="变动类型" value={type} onChange={(event) => change(setType, event.target.value)}><option value="">全部类型</option><option value="STOCK_IN">入库</option><option value="STOCK_OUT">出库</option><option value="TRANSFER_IN">调拨入</option><option value="TRANSFER_OUT">调拨出</option><option value="CHECK_ADJUST">盘点调整</option><option value="VOID">入库作废</option></select>
      <select className="input !w-40" aria-label="仓库" value={warehouseId} onChange={(event) => change(setWarehouseId, event.target.value)}><option value="">全部仓库</option>{warehouses.map((warehouse) => <option key={warehouse.id} value={warehouse.id}>{warehouse.name}</option>)}</select>
      <div className="relative min-w-48 flex-1"><Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-faint" /><input className="input w-full pl-9" value={search} onChange={(event) => change(setSearch, event.target.value)} placeholder="物料编码、名称或规格" /></div>
    </div>
    {dateFrom && dateTo && dateFrom > dateTo && <ErrorTip message="开始日期不能晚于结束日期" />}
    {error ? <ErrorTip message={error} /> : loading ? <div className="flex justify-center py-12"><Spinner /></div> : !data?.items.length ? <Empty text="当前筛选范围没有库存变动记录" /> : <div className="mt-4 overflow-auto rounded-xl border border-line bg-panel"><table className="w-full min-w-[1180px] text-xs"><thead className="sticky top-0 bg-panel2 text-dim"><tr>{headers.map((header) => <th key={header} className="px-3 py-3 text-left font-medium">{header}</th>)}</tr></thead><tbody>{data.items.map((row) => { const href = stockMovementDocumentHref(row.refType, row.documentId); const positive = Number(row.quantity) > 0; return <tr key={row.id} className="border-t border-line hover:bg-panel2"><td className="whitespace-nowrap px-3 py-3">{formatMovementTime(row.createdAt)}</td><td className="px-3 py-3 mono">{row.material?.code || "—"}</td><td className="px-3 py-3">{row.material?.name || "—"}</td><td className="px-3 py-3">{row.material?.spec || "—"}</td><td className="px-3 py-3">{row.warehouseName || row.warehouse?.name || "—"}</td><td className="px-3 py-3">{row.typeLabel || stockMovementTypeLabel(row.type, row.refType)}</td><td className="px-3 py-3">{href ? <button className="mono text-brandhi hover:underline" onClick={() => navigate(href)}>{row.documentNo || "—"}</button> : row.documentNo || "—"}</td><td className={`px-3 py-3 mono ${positive ? "text-ok" : "text-bad"}`}>{formatSignedQty(row.quantity)} {row.material?.unit || ""}</td><td className="whitespace-nowrap px-3 py-3 mono">{qty(row.beforeQty)} → {qty(row.afterQty)}</td><td className="px-3 py-3">{row.operatorName || "—"}</td><td className="max-w-64 px-3 py-3">{row.remark || "—"}</td></tr>; })}</tbody></table></div>}
    {data && data.pagination.totalPages > 1 && <div className="mt-4 flex items-center justify-end gap-3 text-xs text-dim"><span>共 {data.pagination.total} 条 · 第 {page}/{data.pagination.totalPages} 页</span><button className="btn-secondary" disabled={page <= 1} onClick={() => setPage((value) => value - 1)}>上一页</button><button className="btn-secondary" disabled={page >= data.pagination.totalPages} onClick={() => setPage((value) => value + 1)}>下一页</button></div>}
    <ErpPrintArea content={printContent} onDone={() => setPrintContent(null)} />
  </div>;
}
