// 行为测试：库存流水明细纯逻辑（类型中文映射 / 上海日期边界 / 查询构造 / 单据定位 / 汇总对账 / 预览夹具真实形状）。
import { test } from "node:test";
import assert from "node:assert/strict";

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseHref } from "../src/lib/navigation.ts";
import {
  addDaysToDateString,
  buildStockMovementQuery,
  computeStockMovementSummary,
  formatMovementTime,
  formatSignedQty,
  parseShanghaiDate,
  previewStockMovementsResponse,
  resolveMovementDateRange,
  shanghaiDateString,
  stockMovementDocumentHref,
  stockMovementDocumentView,
  stockMovementTypeLabel,
  STOCK_MOVEMENT_TYPE_OPTIONS,
} from "../src/lib/erp.ts";

const sh = (text) => new Date(`${text}+08:00`);
const q = (query) => new URLSearchParams(query);

// ---------- 类型中文映射 ----------

test("流水类型中文：五类 + 入库作废，未知类型原样返回", () => {
  assert.equal(stockMovementTypeLabel("STOCK_IN", "StockIn"), "入库");
  assert.equal(stockMovementTypeLabel("STOCK_OUT", "StockOut"), "出库");
  assert.equal(stockMovementTypeLabel("CHECK_ADJUST", "StockCheck"), "盘点调整");
  assert.equal(stockMovementTypeLabel("TRANSFER_IN", "StockTransfer"), "调拨入");
  assert.equal(stockMovementTypeLabel("TRANSFER_OUT", "StockTransfer"), "调拨出");
  assert.equal(stockMovementTypeLabel("STOCK_OUT", "StockInVoid"), "入库作废");
  assert.equal(stockMovementTypeLabel("UNKNOWN", null), "UNKNOWN");
  assert.deepEqual(STOCK_MOVEMENT_TYPE_OPTIONS.map((o) => o.label), ["全部类型", "入库", "出库", "盘点调整", "调拨入", "调拨出", "入库作废"]);
});

// ---------- Asia/Shanghai 日期边界 ----------

test("上海日界：start 00:00:00.000 / end 23:59:59.999（+08:00），非法日期返回 null", () => {
  assert.equal(parseShanghaiDate("2026-12-01", "start").toISOString(), "2026-11-30T16:00:00.000Z");
  assert.equal(parseShanghaiDate("2026-12-01", "end").toISOString(), "2026-12-01T15:59:59.999Z");
  for (const bad of ["", "2026-1-1", "2026/12/01", "20261201", "2026-13-01", "2026-02-30", "2026-00-10", "abc"]) {
    assert.equal(parseShanghaiDate(bad, "start"), null, bad);
    assert.equal(parseShanghaiDate(bad, "end"), null, bad);
  }
});

test("时间统一按上海时区显示，跨日边界正确", () => {
  assert.equal(formatMovementTime("2026-12-14T16:30:05.000Z"), "2026-12-15 00:30:05");
  assert.equal(formatMovementTime("2026-12-15T15:59:59.000Z"), "2026-12-15 23:59:59");
  assert.equal(formatMovementTime(null), "—");
  assert.equal(formatMovementTime("not-a-date"), "—");
});

test("日期快捷筛选：近30天含今天、本月从1号起、全部为空、自定义透传", () => {
  const now = new Date("2026-12-15T06:00:00.000Z"); // 上海 2026-12-15 14:00
  assert.equal(shanghaiDateString(now), "2026-12-15");
  assert.deepEqual(resolveMovementDateRange("30d", "", "", now), { dateFrom: "2026-11-16", dateTo: "2026-12-15" });
  assert.deepEqual(resolveMovementDateRange("month", "", "", now), { dateFrom: "2026-12-01", dateTo: "2026-12-15" });
  assert.deepEqual(resolveMovementDateRange("all", "", "", now), { dateFrom: null, dateTo: null });
  assert.deepEqual(resolveMovementDateRange("custom", "2026-01-02", "2026-02-03", now), { dateFrom: "2026-01-02", dateTo: "2026-02-03" });
  assert.equal(addDaysToDateString("2026-03-01", -1), "2026-02-28");
  assert.equal(addDaysToDateString("2028-03-01", -1), "2028-02-29");
  assert.equal(addDaysToDateString("2026-01-01", -1), "2025-12-31");
});

// ---------- 查询构造与单据定位 ----------

test("查询构造：默认当前仓库 + 近30天；入库作废映射为 STOCK_OUT + refType=StockInVoid；全部仓库带 allWarehouses=1", () => {
  const now = new Date("2026-12-15T06:00:00.000Z");
  const base = buildStockMovementQuery({ materialId: "mat-3", warehouseId: "wh-2", scope: "warehouse", typeFilter: "", datePreset: "30d", page: 1, pageSize: 50, now });
  assert.equal(base.materialId, "mat-3");
  assert.equal(base.warehouseId, "wh-2");
  assert.equal(base.allWarehouses, undefined);
  assert.equal(base.dateFrom, "2026-11-16");
  assert.equal(base.dateTo, "2026-12-15");
  assert.equal(base.type, undefined);
  assert.equal(base.pageSize, "50");

  const voidQuery = buildStockMovementQuery({ materialId: "mat-3", warehouseId: "wh-2", scope: "warehouse", typeFilter: "VOID", datePreset: "all", page: 2, pageSize: 50, now });
  assert.equal(voidQuery.type, "STOCK_OUT");
  assert.equal(voidQuery.refType, "StockInVoid");
  assert.equal(voidQuery.dateFrom, undefined);
  assert.equal(voidQuery.page, "2");

  const allScope = buildStockMovementQuery({ materialId: "mat-3", warehouseId: "wh-2", scope: "all", typeFilter: "TRANSFER_IN", datePreset: "month", page: 1, pageSize: 50, now });
  assert.equal(allScope.allWarehouses, "1");
  assert.equal(allScope.warehouseId, undefined);
  assert.equal(allScope.type, "TRANSFER_IN");
  assert.equal(allScope.dateFrom, "2026-12-01");
});

test("单据跳转地址与目标视图：按类型定位，无定位能力返回 null", () => {
  assert.equal(stockMovementDocumentHref("StockIn", "si-1"), "/erp/stock-in?detailId=si-1");
  assert.equal(stockMovementDocumentHref("StockInVoid", "si-origin"), "/erp/stock-in?detailId=si-origin");
  assert.equal(stockMovementDocumentHref("StockOut", "so-1"), "/erp/stock-out?detailId=so-1");
  assert.equal(stockMovementDocumentHref("StockCheck", "sc-1"), "/erp/stock-check?detailId=sc-1");
  assert.equal(stockMovementDocumentHref("StockTransfer", "tr-1"), "/erp/stock-transfers?transferId=tr-1");
  assert.equal(stockMovementDocumentHref("StockIn", null), null);
  assert.equal(stockMovementDocumentHref("Unknown", "x"), null);
  assert.equal(stockMovementDocumentView("StockInVoid"), "erp-stock-in");
  assert.equal(stockMovementDocumentView("StockTransfer"), "erp-stock-transfers");
  assert.equal(stockMovementDocumentView("Unknown"), null);
});

test("数量变化带正负号", () => {
  assert.equal(formatSignedQty(10), "+10");
  assert.equal(formatSignedQty(-3.5), "-3.5");
  assert.equal(formatSignedQty(0), "0");
});

// ---------- 汇总与对账纯函数 ----------

test("汇总与对账：按 quantity 正负归类，期初取开始前最后一笔 afterQty，五类流水平衡", () => {
  const movements = [
    { id: "m0", warehouseId: "wh-1", quantity: 20, beforeQty: 0, afterQty: 20, createdAt: "2026-11-20T09:00:00+08:00" },
    { id: "m1", warehouseId: "wh-1", quantity: 10, beforeQty: 20, afterQty: 30, createdAt: "2026-12-01T00:00:00+08:00" },
    { id: "m2", warehouseId: "wh-1", quantity: -3, beforeQty: 30, afterQty: 27, createdAt: "2026-12-02T10:00:00+08:00" },
    { id: "m3", warehouseId: "wh-1", quantity: 2, beforeQty: 27, afterQty: 29, createdAt: "2026-12-03T10:00:00+08:00" },
    { id: "m4", warehouseId: "wh-1", quantity: -1, beforeQty: 29, afterQty: 28, createdAt: "2026-12-04T10:00:00+08:00" },
    { id: "m5", warehouseId: "wh-1", quantity: 5, beforeQty: 28, afterQty: 33, createdAt: "2026-12-05T10:00:00+08:00" },
    { id: "m6", warehouseId: "wh-1", quantity: -4, beforeQty: 33, afterQty: 29, createdAt: "2026-12-06T10:00:00+08:00" },
    { id: "m7", warehouseId: "wh-1", quantity: -2, beforeQty: 29, afterQty: 27, createdAt: "2026-12-31T23:59:59.999+08:00" },
  ];
  const summary = computeStockMovementSummary({
    materialId: "mat-1", warehouseId: "wh-1", allWarehouses: false,
    dateFrom: "2026-12-01", dateTo: "2026-12-31",
    periodStart: parseShanghaiDate("2026-12-01", "start"), periodEnd: parseShanghaiDate("2026-12-31", "end"),
    movements, inventories: [{ warehouseId: "wh-1", quantity: 27, totalAmount: 2700 }],
  });
  assert.equal(summary.openingQty, 20);
  assert.equal(summary.openingSource, "MOVEMENT");
  assert.equal(summary.inboundTotal, 17);
  assert.equal(summary.outboundTotal, 10);
  assert.equal(summary.netChange, 7);
  assert.equal(summary.currentQty, 27);
  assert.equal(summary.currentAmount, 2700);
  assert.equal(summary.expectedQty, 27);
  assert.equal(summary.difference, 0);
  assert.equal(summary.balanced, true);
  assert.equal(summary.movementCount, 7);
});

test("无流水的历史库存：当前结存计入期初并标记来源，对账平衡", () => {
  const summary = computeStockMovementSummary({
    materialId: "mat-legacy", warehouseId: "wh-1", allWarehouses: false,
    dateFrom: "2026-11-16", dateTo: "2026-12-15",
    periodStart: parseShanghaiDate("2026-11-16", "start"), periodEnd: parseShanghaiDate("2026-12-15", "end"),
    movements: [], inventories: [{ warehouseId: "wh-1", quantity: 12.5, totalAmount: 500 }],
  });
  assert.equal(summary.openingQty, 12.5);
  assert.equal(summary.openingSource, "HISTORICAL_INVENTORY");
  assert.equal(summary.inboundTotal, 0);
  assert.equal(summary.outboundTotal, 0);
  assert.equal(summary.currentQty, 12.5);
  assert.equal(summary.balanced, true);
});

test("全部仓库模式按各仓汇总，当前库存为各仓之和；库存与流水不一致时标记不平并给差额", () => {
  const summary = computeStockMovementSummary({
    materialId: "mat-1", warehouseId: null, allWarehouses: true,
    dateFrom: null, dateTo: null, periodStart: null, periodEnd: null,
    movements: [
      { id: "a", warehouseId: "wh-1", quantity: 10, beforeQty: 0, afterQty: 10, createdAt: sh("2026-12-02T09:00:00") },
      { id: "b", warehouseId: "wh-1", quantity: -4, beforeQty: 10, afterQty: 6, createdAt: sh("2026-12-03T09:00:00") },
      { id: "c", warehouseId: "wh-2", quantity: 4, beforeQty: 0, afterQty: 4, createdAt: sh("2026-12-03T09:00:00") },
    ],
    inventories: [{ warehouseId: "wh-1", quantity: 6, totalAmount: 600 }, { warehouseId: "wh-2", quantity: 5, totalAmount: 500 }],
  });
  assert.equal(summary.allWarehouses, true);
  assert.equal(summary.openingQty, 0);
  assert.equal(summary.inboundTotal, 14);
  assert.equal(summary.outboundTotal, 4);
  assert.equal(summary.currentQty, 11);
  assert.equal(summary.expectedQty, 10);
  assert.equal(summary.difference, 1);
  assert.equal(summary.balanced, false);

  const balanced = computeStockMovementSummary({
    materialId: "mat-1", warehouseId: null, allWarehouses: true,
    dateFrom: null, dateTo: null, periodStart: null, periodEnd: null,
    movements: [{ id: "a", warehouseId: "wh-1", quantity: 10, beforeQty: 0, afterQty: 10, createdAt: sh("2026-12-02T09:00:00") }],
    inventories: [{ warehouseId: "wh-1", quantity: 10, totalAmount: 100 }, { warehouseId: "wh-2", quantity: 3, totalAmount: 30 }],
  });
  assert.equal(balanced.openingQty, 3);
  assert.equal(balanced.openingSource, "MIXED");
  assert.equal(balanced.currentQty, 13);
  assert.equal(balanced.balanced, true);
});

test("截止日早于当前时期后变动参与对账；小数按分运算不误报", () => {
  const past = computeStockMovementSummary({
    materialId: "mat-1", warehouseId: "wh-1", allWarehouses: false,
    dateFrom: "2026-12-01", dateTo: "2026-12-05",
    periodStart: parseShanghaiDate("2026-12-01", "start"), periodEnd: parseShanghaiDate("2026-12-05", "end"),
    movements: [
      { id: "a", warehouseId: "wh-1", quantity: 10, beforeQty: 0, afterQty: 10, createdAt: sh("2026-12-02T09:00:00") },
      { id: "b", warehouseId: "wh-1", quantity: -4, beforeQty: 10, afterQty: 6, createdAt: sh("2026-12-08T09:00:00") },
    ],
    inventories: [{ warehouseId: "wh-1", quantity: 6 }],
  });
  assert.equal(past.inboundTotal, 10);
  assert.equal(past.outboundTotal, 0);
  assert.equal(past.afterPeriodNet, -4);
  assert.equal(past.expectedQty, 6);
  assert.equal(past.balanced, true);

  const decimals = computeStockMovementSummary({
    materialId: "mat-1", warehouseId: "wh-1", allWarehouses: false,
    dateFrom: "2026-12-01", dateTo: null, periodStart: parseShanghaiDate("2026-12-01", "start"), periodEnd: null,
    movements: [
      { id: "a", warehouseId: "wh-1", quantity: "0.1", beforeQty: "0", afterQty: "0.1", createdAt: sh("2026-12-02T09:00:00") },
      { id: "b", warehouseId: "wh-1", quantity: "0.2", beforeQty: "0.1", afterQty: "0.3", createdAt: sh("2026-12-03T09:00:00") },
    ],
    inventories: [{ warehouseId: "wh-1", quantity: "0.3" }],
  });
  assert.equal(decimals.inboundTotal, 0.3);
  assert.equal(decimals.balanced, true);
});

// ---------- 预览夹具：真实接口形状 + query 过滤 + 分页 + summary ----------

test("预览夹具：默认分页 50，返回真实形状（items/pagination/summary/filters）与连续 before/after", () => {
  const response = previewStockMovementsResponse(q("materialId=preview-mat-3&warehouseId=preview-wh-2&dateFrom=2026-01-01&dateTo=2026-12-31"));
  assert.equal(response.pagination.page, 1);
  assert.equal(response.pagination.pageSize, 50);
  assert.equal(response.pagination.total, 7);
  assert.equal(response.pagination.totalPages, 1);
  assert.equal(response.items.length, 7);
  assert.deepEqual(response.filters, {
    warehouseId: "preview-wh-2", materialId: "preview-mat-3", allWarehouses: false, type: null, refType: null, dateFrom: "2026-01-01", dateTo: "2026-12-31",
  });
  // 时间倒序
  assert.equal(response.items[0].id, "preview-mv-8");
  assert.equal(response.items[response.items.length - 1].id, "preview-mv-1");
  // 逐笔 before/after 连续，最后一笔 afterQty = 台账当前库存
  const asc = [...response.items].reverse();
  for (let i = 0; i < asc.length; i += 1) {
    assert.equal(Number(asc[i].afterQty) - Number(asc[i].beforeQty), Number(asc[i].quantity), asc[i].id);
    if (i > 0) assert.equal(Number(asc[i].beforeQty), Number(asc[i - 1].afterQty), `${asc[i].id} 与上一笔不连续`);
  }
  assert.equal(Number(asc[asc.length - 1].afterQty), 18);
  // 类型中文与单号（调拨入在调入仓 wh-1，由下一条全部仓库用例覆盖）
  const labels = new Set(response.items.map((item) => item.typeLabel));
  for (const label of ["入库", "出库", "盘点调整", "调拨出", "入库作废"]) assert.equal(labels.has(label), true, label);
  const voidRow = response.items.find((item) => item.id === "preview-mv-3");
  assert.equal(voidRow.typeLabel, "入库作废");
  assert.equal(voidRow.documentNo, "2026082001");
  assert.equal(voidRow.documentId, "preview-si-4");
  assert.equal(response.items.find((item) => item.id === "preview-mv-8").documentNo, "CK20260912001");
  assert.ok(response.items.every((item) => item.operatorName && item.warehouseName));
  // 全部仓库汇总口径
  assert.equal(response.summary.openingQty, 0);
  assert.equal(response.summary.inboundTotal, 30);
  assert.equal(response.summary.outboundTotal, 12);
  assert.equal(response.summary.netChange, 18);
  assert.equal(response.summary.currentQty, 18);
  assert.equal(response.summary.currentAmount, 12240);
  assert.equal(response.summary.balanced, true);
  assert.equal(response.summary.warehouse.name, "外购件仓");
});

test("预览夹具：全部仓库模式汇总各仓，当前库存为各仓之和", () => {
  const response = previewStockMovementsResponse(q("materialId=preview-mat-3&allWarehouses=1"));
  assert.equal(response.pagination.total, 8);
  assert.equal(response.summary.allWarehouses, true);
  assert.equal(response.summary.warehouseId, null);
  assert.equal(response.summary.openingQty, 0);
  assert.equal(response.summary.inboundTotal, 33);
  assert.equal(response.summary.outboundTotal, 12);
  assert.equal(response.summary.currentQty, 21);
  assert.equal(response.summary.currentAmount, 14280);
  assert.equal(response.summary.balanced, true);
  assert.equal(response.items.filter((item) => item.warehouseName === "大川成品仓").length, 1);
  const labels = new Set(response.items.map((item) => item.typeLabel));
  for (const label of ["入库", "出库", "盘点调整", "调拨入", "调拨出", "入库作废"]) assert.equal(labels.has(label), true, label);
});

test("预览夹具：日期按上海日界过滤，期初取期间开始前最后一笔，期后变动计入对账", () => {
  const range = previewStockMovementsResponse(q("materialId=preview-mat-3&warehouseId=preview-wh-2&dateFrom=2026-09-10&dateTo=2026-09-12"));
  assert.deepEqual(range.items.map((item) => item.id), ["preview-mv-8", "preview-mv-7", "preview-mv-6"]);
  assert.equal(range.summary.openingQty, 12);
  assert.equal(range.summary.inboundTotal, 10);
  assert.equal(range.summary.outboundTotal, 4);
  assert.equal(range.summary.currentQty, 18);
  assert.equal(range.summary.balanced, true);

  const past = previewStockMovementsResponse(q("materialId=preview-mat-3&warehouseId=preview-wh-2&dateFrom=2026-09-10&dateTo=2026-09-11"));
  assert.equal(past.summary.inboundTotal, 10);
  assert.equal(past.summary.outboundTotal, 2);
  assert.equal(past.summary.afterPeriodNet, -2);
  assert.equal(past.summary.expectedQty, 18);
  assert.equal(past.summary.balanced, true);
});

test("预览夹具：无流水历史库存按当前结存计入期初且对平；类型筛选不改变期间汇总", () => {
  const legacy = previewStockMovementsResponse(q("materialId=preview-mat-1&warehouseId=preview-wh-1&dateFrom=2026-11-16&dateTo=2026-12-15"));
  assert.equal(legacy.items.length, 0);
  assert.equal(legacy.summary.openingQty, 6);
  assert.equal(legacy.summary.openingSource, "HISTORICAL_INVENTORY");
  assert.equal(legacy.summary.currentQty, 6);
  assert.equal(legacy.summary.balanced, true);

  const voidOnly = previewStockMovementsResponse(q("materialId=preview-mat-3&warehouseId=preview-wh-2&type=STOCK_OUT&refType=StockInVoid"));
  assert.deepEqual(voidOnly.items.map((item) => item.id), ["preview-mv-3"]);
  assert.equal(voidOnly.summary.inboundTotal, 30);
  assert.equal(voidOnly.summary.outboundTotal, 12);
});

test("预览夹具：服务端分页（page/pageSize）与非法参数报错", () => {
  const page1 = previewStockMovementsResponse(q("materialId=preview-mat-3&warehouseId=preview-wh-2&page=1&pageSize=2"));
  assert.equal(page1.items.length, 2);
  assert.equal(page1.pagination.total, 7);
  assert.equal(page1.pagination.totalPages, 4);
  assert.equal(page1.summary.currentQty, 18);
  const page4 = previewStockMovementsResponse(q("materialId=preview-mat-3&warehouseId=preview-wh-2&page=4&pageSize=2"));
  assert.deepEqual(page4.items.map((item) => item.id), ["preview-mv-1"]);

  assert.throws(() => previewStockMovementsResponse(q("page=0")), /页码必须为正整数/);
  assert.throws(() => previewStockMovementsResponse(q("pageSize=101")), /每页条数必须在 1-100 之间/);
  assert.throws(() => previewStockMovementsResponse(q("type=BAD")), /流水类型参数无效/);
  assert.throws(() => previewStockMovementsResponse(q("allWarehouses=1")), /查看全部仓库明细时必须指定物料/);
  assert.throws(() => previewStockMovementsResponse(q("dateFrom=2026-02-30")), /开始日期格式无效/);
  assert.throws(() => previewStockMovementsResponse(q("dateFrom=2026-12-10&dateTo=2026-12-01")), /开始日期不能晚于结束日期/);
});


// ---------- 单据深链接线（行为 + 接线契约） ----------

test("深链解析：/erp/stock-in?detailId=xx 解析为 erp-stock-in 视图并携带 detailId", () => {
  const target = parseHref("/erp/stock-in?detailId=si-1");
  assert.equal(target?.view, "erp-stock-in");
  assert.equal(target?.params?.detailId, "si-1");
  const transfer = parseHref("/erp/stock-transfers?transferId=tr-1");
  assert.equal(transfer?.view, "erp-stock-transfers");
  assert.equal(transfer?.params?.transferId, "tr-1");
  // 与明细跳转地址保持一致：入库 / 入库作废都定位到入库列表的 detailId
  for (const refType of ["StockIn", "StockInVoid"]) {
    const href = stockMovementDocumentHref(refType, "si-origin");
    const parsed = parseHref(href);
    assert.equal(parsed?.view, "erp-stock-in");
    assert.equal(parsed?.params?.detailId, "si-origin");
  }
});

test("接线契约：四个单据页都消费深链参数，ErpView 透传 initialFilters，入库单深链自动打开详情", () => {
  const read = (path) => readFileSync(resolve(process.cwd(), path), "utf8");
  const stockIn = read("src/views/erp/StockInPage.tsx");
  const stockOut = read("src/views/erp/StockOutPage.tsx");
  const stockCheck = read("src/views/erp/StockCheckPage.tsx");
  const transfers = read("src/views/erp/StockTransfersPage.tsx");
  const erpView = read("src/views/ErpView.tsx");
  const drawer = read("src/views/erp/StockMovementDrawer.tsx");

  // 入库单（入库与入库作废共用）：读取 detailId 并直接调用详情接口打开弹窗，而不是只停在列表页
  assert.match(stockIn, /initialFilters\?\.detailId/);
  assert.match(stockIn, /openDetail\(linkedDetailId\)/);
  assert.match(stockIn, /api<ErpStockInRow>\(`\/api\/erp\/stock-in\/\$\{id\}`\)/);
  assert.match(stockIn, /setDetail\(data\)/);
  // 出库 / 盘点 / 调拨
  assert.match(stockOut, /initialFilters\?\.detailId/);
  assert.match(stockOut, /openDetail\(linkedDetailId\)/);
  assert.match(stockCheck, /initialFilters\?\.detailId/);
  assert.match(stockCheck, /openDetail\(linkedDetailId\)/);
  assert.match(transfers, /initialFilters\?\.transferId/);
  // 容器透传
  for (const name of ["StockInPage", "StockOutPage", "StockCheckPage", "StockTransfersPage"]) {
    assert.match(erpView, new RegExp(`<${name} initialFilters=\\{initialFilters\\} />`));
  }
  // 打印中禁止误关抽屉
  assert.match(drawer, /dismissible=\{!printing\}/);
});
