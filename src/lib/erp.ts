// ERP 板块纯逻辑：枚举文案、预警线口径、分类树、BOM 树、单据金额汇总。
// 口径对齐平台 src/lib/inventory-alert.ts、src/lib/bom-items.ts 与各 ERP 页面。

import type {
  ErpMaterialCategoryRow,
  ErpStockMovementLedgerResponse,
  ErpStockMovementLedgerRow,
  ErpStockMovementSummary,
} from "../types";

export const ERP_STOCK_IN_TYPE: Record<string, { label: string; tone: string }> = {
  PURCHASE: { label: "采购入库", tone: "text-brandhi bg-brand/10" },
  RETURN: { label: "退货入库", tone: "text-warn bg-warn/10" },
  INITIAL: { label: "期初入库", tone: "text-dim bg-steel/25" },
  CHECK_IN: { label: "盘盈入库", tone: "text-ok bg-ok/10" },
  OTHER: { label: "其他", tone: "text-dim bg-steel/25" },
};

export const ERP_STOCK_OUT_TYPE: Record<string, { label: string; tone: string }> = {
  PRODUCTION: { label: "生产领用", tone: "text-brandhi bg-brand/10" },
  CHECK_OUT: { label: "盘亏出库", tone: "text-bad bg-bad/10" },
  OTHER: { label: "其他", tone: "text-dim bg-steel/25" },
};

export const ERP_STOCK_IN_STATUS: Record<string, { label: string; tone: string }> = {
  CONFIRMED: { label: "已确认", tone: "text-ok bg-ok/10" },
  VOIDED: { label: "已作废", tone: "text-bad bg-bad/10" },
};

export const ERP_STOCK_CHECK_STATUS: Record<string, { label: string; tone: string }> = {
  DRAFT: { label: "草稿", tone: "text-dim bg-steel/25" },
  CHECKING: { label: "盘点中", tone: "text-warn bg-warn/10" },
  DONE: { label: "已完成", tone: "text-ok bg-ok/10" },
};

export const ERP_MOVEMENT_TYPE: Record<string, string> = {
  STOCK_IN: "入库",
  STOCK_OUT: "出库",
  CHECK_ADJUST: "盘点调整",
  TRANSFER_IN: "调拨入",
  TRANSFER_OUT: "调拨出",
};

/** 流水类型中文：入库作废是 STOCK_OUT + refType=StockInVoid 的反向冲销（口径对齐平台 src/lib/stock-movement.ts） */
export function stockMovementTypeLabel(type: string, refType?: string | null): string {
  if (type === "STOCK_OUT" && refType === "StockInVoid") return "入库作废";
  return ERP_MOVEMENT_TYPE[type] || type;
}

export const ERP_MATERIAL_UNITS = ["件", "个", "套", "kg", "米", "升", "箱", "包", "桶"] as const;

/** 整数计量单位：BOM 用量按 1 步进且必须为正整数（与平台 INTEGER_BOM_UNITS 一致） */
export const BOM_INTEGER_UNITS = ["件", "个", "台", "套", "包", "组", "根"] as const;

export function bomUnitStep(unit?: string | null): number {
  return (BOM_INTEGER_UNITS as readonly string[]).includes(unit || "件") ? 1 : 0.01;
}

/* ---------- 预警线口径（平台 inventory-alert.ts 同语义） ---------- */

type ThresholdMaterial = {
  safetyStock?: unknown;
  safetyStockEnabled?: unknown;
  category?: { warningThreshold?: unknown } | null;
};

function positiveFiniteNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/**
 * 物料勾选「启用安全库存」且安全库存 > 0 → 按物料安全库存预警；
 * 否则回退分类预警线；都没有 → 不预警。安全库存为 0 不作为补货线。
 */
export function resolveInventoryWarningThreshold(material: ThresholdMaterial): number | null {
  const materialActive = material.safetyStockEnabled === undefined ? true : Boolean(material.safetyStockEnabled);
  if (materialActive) {
    const safetyStock = positiveFiniteNumber(material.safetyStock);
    if (safetyStock !== null) return safetyStock;
  }
  return positiveFiniteNumber(material.category?.warningThreshold);
}

export function isInventoryBelowWarningThreshold(quantity: unknown, material: ThresholdMaterial): boolean {
  const threshold = resolveInventoryWarningThreshold(material);
  const stock = Number(quantity);
  return threshold !== null && Number.isFinite(stock) && stock <= threshold;
}

/* ---------- 采购与供应（二期） ---------- */

export const ERP_PURCHASE_ORDER_STATUS: Record<string, { label: string; tone: string }> = {
  DRAFT: { label: "草稿", tone: "text-dim bg-steel/25" },
  ORDERED: { label: "已下单", tone: "text-brandhi bg-brand/10" },
  PARTIAL_RECEIVED: { label: "部分到货", tone: "text-warn bg-warn/10" },
  RECEIVED: { label: "已到货", tone: "text-ok bg-ok/10" },
  CANCELLED: { label: "已取消", tone: "text-bad bg-bad/10" },
};

export const ERP_DEMAND_STATUS: Record<string, { label: string; tone: string }> = {
  DRAFT: { label: "草稿", tone: "text-dim bg-steel/25" },
  SUBMITTED: { label: "已提交", tone: "text-dim bg-steel/25" },
  APPROVED: { label: "已审核", tone: "text-ok bg-ok/10" },
  PARTIALLY_CONVERTED: { label: "部分转采购单", tone: "text-warn bg-warn/10" },
  CONVERTED: { label: "已转采购单", tone: "text-ok bg-ok/10" },
  CANCELLED: { label: "已取消", tone: "text-bad bg-bad/10" },
};

export const ERP_DEMAND_SOURCE: Record<string, string> = {
  PRODUCTION_ORDER: "生产工单",
  STOCK_REPLENISHMENT: "备货",
  MONTHLY_PRODUCTION_PLAN: "月度计划/备件预测",
  MANUAL: "手工采购",
};

export const ERP_DELIVERY_RISK: Record<string, { label: string; tone: string }> = {
  NORMAL: { label: "正常", tone: "text-ok bg-ok/10" },
  ATTENTION: { label: "关注", tone: "text-warn bg-warn/10" },
  HIGH_RISK: { label: "高风险", tone: "text-bad bg-bad/10" },
  OVERDUE: { label: "已逾期", tone: "text-bad bg-bad/15" },
};

export const ERP_DELIVERY_STATUS: Record<string, { label: string; tone: string }> = {
  NOT_DELIVERED: { label: "未交货", tone: "text-dim bg-steel/25" },
  PARTIAL_RECEIVED: { label: "部分到货", tone: "text-warn bg-warn/10" },
  FULLY_RECEIVED: { label: "全部到货", tone: "text-ok bg-ok/10" },
  OVERDUE_NOT_RECEIVED: { label: "逾期未到货", tone: "text-bad bg-bad/10" },
  OVERDUE_PARTIAL_RECEIVED: { label: "逾期部分到货", tone: "text-bad bg-bad/10" },
  CLOSED: { label: "已关闭", tone: "text-faint bg-steel/20" },
};

/** 供应商跟进进度（平台 SupplierProgressStatus 枚举，跟进接口强校验） */
export const ERP_SUPPLIER_PROGRESS: Record<string, string> = {
  UNCONFIRMED: "未确认",
  NOT_SCHEDULED: "未排产",
  SCHEDULED: "已排产",
  IN_PRODUCTION: "生产中",
  PENDING_INSPECTION: "待检验",
  COMPLETED: "已完成",
  PENDING_SHIPMENT: "待发货",
  SHIPPED: "已发货",
  PARTIAL_RECEIVED: "部分到货",
  FULLY_RECEIVED: "全部到货",
  DELAYED: "延期",
  PAUSED: "暂停",
};

/** 采购需求剩余可转数量 = 建议采购 − 已转，负数归零 */
export function demandRemaining(demand: { suggestedQuantity?: unknown; convertedQuantity?: unknown } | null | undefined): number {
  if (!demand) return 0;
  return Math.max(Number(demand.suggestedQuantity || 0) - Number(demand.convertedQuantity || 0), 0);
}

/* ---------- 物料分类树 ---------- */

export interface FlatCategory {
  id: string;
  name: string;
  /** 下拉选项展示文本（按层级缩进） */
  label: string;
  level: number;
  warningThreshold?: number | null;
}

export function flattenCategories(categories: ErpMaterialCategoryRow[], depth = 0): FlatCategory[] {
  const out: FlatCategory[] = [];
  for (const cat of categories || []) {
    out.push({
      id: cat.id,
      name: cat.name,
      label: `${"　".repeat(depth)}${cat.name}`,
      level: depth,
      warningThreshold: cat.warningThreshold ?? null,
    });
    if (Array.isArray(cat.children) && cat.children.length) out.push(...flattenCategories(cat.children, depth + 1));
  }
  return out;
}

/* ---------- BOM 树 ---------- */

/** 按父子关系深度优先排序；孤儿子树兜底追加，避免循环引用死循环 */
export function orderTreeItems<T>(items: T[], idOf: (item: T) => string, parentOf: (item: T) => string): T[] {
  const children = new Map<string, T[]>();
  for (const item of items) children.set(parentOf(item), [...(children.get(parentOf(item)) || []), item]);
  const ordered: T[] = [];
  const visited = new Set<string>();
  const visit = (item: T) => {
    const id = idOf(item);
    if (visited.has(id)) return;
    visited.add(id);
    ordered.push(item);
    for (const child of children.get(id) || []) visit(child);
  };
  for (const root of children.get("") || []) visit(root);
  for (const item of items) visit(item);
  return ordered;
}

/** 分类名含「零件包」的物料才能作为虚拟分组挂子物料（与平台 BOM 页一致） */
export function isPackageMaterial(material: { category?: { name?: string | null } | null } | null | undefined): boolean {
  return String(material?.category?.name || "").includes("零件包");
}

/** 节点在树中的深度（根为 0），用于缩进展示 */
export function treeDepthOf<K extends string>(key: K, parentOf: (key: K) => K, hasKey: (key: K) => boolean): number {
  let depth = 0;
  let parent = parentOf(key);
  const seen = new Set<string>();
  while (parent && hasKey(parent) && !seen.has(parent)) {
    seen.add(parent);
    depth += 1;
    parent = parentOf(parent);
  }
  return depth;
}

/** 节点是否可见：祖先全部未折叠才可见 */
export function treeVisible<K extends string>(key: K, parentOf: (key: K) => K, hasKey: (key: K) => boolean, collapsed: ReadonlySet<string>): boolean {
  let parent = parentOf(key);
  const seen = new Set<string>();
  while (parent && hasKey(parent) && !seen.has(parent)) {
    seen.add(parent);
    if (collapsed.has(parent)) return false;
    parent = parentOf(parent);
  }
  return true;
}

/** 收集一个节点的全部后代 key（删除零件包时联动删子项） */
export function collectDescendantKeys<K extends string>(key: K, keys: readonly K[], parentOf: (item: K) => K): K[] {
  const out: K[] = [];
  const walk = (parent: K) => {
    for (const candidate of keys) {
      if (candidate !== parent && parentOf(candidate) === parent) {
        out.push(candidate);
        walk(candidate);
      }
    }
  };
  walk(key);
  return out;
}

/** 入库明细金额小计（单价 × 数量 求和），与平台服务端汇总口径一致 */
export function sumLineAmounts(lines: { quantity?: string | number | null; unitPrice?: string | number | null }[]): number {
  return lines.reduce((sum, line) => sum + Number(line.quantity || 0) * Number(line.unitPrice || 0), 0);
}

/** 入库作废原因校验：5–500 字（与平台 void 路由一致） */
export function isValidVoidReason(reason: string): boolean {
  const len = reason.trim().length;
  return len >= 5 && len <= 500;
}

/** 逐页拉取全量列表：平台列表接口单页上限 100，超出必须翻页，避免可用库存/盘点快照被静默截断 */
export async function fetchAllPages<T>(
  fetchPage: (page: number, pageSize: number) => Promise<{ items: T[]; pagination?: { total?: number; totalPages?: number } }>,
  options: { pageSize?: number; maxRows?: number; onTruncated?: (maxRows: number) => void } = {},
): Promise<T[]> {
  const pageSize = options.pageSize ?? 100;
  const maxRows = options.maxRows ?? 5000;
  const first = await fetchPage(1, pageSize);
  const items = [...first.items];
  const total = Number(first.pagination?.total ?? items.length);
  const totalPages = Number(first.pagination?.totalPages ?? Math.ceil(total / pageSize));
  for (let page = 2; page <= totalPages && items.length < maxRows; page += 1) {
    const next = await fetchPage(page, pageSize);
    if (!next.items.length) break;
    items.push(...next.items);
  }
  // 达到上限必须让调用方提示用户，否则会以为「就这么多」
  if (total > maxRows) options.onTruncated?.(maxRows);
  return items.slice(0, maxRows);
}

/** 打印数据收集：逐页拉全量，超过 maxRows 截断（与平台 collectPrintResults 一致） */
export async function collectPrintRows<T>(
  // 平台列表接口统一返回 { items, pagination: { total } }，同时兼容直接返回 total 的旧契约
  fetchPage: (page: number, pageSize: number) => Promise<{ items: T[]; total?: number; pagination?: { total?: number } }>,
  options: { maxRows?: number; pageSize?: number } = {},
): Promise<{ items: T[]; truncated: boolean }> {
  const maxRows = options.maxRows ?? 1000;
  const pageSize = options.pageSize ?? 100;
  const first = await fetchPage(1, pageSize);
  // 修复：原实现只读 first.total，而调用方返回 pagination.total，导致 total 恒等于当页条数，
  // 超过一页的记录会被静默截断且 truncated 恒为 false。
  const total = Number(first.pagination?.total ?? first.total ?? first.items.length);
  const items = [...first.items];
  const pages = Math.min(Math.ceil(total / pageSize), Math.ceil(maxRows / pageSize));
  for (let p = 2; p <= pages; p += 1) {
    if (items.length >= maxRows) break;
    const next = await fetchPage(p, pageSize);
    items.push(...next.items);
  }
  return { items: items.slice(0, maxRows), truncated: total > maxRows };
}


/* ==================== 库存流水明细（口径对齐平台 src/lib/stock-movement.ts 与 stock-movements 接口） ==================== */

export const STOCK_MOVEMENT_TYPES = ["STOCK_IN", "STOCK_OUT", "CHECK_ADJUST", "TRANSFER_IN", "TRANSFER_OUT"] as const;
export type StockMovementTypeValue = (typeof STOCK_MOVEMENT_TYPES)[number];
export type MovementTypeFilter = "" | StockMovementTypeValue | "VOID";
export type MovementDatePreset = "30d" | "month" | "all" | "custom";

export const STOCK_MOVEMENT_TYPE_OPTIONS: Array<{ value: MovementTypeFilter; label: string }> = [
  { value: "", label: "全部类型" },
  { value: "STOCK_IN", label: "入库" },
  { value: "STOCK_OUT", label: "出库" },
  { value: "CHECK_ADJUST", label: "盘点调整" },
  { value: "TRANSFER_IN", label: "调拨入" },
  { value: "TRANSFER_OUT", label: "调拨出" },
  { value: "VOID", label: "入库作废" },
];

export const STOCK_MOVEMENT_DATE_OPTIONS: Array<{ value: MovementDatePreset; label: string }> = [
  { value: "30d", label: "近30天" },
  { value: "month", label: "本月" },
  { value: "all", label: "全部" },
  { value: "custom", label: "自定义" },
];

export const STOCK_MOVEMENT_CALIBER =
  "期间入库合计含入库、调拨入与盘点调增（流水 quantity > 0）；期间出库合计含出库、调拨出、盘点调减与入库作废（流水 quantity < 0，按绝对值计）；净变化 = 期间入库合计 − 期间出库合计；期初结存取所选范围开始前最后一笔流水的 afterQty，无流水的历史库存按当前结存计入期初；当前库存为所选范围各仓库存之和；对账公式：期初结存 + 期间入库 − 期间出库 + 期后变动 = 当前库存（期间截止日早于今天时，期后变动为截止日之后发生的净变动）。汇总不受类型筛选与分页影响。";

const SHANGHAI_DATE_FMT = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit" });

/** 当前（或指定时刻）上海日期 YYYY-MM-DD */
export function shanghaiDateString(value: Date = new Date()): string {
  return SHANGHAI_DATE_FMT.format(value);
}

/** 解析 YYYY-MM-DD 为上海日界（start=00:00:00.000，end=23:59:59.999，+08:00）；非法日期返回 null */
export function parseShanghaiDate(value: string, boundary: "start" | "end"): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T${boundary === "start" ? "00:00:00.000" : "23:59:59.999"}+08:00`);
  if (Number.isNaN(date.getTime())) return null;
  return SHANGHAI_DATE_FMT.format(date) === value ? date : null;
}

export function addDaysToDateString(value: string, delta: number): string {
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + delta));
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
}

/** 日期快捷筛选：近30天（含今天共30天）/ 本月（1号至今天）/ 全部 / 自定义 */
export function resolveMovementDateRange(
  preset: MovementDatePreset,
  customFrom = "",
  customTo = "",
  now: Date = new Date(),
): { dateFrom: string | null; dateTo: string | null } {
  if (preset === "all") return { dateFrom: null, dateTo: null };
  if (preset === "custom") return { dateFrom: customFrom || null, dateTo: customTo || null };
  const today = shanghaiDateString(now);
  if (preset === "month") return { dateFrom: `${today.slice(0, 8)}01`, dateTo: today };
  return { dateFrom: addDaysToDateString(today, -29), dateTo: today };
}

/** 明细时间统一按 Asia/Shanghai 显示：YYYY-MM-DD HH:mm:ss */
export function formatMovementTime(value: unknown): string {
  if (!value) return "—";
  const date = new Date(value as string);
  if (Number.isNaN(date.getTime())) return "—";
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
  }).formatToParts(date);
  const read = (type: string) => parts.find((part) => part.type === type)?.value || "";
  return `${read("year")}-${read("month")}-${read("day")} ${read("hour")}:${read("minute")}:${read("second")}`;
}

/** 数量变化带正负号：+10 / -2 / 0 */
export function formatSignedQty(value: unknown): string {
  const n = Number(value) || 0;
  const text = Math.abs(n).toLocaleString("zh-CN", { maximumFractionDigits: 2 });
  if (n > 0) return `+${text}`;
  if (n < 0) return `-${text}`;
  return "0";
}

/** 明细查询参数：入库作废映射为 type=STOCK_OUT + refType=StockInVoid；全部仓库模式传 allWarehouses=1 + materialId */
export function buildStockMovementQuery(input: {
  materialId: string;
  warehouseId: string;
  scope: "warehouse" | "all";
  typeFilter: MovementTypeFilter;
  datePreset: MovementDatePreset;
  customFrom?: string;
  customTo?: string;
  page: number;
  pageSize: number;
  now?: Date;
}): Record<string, string | undefined> {
  const range = resolveMovementDateRange(input.datePreset, input.customFrom || "", input.customTo || "", input.now);
  const query: Record<string, string | undefined> = {
    materialId: input.materialId,
    warehouseId: input.scope === "all" ? undefined : input.warehouseId,
    allWarehouses: input.scope === "all" ? "1" : undefined,
    type: input.typeFilter === "VOID" ? "STOCK_OUT" : input.typeFilter || undefined,
    refType: input.typeFilter === "VOID" ? "StockInVoid" : undefined,
    dateFrom: range.dateFrom || undefined,
    dateTo: range.dateTo || undefined,
    page: String(input.page),
    pageSize: String(input.pageSize),
  };
  return query;
}

/** 单据跳转地址：按 refType 定位对应列表页；无定位能力返回 null（渲染为纯文本，不做假链接） */
export function stockMovementDocumentHref(refType: string | null | undefined, documentId: string | null | undefined): string | null {
  if (!documentId) return null;
  const id = encodeURIComponent(documentId);
  switch (refType) {
    case "StockIn":
    case "StockInVoid":
      return `/erp/stock-in?detailId=${id}`;
    case "StockOut":
      return `/erp/stock-out?detailId=${id}`;
    case "StockCheck":
      return `/erp/stock-check?detailId=${id}`;
    case "StockTransfer":
      return `/erp/stock-transfers?transferId=${id}`;
    default:
      return null;
  }
}

export type StockMovementDocumentView = "erp-stock-in" | "erp-stock-out" | "erp-stock-check" | "erp-stock-transfers";

export function stockMovementDocumentView(refType: string | null | undefined): StockMovementDocumentView | null {
  switch (refType) {
    case "StockIn":
    case "StockInVoid":
      return "erp-stock-in";
    case "StockOut":
      return "erp-stock-out";
    case "StockCheck":
      return "erp-stock-check";
    case "StockTransfer":
      return "erp-stock-transfers";
    default:
      return null;
  }
}

/* ---------- 期间汇总与对账（纯函数：桌面端用于预览夹具与行为测试，算法与平台一致） ---------- */

type NumericLike = number | string | null | undefined;

export interface DesktopMovementFact {
  id: string;
  warehouseId: string;
  quantity: NumericLike;
  beforeQty: NumericLike;
  afterQty: NumericLike;
  createdAt: string | Date;
}

export interface DesktopInventoryFact {
  warehouseId: string;
  quantity: NumericLike;
  totalAmount?: NumericLike;
}

const toCents = (value: unknown): number => Math.round((Number(value) || 0) * 100);
const fromCents = (cents: number): number => (cents === 0 ? 0 : cents / 100);
const factTime = (value: string | Date): number => (value instanceof Date ? value.getTime() : new Date(value).getTime());
const compareFacts = (a: DesktopMovementFact, b: DesktopMovementFact): number => {
  const diff = factTime(a.createdAt) - factTime(b.createdAt);
  if (diff !== 0) return diff;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
};

export function computeStockMovementSummary(input: {
  materialId: string;
  warehouseId: string | null;
  allWarehouses: boolean;
  dateFrom: string | null;
  dateTo: string | null;
  periodStart: Date | null;
  periodEnd: Date | null;
  movements: DesktopMovementFact[];
  inventories: DesktopInventoryFact[];
}): ErpStockMovementSummary {
  const allScope = input.allWarehouses || !input.warehouseId;
  const startMs = input.periodStart ? input.periodStart.getTime() : null;
  const endMs = input.periodEnd ? input.periodEnd.getTime() : null;
  const inScope = (warehouseId: string) => allScope || warehouseId === input.warehouseId;

  const movementsByWarehouse = new Map<string, DesktopMovementFact[]>();
  for (const movement of input.movements) {
    if (!inScope(movement.warehouseId)) continue;
    movementsByWarehouse.set(movement.warehouseId, [...(movementsByWarehouse.get(movement.warehouseId) || []), movement]);
  }
  const inventoryByWarehouse = new Map<string, DesktopInventoryFact>();
  for (const inventory of input.inventories) {
    if (inScope(inventory.warehouseId)) inventoryByWarehouse.set(inventory.warehouseId, inventory);
  }
  const warehouseIds = new Set<string>([...movementsByWarehouse.keys(), ...inventoryByWarehouse.keys()]);
  if (!allScope && input.warehouseId) warehouseIds.add(input.warehouseId);

  const warehouses: ErpStockMovementSummary["warehouses"] = [];
  let openingCents = 0, inboundCents = 0, outboundCents = 0, currentCents = 0, currentAmountCents = 0, afterPeriodCents = 0, movementCount = 0;
  const sources = new Set<string>();

  for (const warehouseId of warehouseIds) {
    const sorted = [...(movementsByWarehouse.get(warehouseId) || [])].sort(compareFacts);
    const inventory = inventoryByWarehouse.get(warehouseId);
    const warehouseCurrentCents = toCents(inventory?.quantity);
    const warehouseAmountCents = toCents(inventory?.totalAmount);

    let warehouseOpeningCents: number;
    let openingSource: "MOVEMENT" | "HISTORICAL_INVENTORY" | "NONE";
    if (startMs !== null) {
      let lastBefore: DesktopMovementFact | null = null;
      for (const movement of sorted) if (factTime(movement.createdAt) < startMs) lastBefore = movement;
      if (lastBefore) { warehouseOpeningCents = toCents(lastBefore.afterQty); openingSource = "MOVEMENT"; }
      else if (sorted.length > 0) { warehouseOpeningCents = toCents(sorted[0].beforeQty); openingSource = "MOVEMENT"; }
      else { warehouseOpeningCents = warehouseCurrentCents; openingSource = warehouseCurrentCents !== 0 ? "HISTORICAL_INVENTORY" : "NONE"; }
    } else if (sorted.length > 0) {
      warehouseOpeningCents = toCents(sorted[0].beforeQty); openingSource = "MOVEMENT";
    } else {
      warehouseOpeningCents = warehouseCurrentCents; openingSource = warehouseCurrentCents !== 0 ? "HISTORICAL_INVENTORY" : "NONE";
    }

    let warehouseInCents = 0, warehouseOutCents = 0;
    for (const movement of sorted) {
      const t = factTime(movement.createdAt);
      if (startMs !== null && t < startMs) continue;
      const qtyCents = toCents(movement.quantity);
      if (endMs !== null && t > endMs) { afterPeriodCents += qtyCents; continue; }
      movementCount += 1;
      if (qtyCents > 0) warehouseInCents += qtyCents;
      else if (qtyCents < 0) warehouseOutCents += -qtyCents;
    }

    openingCents += warehouseOpeningCents;
    inboundCents += warehouseInCents;
    outboundCents += warehouseOutCents;
    currentCents += warehouseCurrentCents;
    currentAmountCents += warehouseAmountCents;
    if (openingSource !== "NONE") sources.add(openingSource);
    warehouses.push({
      warehouseId,
      openingQty: fromCents(warehouseOpeningCents),
      openingSource,
      inboundTotal: fromCents(warehouseInCents),
      outboundTotal: fromCents(warehouseOutCents),
      currentQty: fromCents(warehouseCurrentCents),
      currentAmount: fromCents(warehouseAmountCents),
    });
  }

  const expectedCents = openingCents + inboundCents - outboundCents + afterPeriodCents;
  const differenceCents = currentCents - expectedCents;
  const openingSource: ErpStockMovementSummary["openingSource"] = sources.size === 0 ? "NONE" : sources.size > 1 ? "MIXED" : ([...sources][0] as "MOVEMENT" | "HISTORICAL_INVENTORY");

  return {
    materialId: input.materialId,
    warehouseId: allScope ? null : input.warehouseId,
    allWarehouses: allScope,
    dateFrom: input.dateFrom,
    dateTo: input.dateTo,
    openingQty: fromCents(openingCents),
    openingSource,
    inboundTotal: fromCents(inboundCents),
    outboundTotal: fromCents(outboundCents),
    netChange: fromCents(inboundCents - outboundCents),
    currentQty: fromCents(currentCents),
    currentAmount: fromCents(currentAmountCents),
    afterPeriodNet: fromCents(afterPeriodCents),
    expectedQty: fromCents(expectedCents),
    difference: fromCents(differenceCents),
    balanced: differenceCents === 0,
    movementCount,
    warehouses,
    caliber: STOCK_MOVEMENT_CALIBER,
  };
}

/* ---------- 桌面预览夹具：/api/erp/stock-movements 真实响应形状（含分页与 summary，按 query 过滤） ---------- */

const PREVIEW_MOVEMENT_WAREHOUSES: Record<string, { id: string; name: string; code: string }> = {
  "preview-wh-1": { id: "preview-wh-1", name: "大川成品仓", code: "DC-CP" },
  "preview-wh-2": { id: "preview-wh-2", name: "外购件仓", code: "DC-WG" },
};

const PREVIEW_MOVEMENT_MATERIALS: Record<string, { id: string; code: string; name: string; spec: string; unit: string }> = {
  "preview-mat-3": { id: "preview-mat-3", code: "WG-1001", name: "三爪卡盘 200mm", spec: "K11250", unit: "个" },
  "preview-mat-1": { id: "preview-mat-1", code: "JSCJ-0001", name: "底座铸件", spec: "HT250", unit: "件" },
  "preview-mat-2": { id: "preview-mat-2", code: "JSCJ-0002", name: "立柱铸件", spec: "HT300", unit: "件" },
  "preview-mat-4": { id: "preview-mat-4", code: "DQ-2001", name: "电控箱线束", spec: "BK5030 专用", unit: "套" },
};

const PREVIEW_MOVEMENT_INVENTORIES: Array<{ warehouseId: string; materialId: string; quantity: number; totalAmount: number }> = [
  { warehouseId: "preview-wh-1", materialId: "preview-mat-1", quantity: 6, totalAmount: 7200 },
  { warehouseId: "preview-wh-1", materialId: "preview-mat-2", quantity: 4, totalAmount: 9600 },
  { warehouseId: "preview-wh-1", materialId: "preview-mat-3", quantity: 3, totalAmount: 2040 },
  { warehouseId: "preview-wh-2", materialId: "preview-mat-3", quantity: 18, totalAmount: 12240 },
  { warehouseId: "preview-wh-2", materialId: "preview-mat-4", quantity: 0, totalAmount: 0 },
];

type PreviewMovementSeed = {
  id: string; warehouseId: string; materialId: string; type: string; quantity: number; beforeQty: number; afterQty: number;
  refType: string; refId: string; documentNo: string | null; documentId: string | null; remark: string | null; operatorName: string; createdAt: string;
};

// 示例物料「三爪卡盘 200mm」完整覆盖五类流水 + 入库作废，逐笔 before/after 连续，最后一笔 afterQty=18 与台账一致
const PREVIEW_STOCK_MOVEMENT_SEEDS: PreviewMovementSeed[] = [
  { id: "preview-mv-1", warehouseId: "preview-wh-2", materialId: "preview-mat-3", type: "STOCK_IN", quantity: 15, beforeQty: 0, afterQty: 15, refType: "StockIn", refId: "preview-si-3", documentNo: "2026080101", documentId: "preview-si-3", remark: "期初建账", operatorName: "王仓库", createdAt: "2026-08-01T09:00:00+08:00" },
  { id: "preview-mv-2", warehouseId: "preview-wh-2", materialId: "preview-mat-3", type: "STOCK_IN", quantity: 5, beforeQty: 15, afterQty: 20, refType: "StockIn", refId: "preview-si-4", documentNo: "2026082001", documentId: "preview-si-4", remark: "采购补库", operatorName: "王仓库", createdAt: "2026-08-20T11:00:00+08:00" },
  { id: "preview-mv-3", warehouseId: "preview-wh-2", materialId: "preview-mat-3", type: "STOCK_OUT", quantity: -5, beforeQty: 20, afterQty: 15, refType: "StockInVoid", refId: "preview-siv-1", documentNo: "2026082001", documentId: "preview-si-4", remark: "入库单 2026082001 作废冲减：数量录错", operatorName: "王仓库", createdAt: "2026-08-21T10:00:00+08:00" },
  { id: "preview-mv-4", warehouseId: "preview-wh-2", materialId: "preview-mat-3", type: "TRANSFER_OUT", quantity: -3, beforeQty: 15, afterQty: 12, refType: "StockTransfer", refId: "preview-tr-1", documentNo: "TR20260909001", documentId: "preview-tr-1", remark: "装配线调拨", operatorName: "王仓库", createdAt: "2026-09-09T16:00:00+08:00" },
  { id: "preview-mv-5", warehouseId: "preview-wh-1", materialId: "preview-mat-3", type: "TRANSFER_IN", quantity: 3, beforeQty: 0, afterQty: 3, refType: "StockTransfer", refId: "preview-tr-1", documentNo: "TR20260909001", documentId: "preview-tr-1", remark: "装配线调拨", operatorName: "王仓库", createdAt: "2026-09-09T16:00:00+08:00" },
  { id: "preview-mv-6", warehouseId: "preview-wh-2", materialId: "preview-mat-3", type: "STOCK_IN", quantity: 10, beforeQty: 12, afterQty: 22, refType: "StockIn", refId: "preview-si-1", documentNo: "2026091001", documentId: "preview-si-1", remark: "采购订单 CG20260908001 入库", operatorName: "王仓库", createdAt: "2026-09-10T14:30:00+08:00" },
  { id: "preview-mv-7", warehouseId: "preview-wh-2", materialId: "preview-mat-3", type: "STOCK_OUT", quantity: -2, beforeQty: 22, afterQty: 20, refType: "StockOut", refId: "preview-so-1", documentNo: "CH20260911001", documentId: "preview-so-1", remark: "车间领用", operatorName: "王仓库", createdAt: "2026-09-11T10:00:00+08:00" },
  { id: "preview-mv-8", warehouseId: "preview-wh-2", materialId: "preview-mat-3", type: "CHECK_ADJUST", quantity: -2, beforeQty: 20, afterQty: 18, refType: "StockCheck", refId: "preview-sc-1", documentNo: "CK20260912001", documentId: "preview-sc-1", remark: "实盘 18，账面 20，差异原因：运输损耗", operatorName: "王仓库", createdAt: "2026-09-12T09:00:00+08:00" },
];

function previewMovementRow(seed: PreviewMovementSeed): ErpStockMovementLedgerRow {
  return {
    ...seed,
    typeLabel: stockMovementTypeLabel(seed.type, seed.refType),
    warehouseName: PREVIEW_MOVEMENT_WAREHOUSES[seed.warehouseId]?.name || null,
    warehouse: PREVIEW_MOVEMENT_WAREHOUSES[seed.warehouseId] || null,
    material: PREVIEW_MOVEMENT_MATERIALS[seed.materialId] || null,
  };
}

/**
 * 预览模式 /api/erp/stock-movements：按真实接口形状返回 { items, pagination, summary, filters }。
 * 支持 materialId / warehouseId / allWarehouses=1 / type / refType / dateFrom / dateTo / page / pageSize 过滤；
 * 参数非法抛出与后端一致的业务文案（预览中同样呈现错误态，而不是伪装成空数据）。
 */
export function previewStockMovementsResponse(params: URLSearchParams): ErpStockMovementLedgerResponse {
  const materialId = (params.get("materialId") || "").trim();
  const warehouseId = (params.get("warehouseId") || "").trim();
  const allWarehouses = params.get("allWarehouses") === "1";
  const type = (params.get("type") || "").trim();
  const refType = (params.get("refType") || "").trim();
  const search = (params.get("search") || "").trim().toLowerCase();
  const dateFromRaw = (params.get("dateFrom") || "").trim();
  const dateToRaw = (params.get("dateTo") || "").trim();

  if (type && !(STOCK_MOVEMENT_TYPES as readonly string[]).includes(type)) throw new Error("流水类型参数无效");
  if (allWarehouses && !materialId) throw new Error("查看全部仓库明细时必须指定物料");
  const periodStart = dateFromRaw ? parseShanghaiDate(dateFromRaw, "start") : null;
  const periodEnd = dateToRaw ? parseShanghaiDate(dateToRaw, "end") : null;
  if (dateFromRaw && !periodStart) throw new Error("开始日期格式无效，应为 YYYY-MM-DD");
  if (dateToRaw && !periodEnd) throw new Error("结束日期格式无效，应为 YYYY-MM-DD");
  if (periodStart && periodEnd && periodStart.getTime() > periodEnd.getTime()) throw new Error("开始日期不能晚于结束日期");

  const pageRaw = params.get("page");
  const pageText = pageRaw === null || pageRaw.trim() === "" ? "1" : pageRaw.trim();
  if (!/^\d+$/.test(pageText) || Number(pageText) < 1) throw new Error("页码必须为正整数");
  const page = Number(pageText);
  const pageSizeRaw = params.get("pageSize");
  const pageSizeText = pageSizeRaw === null || pageSizeRaw.trim() === "" ? "50" : pageSizeRaw.trim();
  if (!/^\d+$/.test(pageSizeText)) throw new Error("每页条数必须为正整数");
  const pageSize = Number(pageSizeText);
  if (pageSize < 1 || pageSize > 100) throw new Error("每页条数必须在 1-100 之间");

  const scopedSeeds = PREVIEW_STOCK_MOVEMENT_SEEDS.filter((seed) => {
    if (materialId && seed.materialId !== materialId) return false;
    if (!allWarehouses && warehouseId && seed.warehouseId !== warehouseId) return false;
    if (type && seed.type !== type) return false;
    if (refType && seed.refType !== refType) return false;
    if (search) {
      const material = PREVIEW_MOVEMENT_MATERIALS[seed.materialId];
      const searchable = `${material?.code || ""} ${material?.name || ""} ${material?.spec || ""}`.toLowerCase();
      if (!searchable.includes(search)) return false;
    }
    const t = new Date(seed.createdAt).getTime();
    if (periodStart && t < periodStart.getTime()) return false;
    if (periodEnd && t > periodEnd.getTime()) return false;
    return true;
  }).sort((a, b) => {
    const diff = new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    if (diff !== 0) return diff;
    return a.id < b.id ? 1 : a.id > b.id ? -1 : 0;
  });

  const total = scopedSeeds.length;
  const periodMaterialIds = new Set(scopedSeeds.map((seed) => seed.materialId));
  const inboundTotal = scopedSeeds.reduce((sum, seed) => sum + (seed.quantity > 0 ? seed.quantity : 0), 0);
  const outboundTotal = scopedSeeds.reduce((sum, seed) => sum + (seed.quantity < 0 ? -seed.quantity : 0), 0);
  const start = (page - 1) * pageSize;
  const items = scopedSeeds.slice(start, start + pageSize).map(previewMovementRow);

  let summary: ErpStockMovementSummary | null = null;
  if (materialId) {
    const allScope = allWarehouses || !warehouseId;
    const material = PREVIEW_MOVEMENT_MATERIALS[materialId] || null;
    const movements = PREVIEW_STOCK_MOVEMENT_SEEDS.filter((seed) => seed.materialId === materialId).map((seed) => ({
      id: seed.id, warehouseId: seed.warehouseId, quantity: seed.quantity, beforeQty: seed.beforeQty, afterQty: seed.afterQty, createdAt: seed.createdAt,
    }));
    const inventories = PREVIEW_MOVEMENT_INVENTORIES.filter((row) => row.materialId === materialId);
    summary = {
      ...computeStockMovementSummary({
        materialId,
        warehouseId: allScope ? null : warehouseId,
        allWarehouses: allScope,
        dateFrom: dateFromRaw || null,
        dateTo: dateToRaw || null,
        periodStart,
        periodEnd,
        movements,
        inventories,
      }),
      material,
      warehouse: allScope ? null : PREVIEW_MOVEMENT_WAREHOUSES[warehouseId] || null,
    };
  }

  return {
    items,
    pagination: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) },
    summary,
    periodSummary: { materialCount: periodMaterialIds.size, movementCount: total, inboundTotal, outboundTotal, netChange: inboundTotal - outboundTotal },
    filters: {
      warehouseId: allWarehouses ? null : warehouseId || null,
      materialId: materialId || null,
      allWarehouses,
      type: type || null,
      refType: refType || null,
      dateFrom: dateFromRaw || null,
      dateTo: dateToRaw || null,
    },
  };
}
