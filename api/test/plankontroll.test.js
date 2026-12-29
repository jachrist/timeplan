/** Kontrollen av ferdige planer. Alle de andre løsertestene hviler på den. */
const test = require('node:test');
const assert = require('node:assert/strict');
const { kontrollerPlan } = require('../src/lib/loser/plankontroll');
const { skole } = require('./smaaskoler');

/** En håndlagt, gyldig plan for den lille skolen: matte hver sin vei, gym etter tur. */
function plan() {
    const t = (id, fag, k, l, dag, nr, rom) => ({ id, undervisning: 'u', fag, romtype: fag === 'kro' ? 'gym' : 'vanlig', klasser: [k], laerere: [l], dag, nr, rom });
    return [
        t('a1', 'mat', 'a', 'l1', 'man', 1, 'r1'), t('a2', 'mat', 'a', 'l1', 'tir', 1, 'r1'), t('a3', 'kro', 'a', 'l1', 'man', 2, 's'),
        t('b1', 'mat', 'b', 'l2', 'man', 1, 'r2'), t('b2', 'mat', 'b', 'l2', 'tir', 1, 'r2'), t('b3', 'kro', 'b', 'l2', 'tir', 2, 's')
    ];
}
const finn = (p, id) => p.find(t => t.id === id);

test('en riktig plan har ingen brudd', () => assert.deepEqual(kontrollerPlan(skole(), plan()), []));

/** Regel → endringen som bryter nøyaktig den, og meldingen. */
const BRUDD = {
    antallTimer: [(g, p) => { p.splice(1, 1); }, '10A i Matematikk har 1 timer i planen, men skal ha 2.'],
    ukjentTime: [(g, p) => { p.push({ ...finn(p, 'a3'), id: 'x', fag: 'mat', romtype: 'gym', dag: 'tir', nr: 2, rom: 's' }); finn(p, 'b3').dag = 'man'; finn(p, 'a3').dag = 'man';
        finn(p, 'a3').nr = 2; finn(p, 'b3').nr = 2; g.rom.push({ ...g.rom[2], id: 's2' }); finn(p, 'b3').rom = 's2'; }, '10A i Matematikk står i planen, men er ikke bestilt slik.'],
    tidspunkt: [(g, p) => { finn(p, 'a3').nr = 3; }, '10A i Kroppsøving ligger mandag 3. time, som ikke finnes i timerutenettet.'],
    laererKanIkke: [g => { g.laerere[0].kanIkke = [{ dag: 'man', timer: [2] }]; }, 'Lærer 1 har 10A i Kroppsøving mandag 2. time, men kan ikke da.'],
    utenRom: [(g, p) => { finn(p, 'a1').rom = null; }, '10A i Matematikk mandag 1. time mangler rom.'],
    romIkkeIBruk: [(g, p) => { g.rom.push({ ...g.rom[0], id: 'r3', navn: '103', aktiv: false }); finn(p, 'a1').rom = 'r3'; }, '10A i Matematikk mandag 1. time har fått 103, som ikke er i bruk.'],
    romstorrelse: [g => { g.rom[1].kapasitet = 24; g.klasser[1].antallElever = 25; finn(plan(), 'b1'); }, '10B i Matematikk mandag 1. time har 25 elever, men 102 har 24 plasser.'],
    romtype: [(g, p) => { finn(p, 'a1').rom = 's'; }, '10A i Matematikk mandag 1. time trenger Vanlig klasserom, men har fått Sal.'],
    klassekollisjon: [(g, p) => { finn(p, 'a3').nr = 1; finn(p, 'a3').laerere = ['l3']; g.undervisning[0].fag[1].grupper[0].laerere = ['l3']; g.laerere.push({ id: 'l3', navn: 'Lærer 3', maksTimer: 5, kanIkke: [] }); },
        '10A har 2 timer samtidig mandag 1. time: 10A i Matematikk, 10A i Kroppsøving.'],
    laererkollisjon: [(g, p) => { finn(p, 'a1').laerere = ['l1', 'l2']; finn(p, 'a2').laerere = ['l1', 'l2']; g.undervisning[0].fag[0].grupper[0].laerere = ['l2', 'l1']; g.laerere[1].maksTimer = 9; finn(p, 'a2').nr = 2; finn(p, 'a2').rom = 'r1';
        finn(p, 'b3').dag = 'man'; finn(p, 'b3').nr = 2; finn(p, 'a3').dag = 'tir'; finn(p, 'a3').nr = 1; }, 'Lærer 2 har 2 timer samtidig mandag 1. time: 10A i Matematikk, 10B i Matematikk.'],
    romkollisjon: [(g, p) => { finn(p, 'b1').rom = 'r1'; }, '101 har 2 timer samtidig mandag 1. time: 10A i Matematikk, 10B i Matematikk.'],
    laerertimer: [g => { g.laerere[0].maksTimer = 2; }, 'Lærer 1 har 3 timer, men skal ha høyst 2.']
};
for (const [regel, [endre, melding]] of Object.entries(BRUDD)) {
    test(`bruddet ${regel} oppdages, og bare det`, () => {
        const g = skole(), p = plan();
        endre(g, p);
        const b = kontrollerPlan(g, p);
        assert.deepEqual([...new Set(b.map(x => x.regel))], [regel], JSON.stringify(b, null, 1));
        assert.equal(b[0].melding, melding);
    });
}

test('hver regel i koden har et eksempel her', () => {
    const kode = require('node:fs').readFileSync(require.resolve('../src/lib/loser/plankontroll'), 'utf8');
    assert.deepEqual([...new Set([...kode.matchAll(/(?:si|kollisjon)\('(\w+)'/g)].map(m => m[1]))].sort(), Object.keys(BRUDD).sort());
});

test('kontrollen deler ikke kode med løseren', () => {
    const kode = require('node:fs').readFileSync(require.resolve('../src/lib/loser/plankontroll'), 'utf8');
    assert.doesNotMatch(kode, /require\(/);
});

test('åpen romtype kan brukes til vanlige timer, men ikke omvendt', () => {
    const g = skole(), p = plan();
    finn(p, 'a1').rom = 's';
    g.romtyper[1].apenForVanlige = true;
    assert.deepEqual(kontrollerPlan(g, p), []);
    finn(p, 'a3').rom = 'r1';
    assert.deepEqual(kontrollerPlan(g, p).map(b => b.regel), ['romtype']);
});
