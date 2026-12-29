/**
 * Den uavhengige kontrollen av en ferdig plan.
 *
 * Regner alle reglene som må holde på nytt, fra grunnlaget og timene alene. Deler
 * med vilje ingen kode med løseren eller forhåndskontrollen, så en feil der ikke
 * også gjemmer seg her. Bare en plan uten brudd er gyldig.
 *
 * En time: { id, undervisning, fag, romtype, klasser, laerere, dag, nr, rom }.
 */
const VANLIG = 'vanlig';
const DAG = { man: 'mandag', tir: 'tirsdag', ons: 'onsdag', tor: 'torsdag', fre: 'fredag', lør: 'lørdag' };

function kontrollerPlan(g, timer) {
    const brudd = [];
    const oppslag = type => new Map(g[type].map(x => [x.id, x]));
    const fag = oppslag('fag'), klasser = oppslag('klasser'), laerere = oppslag('laerere'), rom = oppslag('rom'), romtyper = oppslag('romtyper');
    const navn = (kart, id) => kart.get(id)?.navn ?? '(ukjent)';
    const hva = t => `${t.klasser.map(k => navn(klasser, k)).join(' og ')} i ${navn(fag, t.fag)}`;
    const naar = t => `${DAG[t.dag] ?? t.dag} ${t.nr}. time`;
    const si = (regel, mine, melding) => brudd.push({ regel, timer: mine.map(t => t.id), melding });

    // Hver bestilte time skal finnes nøyaktig én gang, med riktige klasser, lærere og romtype.
    const nokkel = (u, f, type, k, l) => JSON.stringify([u, f, type, [...k].sort(), [...l].sort()]);
    const bestilt = new Map(), fikk = new Map();
    for (const u of g.undervisning) for (const linje of u.fag) for (const gr of linje.grupper) {
        const n = nokkel(u.id, linje.fag, linje.romtype || fag.get(linje.fag).romtype, gr.klasser, gr.laerere);
        const b = bestilt.get(n) ?? { antall: 0, fag: linje.fag, klasser: gr.klasser };
        b.antall += linje.timerPerUke;
        bestilt.set(n, b);
    }
    for (const t of timer) {
        const n = nokkel(t.undervisning, t.fag, t.romtype, t.klasser, t.laerere);
        fikk.set(n, [...(fikk.get(n) ?? []), t]);
    }
    for (const [n, b] of bestilt) {
        const mine = fikk.get(n) ?? [];
        if (mine.length !== b.antall) si('antallTimer', mine, `${hva(b)} har ${mine.length} timer i planen, men skal ha ${b.antall}.`);
    }
    for (const [n, mine] of fikk) if (!bestilt.has(n)) si('ukjentTime', mine, `${hva(mine[0])} står i planen, men er ikke bestilt slik.`);

    const ider = new Set();
    for (const t of timer) {
        if (ider.has(t.id)) si('ukjentTime', [t], `To timer i planen har samme id.`);
        ider.add(t.id);
        if (!g.timerutenett.dager.includes(t.dag) || !g.timerutenett.timer.some(o => o.nr === t.nr)) {
            si('tidspunkt', [t], `${hva(t)} ligger ${naar(t)}, som ikke finnes i timerutenettet.`);
        }
        for (const id of t.laerere) {
            const l = laerere.get(id);
            if (l?.kanIkke.some(k => k.dag === t.dag && (k.timer === undefined || k.timer.includes(t.nr)))) {
                si('laererKanIkke', [t], `${l.navn} har ${hva(t)} ${naar(t)}, men kan ikke da.`);
            }
        }
        const r = rom.get(t.rom);
        if (!r) { si('utenRom', [t], `${hva(t)} ${naar(t)} mangler rom.`); continue; }
        const elever = t.klasser.reduce((s, k) => s + (klasser.get(k)?.antallElever ?? 0), 0);
        if (!r.aktiv) si('romIkkeIBruk', [t], `${hva(t)} ${naar(t)} har fått ${r.navn}, som ikke er i bruk.`);
        if (r.kapasitet < elever) si('romstorrelse', [t], `${hva(t)} ${naar(t)} har ${elever} elever, men ${r.navn} har ${r.kapasitet} plasser.`);
        if (r.romtype !== t.romtype && !(t.romtype === VANLIG && romtyper.get(r.romtype)?.apenForVanlige)) {
            si('romtype', [t], `${hva(t)} ${naar(t)} trenger ${navn(romtyper, t.romtype)}, men har fått ${r.navn}.`);
        }
    }

    const kollisjon = (regel, kart, hvem) => {
        const sett = new Map();
        for (const t of timer) for (const id of hvem(t)) {
            const n = JSON.stringify([id, t.dag, t.nr]);
            sett.set(n, [...(sett.get(n) ?? []), t]);
        }
        for (const [n, mine] of sett) if (mine.length > 1) {
            si(regel, mine, `${navn(kart, JSON.parse(n)[0])} har ${mine.length} timer samtidig ${naar(mine[0])}: ${mine.map(hva).join(', ')}.`);
        }
    };
    kollisjon('klassekollisjon', klasser, t => t.klasser);
    kollisjon('laererkollisjon', laerere, t => t.laerere);
    kollisjon('romkollisjon', rom, t => (rom.has(t.rom) ? [t.rom] : []));

    for (const l of g.laerere) {
        const mine = timer.filter(t => t.laerere.includes(l.id));
        if (mine.length > l.maksTimer) si('laerertimer', mine, `${l.navn} har ${mine.length} timer, men skal ha høyst ${l.maksTimer}.`);
    }
    return brudd;
}

module.exports = { kontrollerPlan };
