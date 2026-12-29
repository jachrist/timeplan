/**
 * Hvordan hver ressurs vises og redigeres.
 *
 * `kolonner` er tabellen. Når to utgaver skal sammenlignes, brukes de sammen med
 * `detaljer`, slik at alt som kan være ulikt, også vises.
 * `felt` er skjemaet. Hvert felt gir `{ node, les }`, der `les` gir verdien som
 * skal lagres. Reglene står i API-et (api/src/lib/grunnlag.js), ikke her.
 */
import { h } from './dom.js';
import { undervisningsfelt } from './undervisning.js';

export const VANLIG = 'vanlig';
export const DAGNAVN = { man: 'Mandag', tir: 'Tirsdag', ons: 'Onsdag', tor: 'Torsdag', fre: 'Fredag', lør: 'Lørdag' };

export const navnPaa = (g, type, id) => g[type].find(x => x.id === id)?.navn ?? '(slettet)';
export const sortert = liste => [...liste].sort((a, b) => a.navn.localeCompare(b.navn, 'nb', { numeric: true }));
const navneliste = (g, type, ider) => sortert(ider.map(id => ({ navn: navnPaa(g, type, id) }))).map(x => x.navn).join(', ') || '–';
const jaNei = v => (v ? 'Ja' : 'Nei');

/** Timer pr. uke for en klasse eller lærer, ut fra undervisningen. */
function sumTimer(g, treff) {
    return g.undervisning.flatMap(u => u.fag).reduce((s, l) => s + l.timerPerUke * l.grupper.filter(treff).length, 0);
}
const tidspunkter = g => g.timerutenett.dager.length * g.timerutenett.timer.length;

function kanIkkeTekst(kanIkke) {
    return kanIkke.map(k => DAGNAVN[k.dag] + (k.timer ? ` time ${k.timer.join(', ')}` : '')).join('; ') || '–';
}

// ---------- felt ----------

let teller = 0;
/** Ledetekst, kontroll og plass til feilmelding, koblet sammen for skjermlesere. */
function ramme(ledetekst, kontroll, hjelp) {
    const id = `felt-${++teller}`;
    kontroll.id = id;
    if (hjelp) kontroll.setAttribute('aria-describedby', `${id}-hjelp`);
    return h('div', { class: 'felt' }, h('label', { for: id }, ledetekst), kontroll, hjelp && h('small', { id: `${id}-hjelp` }, hjelp));
}
const gruppefelt = (ledetekst, ...barn) => h('fieldset', { class: 'felt' }, h('legend', {}, ledetekst), ...barn);

const tekst = (navn, ledetekst, hjelp) => (g, x) => {
    const inn = h('input', { type: 'text', value: x[navn] ?? '', maxlength: 100, autocomplete: 'off' });
    return { navn, node: ramme(ledetekst, inn, hjelp), les: () => inn.value };
};
const tall = (navn, ledetekst, hjelp) => (g, x) => {
    const inn = h('input', { type: 'number', min: 1, step: 1, value: x[navn] ?? '' });
    return { navn, node: ramme(ledetekst, inn, hjelp), les: () => (inn.value === '' ? null : Number(inn.value)) };
};
const kryss = (navn, ledetekst, standard, skjul = () => false) => (g, x) => {
    const inn = h('input', { type: 'checkbox', checked: x[navn] ?? standard });
    return { navn, node: h('div', { class: 'felt', hidden: skjul(x) }, h('label', { class: 'kryss' }, inn, ledetekst)), les: () => inn.checked };
};
const valg = (navn, ledetekst, type, standard) => (g, x) => {
    const inn = h('select', { value: x[navn] ?? standard }, sortert(g[type]).map(o => h('option', { value: o.id }, o.navn)));
    return { navn, node: ramme(ledetekst, inn), les: () => inn.value };
};
const flervalg = (navn, ledetekst, type, tomt) => (g, x) => {
    const bokser = sortert(g[type]).map(o => h('input', { type: 'checkbox', value: o.id, checked: x[navn]?.includes(o.id) }));
    const node = gruppefelt(ledetekst, bokser.length
        ? h('div', { class: 'valgliste' }, bokser.map(b => h('label', { class: 'kryss' }, b, navnPaa(g, type, b.value))))
        : h('p', { class: 'dempet' }, tomt));
    return { navn, node, les: () => bokser.filter(b => b.checked).map(b => b.value) };
};

/** Rutenett der kryss betyr «kan ikke». Tidspunkter utenfor rutenettet beholdes urørt. */
function kanIkkeFelt(g, x) {
    const { dager, timer } = g.timerutenett;
    const fra = Object.fromEntries((x.kanIkke ?? []).map(k => [k.dag, k]));
    const hele = {}, enkelt = {};
    for (const d of dager) {
        hele[d] = h('input', { type: 'checkbox', checked: !!fra[d] && !fra[d].timer, 'aria-label': `Hele ${DAGNAVN[d].toLowerCase()}`, onchange: () => laas(d) });
        enkelt[d] = timer.map(t => h('input', { type: 'checkbox', checked: !!fra[d]?.timer?.includes(t.nr), 'aria-label': `${DAGNAVN[d]} time ${t.nr}` }));
    }
    const laas = d => enkelt[d].forEach(b => { b.disabled = hele[d].checked; });
    dager.forEach(laas);
    const rad = (navn, celler) => h('tr', {}, h('th', { scope: 'row' }, navn), celler.map(c => h('td', {}, c)));
    const node = gruppefelt('Kan ikke undervise',
        h('table', { class: 'rutenett' },
            h('thead', {}, h('tr', {}, h('td'), dager.map(d => h('th', { scope: 'col' }, DAGNAVN[d].slice(0, 3))))),
            h('tbody', {}, rad('Hele dagen', dager.map(d => hele[d])), timer.map((t, i) => rad(`${t.nr}. time`, dager.map(d => enkelt[d][i]))))),
        h('small', {}, 'Ikke skriv årsaken noe sted. Løsningen trenger bare tidspunktene.'));
    const les = () => {
        const ut = (x.kanIkke ?? []).filter(k => !dager.includes(k.dag));
        for (const d of dager) {
            if (hele[d].checked) { ut.push({ dag: d }); continue; }
            const utenfor = (fra[d]?.timer ?? []).filter(nr => nr > timer.length);
            const valgte = [...timer.filter((t, i) => enkelt[d][i].checked).map(t => t.nr), ...utenfor];
            if (valgte.length) ut.push({ dag: d, timer: valgte });
        }
        return ut;
    };
    return { navn: 'kanIkke', node, les };
}

// ---------- ressursene, i den rekkefølgen de bør registreres ----------

export const TYPER = {
    romtyper: {
        fane: 'Romtyper', en: 'romtype', ny: 'Ny romtype',
        hjelp: 'For fag som trenger et spesielt rom. Trenger et fag ett bestemt rom, gi rommet sin egen type.',
        kolonner: [['Navn', (g, x) => x.navn], ['Åpen for vanlige timer', (g, x) => (x.id === VANLIG ? '–' : jaNei(x.apenForVanlige))],
            ['Antall rom', (g, x) => g.rom.filter(r => r.romtype === x.id).length]],
        felt: [tekst('navn', 'Navn'), kryss('apenForVanlige', 'Kan også brukes til vanlige timer', false, x => x.id === VANLIG)]
    },
    rom: {
        fane: 'Rom', en: 'rom', ny: 'Nytt rom',
        kolonner: [['Navn', (g, x) => x.navn], ['Plasser', (g, x) => x.kapasitet], ['Romtype', (g, x) => navnPaa(g, 'romtyper', x.romtype)],
            ['I bruk', (g, x) => jaNei(x.aktiv)]],
        felt: [tekst('navn', 'Navn'), tall('kapasitet', 'Plasser'), valg('romtype', 'Romtype', 'romtyper', VANLIG),
            kryss('aktiv', 'Rommet kan brukes i timeplanen', true)]
    },
    fag: {
        fane: 'Fag', en: 'fag', ny: 'Nytt fag',
        kolonner: [['Navn', (g, x) => x.navn], ['Romtype', (g, x) => navnPaa(g, 'romtyper', x.romtype)]],
        felt: [tekst('navn', 'Navn'), valg('romtype', 'Romtype faget trenger', 'romtyper', VANLIG)]
    },
    klasser: {
        fane: 'Klasser', en: 'klasse', ny: 'Ny klasse',
        kolonner: [['Navn', (g, x) => x.navn], ['Elever', (g, x) => x.antallElever], ['Fag', (g, x) => navneliste(g, 'fag', x.fag)],
            ['Timer pr. uke', (g, x) => `${sumTimer(g, gr => gr.klasser.includes(x.id))} av ${tidspunkter(g)}`]],
        felt: [tekst('navn', 'Navn'), tall('antallElever', 'Antall elever'), flervalg('fag', 'Fag klassen skal ha', 'fag', 'Registrer fag først.')]
    },
    laerere: {
        fane: 'Lærere', en: 'lærer', ny: 'Ny lærer',
        kolonner: [['Navn', (g, x) => x.navn], ['Timer pr. uke', (g, x) => `${sumTimer(g, gr => gr.laerere.includes(x.id))} av høyst ${x.maksTimer}`],
            ['Kan ikke', (g, x) => kanIkkeTekst(x.kanIkke)]],
        felt: [tekst('navn', 'Navn eller initialer'), tall('maksTimer', 'Høyeste antall timer pr. uke'), kanIkkeFelt]
    },
    undervisning: {
        fane: 'Undervisning', en: 'undervisning', ny: 'Ny undervisning',
        hjelp: 'Hvilke klasser som har hvilke fag, hvor mange timer pr. uke, og hvem som underviser.',
        kolonner: [['Navn', (g, x) => x.navn], ['Klasser', (g, x) => navneliste(g, 'klasser', x.klasser)],
            ['Fag og timer pr. uke', (g, x) => x.fag.map(l => `${navnPaa(g, 'fag', l.fag)} ${l.timerPerUke}`
                + (l.romtype ? ` (${navnPaa(g, 'romtyper', l.romtype)})` : '') + (l.grupper[0].klasser.length > 1 ? ' (sammen)' : '')
                + (x.fag.some(m => m !== l && m.fag === l.fag) ? ` for ${navneliste(g, 'klasser', l.grupper.flatMap(gr => gr.klasser))}` : '')).join(', ') || '–'],
            ['Uten lærer', (g, x) => x.fag.flatMap(l => l.grupper.filter(gr => !gr.laerere.length)
                .map(gr => `${navneliste(g, 'klasser', gr.klasser)} ${navnPaa(g, 'fag', l.fag)}`)).join('; ') || '–'],
            ['Lærere', (g, x) => navneliste(g, 'laerere', [...new Set(x.fag.flatMap(l => l.grupper.flatMap(gr => gr.laerere)))])]],
        detaljer: [['Hvem underviser', (g, x) => x.fag.flatMap(l => l.grupper.map(gr => `${navneliste(g, 'klasser', gr.klasser)} `
            + `${navnPaa(g, 'fag', l.fag)}: ${navneliste(g, 'laerere', gr.laerere)}`)).join('; ') || '–']],
        felt: [tekst('navn', 'Navn', 'For eksempel «10. trinn».'), undervisningsfelt]
    }
};
