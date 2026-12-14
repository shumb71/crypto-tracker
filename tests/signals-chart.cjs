const assert = require('node:assert/strict');
const { signalChartData, signalBreakoutChecks } = require('../signals/chart');

const step = 4 * 3600000;
const rows = Array.from({ length: 45 }, (_, i) => [
  i * step, '100', i === 42 ? '130' : '110', '90', i >= 42 ? '106' : '104', '10', (i + 1) * step - 1
]);
const reading = {
  t: 44 * step, cierre: 106, ema55: 99,
  tendencia: { estado: 'ruptura_dudosa', ruptura: {
    dir: 1, t: 42 * step, vela_atr: 1.5, vol_x: 1.1, cruce: true, confirmada: false
  } }
};
const chart = signalChartData([...rows, [45 * step, '1', '1', '1', '1', '0', 46 * step - 1]], reading, '4h');
assert.equal(chart.candles.length, 40);
assert.equal(chart.candles.at(-1).close, 106);
assert.equal(chart.breakoutTime, 42 * step);
assert.deepEqual(chart.levels.map(level => level.value), [110, 90, 99]);
assert.equal(signalChartData(rows, { ...reading, cierre: 105 }, '4h'), null);
assert.equal(signalChartData(rows.filter((_, index) => index !== 20), reading, '4h'), null);
assert.equal(signalChartData(rows, reading, '1d'), null);
const lateral = signalChartData(rows, { ...reading, tendencia: { estado: 'lateral' } }, '4h');
assert.deepEqual(lateral.levels.map(level => level.value), [130, 90, 99]);
assert.equal(lateral.breakoutTime, null);
assert.deepEqual(signalBreakoutChecks(reading).map(check => check.ok), [true, null, false, true]);
assert.deepEqual(signalBreakoutChecks({ tendencia: { ruptura: {
  dir: -1, vela_atr: 1.5, vol_x: 1.3, cruce: true, confirmada: true
} } }).map(check => check.ok), [true, true, true, true]);
assert.deepEqual(signalBreakoutChecks({ tendencia: {} }), []);
console.log('Gráfico: coherencia temporal, niveles, vela marcada y condiciones OK.');
