const test = require('node:test');
const assert = require('node:assert/strict');
const K = require('../src/lib/kalender');
const G = require('../src/lib/grunnlag');

test('påske og helligdager stemmer med almanakken', () => {
    const fasit = { 2000: '04-23', 2008: '03-23', 2024: '03-31', 2025: '04-20', 2026: '04-05', 2027: '03-28', 2028: '04-16', 2038: '04-25' };
    for (const [aar, d] of Object.entries(fasit)) assert.equal(K.paaske(Number(aar)), `${aar}-${d}`);
    const h = Object.fromEntries(K.helligdager(2026).map(x => [x.arsak, x.fra]));
    assert.equal(h['Skjærtorsdag'], '2026-04-02');
    assert.equal(h['Kristi himmelfartsdag'], '2026-05-14');
    assert.equal(h['2. pinsedag'], '2026-05-25');
});

test('ukenummer rundt årsskiftene', () => {
    for (const [d, uke] of [['2026-12-31', 53], ['2027-01-03', 53], ['2027-01-04', 1], ['2024-12-30', 1], ['2027-08-16', 33]]) assert.equal(K.ukenummer(d), uke, d);
});

test('ugyldige datoer', () => {
    assert.ok(K.gyldigDato('2028-02-29'));
    for (const d of ['2027-02-29', '2027-13-01', '2027-8-1', '', null, 20270801, '2027-08-16T00:00']) assert.ok(!K.gyldigDato(d), String(d));
});

const med = (kalender, dager = ['man', 'tir', 'ons', 'tor', 'fre']) => {
    const g = G.nyttGrunnlag('2027-2028');
    return { ...g, timerutenett: { ...g.timerutenett, dager }, kalender: { versjon: 1, ...kalender } };
};
const jul = { start: '2027-12-13', slutt: '2028-01-14', stengt: [{ fra: '2027-12-20', til: '2027-12-31', arsak: 'Juleferie' }, { fra: '2028-01-05', til: '2028-01-05', arsak: 'Planleggingsdag' }] };

test('håndtelt: tre uker rundt jul med en planleggingsdag', () => {
    // 13.–17. des = 5, 3.–7. jan uten onsdag 5. = 4, 10.–14. jan = 5
    const o = K.oversikt(med(jul));
    assert.equal(o.antall, 14);
    assert.equal(o.uker, 3);
    assert.deepEqual(o.perUkedag, { man: 3, tir: 3, ons: 2, tor: 3, fre: 3 });
    assert.equal(o.dager.length, 33);
    assert.deepEqual(o.dager.find(d => d.dato === '2028-01-05'), { dato: '2028-01-05', ukedag: 'ons', uke: 1, iRutenettet: true, skoledag: false, arsaker: ['Planleggingsdag'] });
    assert.equal(K.oversikt(med(jul, ['man', 'lør'])).antall, 3 + 3, 'mandag 13. des., 3. og 10. jan., og lørdag 18. des., 1. og 8. jan.');
});

test('nytt skoleår får et brukbart utgangspunkt', () => {
    const k = G.nyttGrunnlag('2027-2028').kalender;
    assert.deepEqual([k.start, k.slutt], ['2027-08-16', '2028-06-16']);
    assert.ok(k.stengt.some(s => s.fra === '2028-05-17'));
    assert.ok(!k.stengt.some(s => s.fra < k.start || s.til > k.slutt));
    const { kalender, ...gammelt } = G.nyttGrunnlag('2027-2028');
    assert.deepEqual(G.oppgrader(gammelt).kalender, kalender, 'år laget før kalenderen fantes, får en');
});

test('kalenderen kan endres, og ugyldige verdier avvises', () => {
    const g = G.nyttGrunnlag('2027-2028');
    const ny = G.settKalender(g, { ...jul, stengt: [...jul.stengt].reverse(), versjon: 1 });
    assert.deepEqual(ny.kalender, { versjon: 2, ...jul }, 'sorteres på dato');
    const p = (fra, til, arsak = 'x') => ({ stengt: [{ fra, til, arsak }] });
    for (const [endring, felt] of [[{ start: '2026-08-16' }, 'start'], [{ slutt: '2027-12-13' }, 'slutt'], [{ slutt: 'x' }, 'slutt'],
        [p('2028-01-05', '2028-01-04'), 'stengt.0'], [p('2028-01-05', '2028-01-05', ' '), 'stengt.0'], [p('2029-01-05', '2029-01-05'), 'stengt.0'], [{ stengt: [null] }, 'stengt.0']]) {
        assert.throws(() => G.settKalender(g, { ...jul, ...endring, versjon: 1 }), e => e.kode === 'ugyldig' && e.ekstra.detaljer.some(d => d.felt === felt), JSON.stringify(endring));
    }
    assert.throws(() => G.settKalender(g, { ...jul, versjon: 2 }), { kode: 'konflikt' });
});
