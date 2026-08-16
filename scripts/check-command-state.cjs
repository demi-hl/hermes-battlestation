const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
function read(rel) {
  const p = path.join(root, rel);
  if (!fs.existsSync(p)) throw new Error(`missing ${rel}`);
  return fs.readFileSync(p, 'utf8');
}
function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

const model = read('lib/command-state.ts');
const pane = read('components/panes/CommandStatePane.tsx');
const tabs = read('components/shell/tabs.tsx');
const ideRail = read('components/shell/ide/IDELeftRail.tsx');
const ideShell = read('components/shell/ide/IDEShell.tsx');

for (const needle of [
  'Product/build lanes',
  'Infra/ops lanes',
  'Creative/media lanes',
  'Root',
  'HL Media',
  'Polymarket Arbitrage Bot',
  'Hermes Battlestation',
  'X Content Generator',
  'Film NFT',
]) {
  assert(model.includes(needle), `model missing ${needle}`);
}
assert(/productBuild:\s*3/.test(model), 'product/build cap must be 3');
assert(/infraOps:\s*2/.test(model), 'infra/ops cap must be 2');
assert(/creativeMedia:\s*1/.test(model), 'creative/media cap must be 1');

for (const section of [
  'Active lanes',
  'Needs DEMI GO',
  'Blocked',
  'Workers running',
  'Shipping next',
  'Money/risk alerts',
  'Receipts shipped this week',
]) {
  assert(model.includes(section), `section missing from model: ${section}`);
  assert(pane.includes(section), `section missing from pane: ${section}`);
}

assert(pane.includes('/api/kanban?board=lane-governor'), 'pane must read lane-governor board');
assert(pane.includes('/api/fleet/agents'), 'pane must read live workers');
assert(tabs.includes('id: "command"'), 'tabs must register command tab');
assert(tabs.includes('DEFAULT_TAB_ID: TabId = "command"'), 'command tab must be default');
assert(ideRail.includes('| "command"'), 'IDE CenterView must include command');
assert(ideRail.includes('label: "Command"'), 'IDE rail must show command nav');
assert(ideShell.includes('CommandStatePane'), 'IDE shell must render CommandStatePane');

console.log('command-state contract OK');
