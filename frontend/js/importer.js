/** Import fra regneark: lim inn celler eller velg en CSV-fil, se hva som vil skje, og bekreft. */
import { h } from './dom.js';
import { kall } from './api.js';
import { TYPER } from './typer.js';
import { EKSEMPLER } from './eksempler.js';

/** Excel lagrer CSV som UTF-8 eller Windows-1252, etter hva som velges. */
function lesFil(buffer) {
    try {
        return new TextDecoder('utf-8', { fatal: true }).decode(buffer);
    } catch {
        return new TextDecoder('windows-1252').decode(buffer);
    }
}
const antallTekst = s => `${s.nye} nye, ${s.endret} endret og ${s.uendret} uendret`;

export function importdialog(type, { sti, visDialog, ferdig }, tekst = '') {
    const t = TYPER[type], rader = EKSEMPLER[type].split('\n').map(r => r.split(';'));
    const omraade = h('textarea', { id: 'importtekst', rows: 8, spellcheck: 'false', value: tekst });
    const fil = h('input', { type: 'file', id: 'importfil', accept: '.csv,.txt,.tsv', onchange: async () => { if (fil.files[0]) omraade.value = lesFil(await fil.files[0].arrayBuffer()); } });
    visDialog(`Importer ${t.fane.toLowerCase()}`, [
        h('p', {}, 'Kopier cellene i Excel og lim dem inn, eller velg en CSV-fil. Første rad må være overskrifter. Eksempel:'),
        h('div', { class: 'rulle' }, h('table', { class: 'liste' }, h('thead', {}, h('tr', {}, rader[0].map(c => h('th', { scope: 'col' }, c)))),
            h('tbody', {}, rader.slice(1).map(r => h('tr', {}, r.map(c => h('td', {}, c))))))),
        h('p', { class: 'dempet' }, 'Navn som finnes fra før, blir oppdatert med kolonnene du tar med. Ingen blir slettet.'
            + (type === 'undervisning' ? ' Én rad per klasse og fag. Radene erstatter alle fagene i undervisninger med samme navn. Flere klasser i samme rad har timene sammen.' : '')),
        h('div', { class: 'felt' }, h('label', { for: 'importtekst' }, 'Celler fra regnearket'), omraade),
        h('div', { class: 'felt' }, h('label', { for: 'importfil' }, 'Eller velg en CSV-fil'), fil)
    ], 'Kontroller', async () => {
        const innhold = { tekst: omraade.value };
        const svar = await kall(sti('import', type), { metode: 'POST', innhold: { ...innhold, prov: true } });
        visDialog(`Importer ${t.fane.toLowerCase()}?`, h('p', {}, `Alt kunne leses: ${antallTekst(svar)}. Ingenting er lagret ennå.`), 'Importer', async () => {
            const { grunnlag, ...antall } = await kall(sti('import', type), { metode: 'POST', innhold });
            ferdig(grunnlag, `Importert: ${antallTekst(antall)}.`);
        }, ['Tilbake', () => importdialog(type, { sti, visDialog, ferdig }, innhold.tekst)]);
    });
}
