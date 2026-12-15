import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AlertTriangle, Printer, RefreshCw } from "lucide-react";
import { api, getCachedUser } from "../../lib/api";
import { Pill, Spinner, Empty, ErrorTip, Sheet, SearchSelect, Segmented, showToast } from "../../components/ui";
import { canAccessView, navigate } from "../../lib/navigation";
import { money } from "../../lib/format";
import {
  buildStockMovementQuery,
  collectPrintRows,
  formatMovementTime,
  formatSignedQty,
  resolveInventoryWarningThreshold,
  resolveMovementDateRange,
  stockMovementDocumentHref,
  stockMovementDocumentView,
  stockMovementTypeLabel,
  STOCK_MOVEMENT_DATE_OPTIONS,
  STOCK_MOVEMENT_TYPE_OPTIONS,
  type MovementDatePreset,
  type MovementTypeFilter,
} from "../../lib/erp";
import { ErpPrintArea, type ErpPrintContent } from "./print-sheet";
import type {
  ErpInventoryRow,
  ErpStockMovementLedgerResponse,
  ErpStockMovementLedgerRow,
  ErpStockMovementSummary,
} from "../../types";

const PAGE_SIZE = 50;

const qtyText = (value: unknown): string => {
  const n = Number(value);
  return Number.isFinite(n) ? n.toLocaleString("zh-CN", { maximumFractionDigits: 2 }) : "0";
};

/** 物料进出库明细宽抽屉：期间汇总、对账行、筛选、服务端分页、单据定位与打印（对齐平台 Web 抽屉） */
export default function StockMovementDrawer({ row, onClose }: { row: ErpInventoryRow; onClose: () => void }) {
  const role = getCachedUser()?.role;
  const materialId = row.materialId || row.material?.id || "";
  const warehouseId = row.warehouseId || row.warehouse?.id || "";

  const [scope, setScope] = useState<"warehouse" | "all">("warehouse");
  const [typeFilter, setTypeFilter] = useState<MovementTypeFilter>("");
  const [datePreset, setDatePreset] = useState<MovementDatePreset>("30d");
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<ErpStockMovementLedgerResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const [printing, setPrinting] = useState(false);
  const [printContent, setPrintContent] = useState<ErpPrintContent | null>(null);
  const [loadedKey, setLoadedKey] = useState("");
  const requestSeqRef = useRef(0);

  const range = useMemo(() => resolveMovementDateRange(datePreset, customFrom, customTo), [datePreset, customFrom, customTo]);
  const customRangeInvalid = datePreset === "custom" && Boolean(customFrom && customTo && customFrom > customTo);
  // 当前筛选指纹：用于判断已加载的汇总是否仍属于当前筛选，切换筛选加载中不残留旧 summary
  const filterKey = [materialId, warehouseId, scope, typeFilter, datePreset, customFrom, customTo].join("|");

  // 请求序号守卫：快速切换筛选时，旧请求响应不得覆盖新结果
  useEffect(() => {
    if (customRangeInvalid) {
      requestSeqRef.current += 1;
      return;
    }
    const seq = ++requestSeqRef.current;
    setLoading(true);
    setError("");
    (async () => {
      try {
        const query = buildStockMovementQuery({ materialId, warehouseId, scope, typeFilter, datePreset, customFrom, customTo, page, pageSize: PAGE_SIZE });
        const payload = await api<ErpStockMovementLedgerResponse>("/api/erp/stock-movements", { query });
        if (seq !== requestSeqRef.current) return;
        setData(payload);
        setLoadedKey(filterKey);
      } catch (err) {
        if (seq !== requestSeqRef.current) return;
        setData(null);
        setError((err as Error).message || "加载物料进出库明细失败");
      } finally {
        if (seq === requestSeqRef.current) setLoading(false);
      }
    })();
  }, [materialId, warehouseId, scope, typeFilter, datePreset, customFrom, customTo, page, customRangeInvalid, reloadKey, filterKey]);

  useEffect(() => () => { requestSeqRef.current += 1; }, []);

  // 日期区间非法或切换筛选加载中时不沿用上一次筛选的汇总，避免摘要与当前筛选条件不一致
  const summary: ErpStockMovementSummary | null = customRangeInvalid || loadedKey !== filterKey ? null : data?.summary ?? null;
  const material = summary?.material ?? row.material ?? null;
  const unit = material?.unit || row.material?.unit || "";
  const warehouseLabel = scope === "all" ? "全部仓库" : summary?.warehouse?.name || row.warehouse?.name || "—";
  // 全部仓库模式的库存/金额只能来自接口汇总，加载中或异常时显示占位符，不拿单仓行数值冒充
  const displayQty: number | null = summary ? summary.currentQty : scope === "all" ? null : Number(row.quantity ?? 0);
  const displayAmount: number | null = summary ? summary.currentAmount : scope === "all" ? null : Number(row.totalAmount ?? 0);
  const threshold = row.material ? resolveInventoryWarningThreshold(row.material) : null;
  const isZero = displayQty !== null && displayQty <= 0;
  const isAlert = displayQty !== null && !isZero && threshold !== null && displayQty <= threshold;

  const rangeText = !range.dateFrom && !range.dateTo ? "全部时间" : `${range.dateFrom || "不限"} 至 ${range.dateTo || "不限"}`;
  const typeText = STOCK_MOVEMENT_TYPE_OPTIONS.find((option) => option.value === typeFilter)?.label || "全部类型";
  const scopeText = scope === "all" ? "全部仓库" : warehouseLabel;
  const showAfterPeriod = Boolean(summary && Math.abs(summary.afterPeriodNet) > 0.0001);
  const displayError = customRangeInvalid ? "开始日期不能晚于结束日期" : error;
  const displayLoading = customRangeInvalid ? false : loading;
  const rows = customRangeInvalid ? [] : data?.items ?? [];
  const pagination = data?.pagination;
  const showWarehouseColumn = scope === "all";

  const changeFilter = (updater: () => void) => {
    updater();
    setPage(1);
  };

  const handlePrint = async () => {
    if (!summary) return;
    setPrinting(true);
    let printTotal = 0;
    try {
      const result = await collectPrintRows<ErpStockMovementLedgerRow>(async (printPage, printPageSize) => {
        const query = buildStockMovementQuery({ materialId, warehouseId, scope, typeFilter, datePreset, customFrom, customTo, page: printPage, pageSize: printPageSize });
        const payload = await api<ErpStockMovementLedgerResponse>("/api/erp/stock-movements", { query });
        printTotal = Number(payload.pagination?.total || 0);
        return { items: payload.items || [], pagination: payload.pagination };
      });
      const notes = [
        `物料：${material?.code || ""} ${material?.name || ""}　规格：${material?.spec || "—"}　单位：${unit || "—"}`,
        `范围：${scopeText}　期间：${rangeText}　类型：${typeText}`,
        `期间汇总：入库合计 ${qtyText(summary.inboundTotal)}　出库合计 ${qtyText(summary.outboundTotal)}　净变化 ${formatSignedQty(summary.netChange)}`,
        `对账：期初结存 ${qtyText(summary.openingQty)} + 期间入库 ${qtyText(summary.inboundTotal)} − 期间出库 ${qtyText(summary.outboundTotal)}${showAfterPeriod ? ` + 期后变动 ${formatSignedQty(summary.afterPeriodNet)}` : ""} = 当前库存 ${qtyText(summary.currentQty)}（${summary.balanced ? "对平" : `不平，差额 ${formatSignedQty(summary.difference)}`}）`,
        ...(result.truncated ? [`提示：筛选结果共 ${printTotal || result.items.length} 条，超过 1000 条上限，仅打印前 ${result.items.length} 条，请收窄筛选条件。`] : []),
      ];
      setPrintContent({
        title: `物料进出库明细 - ${material?.code || ""} ${material?.name || ""}`,
        subtitle: `打印时间 ${formatMovementTime(new Date())}`,
        notes,
        headers: [
          "时间", "类型", ...(showWarehouseColumn ? ["仓库"] : []), "单据编号", "数量变化", "变动前 → 变动后", "操作人", "备注",
        ],
        rows: result.items.map((item) => [
          formatMovementTime(item.createdAt),
          item.typeLabel || stockMovementTypeLabel(item.type, item.refType),
          ...(showWarehouseColumn ? [item.warehouseName || item.warehouse?.name || "—"] : []),
          item.documentNo || "—",
          formatSignedQty(item.quantity),
          `${qtyText(item.beforeQty)} → ${qtyText(item.afterQty)}`,
          item.operatorName || "—",
          item.remark || "—",
        ]),
      });
      if (result.truncated) showToast("筛选结果超过 1000 条，仅打印前 1000 条，请收窄筛选条件", "info");
    } catch (err) {
      showToast((err as Error).message, "error");
    } finally {
      setPrinting(false);
    }
  };

  const renderDocumentCell = (item: ErpStockMovementLedgerRow) => {
    const label = item.documentNo || "—";
    const href = stockMovementDocumentHref(item.refType, item.documentId);
    const targetView = stockMovementDocumentView(item.refType);
    const canOpen = Boolean(href && targetView && canAccessView(targetView, role));
    if (!canOpen || !href) return <span className="mono text-xs">{label}</span>;
    return (
      <button
        type="button"
        className="mono text-xs text-brandhi hover:underline"
        title="打开对应单据"
        onClick={() => {
          if (navigate(href)) onClose();
        }}
      >
        {label}
      </button>
    );
  };

  const renderTypeBadge = (item: ErpStockMovementLedgerRow) => {
    const text = item.typeLabel || stockMovementTypeLabel(item.type, item.refType);
    const isVoid = item.type === "STOCK_OUT" && item.refType === "StockInVoid";
    const tone = isVoid
      ? "text-bad bg-bad/10"
      : item.type === "CHECK_ADJUST"
        ? "text-brandhi bg-brand/10"
        : item.type === "STOCK_IN" || item.type === "TRANSFER_IN"
          ? "text-ok bg-ok/10"
          : "text-warn bg-warn/10";
    return <Pill tone={tone}>{text}</Pill>;
  };

  const strongClass = summary && !summary.balanced ? "font-semibold text-bad" : "font-semibold text-ink";

  return (
    <>
      <Sheet
        title="物料进出库明细"
        subtitle={`${material?.code || ""} · ${material?.name || ""}${material?.spec ? ` · 规格 ${material.spec}` : ""}`}
        size="wide"
        dismissible={!printing}
        onClose={onClose}
      >
        {/* 物料与库存概览 */}
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-6">
          <InfoCell label="物料编码" value={<span className="mono text-xs">{material?.code || "—"}</span>} />
          <InfoCell label="物料名称" value={material?.name || "—"} />
          <InfoCell label="规格" value={material?.spec || "—"} />
          <InfoCell label="仓库" value={warehouseLabel} />
          <InfoCell label="当前库存" value={<span className="tabular-nums">{displayQty === null ? "—" : `${qtyText(displayQty)} ${unit}`}</span>} />
          <InfoCell label="库存金额" value={<span className="mono tabular-nums">{displayAmount === null ? "—" : money(displayAmount)}</span>} />
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-faint">
          <span>预警状态：</span>
          {displayQty === null ? (
            <Pill tone="text-dim bg-steel/25">—</Pill>
          ) : isZero ? (
            <Pill tone="text-bad bg-bad/10">零库存</Pill>
          ) : isAlert ? (
            <Pill tone="text-warn bg-warn/10"><AlertTriangle size={11} className="mr-0.5 inline" />低于预警线</Pill>
          ) : (
            <Pill tone="text-ok bg-ok/10">正常</Pill>
          )}
          {threshold !== null && <span>预警线 {qtyText(threshold)}</span>}
        </div>

        {/* 期间汇总（来自接口 summary） */}
        <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          <SummaryCard label="期间入库合计" hint="含入库、调拨入、盘点调增" value={summary ? `+${qtyText(summary.inboundTotal)}` : "—"} tone="text-ok" />
          <SummaryCard label="期间出库合计" hint="含出库、调拨出、盘点调减、入库作废" value={summary ? `-${qtyText(summary.outboundTotal)}` : "—"} tone="text-bad" />
          <SummaryCard
            label="净变化"
            hint="入库合计 − 出库合计"
            value={summary ? formatSignedQty(summary.netChange) : "—"}
            tone={summary ? (summary.netChange > 0 ? "text-ok" : summary.netChange < 0 ? "text-bad" : "text-dim") : "text-dim"}
          />
        </div>

        {/* 筛选 */}
        <div className="mt-4 flex flex-wrap items-center gap-2 rounded-xl border p-3" style={{ borderColor: "var(--color-line)", background: "var(--color-panel2)" }}>
          <SearchSelect
            className="!w-36"
            value={typeFilter}
            onChange={(value) => changeFilter(() => setTypeFilter(value as MovementTypeFilter))}
            options={STOCK_MOVEMENT_TYPE_OPTIONS.map((option) => ({ value: option.value, label: option.label }))}
            placeholder="全部类型"
          />
          <SearchSelect
            className="!w-32"
            value={datePreset}
            onChange={(value) => {
              const next = value as MovementDatePreset;
              changeFilter(() => {
                if (next === "custom" && !customFrom && !customTo) {
                  const base = resolveMovementDateRange("30d");
                  setCustomFrom(base.dateFrom || "");
                  setCustomTo(base.dateTo || "");
                }
                setDatePreset(next);
              });
            }}
            options={STOCK_MOVEMENT_DATE_OPTIONS.map((option) => ({ value: option.value, label: option.label }))}
            placeholder="近30天"
          />
          {datePreset === "custom" && (
            <>
              <input
                className="input !w-36"
                type="date"
                aria-label="开始日期"
                value={customFrom}
                onChange={(event) => changeFilter(() => setCustomFrom(event.target.value))}
              />
              <span className="text-xs text-faint">至</span>
              <input
                className="input !w-36"
                type="date"
                aria-label="结束日期"
                value={customTo}
                onChange={(event) => changeFilter(() => setCustomTo(event.target.value))}
              />
            </>
          )}
          <Segmented<"warehouse" | "all">
            value={scope}
            onChange={(value) => changeFilter(() => setScope(value))}
            options={[{ value: "warehouse", label: "当前仓库" }, { value: "all", label: "全部仓库" }]}
          />
          <span className="ml-auto text-xs text-faint">筛选：{rangeText} · {typeText}</span>
          <button type="button" className="btn-ghost !py-1.5 text-xs" disabled={printing || !summary} onClick={() => void handlePrint()}>
            <Printer size={14} />
            {printing ? "准备打印…" : "打印筛选结果"}
          </button>
        </div>

        {/* 对账行 */}
        {summary && (
          <div
            className={`mt-3 rounded-xl border p-3 text-sm ${summary.balanced ? "bg-panel2 text-dim" : "bg-bad/10 text-bad"}`}
            style={{ borderColor: summary.balanced ? "var(--color-line)" : "color-mix(in srgb, var(--color-bad) 40%, transparent)" }}
          >
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span>期初结存 <strong className={strongClass}>{qtyText(summary.openingQty)}</strong></span>
              <span>+</span>
              <span>期间入库 <strong className={strongClass}>{qtyText(summary.inboundTotal)}</strong></span>
              <span>−</span>
              <span>期间出库 <strong className={strongClass}>{qtyText(summary.outboundTotal)}</strong></span>
              {showAfterPeriod && (
                <>
                  <span>+</span>
                  <span>期后变动 <strong className={strongClass}>{formatSignedQty(summary.afterPeriodNet)}</strong></span>
                </>
              )}
              <span>=</span>
              <span>当前库存 <strong className={strongClass}>{qtyText(summary.currentQty)}</strong></span>
              {summary.balanced ? (
                <Pill tone="text-ok bg-ok/10">对平</Pill>
              ) : (
                <Pill tone="text-bad bg-bad/15"><AlertTriangle size={11} className="mr-0.5 inline" />不平 · 差额 {formatSignedQty(summary.difference)}</Pill>
              )}
            </div>
            {(summary.openingSource === "HISTORICAL_INVENTORY" || summary.openingSource === "MIXED") && (
              <p className="mt-1 text-xs text-faint">期初结存含无流水历史库存（按当前结存计入期初，参与对账）。</p>
            )}
            {showAfterPeriod && (
              <p className="mt-1 text-xs text-faint">所选期间截止日早于当前，期后另有净变动 {formatSignedQty(summary.afterPeriodNet)}，已计入对账。</p>
            )}
            {!summary.balanced && (
              <p className="mt-1 text-xs font-medium">按流水推算应为 {qtyText(summary.expectedQty)}，当前库存 {qtyText(summary.currentQty)}，差额 {formatSignedQty(summary.difference)}。</p>
            )}
          </div>
        )}

        {/* 明细表 */}
        <div className="mt-3 overflow-x-auto rounded-xl border" style={{ borderColor: "var(--color-line)" }}>
          {displayLoading && !data ? (
            <div className="py-14 flex justify-center"><Spinner /></div>
          ) : displayError ? (
            <ErrorTip message={displayError} onRetry={() => setReloadKey((key) => key + 1)} />
          ) : rows.length === 0 ? (
            <Empty text="该筛选条件下暂无进出库明细" />
          ) : (
            <table className={`w-full border-collapse ${displayLoading ? "opacity-60" : ""}`} style={{ minWidth: "900px" }}>
              <thead className="sticky top-0 bg-panel2 z-10">
                <tr>
                  <th className="th">时间</th>
                  <th className="th">类型</th>
                  {showWarehouseColumn && <th className="th">仓库</th>}
                  <th className="th">单据编号</th>
                  <th className="th !text-right">数量变化</th>
                  <th className="th !text-right">变动前 → 变动后</th>
                  <th className="th">操作人</th>
                  <th className="th">备注</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((item) => {
                  const qty = Number(item.quantity);
                  return (
                    <tr key={item.id} className="row-hover">
                      <td className="td whitespace-nowrap text-xs text-dim tabular-nums">{formatMovementTime(item.createdAt)}</td>
                      <td className="td whitespace-nowrap">{renderTypeBadge(item)}</td>
                      {showWarehouseColumn && <td className="td whitespace-nowrap text-xs text-dim">{item.warehouseName || item.warehouse?.name || "—"}</td>}
                      <td className="td whitespace-nowrap">{renderDocumentCell(item)}</td>
                      <td className={`td whitespace-nowrap text-right font-semibold tabular-nums ${qty > 0 ? "text-ok" : qty < 0 ? "text-bad" : "text-faint"}`}>
                        {formatSignedQty(qty)}
                      </td>
                      <td className="td whitespace-nowrap text-right text-xs text-dim tabular-nums">{qtyText(item.beforeQty)} → {qtyText(item.afterQty)}</td>
                      <td className="td whitespace-nowrap text-xs text-dim">{item.operatorName || "—"}</td>
                      <td className="td text-xs text-faint" style={{ maxWidth: "240px", whiteSpace: "normal", wordBreak: "break-word" }}>{item.remark || "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        {/* 服务端分页与总条数 */}
        {!displayLoading && !displayError && pagination && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-faint">
            <span>
              共 {pagination.total} 条 · 每页 {PAGE_SIZE} 条{pagination.totalPages > 0 ? ` · 第 ${pagination.page} / ${pagination.totalPages} 页` : ""}
            </span>
            <div className="flex items-center gap-2">
              <button type="button" className="btn-ghost !px-2.5 !py-1 text-xs" disabled={pagination.page <= 1 || displayLoading} onClick={() => setPage((value) => Math.max(1, value - 1))}>上一页</button>
              <button type="button" className="btn-ghost !px-2.5 !py-1 text-xs" disabled={pagination.page >= pagination.totalPages || displayLoading} onClick={() => setPage((value) => Math.min(Math.max(1, pagination.totalPages), value + 1))}>下一页</button>
            </div>
          </div>
        )}
      </Sheet>
      <ErpPrintArea content={printContent} onDone={() => setPrintContent(null)} />
    </>
  );
}

function InfoCell({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="rounded-lg border px-3 py-2" style={{ borderColor: "var(--color-line)", background: "var(--color-panel2)" }}>
      <div className="text-xs text-faint">{label}</div>
      <div className="mt-0.5 truncate text-sm font-medium text-ink">{value}</div>
    </div>
  );
}

function SummaryCard({ label, hint, value, tone }: { label: string; hint: string; value: string; tone: string }) {
  return (
    <div className="rounded-xl border px-4 py-3" style={{ borderColor: "var(--color-line)", background: "var(--color-panel)" }}>
      <div className="text-xs text-faint">{label}</div>
      <div className={`mt-1 text-xl font-semibold tabular-nums ${tone}`}>{value}</div>
      <div className="mt-0.5 text-xs text-faint">{hint}</div>
    </div>
  );
}
