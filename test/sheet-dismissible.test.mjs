import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const read = (path) => readFileSync(resolve(process.cwd(), path), "utf8");

const sheet = read("src/components/ui.tsx");
const crmForms = read("src/components/crm-forms.tsx");
const shipmentForms = read("src/components/shipment-forms.tsx");
const afterSalesForms = read("src/components/aftersales-forms.tsx");

test("Sheet 的 X 按钮受 dismissible 约束（保存中不可关）", () => {
  assert.match(sheet, /onClick=\{canDismiss \? onClose : undefined\}/);
  assert.match(sheet, /disabled=\{!canDismiss\}/);
});

test("合同与发货提交处理器同时检查 saving 与 uploading（回车不能绕）", () => {
  assert.match(crmForms, /if \(saving \|\| uploading\) return;/);
  assert.match(shipmentForms, /if \(saving \|\| uploading\) return;/);
});

test("其余表单弹窗都传入 dismissible", () => {
  const count = (source) => (source.match(/dismissible=/g) || []).length;
  assert.ok(count(crmForms) >= 4, `crm-forms 应至少 4 处 dismissible，实际 ${count(crmForms)}`);
  assert.ok(count(shipmentForms) >= 1, "shipment-forms 至少 1 处");
  assert.ok(count(afterSalesForms) >= 5, `aftersales-forms 应至少 5 处，实际 ${count(afterSalesForms)}`);
});
