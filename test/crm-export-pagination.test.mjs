import { test } from "node:test";
import assert from "node:assert/strict";
import { collectCrmExportRows } from "../src/lib/crm-export.ts";

test("CRM 导出会逐页收集全部筛选结果，而不是只保存首屏", async () => {
  const requests = [];
  const result = await collectCrmExportRows({
    initialRows: Array.from({ length: 20 }, (_, index) => index),
    total: 155,
    fetchPage: async (page, pageSize) => {
      requests.push({ page, pageSize });
      const start = (page - 1) * pageSize;
      return { rows: Array.from({ length: Math.min(pageSize, 155 - start) }, (_, offset) => start + offset), total: 155 };
    },
  });

  assert.equal(result.rows.length, 155);
  assert.equal(result.rows[0], 0);
  assert.equal(result.rows[154], 154);
  assert.equal(result.truncated, false);
  assert.deepEqual(requests, [{ page: 1, pageSize: 100 }, { page: 2, pageSize: 100 }]);
});

test("超出安全上限时明确标记导出截断", async () => {
  const result = await collectCrmExportRows({
    initialRows: [],
    total: 10001,
    fetchPage: async (page, pageSize) => ({
      rows: Array.from({ length: pageSize }, (_, offset) => (page - 1) * pageSize + offset),
    }),
  });

  assert.equal(result.rows.length, 10000);
  assert.equal(result.truncated, true);
});
