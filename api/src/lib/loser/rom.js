/** Romfordelingen når tidspunktene er bestemt. */
const { VANLIG } = require('../grunnlag');

const passer = (t, r, apne) => r.kapasitet >= t.elever && (r.romtype === t.romtype || (t.romtype === VANLIG && apne.has(r.romtype)));

/**
 * Fordeler rom for ett tidspunkt: spesialrom først, så største gruppe, og minste
 * ledige rom som passer. `rom` må være sortert på kapasitet. Gir færrest mulig
 * tomme plasser, og finner plass når det finnes (spike/romfordeling-fasit.js).
 */
function fordel(timer, rom, apne) {
    const ledig = rom.slice(), ut = new Map();
    const rang = t => (t.romtype === VANLIG ? 1 : 0);
    for (const t of [...timer].sort((a, b) => rang(a) - rang(b) || b.elever - a.elever)) {
        const i = ledig.findIndex(r => passer(t, r, apne));
        ut.set(t, i < 0 ? null : ledig.splice(i, 1)[0]);
    }
    return ut;
}

/** Færrest mulig rom som holder til alle tidspunktene. Blir det likt, vinner færrest plasser. */
function velgRom(perTid, rom, apne) {
    const holder = r => perTid.every(timer => ![...fordel(timer, r, apne).values()].includes(null));
    if (!holder(rom)) return rom;
    const steng = rekkefolge => rekkefolge.reduce((igjen, r) => { const uten = igjen.filter(x => x !== r); return holder(uten) ? uten : igjen; }, rom);
    const plasser = r => r.reduce((s, x) => s + x.kapasitet, 0);
    return [steng([...rom].reverse()), steng(rom)].sort((a, b) => a.length - b.length || plasser(a) - plasser(b))[0];
}

/**
 * Bytter rom innenfor hvert tidspunkt, så klassene oftere får være i samme rom.
 * Tar aldri i bruk et større rom enn før, så antall rom og tomme plasser består.
 * Å samle timer er bra bare i rom av timens egen type. Åpne spesialrom avlaster når
 * de vanlige er fulle, og de timene spres, så ingen klasse får et slikt rom som sitt faste.
 */
function samleKlassene(perTid, tildelt, rom, apne) {
    const brukt = new Map(); // klasse, rom og fortegn → antall timer
    const fortegn = (t, r) => (r.romtype === t.romtype ? 1 : -1);
    // Egne timer og avlastning telles hver for seg: musikk i musikkrommet er ikke avlastning.
    const nokkel = (k, t, r) => `${k} ${r.id} ${fortegn(t, r)}`;
    const tell = (k, t, r) => brukt.get(nokkel(k, t, r)) ?? 0;
    const endre = (t, r, n) => { for (const k of t.klasser) brukt.set(nokkel(k, t, r), tell(k, t, r) + n); };
    for (const [t, r] of tildelt) if (r) endre(t, r, 1);
    /** Hvor mye bedre det blir om timen flyttes: summen av kvadrater, med fortegn. */
    const gevinst = (t, fra, til) => t.klasser.reduce((s, k) => s
        + fortegn(t, til) * (2 * tell(k, t, til) + 1) - fortegn(t, fra) * (2 * tell(k, t, fra) - 1), 0);
    for (let runde = 0, endret = true; endret && runde < 30; runde++) {
        endret = false;
        for (const timer of perTid) for (const t of timer) {
            const fra = tildelt.get(t);
            if (!fra) continue;
            const iRom = new Map(timer.map(x => [tildelt.get(x), x]));
            let best = null, mest = 0;
            for (const til of rom) {
                if (til === fra || !passer(t, til, apne)) continue;
                const annen = iRom.get(til);
                if (annen ? !passer(annen, fra, apne) : til.kapasitet > fra.kapasitet) continue;
                const v = gevinst(t, fra, til) + (annen ? gevinst(annen, til, fra) : 0);
                if (v > mest) { mest = v; best = [til, annen]; }
            }
            if (!best) continue;
            const [til, annen] = best;
            endre(t, fra, -1); endre(t, til, 1); tildelt.set(t, til);
            if (annen) { endre(annen, til, -1); endre(annen, fra, 1); tildelt.set(annen, fra); }
            endret = true;
        }
    }
    return tildelt;
}

module.exports = { fordel, velgRom, samleKlassene };
