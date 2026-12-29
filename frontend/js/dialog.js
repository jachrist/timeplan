/** Dialogen med skjema, og feilmeldingene i den. Siden må ha <dialog id="dialog">. */
import { h, el } from './dom.js';

export const dialog = el('dialog');

export function visFeil(boks, feil) {
    boks.querySelectorAll('.ugyldig').forEach(n => n.classList.remove('ugyldig'));
    const detaljer = feil.data?.detaljer ?? [];
    for (const d of detaljer) if (d.felt) boks.querySelector(`[data-felt="${CSS.escape(d.felt)}"]`)?.classList.add('ugyldig');
    const ledetekst = d => {
        const n = d.felt && boks.querySelector(`[data-felt="${CSS.escape(d.felt)}"]`);
        const valgtFag = n?.classList.contains('linje') && n.querySelector('select').selectedOptions[0]?.textContent;
        return valgtFag || n?.querySelector('label, legend')?.textContent;
    };
    const rute = boks.querySelector('.feil');
    rute.replaceChildren(h('p', {}, feil.message), detaljer.length > 0 && h('ul', {}, detaljer.map(d => {
        const l = ledetekst(d);
        return h('li', {}, l ? `${l}: ${d.melding}` : d.melding);
    })) || '');
    rute.hidden = false;
    rute.focus();
}
export const feilrute = () => h('div', { class: 'feil', role: 'alert', tabindex: -1, hidden: true });

/** Åpner dialogen med et skjema. `lagre` kaster ved feil, og dialogen blir da stående. */
export function visDialog(tittel, felter, lagreTekst, lagre, avbryt = ['Avbryt', () => dialog.close()]) {
    const knapp = h('button', { type: 'submit', class: 'hoved' }, lagreTekst);
    const skjema = h('form', {
        novalidate: true,
        onsubmit: async e => {
            e.preventDefault();
            knapp.disabled = true;
            try {
                await lagre(skjema);
            } catch (feil) {
                visFeil(skjema, feil);
            } finally {
                knapp.disabled = false;
            }
        }
    }, h('h2', { id: 'dialog-tittel' }, tittel), feilrute(), felter,
    h('div', { class: 'knapper' }, knapp, h('button', { type: 'button', onclick: avbryt[1] }, avbryt[0])));
    dialog.replaceChildren(skjema);
    if (!dialog.open) dialog.showModal();
}
