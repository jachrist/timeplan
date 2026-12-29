/** Små skoler til testene, og et uttømmende søk som er fasit for dem. */
const G = require('../src/lib/grunnlag');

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
/** Tilfeldige tall fra et frø, i [0, 1). */
function lagRng(s) {
    return () => {
        s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
    };
}

function tilfeldig(fro) {
    const r = lagRng(fro);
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

module.exports = { skole, tilfeldig, harLosning, lagRng };
