import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { currencySymbol, money, moneyFull, moneyShort } from "../src/lib/format.ts";

const read = (path) => readFileSync(resolve(process.cwd(), path), "utf8");

test("币种符号覆盖常见币种，未知币种不丢代码", () => {
  assert.equal(currencySymbol("CNY"), "¥");
  assert.equal(currencySymbol("USD"), "$");
  assert.equal(currencySymbol("EUR"), "€");
  assert.equal(currencySymbol("JPY"), "JPY ");
});

test("moneyShort 缩写后仍保留币种符号", () => {
  assert.equal(moneyShort(150000000, "USD"), "$1.50 亿");
  assert.equal(moneyShort(12500, "EUR"), "€1.3 万");
  assert.equal(moneyShort(null, "USD"), "—");
});

test("moneyFull 过亿回落缩写时保留币种", () => {
  assert.equal(moneyFull(250000000, "USD"), "$2.50 亿");
  assert.equal(moneyFull(123456, "CNY"), "¥123,456");
  assert.equal(moneyFull(-123456, "EUR"), "-€123,456");
});

test("money 对未知币种使用代码前缀", () => {
  assert.equal(money(100, "JPY"), "JPY 100.00");
  assert.equal(money(0.1 + 0.2, "USD"), "$0.30");
});

test("报价币种跟随产品、合同编辑/转合同锁定币种", () => {
  const quoteForm = read("src/components/quote-forms.tsx");
  assert.match(quoteForm, /currencyTouched/);
  assert.match(quoteForm, /setCurrency\(productCurrency\)/);
  assert.match(quoteForm, /切换币种不会自动换算/);
  const crmForms = read("src/components/crm-forms.tsx");
  assert.match(crmForms, /disabled=\{Boolean\(editing \|\| fromQuote\)\}/);
  assert.match(crmForms, /报价转合同锁定报价币种/);
});

test("客户详情多币种分组展示且带合同号", () => {
  const view = read("src/views/CustomersView.tsx");
  assert.match(view, /contractTotals/);
  assert.match(view, /money\(amount, currency\)/);
  assert.match(view, /ct\.contractNo \|\| ct\.id\.slice/);
});
