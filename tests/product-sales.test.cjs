const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const source = fs.readFileSync(path.join(__dirname, "../dist/app.js"), "utf8")
  .split("updateUi();\nupdateBucketPreview();")[0];
const element = { addEventListener() {} };
const context = {
  document: { getElementById: () => element, querySelector: () => element, querySelectorAll: () => [] },
  window: {},
  DecompressionStream,
  Intl,
  Date,
  console,
};
vm.createContext(context);
vm.runInContext(`${source}\nthis.testApi = { state, parseLargeXlsx, processOrders, processProducts, normalizeMeituanProductName, normalizeEleProductName, parseMeituanItems, parseEleItems };`, context);

async function parseRows(filename, headers, rows, key) {
  context.fixtureRows = [headers, ...rows];
  vm.runInContext(`
    zipEntries = async () => [{ name: "xl/worksheets/sheet1.xml" }];
    workbookSheetNames = async () => new Map([[1, "Sheet1"]]);
    consumeWorksheetRows = async (_file, _entry, _shared, _wanted, onRow) => {
      for (const row of fixtureRows) onRow(row);
    };
  `, context);
  const file = { name: filename };
  const parsed = await context.testApi.parseLargeXlsx(file, [[key, vm.runInContext(`FILE_SPECS.${key}`, context)]]);
  return parsed.parsed;
}

(async () => {
  const mt = await parseRows("美团商品.xlsx", ["日期", "商品名", "门店名称", "门店id", "商品销量", "商品销售额"], [
    ["2026-12-01", "双大杯美式(热)", "测试门店", "1", 0, 12],
    ["2026-12-01", "双大杯美式(冰)", "测试门店", "1", 2, 30],
    ["2026-12-01", "双大杯美式(常温)", "测试门店", "1", 3, 0],
    ["2026-12-01", "需要餐具", "测试门店", "1", 1, 3],
    ["2026-12-01", "", "测试门店", "1", 1, 5],
    ["2026-12-01", "【当季 新品】双杯尝鲜套餐 1", "测试门店", "1", 1, 10],
    ["2026-12-01", "【当季新品】双杯尝鲜套餐", "测试门店", "1", 2, 20],
    ["2026-12-01", "无销量无销售额", "测试门店", "1", 0, 0],
  ], "mtProduct");
  const ele = await parseRows("饿了么商品.xlsx", ["日期", "商品名称", "门店名称", "门店编号", "销量", "销售额"], [
    ["2026-12-01", "双大杯拿铁-热", "测试门店", "2", 0, 8],
    ["2026-12-01", "双大杯拿铁-冰", "测试门店", "2", 1, 20],
    ["2026-12-01", "双大杯拿铁-常温", "测试门店", "2", 2, 0],
    ["2026-12-01", "【当季 新品】双杯尝鲜套餐 1-热", "测试门店", "2", 1, 15],
    ["2026-12-01", "海 盐 羊 角-个", "测试门店", "2", 1, 9],
    ["2026-12-01", "无销量无销售额", "测试门店", "2", 0, 0],
  ], "eleProduct");
  assert.equal(mt.preExcludedCount, 3);
  assert.equal(ele.preExcludedCount, 3);
  context.testApi.state.parsed = { mtProduct: mt, eleProduct: ele };
  const rows = context.testApi.processProducts().tables[0].rows;
  const byName = new Map(rows.map((row) => [`${row["平台"]}:${row["商品名"]}`, row]));
  assert.equal(byName.get("美团:双大杯美式")["商品销售额"], 30);
  assert.equal(byName.get("美团:双大杯美式")["商品销量"], 2);
  assert.equal(byName.get("美团:双大杯美式")["备注"], "套餐");
  assert.equal(byName.get("美团:需要餐具")["商品销售额"], 3);
  assert.equal(byName.get("美团:未命名商品")["商品销售额"], 5);
  assert.equal(byName.get("饿了么:双大杯拿铁")["商品销售额"], 20);
  assert.equal(byName.get("美团:【当季新品】双杯尝鲜套餐")["商品销售额"], 30);
  assert.equal(byName.get("美团:【当季新品】双杯尝鲜套餐")["商品销量"], 3);
  assert.equal(byName.get("饿了么:【当季新品】双杯尝鲜套餐")["商品销售额"], 15);
  assert.equal(byName.get("饿了么:海盐羊角")["商品销售额"], 9);
  assert.equal(rows.reduce((sum, row) => sum + row["商品销售额"], 0), 112);

  const mtInfo = "【当季 新品】双杯尝鲜套餐 1,单价50*数量1";
  const eleInfo = "【当季 新品】双杯尝鲜套餐 1-热_1*50.0";
  assert.equal(context.testApi.parseMeituanItems(mtInfo, "")[0].name, "【当季新品】双杯尝鲜套餐");
  assert.equal(context.testApi.parseEleItems(eleInfo)[0].name, "【当季新品】双杯尝鲜套餐");
  context.testApi.state.parsed.mtOrder = { rows: [{ "日期": "2026-12-01", "门店id": "1", "门店名称": "测试门店", "商品信息": mtInfo, "下单时间": "2026-12-01 12:00:00", "订单状态": "已完成", "订单编号": "mt1" }] };
  context.testApi.state.parsed.eleOrder = { rows: [{ "日期": "2026-12-01", "门店编号": "2", "门店名称": "测试门店", "商品信息": eleInfo, "下单时间": "2026-12-01 12:00:00", "订单状态": "订单完结", "订单单号": "ele1" }] };
  const orderRows = context.testApi.processOrders().tables[0].rows;
  assert.equal(orderRows.length, 2);
  for (const row of orderRows) {
    assert.equal(row["商品组合"], "【当季新品】双杯尝鲜套餐 x1");
    assert.equal(row["商品总件数（套餐拆开）"], 2);
  }
  assert.equal(orderRows.find((row) => row["平台"] === "美团")["商品信息"], mtInfo);
  assert.equal(orderRows.find((row) => row["平台"] === "饿了么")["商品信息"], eleInfo);
  console.log("PASS product names compacted and aliased; zero-quantity OR zero-sales rows excluded");
})().catch((error) => { console.error(error); process.exitCode = 1; });
