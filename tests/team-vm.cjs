const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const vm = require("node:vm");

const source = readFileSync(join(__dirname, "..", "app.js"), "utf8");
const storeKey = "evvQuickScoutV2";
const previousKey = "evvQuickScoutV77";

function boot(storage = new Map(), script = source) {
 const elements = new Map();
 const element = () => ({ addEventListener() {}, classList: { add() {}, remove() {}, toggle() {} }, click() {} });
 let input;
 const context = {
  document: {
   addEventListener() {},
   getElementById(id) {
    if (!elements.has(id)) elements.set(id, element());
    return elements.get(id);
   },
   querySelectorAll: () => [],
   createElement: () => (input = element()),
  },
  localStorage: {
   getItem: key => storage.get(key) ?? null,
   setItem: (key, value) => storage.set(key, value),
  },
  window: { addEventListener() {} }, confirm: () => true, setTimeout() {},
 };
 vm.runInNewContext(script, context);
 const api = context.window.EVV_QS_TEST;
 return {
  api, storage, field: context.document.getElementById, stored: () => storage.get(storeKey),
  async importBackup({ st, opponent }) {
   api.importData();
   const text = JSON.stringify({ schema: "EVV-QuickScout-1", match: st, opponent });
   input.files = [{ size: text.length, text: async () => text }];
   await input.onchange();
  },
 };
}

module.exports = { boot, previousKey, storeKey };
