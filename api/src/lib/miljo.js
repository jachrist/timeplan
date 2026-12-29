/** Hvilket miljø vi kjører i, og hvilken versjon. */
const DRIFT = new Set(['dev', 'prod']);

function miljonavn(env = process.env) {
    return String(env.MILJO || '').trim().toLowerCase() || 'ukjent';
}

const erDrift = (env = process.env) => DRIFT.has(miljonavn(env));

/** Commit og byggetid. Fila skrives av scripts/bygg.js og finnes ikke lokalt. */
function bygg() {
    try {
        return require('../bygg.json');
    } catch (e) {
        if (e.code !== 'MODULE_NOT_FOUND') throw e;
        return { commit: 'lokal', tid: null };
    }
}

module.exports = { miljonavn, erDrift, bygg };
