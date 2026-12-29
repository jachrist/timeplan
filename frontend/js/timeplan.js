/**
 * Timeplanen for en klasse, en lærer, et rom eller hele skolen.
 *
 *   /timeplan.html                      den som er publisert
 *   /timeplan.html?aar=…&plan=…         et utkast, bare for planleggere
 *   …#klasser/<id>                      hva som vises, så lenken kan deles og lagres
 */
import { h, el } from './dom.js';
import { kall } from './api.js';
import { visTopp } from './topp.js';
import { visDialog, dialog } from './dialog.js';
import { forsteAar, huskAar } from './aar.js';
import { DAGNAVN, sortert } from './typer.js';
import { KOLONNER } from './maaltall.js';

const innhold = el('innhold');
const VIS = { klasser: 'Klasse', laerere: 'Lærer', rom: 'Rom', skole: 'Hele skolen' };
const tid = new Intl.DateTimeFormat('nb', { dateStyle: 'long', timeStyle: 'short' });
const sok = new URLSearchParams(location.search);
let plan = null, aar = [], skolear = null, planlegger = false, navn = {};
const melding = h('p', { id: 'melding', role: 'status' }), visning = h('div');

/** Det som kan velges i hver visning. For hele skolen velges dagen. */
function valgene(type) {
    if (type === 'skole') return plan.grunnlag.timerutenett.dager.map(d => ({ id: d, navn: DAGNAVN[d] }));
    const brukt = new Set(plan.timer.flatMap(t => (type === 'rom' ? [t.rom] : t[type])));
    return sortert(plan.grunnlag[type].filter(x => brukt.has(x.id)));
}
/** Hva adressen peker på. Peker den på noe som ikke finnes i planen, vises det første. */
function valgt() {
    const [type, id] = location.hash.slice(1).split('/').map(decodeURIComponent);
    const t = Object.hasOwn(VIS, type) ? type : 'klasser', liste = valgene(t);
    return { type: t, liste, valg: liste.find(x => x.id === id) ?? liste[0] };
}
const gaTil = (type, id) => { location.hash = [type, id].filter(Boolean).map(encodeURIComponent).join('/'); };
const lenke = (type, id) => h('a', { href: `#${type}/${encodeURIComponent(id)}` }, navn[type].get(id) ?? '–');
const lenker = (type, ider) => ider.flatMap((id, i) => [i > 0 && ', ', lenke(type, id)]);

/** En time i en rute. Det som er likt for hele tabellen, gjentas ikke. */
function celle(t, uten) {
    return h('div', {}, h('strong', {}, navn.fag.get(t.fag)), h('small', {}, [
        uten !== 'klasser' && lenker('klasser', t.klasser),
        uten !== 'laerere' ? (t.laerere.length ? lenker('laerere', t.laerere) : 'Ingen lærer') : t.laerere.length > 1 && 'Flere lærere',
        uten !== 'rom' && lenke('rom', t.rom)
    ].filter(Boolean).flatMap((x, i) => [i > 0 && ' · ', x])));
}
const klokke = t => h('small', {}, `${t.fra}–${t.til}`);

function uketabell(type, id, tittel) {
    const { dager, timer: okter } = plan.grunnlag.timerutenett;
    const mine = plan.timer.filter(t => (type === 'rom' ? t.rom === id : t[type].includes(id)));
    return h('table', { class: 'uke' }, h('caption', { class: 'skjult' }, tittel),
        h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Time'), dager.map(d => h('th', { scope: 'col' }, DAGNAVN[d])))),
        h('tbody', {}, okter.map(o => h('tr', {}, h('th', { scope: 'row' }, `${o.nr}. time`, klokke(o)),
            dager.map(d => h('td', {}, mine.filter(t => t.dag === d && t.nr === o.nr).map(t => celle(t, type))))))));
}
function skoletabell(dag, tittel) {
    const { timer: okter } = plan.grunnlag.timerutenett, iDag = plan.timer.filter(t => t.dag === dag);
    return h('table', { class: 'uke' }, h('caption', { class: 'skjult' }, tittel),
        h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Klasse'), okter.map(o => h('th', { scope: 'col' }, `${o.nr}. time`, klokke(o))))),
        h('tbody', {}, valgene('klasser').map(k => h('tr', {}, h('th', { scope: 'row' }, lenke('klasser', k.id)),
            okter.map(o => h('td', {}, iDag.filter(t => t.nr === o.nr && t.klasser.includes(k.id)).map(t => celle(t, 'klasser'))))))));
}

function tegn() {
    const { type, liste, valg } = valgt(), fokus = document.activeElement?.id;
    const tittel = type === 'skole' ? `Hele skolen, ${valg.navn.toLowerCase()}` : `${VIS[type]} ${valg?.navn ?? ''}`.trim();
    document.title = `${tittel} – Timeplan`;
    visning.replaceChildren(
        h('div', { class: 'verktoy' },
            h('label', { for: 'vis' }, 'Vis'), h('select', { id: 'vis', value: type, onchange: e => gaTil(e.target.value) }, Object.entries(VIS).map(([v, t]) => h('option', { value: v }, t))),
            h('label', { for: 'hvem' }, type === 'skole' ? 'Dag' : VIS[type]),
            h('select', { id: 'hvem', value: valg?.id, onchange: e => gaTil(type, e.target.value) }, liste.map(x => h('option', { value: x.id }, x.navn)))),
        h('h2', {}, tittel),
        valg ? h('div', { class: 'rulle' }, type === 'skole' ? skoletabell(valg.id, tittel) : uketabell(type, valg.id, tittel)) : h('p', {}, 'Ingenting å vise.'));
    if (fokus === 'vis' || fokus === 'hvem') el(fokus).focus();
}

// ---------- publisering ----------

function utkastlinje() {
    const publiser = () => visDialog('Publisere planen?', [
        h('p', {}, `Alle med tilgang får se denne planen som timeplanen for ${plan.skolear}. Er en annen plan publisert, blir den erstattet.`),
        plan.avvik.length > 0 && h('p', {}, h('strong', {}, `Ressursene er endret etter at planen ble laget: ${plan.avvik.length} ting stemmer ikke lenger.`))
    ], 'Publiser', async () => {
        await kall(`skolear/${plan.skolear}/planer/${plan.id}/publiser`, { metode: 'POST' });
        await ferdig('Planen er publisert.');
    });
    const trekk = () => visDialog('Trekke planen tilbake?', h('p', {}, 'Lesere ser da ingen timeplan før en ny blir publisert. Planen blir ikke slettet.'), 'Trekk tilbake', async () => {
        await kall(`skolear/${plan.skolear}/publisert`, { metode: 'DELETE' });
        await ferdig('Planen er trukket tilbake.');
    });
    async function ferdig(tekst) {
        await hentUtkast();
        dialog.close();
        melding.textContent = tekst;
    }
    const vist = plan.avvik.slice(0, 20);
    return [
        h('p', {}, h('a', { href: '/planer.html' }, 'Alle planer')),
        h('div', { class: 'verktoy' }, h('strong', {}, plan.publisert ? `Publisert ${tid.format(new Date(plan.publisert))}` : 'Utkast'), h('span', { class: 'dempet' }, `${plan.skolear}, laget ${tid.format(new Date(plan.laget))}`),
            plan.publisert ? h('button', { type: 'button', onclick: trekk }, 'Trekk tilbake') : h('button', { type: 'button', class: 'hoved', onclick: publiser }, 'Publiser')),
        h('ul', { class: 'maal', 'aria-label': 'Måltall' }, KOLONNER.map(([n, vis, hjelp]) => h('li', { title: hjelp }, `${n}: ${vis(plan.maaltall)}`))),
        vist.length > 0 && h('div', { class: 'varsel' }, h('p', {}, 'Ressursene er endret etter at planen ble laget. Dette stemmer ikke lenger:'),
            h('ul', {}, vist.map(a => h('li', {}, a)), plan.avvik.length > vist.length && h('li', {}, `… og ${plan.avvik.length - vist.length} til`)))
    ];
}

function vis(ny, topp) {
    plan = ny;
    innhold.replaceChildren(...[topp(), melding, visning].flat().filter(Boolean));
    if (!plan) { visning.replaceChildren(); return; }
    navn = Object.fromEntries(['klasser', 'laerere', 'rom', 'fag'].map(t => [t, new Map(plan.grunnlag[t].map(x => [x.id, x.navn]))]));
    tegn();
}

async function hentUtkast() {
    vis(await kall(['skolear', sok.get('aar'), 'planer', sok.get('plan')].map(encodeURIComponent).join('/')), utkastlinje);
}

async function hentPublisert(valgtAar) {
    skolear = valgtAar;
    huskAar(valgtAar);
    const { plan: ny } = await kall(`skolear/${valgtAar}/publisert`);
    if (skolear !== valgtAar) return; // byttet år imens
    vis(ny, () => [
        h('div', { class: 'verktoy' }, h('label', { for: 'aar' }, 'Skoleår'),
            h('select', { id: 'aar', value: skolear, onchange: e => forsok(() => hentPublisert(e.target.value)) }, aar.map(a => h('option', { value: a }, a))),
            ny && h('span', { class: 'dempet' }, `Publisert ${tid.format(new Date(ny.publisert))}`)),
        !ny && h('p', {}, `Ingen timeplan er publisert for ${skolear} ennå.`, planlegger && [' ', h('a', { href: '/planer.html' }, 'Gå til planer')])
    ]);
}

async function forsok(fn) {
    try {
        await fn();
    } catch (e) {
        innhold.replaceChildren(h('p', { role: 'alert' }, e.message));
    }
}

addEventListener('hashchange', () => { if (plan) tegn(); });
forsok(async () => {
    const utkast = sok.has('plan');
    ({ planlegger } = await visTopp(utkast ? 'planer' : 'timeplan'));
    if (utkast) return hentUtkast();
    aar = await kall('skolear');
    if (!aar.length) return void innhold.replaceChildren(h('p', {}, 'Ingen timeplaner er publisert ennå.'));
    await hentPublisert(forsteAar(aar));
});
