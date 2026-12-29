/**
 * Gjør grunnlaget om til oppgaven løseren regner på: én post per time som skal
 * plasseres, med tall i stedet for id-er. Tidspunkt t er dag × timer per dag + time.
 */
const { VANLIG } = require('../grunnlag');
const { grupper } = require('../kontroll');

function lagOppgave(g) {
    const { dager } = g.timerutenett, nr = g.timerutenett.timer.map(t => t.nr);
    const okter = nr.length, S = dager.length * okter;
    const plass = liste => new Map(liste.map((x, i) => [x.id, i]));
    const kNr = plass(g.klasser), lNr = plass(g.laerere);
    const apne = new Set(g.romtyper.filter(t => t.apenForVanlige && t.id !== VANLIG).map(t => t.id));

    // sperret[l × S + t] = 1 når læreren ikke kan
    const sperret = new Uint8Array(g.laerere.length * S);
    g.laerere.forEach((l, i) => {
        for (const k of l.kanIkke) nr.forEach((n, o) => {
            const d = dager.indexOf(k.dag);
            if (d >= 0 && (!k.timer || k.timer.includes(n))) sperret[i * S + d * okter + o] = 1;
        });
    });

    const klassefag = new Map(); // klasse og fag → nummer
    const kf = (k, f) => { const n = `${k} ${f}`; if (!klassefag.has(n)) klassefag.set(n, klassefag.size); return klassefag.get(n); };
    const timer = [];
    for (const gr of grupper(g)) {
        const l = gr.laerere.map(x => lNr.get(x.id)), k = gr.klasser.map(x => kNr.get(x.id));
        const kan = Array.from({ length: S }, (_, t) => t).filter(t => !l.some(i => sperret[i * S + t]));
        for (let i = 0; i < gr.timer; i++) timer.push({
            undervisning: gr.undervisning.id, fag: gr.fag.id, romtype: gr.romtype.id, klasser: gr.klasser.map(x => x.id), laerere: gr.laerere.map(x => x.id),
            elever: gr.elever, k, l, kf: gr.klasser.map(x => kf(x.id, gr.fag.id)), kan
        });
    }
    const rom = g.rom.filter(r => r.aktiv).map(({ id, kapasitet, romtype }) => ({ id, kapasitet, romtype })).sort((a, b) => a.kapasitet - b.kapasitet || (b.romtype === VANLIG) - (a.romtype === VANLIG));
    return { dager, nr, D: dager.length, okter, S, antallKlasser: g.klasser.length, antallLaerere: g.laerere.length, antallKlassefag: klassefag.size, sperret, timer, rom, apne };
}

/**
 * Grupper av romtyper som deler rom, og færrest rom hver av dem beviselig trenger.
 * Åpne romtyper hører sammen med de vanlige. Andre står for seg.
 */
function rompuljer({ timer, apne, S }) {
    const antall = new Map();
    for (const t of timer) antall.set(t.romtype, (antall.get(t.romtype) ?? 0) + 1);
    const felles = [VANLIG, ...apne], n = id => antall.get(id) ?? 0;
    const puljer = [{ typer: felles, minst: Math.max(Math.ceil(felles.reduce((s, id) => s + n(id), 0) / S), [...apne].reduce((s, id) => s + Math.ceil(n(id) / S), 0)) }];
    for (const id of antall.keys()) if (!felles.includes(id)) puljer.push({ typer: [id], minst: Math.ceil(n(id) / S) });
    return puljer;
}

module.exports = { lagOppgave, rompuljer };
