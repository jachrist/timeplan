const test = require('node:test');
const assert = require('node:assert/strict');
const G = require('../src/lib/grunnlag');
const { kontroller } = require('../src/lib/kontroll');

/** To dager à to timer, to klasser, ett vanlig rom til hver og én gymsal. Går opp uten merknader. */
function skole() {
    const gr = (k, ...l) => ({ klasser: k, laerere: l });
    return {
        ...G.nyttGrunnlag('2027-2028'),
        timerutenett: { versjon: 1, dager: ['man', 'tir'], timer: [{ nr: 1 }, { nr: 2 }] },
        romtyper: [{ id: 'vanlig', navn: 'Vanlig klasserom', apenForVanlige: false }, { id: 'gym', navn: 'Gymsal', apenForVanlige: false }],
        fag: [{ id: 'mat', navn: 'Matematikk', romtype: 'vanlig' }, { id: 'kro', navn: 'Kroppsøving', romtype: 'gym' }],
        klasser: [{ id: 'a', navn: '10A', antallElever: 27, fag: ['mat', 'kro'] }, { id: 'b', navn: '10B', antallElever: 25, fag: ['mat', 'kro'] }],
        laerere: [{ id: 'l1', navn: 'Lærer 1', maksTimer: 4, kanIkke: [] }, { id: 'l2', navn: 'Lærer 2', maksTimer: 4, kanIkke: [] }],
        rom: [{ id: 'r1', navn: '101', kapasitet: 30, romtype: 'vanlig', aktiv: true }, { id: 'r2', navn: '102', kapasitet: 25, romtype: 'vanlig', aktiv: true },
            { id: 's', navn: 'Sal', kapasitet: 60, romtype: 'gym', aktiv: true }],
        undervisning: [{ id: 'u', navn: '10. trinn', klasser: ['a', 'b'], fag: [
            { fag: 'mat', timerPerUke: 2, grupper: [gr(['a'], 'l1'), gr(['b'], 'l2')] }, { fag: 'kro', timerPerUke: 1, grupper: [gr(['a'], 'l1'), gr(['b'], 'l2')] }] }]
    };
}
const etter = endre => { const g = skole(); endre(g, g.undervisning[0].fag); return kontroller(g); };

test('en skole som går opp, får ingen merknader', () => assert.deepEqual(kontroller(skole()), []));

/** Regel → endringen som utløser den, og det meldingen skal si. Bare denne regelen skal slå ut. */
const TILFELLER = {
    klassetimer: [g => { g.klasser[0].fag.push('x'); g.fag.push({ id: 'x', navn: 'Norsk', romtype: 'vanlig' });
        g.rom.push({ ...g.rom[0], id: 'r3' }); g.undervisning[0].fag.push({ fag: 'x', timerPerUke: 2, grupper: [{ klasser: ['a'], laerere: ['l3'] }] });
        g.laerere.push({ id: 'l3', navn: 'Lærer 3', maksTimer: 9, kanIkke: [] }); }, 'feil', '10A har 5 timer pr. uke, men uka har bare 4.'],
    udekketFag: [g => { g.klasser[1].fag.push('x'); g.fag.push({ id: 'x', navn: 'Norsk' }); }, 'advarsel', '10B skal ha Norsk, men ingen undervisning dekker det.'],
    sammeDag: [(g, f) => { f[0].timerPerUke = 3; }, 'advarsel', '10A har 3 timer Matematikk pr. uke, men bare 2 mulige dager. Faget må ligge flere ganger samme dag.'],
    laerertimer: [g => { g.laerere[0].maksTimer = 2; }, 'feil', 'Lærer 1 er satt opp med 3 timer, men har høyst 2.'],
    laerertid: [g => { g.laerere[0].kanIkke = [{ dag: 'man', timer: [1] }, { dag: 'tir', timer: [2, 9] }, { dag: 'fre' }]; }, 'feil', 'Lærer 1 er satt opp med 3 timer, men kan bare på 2 av tidspunktene i uka.'],
    utenLaerer: [(g, f) => { f[0].grupper[1].laerere = []; }, 'advarsel', '10B i Matematikk har ingen lærer.'],
    fellestid: [(g, f) => { f[0].grupper[0].laerere = ['l1', 'l3']; g.laerere.push({ id: 'l3', navn: 'Lærer 3', maksTimer: 9, kanIkke: [{ dag: 'tir', timer: [1] }] });
        g.laerere[0].kanIkke = [{ dag: 'man', timer: [1] }]; f[0].timerPerUke = 2; f[1].grupper[0].laerere = []; g.laerere[2].kanIkke.push({ dag: 'man', timer: [2] }); }, 'feil',
    '10A i Matematikk: Lærer 1 og Lærer 3 skal ha 2 timer sammen, men har bare 1 felles tidspunkt.'],
    romstorrelse: [g => { g.klasser[0].antallElever = 31; g.rom[1].kapasitet = 30; }, 'feil', '10A (31 elever) i Matematikk trenger romtypen Vanlig klasserom, men det største rommet har 30 plasser.'],
    romtimer: [(g, f) => { g.rom[1].aktiv = false; f[0].timerPerUke = 3; }, 'feil', 'Fagene trenger 6 timer pr. uke i romtypen Vanlig klasserom, men det ene rommet som er stort nok, har bare 4.'],
    kalender: [g => { g.kalender = { start: '2027-08-16', slutt: '2027-08-20', stengt: [{ fra: '2027-08-16', til: '2027-08-20', arsak: 'x' }] }; }, 'advarsel', 'Kalenderen har ingen skoledager.'],
    tomt: [g => { g.undervisning = []; g.klasser = []; }, 'advarsel', 'Ingen undervisning er registrert ennå.']
};
// Kan ikke utløses uten at en annen regel også sier fra.
const FOLGER = { fellestid: ['utenLaerer', 'sammeDag'], romtimer: ['sammeDag'] };

for (const [regel, [endre, alvor, melding]] of Object.entries(TILFELLER)) {
    test(`regelen ${regel} slår ut, og bare den`, () => {
        const m = etter(endre), min = m.find(x => x.regel === regel);
        assert.ok(min, JSON.stringify(m));
        assert.equal(min.alvor, alvor);
        assert.equal(min.melding, melding);
        assert.deepEqual([...new Set(m.map(x => x.regel))].filter(r => r !== regel && !FOLGER[regel]?.includes(r)), []);
    });
}

test('alle reglene i koden har et eksempel her', () => {
    const kode = require('node:fs').readFileSync(require.resolve('../src/lib/kontroll'), 'utf8');
    const regler = new Set([...kode.matchAll(/si\('(?:feil|advarsel)', '(\w+)'/g)].map(m => m[1]));
    for (const m of kode.matchAll(/forEach\(f => si\('feil', '(\w+)'/g)) regler.add(m[1]);
    assert.deepEqual([...regler].sort(), Object.keys(TILFELLER).sort());
});

test('rom: ingen av typen, store grupper, og åpne spesialrom', () => {
    assert.match(etter(g => { g.rom[2].aktiv = false; })[0].melding, /10A \(27 elever\) i Kroppsøving trenger romtypen Gymsal, men ingen slike rom er i bruk/);
    const store = etter((g, f) => { g.klasser[1].antallElever = 26; f[0].timerPerUke = 3; g.klasser.push({ id: 'c', navn: '10C', antallElever: 10, fag: ['mat'] });
        f.push({ fag: 'mat', timerPerUke: 1, grupper: [{ klasser: ['c'], laerere: ['l2'] }] }); g.laerere[1].maksTimer = 9; });
    assert.ok(store.some(m => m.melding === 'Grupper med minst 26 elever trenger 6 timer pr. uke i romtypen Vanlig klasserom, men det ene rommet som er stort nok, har bare 4.'), JSON.stringify(store));
    const apen = (g, f) => { g.rom[1].aktiv = false; f[0].timerPerUke = 3; g.romtyper[1].apenForVanlige = true; };
    assert.ok(!etter(apen).some(m => m.alvor === 'feil'), 'gymsalen avlaster når den er åpen: 6 + 2 timer på to rom');
    assert.ok(etter((g, f) => { apen(g, f); f.push({ fag: 'kro', timerPerUke: 1, grupper: [{ klasser: ['a'], laerere: [] }] }); })
        .some(m => m.melding === 'Fagene trenger 9 timer pr. uke i romtypene Vanlig klasserom og Gymsal til sammen, men de 2 rommene som er store nok, har bare 8.'));
    assert.ok(etter(g => { g.klasser[0].antallElever = 40; g.klasser[1].antallElever = 40; g.undervisning[0].fag = [{ fag: 'kro', timerPerUke: 1, grupper: [{ klasser: ['a', 'b'], laerere: ['l1'] }] }]; })
        .some(m => /10A og 10B \(80 elever\)/.test(m.melding)), 'elevene i en fellestime legges sammen');
});

// ---------- mot uttømmende søk ----------

function tilfeldig(fro) {
    let s = fro;
    const r = () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32; };
    const n = (a, b) => a + Math.floor(r() * (b - a + 1)), velg = l => l[n(0, l.length - 1)];
    const g = skole();
    g.timerutenett.timer = g.timerutenett.timer.slice(0, n(1, 2));
    g.romtyper[1].apenForVanlige = r() < .5;
    g.klasser = ['a', 'b', 'c'].slice(0, n(1, 3)).map(id => ({ id, navn: id, antallElever: velg([10, 20, 30]), fag: ['mat', 'kro'] }));
    g.laerere = ['l1', 'l2'].map(id => ({ id, navn: id, maksTimer: n(2, 4), kanIkke: g.timerutenett.dager.flatMap(dag => (r() < .25 ? [r() < .4 ? { dag } : { dag, timer: [n(1, 2)] }] : [])) }));
    g.rom = Array.from({ length: n(1, 3) }, (_, i) => ({ id: `r${i}`, navn: `r${i}`, kapasitet: velg([10, 20, 30, 60]), romtype: velg(['vanlig', 'vanlig', 'gym']), aktiv: r() < .9 }));
    const laerere = () => g.laerere.filter(() => r() < .45).map(l => l.id);
    g.undervisning[0].fag = ['mat', 'kro'].filter(() => r() < .8).map(fag => ({ fag, timerPerUke: n(1, 2),
        grupper: r() < .25 ? [{ klasser: g.klasser.map(k => k.id), laerere: laerere() }] : g.klasser.filter(() => r() < .7).map(k => ({ klasser: [k.id], laerere: laerere() })) }));
    return g;
}

/** Prøver hver plassering av hver time. Skrevet uten kode fra kontrollen. */
function harLosning(g) {
    const timer = [], tider = g.timerutenett.dager.flatMap(d => g.timerutenett.timer.map(t => [d, t.nr]));
    for (const u of g.undervisning) for (const l of u.fag) for (const gr of l.grupper) {
        const elever = gr.klasser.reduce((s, k) => s + g.klasser.find(x => x.id === k).antallElever, 0);
        const type = g.fag.find(f => f.id === l.fag).romtype, apen = type === 'vanlig' && g.romtyper[1].apenForVanlige;
        const rom = g.rom.filter(r => r.aktiv && r.kapasitet >= elever && (r.romtype === type || apen)).map(r => r.id);
        const kan = tider.map((_, i) => i).filter(i => !gr.laerere.some(id => g.laerere.find(x => x.id === id).kanIkke.some(k => k.dag === tider[i][0] && (!k.timer || k.timer.includes(tider[i][1])))));
        for (let i = 0; i < l.timerPerUke; i++) timer.push({ hvem: [...gr.klasser, ...gr.laerere], laerere: gr.laerere, rom, kan });
    }
    for (const l of g.laerere) if (timer.filter(t => t.laerere.includes(l.id)).length > l.maksTimer) return false;
    const opptatt = new Set();
    const legg = i => i === timer.length || timer[i].kan.some(t => timer[i].rom.some(r => {
        const n = [...timer[i].hvem, r].map(x => `${t} ${x}`);
        if (n.some(x => opptatt.has(x))) return false;
        n.forEach(x => opptatt.add(x));
        const ok = legg(i + 1);
        n.forEach(x => opptatt.delete(x));
        return ok;
    }));
    return legg(0);
}

test('en skole som har en løsning, får aldri feil', () => {
    const antall = { mulig: 0, umuligFanget: 0, umuligIkkeFanget: 0 };
    for (let fro = 1; fro <= 4000; fro++) {
        const g = tilfeldig(fro), feil = kontroller(g).filter(m => m.alvor === 'feil');
        if (harLosning(g)) {
            antall.mulig++;
            assert.deepEqual(feil, [], `frø ${fro}`);
        } else antall[feil.length ? 'umuligFanget' : 'umuligIkkeFanget']++;
    }
    if (process.env.VIS) console.log(antall);
    assert.ok(antall.mulig > 500 && antall.umuligFanget > 500, JSON.stringify(antall));
});
