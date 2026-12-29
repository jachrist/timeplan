/**
 * Forhåndskontrollen: kan grunnlaget gå opp i en timeplan?
 *
 * `feil` betyr at en gyldig plan er umulig. Det er bare brudd på nødvendige
 * vilkår, så ingen feil er ikke et løfte om at en plan finnes. En skole som har
 * en løsning, skal aldri få feil: det prøves mot uttømmende søk i testene.
 * `advarsel` er noe som trolig ikke er ment, eller som gir en dårligere plan.
 */
const { VANLIG } = require('./grunnlag');
const kalender = require('./kalender');

const timer = n => `${n} ${n === 1 ? 'time' : 'timer'}`;

/** Alle timene som skal plasseres, én post per gruppe og fag. */
function grupper(g) {
    const finn = (type, id) => g[type].find(x => x.id === id);
    return g.undervisning.flatMap(u => u.fag.flatMap(l => l.grupper.map(gr => {
        const klasser = gr.klasser.map(id => finn('klasser', id)), fag = finn('fag', l.fag);
        return {
            undervisning: u, fag, klasser, laerere: gr.laerere.map(id => finn('laerere', id)), timer: l.timerPerUke,
            romtype: finn('romtyper', l.romtype || fag.romtype), elever: klasser.reduce((s, k) => s + k.antallElever, 0)
        };
    })));
}

function kontroller(g) {
    const ut = [];
    const si = (alvor, regel, type, x, melding) => ut.push({ alvor, regel, type, id: x?.id ?? null, melding });
    const { dager, timer: okter } = g.timerutenett, T = dager.length * okter.length;
    const alle = grupper(g);
    const sum = liste => liste.reduce((s, x) => s + x.timer, 0);

    /** Tidspunktene alle disse lærerne kan, som «dag nr». */
    const ledige = laerere => dager.flatMap(d => okter.map(o => [d, o.nr])).filter(([d, nr]) =>
        !laerere.some(l => l.kanIkke.some(k => k.dag === d && (!k.timer || k.timer.includes(nr)))));

    if (!alle.length) si('advarsel', 'tomt', 'undervisning', null, 'Ingen undervisning er registrert ennå.');
    if (!kalender.oversikt(g).antall) si('advarsel', 'kalender', 'kalender', null, 'Kalenderen har ingen skoledager.');

    // ---------- klasser ----------
    for (const k of g.klasser) {
        const mine = alle.filter(x => x.klasser.includes(k)), n = sum(mine);
        if (n > T) si('feil', 'klassetimer', 'klasser', k, `${k.navn} har ${timer(n)} pr. uke, men uka har bare ${T}.`);
        const mangler = k.fag.filter(f => !mine.some(x => x.fag.id === f)).map(id => g.fag.find(f => f.id === id).navn);
        if (mangler.length) si('advarsel', 'udekketFag', 'klasser', k, `${k.navn} skal ha ${mangler.join(', ')}, men ingen undervisning dekker det.`);

        for (const fag of new Set(mine.map(x => x.fag))) {
            const iFaget = mine.filter(x => x.fag === fag), antall = sum(iFaget);
            const mulige = new Set(iFaget.flatMap(x => ledige(x.laerere).map(([d]) => d))).size;
            if (mulige && antall > mulige) {
                si('advarsel', 'sammeDag', 'klasser', k, `${k.navn} har ${timer(antall)} ${fag.navn} pr. uke, men bare ${mulige} mulige dager. Faget må ligge flere ganger samme dag.`);
            }
        }
    }

    // ---------- lærere ----------
    for (const l of g.laerere) {
        const n = sum(alle.filter(x => x.laerere.includes(l))), kan = ledige([l]).length;
        if (n > l.maksTimer) si('feil', 'laerertimer', 'laerere', l, `${l.navn} er satt opp med ${timer(n)}, men har høyst ${l.maksTimer}.`);
        if (n > kan) si('feil', 'laerertid', 'laerere', l, `${l.navn} er satt opp med ${timer(n)}, men kan bare på ${kan} av tidspunktene i uka.`);
    }
    for (const x of alle) {
        const hvem = `${x.klasser.map(k => k.navn).join(' og ')} i ${x.fag.navn}`;
        if (!x.laerere.length) si('advarsel', 'utenLaerer', 'undervisning', x.undervisning, `${hvem} har ingen lærer.`);
        if (x.laerere.length > 1) {
            const felles = ledige(x.laerere).length;
            if (x.timer > felles) {
                si('feil', 'fellestid', 'undervisning', x.undervisning, `${hvem}: ${x.laerere.map(l => l.navn).join(' og ')} skal ha ${timer(x.timer)} sammen, men har bare ${felles} felles tidspunkt${felles === 1 ? '' : 'er'}.`);
            }
        }
    }

    // ---------- rom ----------
    const rom = g.rom.filter(r => r.aktiv);
    const kanBrukes = romtype => rom.filter(r => r.romtype === romtype.id
        || (romtype.id === VANLIG && g.romtyper.some(t => t.id === r.romtype && t.apenForVanlige)));
    const plassert = [];
    for (const x of alle) {
        const storst = Math.max(0, ...kanBrukes(x.romtype).map(r => r.kapasitet));
        if (storst >= x.elever) { plassert.push(x); continue; }
        const hvem = `${x.klasser.map(k => k.navn).join(' og ')} (${x.elever} elever) i ${x.fag.navn}`;
        si('feil', 'romstorrelse', 'undervisning', x.undervisning, storst
            ? `${hvem} trenger romtypen ${x.romtype.navn}, men det største rommet har ${storst} plasser.`
            : `${hvem} trenger romtypen ${x.romtype.navn}, men ingen slike rom er i bruk.`);
    }
    romtimer(g, plassert, rom, T).forEach(f => si('feil', 'romtimer', 'rom', null, f));
    return ut;
}

/**
 * Er det nok romtimer? For hver romtype og hver gruppestørrelse: grupper fra
 * denne størrelsen og oppover kan bare bruke rom som er minst like store.
 * Meldes høyst én gang per romtype, for den størrelsen der det mangler mest.
 */
function romtimer(g, plassert, rom, T) {
    /** Timer det er behov for minus timer rommene har, for grupper på minst `min` elever i én romtype. */
    const regnestykke = (type, min) => ({
        behov: plassert.filter(x => x.romtype.id === type && x.elever >= min).reduce((s, x) => s + x.timer, 0),
        rom: rom.filter(r => r.romtype === type && r.kapasitet >= min).length
    });
    const verst = liste => liste.reduce((a, b) => (b.mangler > a.mangler ? b : a), { mangler: 0 });
    const storrelser = type => [...new Set(plassert.filter(x => x.romtype.id === type).map(x => x.elever))];

    return g.romtyper.flatMap(t => {
        const v = verst(storrelser(t.id).map(min => {
            const { behov, rom: antall } = regnestykke(t.id, min);
            let sumBehov = behov, sumRom = antall;
            const typer = [t.navn];
            // Vanlige timer kan også bruke åpne romtyper, men der må de dele med fagene som krever dem.
            if (t.id === VANLIG) for (const u of g.romtyper.filter(r => r.apenForVanlige && r.id !== VANLIG)) {
                const valg = [min, ...storrelser(u.id).filter(s => s < min)].map(s => regnestykke(u.id, s));
                const b = valg.reduce((a, c) => (c.behov - c.rom * T > a.behov - a.rom * T ? c : a));
                sumBehov += b.behov; sumRom += b.rom;
                if (b.rom || b.behov) typer.push(u.navn);
            }
            return { min, typer, behov: sumBehov, har: sumRom * T, antall: sumRom, mangler: sumBehov - sumRom * T };
        }));
        if (!v.mangler) return [];
        const minste = Math.min(...storrelser(t.id));
        const hvem = v.min > minste ? `Grupper med minst ${v.min} elever` : 'Fagene';
        const hvor = v.typer.length > 1 ? `romtypene ${v.typer.join(' og ')} til sammen` : `romtypen ${t.navn}`;
        const plass = v.antall === 1 ? 'det ene rommet som er stort nok, har' : `de ${v.antall} rommene som er store nok, har`;
        return [`${hvem} trenger ${timer(v.behov)} pr. uke i ${hvor}, men ${plass} bare ${v.har}.`];
    });
}

module.exports = { kontroller, grupper };
