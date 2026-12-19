'use strict';
(function(root) {
  const symbols = ['EURUSD#','USDCAD#','GOLD#','USDJPY#','BTCUSD#','GBPUSD#','AUDUSD#'];
  function validState(state) {
    if(!state || state.version !== 1 || state.demo !== true || !['H4','D1'].includes(state.timeframe) || !Number.isFinite(state.updated_utc)) return false;
    const rows = state.instruments;
    return Array.isArray(rows) && rows.length === 7 && new Set(rows.map(row => row?.symbol)).size === 7 && rows.every(row =>
      row && symbols.includes(row.symbol) && typeof row.ready === 'boolean' && [0,1,2].includes(row.phase) &&
      typeof row.status === 'string' && typeof row.closed_bar === 'string' &&
      (row.phase === 0 || (row.ready && [-1,1].includes(row.side) && ['entry','stop','initial_stop','target'].every(key => Number.isFinite(row[key]) && row[key] > 0))));
  }
  function fresh(payload, now = Date.now()) {
    if(!payload || payload.connected !== true || !validState(payload.state)) return false;
    const received = Date.parse(payload.received_utc), generated = payload.state.updated_utc * 1000;
    return [received, generated].every(stamp => Number.isFinite(stamp) && now - stamp >= -30000 && now - stamp < 90000);
  }
  function change(old, row) {
    if(!old || old.closed_bar === row.closed_bar || (old.phase === row.phase && old.stop === row.stop && old.entry === row.entry)) return null;
    return row.phase === 1 ? 'Nueva entrada estimada' : row.phase === 2 ? (old.phase === 2 ? 'Trailing actualizado' : 'Activación teórica observada') : 'Plan finalizado o invalidado';
  }
  const api = {symbols, validState, fresh, change};
  root.SwingSignals = api;
  if(typeof module !== 'undefined' && module.exports) module.exports = api;
})(globalThis);
