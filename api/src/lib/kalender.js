/**
 * Skolekalenderen: hvilke datoer det er undervisning.
 *
 * Datoer er tekst på formen 2027-08-16 overalt. Regningen skjer i UTC, så
 * sommertid aldri flytter en dag.
 */
const UKEDAGER = ['søn', 'man', 'tir', 'ons', 'tor', 'fre', 'lør'];
const DAG = 86_400_000;

const tilMs = dato => Date.parse(`${dato}T00:00:00Z`);
const tilDato = ms => new Date(ms).toISOString().slice(0, 10);
const pluss = (dato, n) => tilDato(tilMs(dato) + n * DAG);
const ukedag = dato => UKEDAGER[new Date(tilMs(dato)).getUTCDay()];

function gyldigDato(d) {
    return typeof d === 'string' && /^\d{4}-\d\d-\d\d$/.test(d) && !Number.isNaN(tilMs(d)) && tilDato(tilMs(d)) === d;
}

/** ISO-ukenummer. Uka tilhører året torsdagen ligger i. */
function ukenummer(dato) {
    const ms = tilMs(dato), torsdag = ms + (3 - (new Date(ms).getUTCDay() + 6) % 7) * DAG;
    const nyttaar = Date.UTC(new Date(torsdag).getUTCFullYear(), 0, 1);
    return 1 + Math.floor((torsdag - nyttaar) / DAG / 7);
}

/** 1. påskedag (Meeus/Jones/Butcher). */
function paaske(aar) {
    const a = aar % 19, b = Math.floor(aar / 100), c = aar % 100, d = b >> 2, e = b % 4;
    const g = Math.floor((8 * b + 13) / 25), h = (19 * a + b - d - g + 15) % 30, i = c >> 2, k = c % 4;
    const l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
    const n = h + l - 7 * m + 114;
    return tilDato(Date.UTC(aar, Math.floor(n / 31) - 1, (n % 31) + 1));
}

/** Norske helligdager og høytidsdager som kan falle på en hverdag. */
function helligdager(aar) {
    const p = paaske(aar);
    return [
        [`${aar}-01-01`, '1. nyttårsdag'], [pluss(p, -3), 'Skjærtorsdag'], [pluss(p, -2), 'Langfredag'],
        [pluss(p, 1), '2. påskedag'], [`${aar}-05-01`, '1. mai'], [`${aar}-05-17`, '17. mai'],
        [pluss(p, 39), 'Kristi himmelfartsdag'], [pluss(p, 50), '2. pinsedag'],
        [`${aar}-12-25`, '1. juledag'], [`${aar}-12-26`, '2. juledag']
    ].map(([dato, arsak]) => ({ fra: dato, til: dato, arsak }));
}

const aarene = skolear => skolear.split('-').map(Number);
/** Yttergrensene for hva som hører til et skoleår. */
const grenser = skolear => ({ min: `${aarene(skolear)[0]}-07-01`, maks: `${aarene(skolear)[1]}-08-31` });

/** Et utgangspunkt skolen retter: midten av august til midten av juni, med helligdagene stengt. */
function nyKalender(skolear) {
    const [a, b] = aarene(skolear);
    let start = `${a}-08-15`, slutt = `${b}-06-20`;
    while (ukedag(start) !== 'man') start = pluss(start, 1);
    while (ukedag(slutt) !== 'fre') slutt = pluss(slutt, -1);
    const stengt = [...helligdager(a), ...helligdager(b)].filter(h => h.fra >= start && h.til <= slutt);
    return { versjon: 1, start, slutt, stengt: stengt.sort((x, y) => (x.fra < y.fra ? -1 : 1)) };
}

/** Hver dato fra start til slutt, med om det er skoledag og hvorfor ikke. */
function dager(g) {
    const { start, slutt, stengt } = g.kalender, ut = [];
    for (let d = start; d <= slutt; d = pluss(d, 1)) {
        const dag = ukedag(d), arsaker = stengt.filter(s => s.fra <= d && d <= s.til).map(s => s.arsak);
        const iRutenettet = g.timerutenett.dager.includes(dag);
        ut.push({ dato: d, ukedag: dag, uke: ukenummer(d), iRutenettet, skoledag: iRutenettet && !arsaker.length, arsaker });
    }
    return ut;
}

function oversikt(g) {
    const alle = dager(g), skoledager = alle.filter(d => d.skoledag);
    return {
        dager: alle,
        antall: skoledager.length,
        uker: new Set(skoledager.map(d => pluss(d.dato, -((UKEDAGER.indexOf(d.ukedag) + 6) % 7)))).size,
        perUkedag: Object.fromEntries(g.timerutenett.dager.map(u => [u, skoledager.filter(d => d.ukedag === u).length]))
    };
}

module.exports = { gyldigDato, ukedag, ukenummer, paaske, helligdager, grenser, nyKalender, dager, oversikt };
