/** Løseren er tilfeldig styrt, så testene sjekker egenskaper ved planen, ikke en bestemt plan. */
const test = require('node:test');
const assert = require('node:assert/strict');
const { los } = require('../src/lib/loser/los');
const { kontrollerPlan } = require('../src/lib/loser/plankontroll');
const { fordel, velgRom, samleKlassene } = require('../src/lib/loser/rom');
const { maaltall } = require('../src/lib/loser/maaltall');
const { kontroller } = require('../src/lib/kontroll');
const { kryssjekk } = require('../src/lib/grunnlag');
const { lagTestskole, STORRELSER } = require('../src/lib/testskole');
const { skole, tilfeldig, harLosning, lagRng } = require('./smaaskoler');

test('fasit: finnes det en plan for en svært liten skole, finner løseren den', () => {
    const antall = { mulig: 0, umulig: 0 };
    for (let fro = 1; fro <= 2000; fro++) {
        const g = tilfeldig(fro), r = los(g, { fro, maksTrekk: 3000 });
        assert.deepEqual(kontrollerPlan(g, r.timer), r.brudd);
        assert.equal(r.gyldig, r.brudd.length === 0);
        if (harLosning(g)) { antall.mulig++; assert.ok(r.gyldig, `frø ${fro}: fant ikke planen`); } else { antall.umulig++; assert.ok(!r.gyldig, `frø ${fro}: umulig, men godtatt`); }
    }
    assert.ok(antall.mulig > 300 && antall.umulig > 300, JSON.stringify(antall));
});

/**
 * En skole med kjent løsning og ingen luft: hver klasse har time i alle tidspunkter,
 * hvert rom er opptatt hele uka, og lærerne kan bare når de er satt opp i løsningen.
 */
function plantet(fro, { klasser, dager = 5, okter = 6, sperr }) {
    const r = lagRng(fro), S = dager * okter, g = skole(), navn = ['man', 'tir', 'ons', 'tor', 'fre'].slice(0, dager);
    g.timerutenett = { versjon: 1, dager: navn, timer: Array.from({ length: okter }, (_, i) => ({ nr: i + 1 })) };
    g.klasser = Array.from({ length: klasser }, (_, i) => ({ id: `k${i}`, navn: `K${i}`, antallElever: 20 + (i % 3) * 5, fag: [] }));
    g.rom = g.klasser.map((k, i) => ({ id: `r${i}`, navn: `R${i}`, kapasitet: k.antallElever, romtype: 'vanlig', aktiv: true }));
    // Latinsk kvadrat: lærer (k + t) mod n har klasse k på tidspunkt t, og faget følger læreren.
    const perm = Array.from({ length: S }, (_, t) => t).sort(() => r() - .5);
    g.laerere = g.klasser.map((_, i) => ({ id: `l${i}`, navn: `L${i}`, maksTimer: 60, kanIkke: [] }));
    g.fag = g.klasser.map((_, i) => ({ id: `f${i}`, navn: `F${i}`, romtype: 'vanlig' }));
    const antall = g.klasser.map(() => g.klasser.map(() => 0));
    for (let t = 0; t < S; t++) for (let k = 0; k < klasser; k++) {
        const l = (k + perm[t]) % klasser;
        // `sperr` av timene fjernes, og læreren kan da ikke på det tidspunktet.
        if (r() < sperr) g.laerere[l].kanIkke.push({ dag: navn[Math.floor(t / okter)], timer: [(t % okter) + 1] });
        else antall[k][l]++;
    }
    for (const l of g.laerere) l.kanIkke = navn.map(dag => ({ dag, timer: l.kanIkke.filter(x => x.dag === dag).flatMap(x => x.timer) })).filter(x => x.timer.length);
    g.undervisning = g.klasser.map((k, i) => ({ id: `u${i}`, navn: k.navn, klasser: [k.id],
        fag: antall[i].flatMap((n, l) => (n ? [{ fag: `f${l}`, timerPerUke: n, grupper: [{ klasser: [k.id], laerere: [`l${l}`] }] }] : [])) }));
    return g;
}

test('skoler uten en eneste ledig time løses', () => {
    for (let fro = 1; fro <= 3; fro++) for (const [klasser, sperr] of [[6, 0], [6, .15], [10, .1]]) {
        const g = plantet(fro, { klasser, sperr }), r = los(g, { fro, maksTrekk: 300_000 });
        assert.deepEqual(kontroller(g).filter(m => m.alvor === 'feil'), []);
        assert.ok(r.gyldig, `frø ${fro}, ${klasser} klasser, sperr ${sperr}: ${r.brudd.length} brudd`);
    }
});

test('testskolene er lovlige, og den lille løses med få rom og uten hull', () => {
    for (const s of STORRELSER) {
        const g = lagTestskole('2027-2028', s);
        assert.deepEqual(kryssjekk(g), [], s);
        assert.deepEqual(kontroller(g).filter(m => m.alvor === 'feil'), [], s);
    }
    const g = lagTestskole('2027-2028', 'liten'), r = los(g, { maksTrekk: 600_000 });
    assert.deepEqual(kontrollerPlan(g, r.timer), []);
    assert.equal(r.maaltall.klassehull, 0);
    assert.ok(r.maaltall.romIBruk <= r.maaltall.romMinst + 1, JSON.stringify(r.maaltall));
});

test('åpne spesialrom avlaster bare når de vanlige er fulle, og blir ingen klasses faste rom', () => {
    const g = lagTestskole('2027-2028', 'liten'), rom = new Map(g.rom.map(r => [r.id, r]));
    let avlastet = 0;
    for (let fro = 1; fro <= 4; fro++) {
        const { timer } = los(g, { fro, maksTrekk: 100_000 }), vanlige = timer.filter(t => t.romtype === 'vanlig');
        const iBruk = [...new Set(timer.map(t => t.rom))].map(id => rom.get(id)).filter(r => r.romtype === 'vanlig');
        const borte = vanlige.filter(t => rom.get(t.rom).romtype !== 'vanlig');
        avlastet += borte.length;
        for (const t of borte) {
            const opptatt = new Set(timer.filter(x => x.dag === t.dag && x.nr === t.nr).map(x => x.rom));
            const elever = g.klasser.find(k => k.id === t.klasser[0]).antallElever;
            assert.ok(!iBruk.some(r => !opptatt.has(r.id) && r.kapasitet >= elever), `frø ${fro}: ${t.id} er i ${t.rom} med ledig klasserom`);
        }
        for (const k of g.klasser) {
            const har = l => l.filter(t => t.klasser.includes(k.id)).length;
            assert.ok(har(borte) * 2 < har(vanlige), `frø ${fro}: ${k.navn} har ${har(borte)} av ${har(vanlige)} timer i spesialrom`);
        }
    }
    assert.ok(avlastet > 0, 'testen må ha noe å se på');
});

test('samme frø og antall trekk gir samme plan', () => {
    const g = lagTestskole('2027-2028', 'liten'), kopi = structuredClone(g), kjor = fro => los(g, { fro, maksTrekk: 40_000 }).timer;
    assert.deepEqual(kjor(1), kjor(1));
    assert.notDeepEqual(kjor(1), kjor(2));
    assert.deepEqual(g, kopi, 'grunnlaget skal ikke endres');
});

test('en skole uten undervisning gir en tom plan, og en umulig gir brudd uten å henge', () => {
    const g = skole();
    assert.deepEqual(los({ ...g, undervisning: [] }, { maksTrekk: 100 }).timer, []);
    g.undervisning[0].fag[1].timerPerUke = 3; // 5 timer i en uke på 4
    const r = los(g, { maksTrekk: 2000 });
    assert.equal(r.gyldig, false);
    assert.ok(r.brudd.some(b => /10A har 2 timer samtidig/.test(b.melding)) || r.brudd.some(b => /mangler rom/.test(b.melding)), JSON.stringify(r.brudd));
});

test('framdrift meldes underveis', () => {
    const f = [];
    los(lagTestskole('2027-2028', 'liten'), { sekunder: 1.4, framdrift: x => f.push(x) });
    assert.ok(f.length >= 2 && f[0].andel > 0 && f[0].andel < f[1].andel && f[1].runde === 1, JSON.stringify(f));
});

test('rom: færrest mulig rom, og samling av klasser koster ingenting', () => {
    for (let fro = 1; fro <= 400; fro++) {
        const r = lagRng(fro), n = (a, b) => a + Math.floor(r() * (b - a + 1)), apne = new Set(r() < .5 ? ['gym'] : []);
        const rom = Array.from({ length: n(2, 6) }, (_, i) => ({ id: `r${i}`, kapasitet: n(1, 5), romtype: r() < .7 ? 'vanlig' : 'gym' })).sort((a, b) => a.kapasitet - b.kapasitet);
        const perTid = Array.from({ length: n(1, 4) }, () => Array.from({ length: n(0, 4) }, () => ({ elever: n(1, 5), romtype: r() < .7 ? 'vanlig' : 'gym', klasser: [`k${n(1, 3)}`] })));
        const holder = valg => perTid.every(t => ![...fordel(t, valg, apne).values()].includes(null));
        if (!holder(rom)) { assert.equal(velgRom(perTid, rom, apne), rom); continue; }
        let minst = rom.length;
        for (let m = 0; m < 2 ** rom.length; m++) { const valg = rom.filter((_, i) => m >> i & 1); if (valg.length < minst && holder(valg)) minst = valg.length; }
        const valgt = velgRom(perTid, rom, apne);
        assert.equal(valgt.length, minst, `frø ${fro}`);

        const tildelt = new Map(perTid.flatMap(t => [...fordel(t, valgt, apne)])), plasser = () => [...tildelt.values()].reduce((s, x) => s + x.kapasitet, 0), for_ = plasser();
        const ulike = () => new Set([...tildelt].flatMap(([t, x]) => t.klasser.map(k => `${k} ${x.id}`))).size, spredt = ulike();
        samleKlassene(perTid, tildelt, valgt, apne);
        assert.ok(plasser() <= for_);
        assert.ok(ulike() <= spredt + 1, `frø ${fro}`);
        for (const t of perTid) {
            assert.equal(new Set(t.map(x => tildelt.get(x))).size, t.length, 'to timer i samme rom');
            const opptatt = new Set(t.map(x => tildelt.get(x)));
            for (const x of t) if (x.romtype === 'vanlig' && tildelt.get(x).romtype === 'gym') {
                assert.ok(!valgt.some(y => y.romtype === 'vanlig' && !opptatt.has(y) && y.kapasitet >= x.elever && y.kapasitet <= tildelt.get(x).kapasitet), `frø ${fro}: i gymsalen med ledig klasserom`);
            }
            for (const x of t) { const y = tildelt.get(x); assert.ok(y.kapasitet >= x.elever && (y.romtype === x.romtype || (x.romtype === 'vanlig' && apne.has(y.romtype)))); }
        }
    }
});

test('måltall: håndregnet', () => {
    const g = skole(), t = (id, fag, k, l, dag, nr, rom) => ({ id, fag, romtype: fag === 'kro' ? 'gym' : 'vanlig', klasser: [k], laerere: [l], dag, nr, rom });
    g.timerutenett.timer.push({ nr: 3 });
    const m = maaltall(g, [t(1, 'mat', 'a', 'l1', 'man', 1, 'r1'), t(2, 'mat', 'a', 'l1', 'man', 3, 'r2'), t(3, 'kro', 'a', 'l1', 'tir', 1, 's'),
        t(4, 'mat', 'b', 'l2', 'man', 1, 'r2'), t(5, 'mat', 'b', 'l2', 'tir', 1, 'r2'), t(6, 'kro', 'b', 'l2', 'tir', 2, 's')]);
    // 6 tidspunkter, 3 rom. Elever 27·3 + 25·3 = 156, plasser 30 + 3·25 + 2·60 = 225.
    assert.deepEqual(m, { timer: 6, romIBruk: 3, romMinst: 2, romsbruk: 6 / 18, setefylling: 156 / 225, klassehull: 1, laererhull: 1, sammeDag: 1, romPerKlasse: 1.5 });
});
