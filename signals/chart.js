'use strict';

const signalFrameMs = { '1h': 3600000, '4h': 14400000, '1d': 86400000, '1w': 604800000 };

function signalChartData(rows, reading, frame) {
  if (!Array.isArray(rows) || !Number.isFinite(reading?.t) || !Number.isFinite(reading.cierre)) return null;
  const candles = rows.filter(row => Array.isArray(row) && row.length >= 7 &&
      Number.isFinite(row[6]) && row[6] < reading.t + signalFrameMs[frame] && row[0] <= reading.t)
    .map(([time, open, high, low, close]) => ({ time, open: +open, high: +high, low: +low, close: +close }))
    .sort((a, b) => a.time - b.time);
  const last = candles.at(-1);
  if (candles.length < 24 || last.time !== reading.t || last.close !== reading.cierre ||
      candles.some((candle, i) => !Object.values(candle).every(Number.isFinite) ||
        candle.low <= 0 || candle.low > Math.min(candle.open, candle.close) ||
        candle.high < Math.max(candle.open, candle.close) ||
        (i > 0 && candle.time - candles[i - 1].time !== signalFrameMs[frame]))) return null;

  const trend = reading.tendencia;
  const breakout = trend?.ruptura;
  const eventIndex = breakout ? candles.findIndex(candle => candle.time === breakout.t) : -1;
  const range = eventIndex >= 20 ? candles.slice(eventIndex - 20, eventIndex)
    : trend?.estado === 'lateral' && !breakout ? candles.slice(-20) : [];
  const levels = [
    ...(range.length ? [
      { label: 'Techo del rango', value: Math.max(...range.map(candle => candle.high)), color: '#9b4220' },
      { label: 'Suelo del rango', value: Math.min(...range.map(candle => candle.low)), color: '#146461' }
    ] : []),
    ...(Number.isFinite(reading.ema55) && reading.ema55 > 0 ? [
      { label: 'EMA 55 al cierre', value: reading.ema55, color: '#635395' }
    ] : [])
  ];
  return { candles: candles.slice(-40), levels, breakoutTime: eventIndex >= 0 ? breakout.t : null };
}

function signalBreakoutChecks(reading) {
  const breakout = reading?.tendencia?.ruptura;
  if (!breakout) return [];
  // The engine publishes ratios rounded to two decimals. An exact displayed
  // threshold can hide a near miss unless the full breakout is confirmed.
  const condition = (value, limit) => !Number.isFinite(value) ? null
    : value === limit && !breakout.confirmada ? null : value >= limit;
  return [
    { label: 'Cierre fuera del rango', value: breakout.dir > 0 ? 'Por encima' : 'Por debajo', ok: true },
    { label: 'Recorrido de la vela', value: breakout.vela_atr, limit: 1.5, unit: 'ATR', ok: condition(breakout.vela_atr, 1.5) },
    { label: 'Volumen frente a la media', value: breakout.vol_x, limit: 1.3, unit: '×', ok: condition(breakout.vol_x, 1.3) },
    { label: 'Cruce EMA 10/55 a favor', ok: typeof breakout.cruce === 'boolean' ? breakout.cruce : null }
  ];
}

function drawSignalChart(canvas, data) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const { candles, levels, breakoutTime } = data;
  const width = canvas.width, height = canvas.height;
  const margin = { top: 18, right: 12, bottom: 18, left: 12 };
  const values = candles.flatMap(candle => [candle.high, candle.low]).concat(levels.map(level => level.value));
  const low = Math.min(...values), high = Math.max(...values);
  const padding = Math.max((high - low) * .08, high * .001);
  const bottom = height - margin.bottom;
  const step = (width - margin.left - margin.right) / candles.length;
  const y = value => margin.top + (high + padding - value) / (high - low + 2 * padding) * (bottom - margin.top);
  const line = (x1, y1, x2, y2) => {
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
  };
  ctx.clearRect(0, 0, width, height);
  ctx.lineWidth = 1;
  ctx.strokeStyle = '#e0e8ed';
  for (let i = 0; i < 5; i++) {
    const at = margin.top + (bottom - margin.top) * i / 4;
    line(margin.left, at, width - margin.right, at);
  }
  ctx.setLineDash([6, 4]);
  for (const level of levels) {
    ctx.strokeStyle = level.color;
    line(margin.left, y(level.value), width - margin.right, y(level.value));
  }
  ctx.setLineDash([]);
  for (const [index, candle] of candles.entries()) {
    const x = margin.left + (index + .5) * step;
    if (candle.time === breakoutTime) {
      ctx.fillStyle = '#e2d9fb';
      ctx.fillRect(x - step / 2, margin.top, step, bottom - margin.top);
    }
    ctx.strokeStyle = ctx.fillStyle = candle.close >= candle.open ? '#17675e' : '#a23f35';
    line(x, y(candle.high), x, y(candle.low));
    ctx.fillRect(x - step * .3, Math.min(y(candle.open), y(candle.close)),
      step * .6, Math.max(1, Math.abs(y(candle.open) - y(candle.close))));
  }
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { signalChartData, signalBreakoutChecks };
}
