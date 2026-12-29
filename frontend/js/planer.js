/** Siden for planer: start løseren, følg den, og sammenlign planene den har laget. */
import { h, el } from './dom.js';
import { kall } from './api.js';
import { visTopp } from './topp.js';
import { visDialog, visFeil, feilrute, dialog } from './dialog.js';
import { forsteAar, huskAar } from './aar.js';

const innhold = el('innhold');
const SPOR_HVERT_MS = 2000;
const STATUS = { ferdig: 'Ferdig', utenPlan: 'Fant ingen gyldig plan', feilet: 'Feilet', avbrutt: 'Avbrutt' };
const LENGDER = [['kort', 'Kort: for å se om det går opp'], ['vanlig', 'Vanlig'], ['lang', 'Lang: for den endelige planen']];
let skolear, kjoringer = [], stopp = null;

const sti = (...deler) => ['skolear', skolear, 'kjoringer', ...deler].map(encodeURIComponent).join('/');
const erAktiv = k => k.status === 'venter' || k.status === 'kjorer';
const tid = new Intl.DateTimeFormat('nb', { dateStyle: 'medium', timeStyle: 'short' });
const tall = (n, desimaler = 0) => n.toLocaleString('nb', { minimumFractionDigits: desimaler, maximumFractionDigits: desimaler });
const pst = n => `${tall(100 * n)} %`;

const aktivBoks = h('div'), listeBoks = h('div'), melding = h('p', { id: 'melding', role: 'status' });

// ---------- den som regner nå ----------

let vist = null; // delene av framdriftsvisningen, så den kan oppdateres uten å tegnes på nytt
function visAktiv(k) {
    if (!k) { vist = null; aktivBoks.replaceChildren(startskjema()); return; }
    if (vist?.id !== k.id) {
        vist = { id: k.id, tekst: h('p', { role: 'status' }), maaler: h('progress', { max: 100, 'aria-label': 'Framdrift' }) };
        aktivBoks.replaceChildren(h('section', { 'aria-label': 'Lager timeplan' }, h('h2', {}, 'Lager timeplan'), vist.tekst, vist.maaler,
            h('div', { class: 'knapper' }, h('button', { type: 'button', onclick: () => utfor(() => kall(sti(k.id, 'avbryt'), { metode: 'POST' })) }, 'Avbryt')),
            h('p', { class: 'dempet' }, 'Du kan lukke siden. Planen blir laget uansett.')));
    }
    const f = k.framdrift;
    const tekst = k.status === 'venter' ? 'Venter på å starte …'
        : `${f?.gyldig ? 'Har funnet en gyldig plan, og gjør den bedre.' : 'Leter etter en gyldig plan.'}${f?.runde > 1 ? ` Forsøk ${f.runde} av ${f.runder}.` : ''}`;
    if (vist.tekst.textContent !== tekst) vist.tekst.textContent = tekst; // bare endringer leses opp
    if (f) vist.maaler.value = 100 * f.andel; else vist.maaler.removeAttribute('value');
}

function startskjema() {
    const lengde = h('select', { id: 'lengde', value: 'vanlig' }, LENGDER.map(([v, t]) => h('option', { value: v }, t)));
    const knapp = h('button', { type: 'submit', class: 'hoved' }, 'Lag timeplan');
    const skjema = h('form', {
        onsubmit: async e => {
            e.preventDefault();
            knapp.disabled = true;
            try {
                await kall(sti(), { metode: 'POST', innhold: { lengde: lengde.value } });
                melding.textContent = '';
                await oppdater();
            } catch (feil) {
                visFeil(skjema, feil);
                if (feil.data?.kode === 'konflikt') await oppdater();
            } finally {
                knapp.disabled = false;
            }
        }
    }, feilrute(), h('div', { class: 'verktoy' }, h('label', { for: 'lengde' }, 'Regnetid'), lengde, knapp),
    h('p', { class: 'dempet' }, 'Hver kjøring gir en ny plan. Lag gjerne flere, og sammenlign dem. ', h('a', { href: '/#kontroll' }, 'Se kontrollen'), ' først, så slipper du å vente forgjeves.'));
    return skjema;
}

// ---------- de som er ferdige ----------

const KOLONNER = [
    ['Rom i bruk', m => `${m.romIBruk} (minst ${m.romMinst})`, 'Antall rom planen trenger, og det laveste antallet som kan være mulig'],
    ['Romsbruk', m => pst(m.romsbruk), 'Hvor stor del av uka rommene som er i bruk, er opptatt'],
    ['Setefylling', m => pst(m.setefylling), 'Hvor stor del av plassene i rommene som er fylt'],
    ['Hull, klasser', m => tall(m.klassehull), 'Ledige timer midt i dagen, alle klasser til sammen'],
    ['Hull, lærere', m => tall(m.laererhull), 'Ledige timer midt i dagen, alle lærere til sammen'],
    ['Fag to ganger samme dag', m => tall(m.sammeDag), 'Hvor ofte en klasse har samme fag flere ganger en dag'],
    ['Rom per klasse', m => tall(m.romPerKlasse, 1), 'Hvor mange ulike vanlige klasserom en klasse er innom, i snitt']
];

function visListe(liste) {
    if (!liste.length) { listeBoks.replaceChildren(h('p', {}, 'Ingen planer er laget ennå.')); return; }
    const slettknapp = k => h('button', { type: 'button', 'aria-label': `Slett ${tid.format(new Date(k.bestilt))}`, onclick: () => slett(k) }, 'Slett');
    const rad = k => h('tr', {}, h('th', { scope: 'row' }, tid.format(new Date(k.bestilt))),
        k.maaltall
            ? [h('td', {}, STATUS[k.status], h('small', {}, ` (gyldig etter ${tall(k.gyldigEtterMs / 1000, 1)} s)`)), KOLONNER.map(([, vis]) => h('td', { class: 'tall' }, vis(k.maaltall)))]
            : h('td', { colspan: KOLONNER.length + 1 }, STATUS[k.status], k.feil && `: ${k.feil}`, k.brudd && forklaring(k.brudd)),
        h('td', { class: 'handlinger' }, slettknapp(k)));
    listeBoks.replaceChildren(h('section', { 'aria-label': 'Planer' }, h('h2', {}, 'Planer'), h('div', { class: 'rulle' }, h('table', { class: 'liste' },
        h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Bestilt'), h('th', { scope: 'col' }, 'Status'),
            KOLONNER.map(([navn, , hjelp]) => h('th', { scope: 'col', class: 'tall', title: hjelp }, navn)), h('th', { scope: 'col' }, h('span', { class: 'skjult' }, 'Handlinger')))),
        h('tbody', {}, liste.map(rad)))),
    h('details', {}, h('summary', {}, 'Hva betyr tallene?'), h('dl', {}, KOLONNER.map(([navn, , hjelp]) => [h('dt', {}, navn), h('dd', {}, `${hjelp}.`)])))));
}
function forklaring(brudd) {
    const vis = brudd.slice(0, 20);
    return h('details', {}, h('summary', {}, `${brudd.length} ting gikk ikke opp`), h('ul', {}, vis.map(b => h('li', {}, b)), brudd.length > vis.length && h('li', {}, `… og ${brudd.length - vis.length} til`)),
        h('p', {}, 'Dette er det beste forsøket. Det beviser ikke at en plan er umulig: prøv en lengre regnetid, eller gi mer rom der det er trangt.'));
}

function slett(k) {
    visDialog('Slette planen?', h('p', {}, `Planen fra ${tid.format(new Date(k.bestilt))} blir slettet.`), 'Slett', async () => {
        await kall(sti(k.id), { metode: 'DELETE' });
        dialog.close();
        melding.textContent = 'Slettet planen.';
        await oppdater();
    });
}

// ---------- hent og følg ----------

async function utfor(fn) {
    try {
        await fn();
        await oppdater();
    } catch (e) {
        melding.textContent = e.message;
    }
}

let sistListe = '';
async function oppdater() {
    clearTimeout(stopp);
    const aar = skolear, nye = await kall(sti());
    if (aar !== skolear) return; // byttet år imens
    const foer = kjoringer.find(erAktiv);
    kjoringer = nye;
    const aktiv = kjoringer.find(erAktiv), ferdige = kjoringer.filter(k => !erAktiv(k));
    if (aktiv || foer || !aktivBoks.hasChildNodes()) visAktiv(aktiv);
    if (JSON.stringify(ferdige) !== sistListe) { sistListe = JSON.stringify(ferdige); visListe(ferdige); }
    const na = foer && ferdige.find(k => k.id === foer.id);
    if (na) melding.textContent = na.status === 'ferdig' ? 'Planen er ferdig.' : `${STATUS[na.status]}.`;
    if (aktiv) planleggNeste();
}
function planleggNeste() {
    clearTimeout(stopp);
    stopp = setTimeout(() => oppdater().catch(e => { melding.textContent = e.message; planleggNeste(); }), SPOR_HVERT_MS);
}

async function velgAar(nytt) {
    skolear = nytt; kjoringer = []; sistListe = ''; vist = null; melding.textContent = '';
    huskAar(nytt);
    aktivBoks.replaceChildren();
    listeBoks.replaceChildren(h('p', {}, 'Henter …'));
    try { await oppdater(); } catch (e) { listeBoks.replaceChildren(h('p', { role: 'alert' }, e.message)); }
}

async function start() {
    try {
        const meg = await visTopp('planer');
        if (!meg.planlegger) return void innhold.replaceChildren(h('p', {}, 'Ingen timeplaner er publisert ennå.'));
        const aar = await kall('skolear');
        if (!aar.length) return void innhold.replaceChildren(h('p', {}, 'Ingen skoleår er opprettet ennå. ', h('a', { href: '/' }, 'Gå til ressurser')));
        innhold.replaceChildren(h('div', { class: 'verktoy' }, h('label', {}, 'Skoleår ',
            h('select', { value: forsteAar(aar), onchange: e => velgAar(e.target.value) }, aar.map(a => h('option', { value: a }, a))))), melding, aktivBoks, listeBoks);
        await velgAar(forsteAar(aar));
    } catch (e) {
        innhold.replaceChildren(h('p', { role: 'alert' }, e.message));
    }
}
start();
