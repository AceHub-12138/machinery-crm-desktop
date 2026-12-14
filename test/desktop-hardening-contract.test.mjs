import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const read = (path) => readFileSync(resolve(process.cwd(), path), "utf8");

const reminders = read("src/views/RemindersView.tsx");
const tasksView = read("src/views/TasksView.tsx");
const deleteView = read("src/views/ContractDeleteRequestsView.tsx");
const apiSource = read("src/lib/api.ts");
const materials = read("src/views/erp/MaterialsPage.tsx");
const stockOut = read("src/views/erp/StockOutPage.tsx");
const crmForms = read("src/components/crm-forms.tsx");

test("提醒页 7 天计数取服务端统计，并对 take:8 截断明示总数", () => {
  assert.match(reminders, /stats\?\.sevenDayFollowUp/);
  assert.match(reminders, /当前仅展示前/);
  assert.match(reminders, /去客户列表查看全部/);
});

test("删除审批金额不再受设备名条件约束", () => {
  const equipmentBlock = deleteView.slice(deleteView.indexOf("equipmentName &&"));
  const amountIndex = equipmentBlock.indexOf("金额：");
  assert.ok(amountIndex > -1, "金额应单独渲染");
  assert.ok(
    equipmentBlock.indexOf("item.contract?.amount != null") < amountIndex,
    "金额应由独立的 amount 条件控制",
  );
});

test("预览夹具包含金额、币种与设备型号", () => {
  assert.match(apiSource, /amount: 125000[\s\S]{0,40}currency: "CNY"/);
  assert.match(apiSource, /equipmentModel: "BK5050"/);
});

test("任务报错态仍保留视图切换", () => {
  const errorIndex = tasksView.indexOf("{error ? (");
  const gridIndex = tasksView.indexOf('className="grid gap-4 md:grid-cols-[180px');
  assert.ok(gridIndex > -1 && errorIndex > gridIndex, "错误分支应位于网格内、视图切换之后");
});

test("出库页有切仓竞态守卫与加载失败提示", () => {
  assert.match(stockOut, /let alive = true/);
  assert.match(stockOut, /库存台账加载失败/);
  assert.match(stockOut, /onTruncated/);
});

test("物料页供应商下拉翻页取全量并提示失败", () => {
  assert.match(materials, /fetchAllPages<SupplierBrief>/);
  assert.match(materials, /供应商加载失败/);
});

test("合同客户搜索有请求序号与已选客户回显", () => {
  assert.match(crmForms, /customerSearchSeq/);
  assert.match(crmForms, /if \(seq === customerSearchSeq\.current\) setCustomers/);
  assert.match(crmForms, /customerOptions/);
  assert.match(crmForms, /pinnedCustomer/);
});
