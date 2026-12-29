/**
 * Oppdiktede skoler i tre størrelser, til å prøve og måle løseren med.
 *
 * Hver klasse har 28 timer av 30 mulige, seks av dem i spesialrom. Hver fjerde
 * lærer er deltid med fast fridag, noen mattetimer har to lærere, og musikkrommet
 * er åpent for vanlige timer.
 */
const { nyttGrunnlag, VANLIG } = require('./grunnlag');

const STORRELSER = {
    liten: { klasser: 9, vanlige: 9, spesial: { gymsal: 1, kunst: 1, musikk: 1, lab: 1 } },
    middels: { klasser: 18, vanlige: 17, spesial: { gymsal: 2, kunst: 2, musikk: 1, lab: 1 } },
    stor: { klasser: 40, vanlige: 35, spesial: { gymsal: 3, kunst: 3, musikk: 2, lab: 2 } }
};
const ROMTYPER = { gymsal: 'Gymsal', kunst: 'Kunstrom', musikk: 'Musikkrom', lab: 'Naturfagrom' };
const FAG = [['Norsk', 5], ['Matematikk', 4], ['Engelsk', 3], ['Naturfag', 2], ['Naturfagøvelse', 1, 'lab'], ['Samfunnsfag', 3],
    ['KRLE', 2], ['Språk', 3], ['Kunst og håndverk', 2, 'kunst'], ['Kroppsøving', 2, 'gymsal'], ['Musikk', 1, 'musikk']];
const TRINN = 3; // klasser per trinn

function lagTestskole(skolear, storrelse) {
    const def = STORRELSER[storrelse], g = nyttGrunnlag(skolear), { dager } = g.timerutenett;
    const to = n => String(n).padStart(2, '0');
    g.romtyper.push(...Object.entries(ROMTYPER).map(([id, navn]) => ({ id, versjon: 1, navn, apenForVanlige: id === 'musikk' })));
    g.fag = FAG.map(([navn, , romtype = VANLIG], i) => ({ id: `f${i}`, versjon: 1, navn, romtype }));
    g.rom = Array.from({ length: def.vanlige }, (_, i) => ({ id: `r${i}`, versjon: 1, navn: `Rom ${101 + i}`, kapasitet: [24, 28, 30, 32][i % 4], romtype: VANLIG, aktiv: true }));
    for (const [type, n] of Object.entries(def.spesial)) for (let i = 0; i < n; i++) g.rom.push({ id: `${type}${i}`, versjon: 1, navn: `${ROMTYPER[type]} ${i + 1}`, kapasitet: 32, romtype: type, aktiv: true });
    // Elevtallene spres jevnt fra 18 til 30 uten å stige gjennom skolen.
    g.klasser = Array.from({ length: def.klasser }, (_, i) => ({ id: `k${i}`, versjon: 1, navn: `${Math.floor(i / TRINN) + 1}${'ABC'[i % TRINN]}`, antallElever: 18 + (i * 5) % 13, fag: g.fag.map(f => f.id) }));

    const last = [];
    /** Gir et oppdrag til en av de siste lærerne som har plass, ellers til en ny. */
    function laerer(timer) {
        let i = last.findIndex((n, j) => j >= last.length - 3 && n + timer <= g.laerere[j].maksTimer);
        if (i < 0) {
            i = last.length;
            const deltid = i % 4 === 3;
            last.push(0);
            g.laerere.push({ id: `l${i}`, versjon: 1, navn: `Lærer ${to(i + 1)}`, maksTimer: deltid ? 16 : 20, kanIkke: deltid ? [{ dag: dager[i % dager.length] }] : [] });
        }
        last[i] += timer;
        return g.laerere[i].id;
    }
    const linjer = FAG.map(([, timerPerUke], f) => g.klasser.map(k => ({ fag: `f${f}`, timerPerUke, klasse: k.id, laerere: [laerer(timerPerUke)] })));
    linjer[1].forEach((x, i) => { if (i % 4 === 0) x.laerere.push(laerer(x.timerPerUke)); });
    for (let t = 0; t * TRINN < def.klasser; t++) {
        const klasser = g.klasser.slice(t * TRINN, (t + 1) * TRINN).map(k => k.id);
        g.undervisning.push({ id: `u${t}`, versjon: 1, navn: `${t + 1}. trinn`, klasser,
            fag: linjer.map(l => ({ fag: l[0].fag, timerPerUke: l[0].timerPerUke, grupper: l.filter(x => klasser.includes(x.klasse)).map(x => ({ klasser: [x.klasse], laerere: x.laerere })) })) });
    }
    return g;
}

module.exports = { lagTestskole, STORRELSER: Object.keys(STORRELSER) };
