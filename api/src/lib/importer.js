/**
 * Import av ressurser fra regneark: CSV-tekst, eller celler limt inn fra Excel.
 *
 * Første rad er overskrifter. Rader kobles til det som finnes fra før på navn:
 * finnes navnet, oppdateres kolonnene som er med, ellers opprettes det. Ingenting
 * slettes. Alt eller ingenting: er det feil i én rad, importeres ingen.
 */
const { Avvist } = require('./avvist');
const G = require('./grunnlag');

const MAKS_RADER = 2000;
const lav = s => s.trim().replace(/\s+/g, ' ').toLocaleLowerCase('nb');
const liste = s => s.split(',').map(x => x.trim()).filter(Boolean);

/** Leser tekst til rader av celler. Tåler anførselstegn, linjeskift i celler og BOM. */
function lesTabell(tekst) {
    const t = String(tekst).replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
    const forste = t.split('\n', 1)[0];
    const skille = ['\t', ';', ','].find(s => forste.includes(s)) ?? ';';
    const rader = [];
    let rad = [], celle = '', iSitat = false, linje = 1, start = 1;
    const ferdigRad = () => {
        rad.push(celle.trim());
        if (rad.some(Boolean)) rader.push({ linje: start, celler: rad });
        rad = []; celle = ''; start = linje;
    };
    for (let i = 0; i < t.length; i++) {
        const c = t[i];
        if (c === '\n') linje++;
        if (iSitat) {
            if (c !== '"') celle += c;
            else if (t[i + 1] === '"') { celle += '"'; i++; } else iSitat = false;
        } else if (c === '"' && !celle.trim()) { iSitat = true; celle = ''; }
        else if (c === skille) { rad.push(celle.trim()); celle = ''; }
        else if (c === '\n') ferdigRad();
        else celle += c;
    }
    if (iSitat) throw new Avvist('ugyldig', 'Et anførselstegn er åpnet, men ikke lukket.');
    ferdigRad();
    return rader;
}

// ---------- tolking av celler. Kaster tekst som vises sammen med linjenummeret ----------

const tall = s => {
    if (!/^\d+$/.test(s)) throw new Error(`«${s}» er ikke et helt tall.`);
    return Number(s);
};
const jaNei = s => {
    if (['ja', 'j', 'x', '1', 'sann'].includes(lav(s))) return true;
    if (['nei', 'n', '', '0', 'usann'].includes(lav(s))) return false;
    throw new Error(`«${s}» må være Ja eller Nei.`);
};
const NAVN = { fag: 'faget', klasser: 'klassen', laerere: 'læreren', romtyper: 'romtypen' };
const slaaOpp = (g, type, navn) => {
    const x = g[type].find(y => lav(y.navn) === lav(navn));
    if (!x) throw new Error(`Fant ikke ${NAVN[type]} «${navn}». Registrer først, eller rett skrivemåten.`);
    return x.id;
};
const ider = type => (s, g) => liste(s).map(n => slaaOpp(g, type, n));

const DAGNAVN = { man: 'mandag', tir: 'tirsdag', ons: 'onsdag', tor: 'torsdag', fre: 'fredag', lør: 'lørdag' };
/** «Fredag, Mandag 2, Mandag 3»: hele dager, eller dag og timenummer. */
function kanIkke(s) {
    const perDag = new Map();
    for (const del of liste(s)) {
        const m = /^(\p{L}+)(?:\s+(?:time\s+)?(\d+))?$/u.exec(del);
        const dag = m && G.DAGER.find(d => lav(m[1]) === d || lav(m[1]) === DAGNAVN[d]);
        if (!dag) throw new Error(`Forstår ikke «${del}». Skriv for eksempel «Fredag» eller «Mandag 2».`);
        if (!m[2]) perDag.set(dag, null);
        else if (perDag.get(dag) !== null) perDag.set(dag, [...(perDag.get(dag) ?? []), Number(m[2])]);
    }
    return [...perDag].map(([dag, timer]) => (timer ? { dag, timer } : { dag }));
}

const kol = (navn, felt, tolk, { krav = false, standard } = {}) => ({ navn, felt, tolk, krav, standard });
const NAVNEKOLONNE = kol('Navn', 'navn', s => s, { krav: true });

const KOLONNER = {
    romtyper: [NAVNEKOLONNE, kol('Åpen for vanlige timer', 'apenForVanlige', jaNei, { standard: false })],
    rom: [NAVNEKOLONNE, kol('Plasser', 'kapasitet', tall, { krav: true }),
        kol('Romtype', 'romtype', (s, g) => (s ? slaaOpp(g, 'romtyper', s) : G.VANLIG), { standard: G.VANLIG }),
        kol('I bruk', 'aktiv', jaNei, { standard: true })],
    fag: [NAVNEKOLONNE, kol('Romtype', 'romtype', (s, g) => (s ? slaaOpp(g, 'romtyper', s) : G.VANLIG), { standard: G.VANLIG })],
    klasser: [NAVNEKOLONNE, kol('Elever', 'antallElever', tall, { krav: true }), kol('Fag', 'fag', ider('fag'), { standard: [] })],
    laerere: [NAVNEKOLONNE, kol('Høyeste antall timer', 'maksTimer', tall, { krav: true }), kol('Kan ikke', 'kanIkke', kanIkke, { standard: [] })],
    undervisning: [kol('Undervisning', 'navn', s => s, { krav: true }), kol('Klasse', 'klasser', ider('klasser'), { krav: true }),
        kol('Fag', 'fag', (s, g) => slaaOpp(g, 'fag', s), { krav: true }), kol('Timer', 'timerPerUke', tall, { krav: true }),
        kol('Lærer', 'laerere', ider('laerere'), { standard: [] }), kol('Romtype', 'romtype', (s, g) => (s ? slaaOpp(g, 'romtyper', s) : undefined))]
};

function lesOverskrifter(type, celler) {
    const kjente = KOLONNER[type], navn = kjente.map(k => k.navn).join(', ');
    const brukt = celler.map(c => {
        const k = kjente.find(x => lav(x.navn) === lav(c));
        if (!k) throw new Avvist('ugyldig', c ? `Kjenner ikke kolonnen «${c}». Kolonnene er: ${navn}.` : `En kolonne mangler overskrift. Kolonnene er: ${navn}.`);
        return k;
    });
    if (new Set(brukt).size < brukt.length) throw new Avvist('ugyldig', 'Samme kolonne står flere ganger.');
    const mangler = kjente.filter(k => k.krav && !brukt.includes(k)).map(k => k.navn);
    if (mangler.length) throw new Avvist('ugyldig', `Mangler ${mangler.length === 1 ? 'kolonnen' : 'kolonnene'} ${mangler.join(', ')} i første rad.`);
    return brukt;
}

/** Setter sammen radene i undervisning: én rad per klasse og fag. Flere klasser i én rad har timene sammen. */
function samleUndervisning(rader) {
    const perNavn = new Map();
    for (const { linje, verdier: v } of rader) {
        const n = lav(v.navn);
        if (!perNavn.has(n)) perNavn.set(n, { linje, verdier: { navn: v.navn, klasser: [], fag: [] } });
        const u = perNavn.get(n).verdier;
        u.klasser = [...new Set([...u.klasser, ...v.klasser])];
        const sammen = v.klasser.length > 1;
        const like = l => l.fag === v.fag && l.timerPerUke === v.timerPerUke && l.romtype === v.romtype
            && l.grupper.every(gr => gr.klasser.length === 1);
        let l = sammen ? null : u.fag.find(like);
        if (!l) {
            l = { fag: v.fag, timerPerUke: v.timerPerUke, ...(v.romtype && { romtype: v.romtype }), grupper: [] };
            u.fag.push(l);
        }
        l.grupper.push({ klasser: v.klasser, laerere: v.laerere });
    }
    return [...perNavn.values()];
}

/** Gir `{ grunnlag, nye, endret, uendret }`, eller kaster Avvist med alle feilene, linje for linje. */
function importer(g, type, tekst, nyId) {
    const [forste, ...resten] = lesTabell(tekst);
    if (!forste) throw new Avvist('ugyldig', 'Det er ingenting å importere.');
    if (resten.length > MAKS_RADER) throw new Avvist('ugyldig', `Kan ha høyst ${MAKS_RADER} rader.`);
    const kolonner = lesOverskrifter(type, forste.celler), detaljer = [];
    if (!resten.length) throw new Avvist('ugyldig', 'Det er ingen rader under overskriftene.');
    const si = (linje, melding) => detaljer.push({ felt: null, linje, melding: `Linje ${linje}: ${melding}` });

    let rader = [];
    for (const { linje, celler } of resten) {
        if (celler.length > kolonner.length && celler.slice(kolonner.length).some(Boolean)) { si(linje, 'Har flere celler enn det er overskrifter.'); continue; }
        const verdier = {};
        let ok = true;
        kolonner.forEach((k, i) => {
            const s = celler[i] ?? '';
            try {
                if (k.krav && !s) throw new Error(`${k.navn} mangler.`);
                verdier[k.felt] = k.tolk(s, g);
            } catch (e) { ok = false; si(linje, e.message); }
        });
        if (ok) rader.push({ linje, verdier });
    }
    if (type === 'undervisning') {
        for (const r of rader) r.verdier.laerere ??= [];
        rader = samleUndervisning(rader);
    }

    const sett = new Map(), tell = { nye: 0, endret: 0, uendret: 0 };
    for (const { linje, verdier } of rader) {
        const n = lav(verdier.navn);
        if (sett.has(n)) { si(linje, `«${verdier.navn}» står også på linje ${sett.get(n)}.`); continue; }
        sett.set(n, linje);
        const gammel = g[type].find(x => lav(x.navn) === n);
        try {
            if (!gammel) {
                const standard = Object.fromEntries(KOLONNER[type].filter(k => k.standard !== undefined).map(k => [k.felt, k.standard]));
                g = G.opprett(g, type, nyId(), { ...standard, ...verdier });
                tell.nye++;
                continue;
            }
            const neste = G.oppdater(g, type, gammel.id, { ...gammel, ...verdier });
            const uten = x => JSON.stringify(Object.entries({ ...x, versjon: 0 }).sort());
            if (uten(neste[type].find(x => x.id === gammel.id)) === uten(gammel)) tell.uendret++;
            else { g = neste; tell.endret++; }
        } catch (e) {
            if (!(e instanceof Avvist)) throw e;
            for (const d of e.ekstra.detaljer ?? [{ melding: e.message }]) si(linje, `«${verdier.navn}»: ${d.melding}`);
        }
    }
    if (detaljer.length) {
        detaljer.sort((a, b) => a.linje - b.linje);
        const vist = detaljer.slice(0, 50);
        if (detaljer.length > 50) vist.push({ felt: null, melding: `… og ${detaljer.length - 50} feil til.` });
        throw new Avvist('ugyldig', 'Ingenting er importert. Rett dette først:', { detaljer: vist });
    }
    return { grunnlag: g, ...tell };
}

module.exports = { importer, lesTabell, KOLONNER };
