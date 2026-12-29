/** Hvor god en plan er, i tall skolen kan sammenligne planer med. Utregningene står i docs/LOSNINGSSKISSE.md, 6.4. */
const { lagOppgave, rompuljer } = require('./oppgave');

function maaltall(g, timer) {
    const o = lagOppgave(g), { dager, timer: okter } = g.timerutenett;
    const finn = (type, id) => g[type].find(x => x.id === id);
    const elever = t => t.klasser.reduce((s, id) => s + finn('klasser', id).antallElever, 0);
    const medRom = timer.filter(t => t.rom), iBruk = new Set(medRom.map(t => t.rom));

    /** Ledige timer mellom første og siste time samme dag. */
    const hull = mine => dager.reduce((s, d) => {
        const nr = [...new Set(mine.filter(t => t.dag === d).map(t => okter.findIndex(x => x.nr === t.nr)))];
        return s + (nr.length ? Math.max(...nr) - Math.min(...nr) + 1 - nr.length : 0);
    }, 0);
    const av = (type, felt) => g[type].map(x => timer.filter(t => t[felt].includes(x.id)));
    const klasser = av('klasser', 'klasser');
    const vanligeRom = klasser.map(mine => new Set(mine.filter(t => t.rom && t.romtype === 'vanlig').map(t => t.rom)).size).filter(Boolean);
    return {
        timer: timer.length,
        romIBruk: iBruk.size,
        romMinst: rompuljer(o).reduce((s, p) => s + p.minst, 0),
        romsbruk: iBruk.size ? medRom.length / (iBruk.size * o.S) : 0,
        setefylling: medRom.length ? medRom.reduce((s, t) => s + elever(t), 0) / medRom.reduce((s, t) => s + finn('rom', t.rom).kapasitet, 0) : 0,
        klassehull: klasser.reduce((s, m) => s + hull(m), 0),
        laererhull: av('laerere', 'laerere').reduce((s, m) => s + hull(m), 0),
        sammeDag: klasser.reduce((s, m) => s + m.length - new Set(m.map(t => `${t.fag} ${t.dag}`)).size, 0),
        romPerKlasse: vanligeRom.length ? vanligeRom.reduce((a, b) => a + b, 0) / vanligeRom.length : 0
    };
}

module.exports = { maaltall };
