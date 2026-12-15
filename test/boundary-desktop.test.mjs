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
