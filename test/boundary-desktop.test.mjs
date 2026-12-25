import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const read = (path) => readFileSync(resolve(process.cwd(), path), "utf8");

const apiSource = read("src/lib/api.ts");
const customersView = read("src/views/CustomersView.tsx");
const remindersView = read("src/views/RemindersView.tsx");
const contractsView = read("src/views/ContractsView.tsx");
const shipmentsView = read("src/views/ShipmentsView.tsx");
const afterSalesView = read("src/views/AfterSalesView.tsx");
const chatView = read("src/views/ChatView.tsx");

test("提醒页跳转客户列表带跟进筛选参数，客户列表有对应筛选控件", () => {
  assert.match(remindersView, /\/customers\?followUp=due/);
  assert.match(remindersView, /\/customers\?followUp=today/);
  assert.match(remindersView, /\/customers\?followUp=overdue/);
  assert.match(customersView, /aria-label="跟进提醒筛选"/);
  assert.match(customersView, /followUp: followUp \|\| undefined/);
});

test("KPI 跳转带入的隐藏筛选可见且可清除", () => {
  assert.match(customersView, /当前附加筛选/);
  assert.match(customersView, /清除全部/);
  assert.match(contractsView, /ActiveFilterChips/);
  assert.match(shipmentsView, /ActiveFilterChips/);
  assert.match(afterSalesView, /ActiveFilterChips/);
  assert.match(read("src/components/ui.tsx"), /export function ActiveFilterChips/);
});

test("预览模式不再无条件成功，且预览身份使用独立缓存 key", () => {
  assert.match(apiSource, /PREVIEW_USER_KEY = "dc\.preview\.user"/);
  assert.match(apiSource, /activeUserKey\(previewMode\)/);
  assert.match(apiSource, /预览模式未提供该接口数据/);
  assert.match(apiSource, /预览模式不支持该操作/);
  assert.doesNotMatch(apiSource, /if \(path\.startsWith\("\/api\/contracts"\)\) return \[\];/);
  assert.match(apiSource, /previewContractList\(\)/);
});

test("小川档位名称与默认值对齐 Web，并在打开历史会话时恢复档位", () => {
  assert.match(chatView, /小川快跑/);
  assert.match(chatView, /陷入沉思/);
  assert.match(chatView, /牛来！/);
  assert.match(chatView, /useState<Tier>\("fast"\)/);
  assert.match(chatView, /parseTier\(res\.conversation\?\.thinkingTier\)/);
});

test("宽表适配：合同表可横向滚动，表单窄窗口改单列", () => {
  assert.match(contractsView, /panel overflow-x-auto/);
  assert.match(contractsView, /minWidth: "900px"/);
  const forms = read("src/components/crm-forms.tsx");
  assert.doesNotMatch(forms, /className="grid grid-cols-2 gap-x-4 gap-y-3\.5"/);
  assert.match(forms, /sm:grid-cols-2/);
});


test("发版前清单：提醒计数去重、合同页头标注本页、表单 Sheet 禁关、版本号提升", () => {
  const reminders = read("src/views/RemindersView.tsx");
  assert.match(reminders, /normalizeReminderTotals/);
  assert.match(contractsView, /本页合计：合同额/);
  assert.match(read("src/components/quote-forms.tsx"), /dismissible=\{!saving\}/);
  assert.match(read("src/components/sales-target-card.tsx"), /dismissible=\{!saving\}/);
  assert.match(contractsView, /dismissible=\{!requestSubmitting\}/);
  assert.match(read("src/views/erp/SuppliersPage.tsx"), /dismissible=\{!saving\}/);
  assert.match(read("src/views/erp/WarehousePage.tsx"), /dismissible=\{!saving\}/);
  assert.match(read("src/views/erp/SupplierDeliveriesPage.tsx"), /dismissible=\{!saving\}/);
  assert.match(read("src/views/erp/MaterialsPage.tsx"), /dismissible=\{!saving\}/);
  assert.match(read("src/views/erp/BomPage.tsx"), /dismissible=\{!saving\}/);
  assert.match(read("src/views/erp/StockCheckPage.tsx"), /dismissible=\{!submitting\}/);
  const pkg = JSON.parse(read("package.json"));
  assert.equal(pkg.version, "1.2.3");
});

test("预览审批夹具支持分页，ERP 写白名单不再覆盖全部 /api/erp 前缀", () => {
  assert.match(apiSource, /PREVIEW_UNLOCK_REQUESTS, 20/);
  assert.match(apiSource, /PREVIEW_DELETE_REQUESTS, 20/);
  assert.doesNotMatch(apiSource, /\/\^\\\/api\\\/erp\\\/\/,\n/);
  assert.match(apiSource, /stock-in\|stock-out\|stock-transfers\|stock-checks\|materials/);
});


test("1.2.3 更新说明存在且系统设置读取安装包版本", () => {
  const changelog = read("src/lib/changelog.ts");
  const pkg = JSON.parse(read("package.json"));
  const settings = read("src/views/SettingsView.tsx");
  const first = changelog.match(/version: "([^"]+)"/);
  assert.equal(first?.[1], pkg.version);
  assert.match(changelog, /version: "1\.2\.3"/);
  assert.match(changelog, /工作台卡片统一标题和数据左对齐/);
  assert.match(changelog, /客户与合同导出仅管理员可用/);
  assert.match(settings, /appVersion \|\| CURRENT_RELEASE\.version/);
  assert.match(settings, /appVersion !== CURRENT_RELEASE\.version/);
});

test("发货页头分页时显示总数与本页条数，不再把本页 20 条写成共 N 条", () => {
  assert.match(shipmentsView, /共 \$\{pagination\.total\} 条发货记录/);
  assert.match(shipmentsView, /本页 \$\{rows\.length\} 条/);
});

test("Excel 导入弹窗确认导入中禁止关闭并防止重复提交", () => {
  const dialog = read("src/views/erp/MaterialImportDialog.tsx");
  assert.match(dialog, /onBusyChange\?\.\(confirming \|\| loading\)/);
  assert.match(dialog, /if \(confirming\) return;/);
  assert.match(dialog, /disabled=\{confirming\} onClick=\{onClose\}/);
  const materials = read("src/views/erp/MaterialsPage.tsx");
  assert.match(materials, /const \[importBusy, setImportBusy\]/);
  assert.match(materials, /dismissible=\{!importBusy\}/);
  assert.match(materials, /onBusyChange=\{setImportBusy\}/);
});
