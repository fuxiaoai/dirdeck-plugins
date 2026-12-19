// Untrusted hook smoke test. Run only in a disposable read-only job.
const vm = require("node:vm");
const fs = require("node:fs");
const source = fs.readFileSync(0, "utf8");
const context = vm.createContext(Object.create(null), {codeGeneration: {strings:false, wasm:false}});
new vm.Script(source).runInContext(context, {timeout:1000});
if (vm.runInContext("typeof globalThis.dirdeckPlugin?.prepare", context, {timeout:500}) !== "function")
  throw new Error("Missing dirdeckPlugin.prepare");
