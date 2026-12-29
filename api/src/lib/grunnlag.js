/**
 * Ressursene for ett skoleår, og reglene for dem.
 *
 * Ren logikk: ingen lagring og ingen HTTP. Hver endring tar et grunnlag inn og
 * gir et nytt ut, eller kaster Avvist. Grunnlaget som kommer inn, røres ikke.
 */
const { Avvist } = require('./avvist');
const kalender = require('./kalender');

const VANLIG = 'vanlig';
const DAGER = ['man', 'tir', 'ons', 'tor', 'fre', 'lør'];
const MAKS_TIMER_PER_DAG = 15;
const MAKS_ELEMENTER = 1000;

function nyttGrunnlag(skolear) {
    const kl = m => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
    return {
        skolear,
        timerutenett: {
            versjon: 1,
            dager: DAGER.slice(0, 5),
            // Et utgangspunkt skolen retter: 6 timer à 45 minutter fra 08:30, 10 minutter pause.
            timer: Array.from({ length: 6 }, (_, i) => ({ nr: i + 1, fra: kl(510 + i * 55), til: kl(555 + i * 55) }))
        },
        kalender: kalender.nyKalender(skolear),
        romtyper: [{ id: VANLIG, versjon: 1, navn: 'Vanlig klasserom', apenForVanlige: false }],
        fag: [], klasser: [], laerere: [], rom: [], undervisning: []
    };
}

/** Fyller inn det som er kommet til etter at grunnlaget ble laget. */
function oppgrader(g) {
    return g.kalender ? g : { ...g, kalender: kalender.nyKalender(g.skolear) };
}

function gyldigSkolear(s) {
    const m = /^(20\d\d)-(20\d\d)$/.exec(String(s));
    return !!m && Number(m[2]) === Number(m[1]) + 1;
}

// ---------- innlesing: form og grenser, felt for felt. Ukjente felt følger ikke med ----------

class Innleser {
    constructor(data) {
        this.data = data && typeof data === 'object' && !Array.isArray(data) ? data : {};
        this.feil = [];
    }
    si(felt, melding) { this.feil.push({ felt, melding }); }
    tekst(felt) {
        const v = typeof this.data[felt] === 'string' ? this.data[felt].trim().replace(/\s+/g, ' ') : '';
        if (!v) this.si(felt, 'Må fylles ut.');
        else if (v.length > 100) this.si(felt, 'Kan ha høyst 100 tegn.');
        return v;
    }
    heltall(felt, min, maks, data = this.data, navn = felt) {
        const v = data[felt];
        if (!Number.isInteger(v) || v < min || v > maks) this.si(navn, `Må være et helt tall fra ${min} til ${maks}.`);
        return v;
    }
    boolsk(felt) { return this.data[felt] === true; }
    id(felt, data = this.data, navn = felt) {
        const v = data[felt];
        if (typeof v !== 'string' || !v) this.si(navn, 'Må velges.');
        return v;
    }
    liste(felt, data = this.data) {
        const v = data[felt] ?? [];
        if (Array.isArray(v) && v.length <= MAKS_ELEMENTER) return v;
        this.si(felt, 'Må være en liste.');
        return [];
    }
    idListe(felt, data = this.data) {
        return [...new Set(this.liste(felt, data).filter(x => typeof x === 'string' && x))];
    }
}

const LES = {
    romtyper: r => ({ navn: r.tekst('navn'), apenForVanlige: r.boolsk('apenForVanlige') }),
    fag: r => ({ navn: r.tekst('navn'), romtype: r.id('romtype') }),
    klasser: r => ({ navn: r.tekst('navn'), antallElever: r.heltall('antallElever', 1, 500), fag: r.idListe('fag') }),
    rom: r => ({ navn: r.tekst('navn'), kapasitet: r.heltall('kapasitet', 1, 2000), romtype: r.id('romtype'), aktiv: r.boolsk('aktiv') }),
    laerere: r => ({ navn: r.tekst('navn'), maksTimer: r.heltall('maksTimer', 1, 60), kanIkke: lesKanIkke(r) }),
    undervisning: lesUndervisning
};

/**
 * `{ dag }` er hele dagen, `{ dag, timer: [1, 2] }` er enkelttimer. Tidspunkter
 * utenfor rutenettet er lov og teller ikke: de skal ikke gå tapt om rutenettet
 * krympes og utvides igjen.
 */
function lesKanIkke(r) {
    const perDag = new Map();
    for (const k of r.liste('kanIkke')) {
        const hel = k?.timer === undefined;
        const timer = hel ? [] : k.timer;
        if (!DAGER.includes(k?.dag) || perDag.has(k.dag) || !Array.isArray(timer)
            || timer.some(t => !Number.isInteger(t) || t < 1 || t > MAKS_TIMER_PER_DAG)) {
            r.si('kanIkke', 'Inneholder et ugyldig tidspunkt.');
            return [];
        }
        if (hel) perDag.set(k.dag, { dag: k.dag });
        else if (timer.length) perDag.set(k.dag, { dag: k.dag, timer: [...new Set(timer)].sort((a, b) => a - b) });
    }
    return DAGER.filter(d => perDag.has(d)).map(d => perDag.get(d));
}

function lesUndervisning(r) {
    const navn = r.tekst('navn'), klasser = r.idListe('klasser');
    if (!klasser.length) r.si('klasser', 'Velg minst én klasse.');
    const fag = r.liste('fag').map((l, i) => {
        const linje = l && typeof l === 'object' ? l : {}, sted = `fag.${i}`;
        const ut = {
            fag: r.id('fag', linje, sted),
            timerPerUke: r.heltall('timerPerUke', 1, 60, linje, sted),
            grupper: r.liste('grupper', linje).map(g => ({ klasser: r.idListe('klasser', g ?? {}), laerere: r.idListe('laerere', g ?? {}) }))
        };
        if (typeof linje.romtype === 'string' && linje.romtype) ut.romtype = linje.romtype;
        const storrelser = ut.grupper.map(g => g.klasser.length);
        if (!storrelser.length || storrelser.includes(0)) r.si(sted, 'Må gjelde minst én klasse.');
        else if (storrelser.length > 1 && storrelser.some(n => n > 1)) {
            r.si(sted, 'Klassene må ha timene enten alle sammen eller hver for seg. Skal bare noen være sammen, sett opp faget på to linjer.');
        }
        return ut;
    });
    return { navn, klasser, fag };
}

function lesRutenett(r) {
    const dager = DAGER.filter(d => r.liste('dager').includes(d));
    if (!dager.length) r.si('dager', 'Velg minst én dag.');
    const inn = r.liste('timer');
    if (!inn.length || inn.length > MAKS_TIMER_PER_DAG) r.si('timer', `Må ha fra 1 til ${MAKS_TIMER_PER_DAG} timer.`);
    const kl = /^([01]\d|2[0-3]):[0-5]\d$/;
    let forrige = '';
    const timer = inn.slice(0, MAKS_TIMER_PER_DAG).map((t, i) => {
        const fra = String(t?.fra ?? ''), til = String(t?.til ?? '');
        if (!kl.test(fra) || !kl.test(til)) r.si(`timer.${i}`, `Time ${i + 1} mangler klokkeslett.`);
        else if (fra >= til) r.si(`timer.${i}`, `Time ${i + 1} må slutte etter at den starter.`);
        else if (fra < forrige) r.si(`timer.${i}`, `Time ${i + 1} starter før time ${i} er ferdig.`);
        forrige = til;
        return { nr: i + 1, fra, til };
    });
    return { dager, timer };
}

function lesKalender(r, { min, maks }) {
    const iAaret = d => kalender.gyldigDato(d) && d >= min && d <= maks;
    const { start, slutt } = r.data;
    if (!iAaret(start)) r.si('start', 'Må være en dato i skoleåret.');
    if (!iAaret(slutt)) r.si('slutt', 'Må være en dato i skoleåret.');
    else if (iAaret(start) && slutt <= start) r.si('slutt', 'Må være etter første skoledag.');
    const stengt = r.liste('stengt').map((s, i) => {
        const inn = new Innleser(s), arsak = inn.tekst('arsak'), { fra, til } = inn.data;
        if (inn.feil.length) r.si(`stengt.${i}`, `Årsak: ${inn.feil[0].melding}`);
        if (!iAaret(fra) || !iAaret(til)) r.si(`stengt.${i}`, 'Fra og til må være datoer i skoleåret.');
        else if (til < fra) r.si(`stengt.${i}`, 'Siste dag må være etter første dag.');
        return { fra, til, arsak };
    });
    return { start, slutt, stengt: stengt.sort((a, b) => (`${a.fra}${a.til}` < `${b.fra}${b.til}` ? -1 : 1)) };
}

// ---------- kryssjekker: det som avhenger av andre elementer ----------

const finn = (g, type, id) => g[type].find(x => x.id === id);

function kryssjekk(g) {
    const feil = [];
    const si = (type, x, felt, melding) => feil.push({ type, id: x.id, felt, melding });

    for (const type of Object.keys(LES)) {
        const sett = new Map();
        for (const x of g[type]) {
            const n = x.navn.toLocaleLowerCase('nb');
            if (sett.has(n)) {
                for (const y of [x, sett.get(n)]) si(type, y, 'navn', `Navnet «${x.navn}» er allerede i bruk.`);
            } else sett.set(n, x);
        }
    }
    for (const type of ['fag', 'rom']) for (const x of g[type]) {
        if (!finn(g, 'romtyper', x.romtype)) si(type, x, 'romtype', 'Romtypen finnes ikke lenger.');
    }
    for (const k of g.klasser) if (k.fag.some(f => !finn(g, 'fag', f))) si('klasser', k, 'fag', 'Et av fagene finnes ikke lenger.');

    const dekket = new Map(); // klasse og fag → undervisningen som har dem
    for (const u of g.undervisning) {
        if (u.klasser.some(k => !finn(g, 'klasser', k))) si('undervisning', u, 'klasser', 'En av klassene finnes ikke lenger.');
        const iDenne = new Set();
        u.fag.forEach((l, i) => {
            const sted = `fag.${i}`, fag = finn(g, 'fag', l.fag);
            if (!fag) return si('undervisning', u, sted, 'Faget finnes ikke lenger.');
            const romtype = l.romtype || fag.romtype;
            if (!finn(g, 'romtyper', romtype)) si('undervisning', u, sted, 'Romtypen finnes ikke lenger.');
            for (const gr of l.grupper) {
                if (gr.laerere.some(x => !finn(g, 'laerere', x))) si('undervisning', u, sted, 'En av lærerne finnes ikke lenger.');
                for (const id of gr.klasser) {
                    const k = finn(g, 'klasser', id);
                    if (!k) continue; // meldt over
                    if (!u.klasser.includes(id)) si('undervisning', u, sted, `${k.navn} er ikke med i undervisningen.`);
                    if (!k.fag.includes(l.fag)) si('undervisning', u, sted, `${k.navn} har ikke ${fag.navn} blant fagene sine.`);
                    const n = `${id} ${l.fag}`, her = `${n} ${romtype}`, annen = dekket.get(n);
                    if (annen && annen !== u) si('undervisning', u, sted, `${k.navn} har allerede ${fag.navn} i undervisningen «${annen.navn}».`);
                    else if (iDenne.has(her)) si('undervisning', u, sted, `${k.navn} har ${fag.navn} to ganger i samme romtype.`);
                    dekket.set(n, annen || u);
                    iDenne.add(her);
                }
            }
        });
    }
    return feil;
}

/** Hvem som bruker et element, som tekst. Tom liste betyr at det kan slettes. */
function brukesAv(g, type, id) {
    const i = (t, test) => g[t].filter(test).map(x => `«${x.navn}»`);
    const linje = test => i('undervisning', u => u.fag.some(test));
    switch (type) {
        case 'romtyper': return [...i('fag', x => x.romtype === id), ...i('rom', x => x.romtype === id), ...linje(l => l.romtype === id)];
        case 'fag': return [...i('klasser', k => k.fag.includes(id)), ...linje(l => l.fag === id)];
        case 'klasser': return i('undervisning', u => u.klasser.includes(id));
        case 'laerere': return linje(l => l.grupper.some(gr => gr.laerere.includes(id)));
        default: return [];
    }
}

// ---------- endringer ----------

const typeFinnes = type => Object.hasOwn(LES, type);

function les(leser, data) {
    const r = new Innleser(data);
    const verdi = leser(r);
    if (r.feil.length) throw new Avvist('ugyldig', 'Noe må rettes før du kan lagre.', { detaljer: r.feil });
    return verdi;
}

/** Slipper bare gjennom en endring som ikke lager nye feil, verken i elementet eller i andre. */
function godta(gammelt, nytt, type, id) {
    const nokkel = f => JSON.stringify(f);
    const fantes = new Set(kryssjekk(gammelt).map(nokkel));
    const nye = kryssjekk(nytt).filter(f => (f.type === type && f.id === id) || !fantes.has(nokkel(f)));
    if (nye.length) {
        // Er det feil i det brukeren holder på med, er det den som skal rettes. Ellers
        // er det et annet element som ikke lenger stemmer, og da må det navngis.
        const egne = nye.filter(f => f.type === type && f.id === id);
        const detaljer = egne.length
            ? egne.map(f => ({ felt: f.felt, melding: f.melding }))
            : nye.map(f => ({ felt: null, melding: `«${finn(nytt, f.type, f.id).navn}»: ${f.melding}` }));
        const unike = [...new Map(detaljer.map(d => [nokkel(d), d])).values()];
        throw new Avvist('ugyldig', 'Noe må rettes før du kan lagre.', { detaljer: unike });
    }
    return nytt;
}

function sjekkVersjon(gjeldende, versjon) {
    if (gjeldende.versjon !== versjon) {
        throw new Avvist('konflikt', 'Noen andre har endret dette etter at du åpnet det.', { gjeldende });
    }
}

function hent(g, type, id) {
    const x = finn(g, type, id);
    if (!x) throw new Avvist('finnesIkke', 'Dette finnes ikke lenger. Noen andre kan ha slettet det.');
    return x;
}

function opprett(g, type, id, data) {
    if (g[type].length >= MAKS_ELEMENTER) throw new Avvist('ugyldig', `Det kan være høyst ${MAKS_ELEMENTER} av hver ressurs.`);
    const x = { id, versjon: 1, ...les(LES[type], data) };
    return godta(g, { ...g, [type]: [...g[type], x] }, type, id);
}

function oppdater(g, type, id, data) {
    const gammel = hent(g, type, id);
    const verdier = les(LES[type], data);
    sjekkVersjon(gammel, data.versjon);
    const x = { id, versjon: gammel.versjon + 1, ...verdier };
    if (id === VANLIG && type === 'romtyper') x.apenForVanlige = false; // gir ikke mening her
    return godta(g, { ...g, [type]: g[type].map(y => (y.id === id ? x : y)) }, type, id);
}

function slett(g, type, id, versjon) {
    const x = hent(g, type, id);
    sjekkVersjon(x, versjon);
    if (type === 'romtyper' && id === VANLIG) throw new Avvist('iBruk', 'Romtypen for vanlige klasserom kan ikke slettes.');
    const bruk = [...new Set(brukesAv(g, type, id))];
    if (bruk.length) {
        const vist = bruk.slice(0, 5).join(', ') + (bruk.length > 5 ? ` og ${bruk.length - 5} til` : '');
        throw new Avvist('iBruk', `«${x.navn}» kan ikke slettes, fordi det brukes av ${vist}.`);
    }
    return { ...g, [type]: g[type].filter(y => y.id !== id) };
}

function settRutenett(g, data) {
    const verdier = les(lesRutenett, data);
    sjekkVersjon(g.timerutenett, data.versjon);
    return { ...g, timerutenett: { versjon: g.timerutenett.versjon + 1, ...verdier } };
}

function settKalender(g, data) {
    const verdier = les(r => lesKalender(r, kalender.grenser(g.skolear)), data);
    sjekkVersjon(g.kalender, data.versjon);
    return { ...g, kalender: { versjon: g.kalender.versjon + 1, ...verdier } };
}

module.exports = {
    VANLIG, DAGER, TYPER: Object.keys(LES), typeFinnes, gyldigSkolear, nyttGrunnlag, oppgrader,
    opprett, oppdater, slett, settRutenett, settKalender, kryssjekk
};
