const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const script = html.split('<script>')[1].split('</script>')[0]
  .replace(/^loadData\(\);[\s\S]*?^setInterval\(fetchFng, 3600000\);/m, '');
const elements = Object.fromEntries(['sgContenido', 'sgEstado', 'anContenido', 'anEstado', 'anBtn', 'anProgress'].map(id => [id, {}]));
const fixture = {
  generado: 'invalid',
  senales: {
    ETHUSDT: { tf: {} },
    BTCUSDT: {
      global: { nota: 6 }, precio: 123,
      tf: {
        '4h': {
          nota: 6, cierre: 120, score: .2, rsi: 72.5, ema55: 100,
          tendencia: { estado: 'agotandose', dir: 1, adx: 18.5 },
          tendencia_explicada: { resumen: 'Impulso < débil' },
          escenarios: [
            { tipo: 'debilita', cuando: 'Pierde soporte', entonces: 'Revisar' },
            { tipo: 'confirma', cuando: 'Cierra sobre el techo', entonces: 'Giro con confirmación' },
            { tipo: 'confirma', cuando: 'Cierra bajo el suelo', entonces: 'Ruptura bajista' }
          ],
          porques: { bloques: [{ titulo: "Tendencia", aporta: -.22, valor: -.5, peso: .44 }] }
        },
        '1d': { cierre: 140, tendencia: { estado: 'lateral', dir: 1 } }
      }
    }
  }
};
const context = vm.createContext({
  URLSearchParams, location: { search: '' },
  document: { getElementById: id => elements[id] || null, querySelector: () => null },
  fetch: async () => ({ ok: true, json: async () => fixture })
});
const run = source => vm.runInContext(source, context);
run(fs.readFileSync(path.join(__dirname, '..', 'signals', 'chart.js'), 'utf8'));
run(script);

(async () => {
  await run('cargarSenales(true)');
  assert.equal(run('sgSym'), 'BTCUSDT');
  assert.match(elements.sgContenido.innerHTML, /Alcista · Pierde impulso/);
  assert.match(elements.sgContenido.innerHTML, /Cierre: 120,0 USDT/);
  assert.match(elements.sgContenido.innerHTML, /Impulso &lt; débil/);
  assert.match(elements.sgContenido.innerHTML, /Si ocurre esto/);
  assert.match(elements.sgContenido.innerHTML, /Entonces la lectura sería/);
  assert.match(elements.sgContenido.innerHTML, /Pierde soporte/);
  assert.match(elements.sgContenido.innerHTML, /Cierra sobre el techo/);
  assert.match(elements.sgContenido.innerHTML, /Cierra bajo el suelo/);
  assert.match(elements.sgContenido.innerHTML, /Si cruza 50 hacia arriba/);
  assert.match(elements.sgContenido.innerHTML, /72,5/);
  assert.match(elements.sgContenido.innerHTML, /Sobrecompra/);
  assert.match(elements.sgContenido.innerHTML, /18,5/);
  assert.match(elements.sgContenido.innerHTML, /Fuerza baja/);
  assert.match(elements.sgContenido.innerHTML, /\+20,00 %/);
  assert.match(elements.sgContenido.innerHTML, /¿Por qué esta lectura\?/);
  assert.match(elements.sgContenido.innerHTML, /Tendencia <b>−0,22<\/b>/);
  assert.match(run('sgStrategyPreview({ salida: {}, entrada_long: { cumple: 2, total: 4 } })'), /Entrada <b>2\/4/);
  run('anBusy = true; anTotal = 3; anCompleted = 1; anRender()');
  assert.equal(elements.anProgress.hidden, false);
  assert.equal(elements.anProgress.value, 1);
  assert.equal(elements.anProgress.max, 3);
  run('anBusy = false; anRender()');
  assert.equal(elements.anProgress.hidden, true);
  assert.match(elements.sgEstado.innerHTML, /Hora de actualización desconocida/);
  run("sgSetTf('1d')");
  assert.match(elements.sgContenido.innerHTML, /<h2>En rango<\/h2>/);
  assert.match(elements.sgContenido.innerHTML, /Sin datos en esta temporalidad/);
  run("sgSetTf('1w')");
  assert.match(elements.sgContenido.innerHTML, /Sin datos para esta temporalidad/);
  run("sgPick('ETHUSDT')");
  assert.match(elements.sgContenido.innerHTML, /ETH · 1s/);
  console.log('Señales: activo inicial, temporalidades, escenarios y datos ausentes OK.');
})().catch(error => { console.error(error); process.exitCode = 1; });
