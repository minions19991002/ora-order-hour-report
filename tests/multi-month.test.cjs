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
  Intl,
  Date,
  console,
};
vm.createContext(context);
vm.runInContext(`${source}\nthis.testApi = { state, addParsedFile, processOrders, processProducts };`, context);
const { state, addParsedFile, processOrders, processProducts } = context.testApi;

function file(name, month) { return { name, size: month * 100, lastModified: month }; }
function parsed(date, rows) { return { dateMin: date, dateMax: date, rows, rawRowCount: rows.length, preExcludedCount: 0 }; }
function order(platform, date, number) {
  const common = { "日期": date, "门店名称": "测试门店", "商品信息": platform === "美团" ? "美式,单价20*数量1" : "美式_1*20.0", "下单时间": `${date} 12:00:00`, "订单状态": "已完成" };
  return platform === "美团" ? { ...common, "门店id": "1", "订单编号": number } : { ...common, "门店编号": "2", "订单单号": number };
}
function product(platform, date, sales) {
  const common = { "日期": date, "门店名称": "测试门店" };
  return platform === "美团"
    ? { ...common, "门店id": "1", "商品名": "美式", "商品销量": 1, "商品销售额": sales }
    : { ...common, "门店编号": "2", "商品名称": "美式", "销量": 1, "销售额": sales };
}

const firstMtOrder = file("11月美团订单.xlsx", 11);
assert.equal(addParsedFile("mtOrder", firstMtOrder, parsed("2026-11-01", [order("美团", "2026-11-01", "m1")])), true);
assert.equal(addParsedFile("eleOrder", file("11月饿了么订单.xlsx", 11), parsed("2026-11-01", [order("饿了么", "2026-11-01", "e1")])), true);
assert.equal(processOrders().tables[0].rows.length, 2);

assert.equal(addParsedFile("mtOrder", file("12月美团订单.xlsx", 12), parsed("2026-12-01", [order("美团", "2026-12-01", "m2")])), true);
assert.equal(addParsedFile("eleOrder", file("12月饿了么订单.xlsx", 12), parsed("2026-12-01", [order("饿了么", "2026-12-01", "e2")])), true);
assert.equal(addParsedFile("mtOrder", firstMtOrder, parsed("2026-11-01", [order("美团", "2026-11-01", "m1")])), false);
const orderReport = processOrders();
assert.equal(orderReport.tables[0].rows.length, 4);
assert.equal(orderReport.dateMin, "2026-11-01");
assert.equal(orderReport.dateMax, "2026-12-01");
assert.equal(state.files.mtOrder.length, 2);

addParsedFile("mtProduct", file("11月美团商品.xlsx", 11), parsed("2026-11-01", [product("美团", "2026-11-01", 10)]));
addParsedFile("eleProduct", file("11月饿了么商品.xlsx", 11), parsed("2026-11-01", [product("饿了么", "2026-11-01", 20)]));
addParsedFile("mtProduct", file("12月美团商品.xlsx", 12), parsed("2026-12-01", [product("美团", "2026-12-01", 30)]));
addParsedFile("eleProduct", file("12月饿了么商品.xlsx", 12), parsed("2026-12-01", [product("饿了么", "2026-12-01", 40)]));
const productReport = processProducts();
assert.equal(productReport.tables[0].rows.length, 4);
assert.equal(productReport.tables[0].rows.reduce((sum, row) => sum + row["商品销售额"], 0), 100);
assert.equal(productReport.dateMin, "2026-11-01");
assert.equal(productReport.dateMax, "2026-12-01");
console.log("PASS single-month and multi-month files merge without overwriting or exact-file duplication");
