/** Forhåndskontrollen: hva som må rettes før det kan lages en timeplan. Reglene står i api/src/lib/kontroll.js. */
import { h } from './dom.js';
import { kall } from './api.js';
import { TYPER } from './typer.js';

export function kontrollside({ g, sti, rediger }) {
    const boks = h('div', {}, h('p', {}, 'Kontrollerer …'));

    function merknad(m) {
        const x = m.id && g[m.type]?.find(y => y.id === m.id);
        return h('li', {}, h('span', {}, m.melding), x
            ? h('button', { type: 'button', onclick: () => rediger(m.type, x) }, `Rediger ${x.navn}`)
            : h('a', { href: `#${m.type}` }, `Gå til ${(TYPER[m.type]?.fane ?? 'Kalender').toLowerCase()}`));
    }
    const del = (tittel, hjelp, liste, klasse) => liste.length > 0 && h('section', { 'aria-label': tittel },
        h('h2', {}, `${tittel} (${liste.length})`), h('p', { class: 'dempet' }, hjelp), h('ul', { class: `merknader ${klasse}` }, liste.map(merknad)));

    kall(sti('kontroll')).then(alle => {
        const feil = alle.filter(m => m.alvor === 'feil'), advarsler = alle.filter(m => m.alvor !== 'feil');
        boks.replaceChildren(...[
            feil.length === 0 && h('p', {}, advarsler.length ? 'Kontrollen fant ingenting som gjør en timeplan umulig.' : 'Kontrollen fant ingenting å rette.'),
            del('Må rettes', 'Så lenge dette står, finnes det ingen gyldig timeplan.', feil, 'alvor'),
            del('Bør ses på', 'Dette hindrer ikke en timeplan, men er kanskje ikke ment slik.', advarsler, '')
        ].filter(Boolean));
    }, e => boks.replaceChildren(h('p', { role: 'alert' }, e.message)));

    return h('section', { 'aria-label': 'Kontroll' },
        h('p', { class: 'dempet' }, 'Her ser du om det som er registrert, kan gå opp i en timeplan. Ingen feil er ikke en garanti: det vet vi først når planen lages.'), boks);
}
