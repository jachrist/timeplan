/** Skolekalenderen: når året begynner og slutter, og dagene skolen er stengt. */
import { h } from './dom.js';
import { kall } from './api.js';
import { DAGNAVN } from './typer.js';

const dato = d => new Date(`${d}T00:00:00Z`);
const format = valg => { const f = new Intl.DateTimeFormat('nb', { timeZone: 'UTC', ...valg }); return d => f.format(dato(d)); };
const lang = format({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const kort = format({ weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
const maanedsnavn = format({ month: 'long', year: 'numeric' });
const UKE = ['man', 'tir', 'ons', 'tor', 'fre', 'lør', 'søn'];

export function kalenderside({ g, sti, visDialog, ferdig, lukk }) {
    const k = g.kalender;

    async function lagre(endring, melding) {
        const { versjon, ...gjeldende } = k;
        try {
            ferdig(await kall(sti('kalender'), { metode: 'PUT', innhold: { ...gjeldende, ...endring, versjon } }), melding);
        } catch (e) {
            if (e.data?.kode === 'konflikt') {
                ferdig(await kall(sti('grunnlag')), 'Noen andre endret kalenderen nå nettopp. Her er deres utgave. Gjør endringen din på nytt om den fortsatt trengs.');
                return;
            }
            // Meldingene gjelder hele kalenderen. I dialogen er det bare ett felt av gangen, så stedet sier ikke noe.
            for (const d of e.data?.detaljer ?? []) if (d.felt?.startsWith('stengt')) d.felt = null;
            throw e;
        }
    }

    const felt = (id, ledetekst, type, value) => {
        const inn = h('input', { type, id, value, maxlength: type === 'text' ? 100 : null, autocomplete: 'off' });
        return [inn, h('div', { class: 'felt', 'data-felt': id }, h('label', { for: id }, ledetekst), inn)];
    };

    function skoleaaret() {
        const [start, a] = felt('start', 'Første skoledag', 'date', k.start), [slutt, b] = felt('slutt', 'Siste skoledag', 'date', k.slutt);
        visDialog('Endre skoleåret', [a, b], 'Lagre', () => lagre({ start: start.value, slutt: slutt.value }, 'Lagret kalenderen.'));
    }

    /** Ny stengt periode, eller endring av en som finnes. */
    function steng(s = { fra: '', til: '', arsak: '' }) {
        const [fra, a] = felt('fra', 'Fra og med', 'date', s.fra), [til, b] = felt('til', 'Til og med', 'date', s.til);
        const [arsak, c] = felt('arsak', 'Årsak', 'text', s.arsak);
        fra.addEventListener('change', () => { if (!til.value || til.value < fra.value) til.value = fra.value; });
        const andre = k.stengt.filter(x => x !== s), finnes = andre.length < k.stengt.length;
        visDialog(finnes ? 'Rediger stengte dager' : 'Steng dager', [a, b, c], 'Lagre',
            () => lagre({ stengt: [...andre, { fra: fra.value, til: til.value, arsak: arsak.value }] }, `Lagret «${arsak.value.trim()}».`), ['Avbryt', lukk]);
    }
    function aapne(s) {
        visDialog('Åpne dagene igjen?', h('p', {}, `«${s.arsak}» (${periode(s)}) blir fjernet, og dagene blir vanlige skoledager.`), 'Åpne dagene',
            () => lagre({ stengt: k.stengt.filter(x => x !== s) }, `Fjernet «${s.arsak}».`));
    }
    const periode = s => (s.fra === s.til ? kort(s.fra) : `${kort(s.fra)} – ${kort(s.til)}`);

    function maaned(dager) {
        const uker = Map.groupBy(dager, d => d.uke);
        const celle = d => {
            if (!d) return h('td');
            const nr = Number(d.dato.slice(8)), hva = d.arsaker.join(', ') || (d.skoledag ? 'skoledag' : 'ikke skoledag');
            if (!d.iRutenettet && !d.arsaker.length) return h('td', { class: 'utenfor' }, nr);
            return h('td', {}, h('button', {
                type: 'button', class: d.arsaker.length ? 'stengt' : null, title: d.arsaker.join(', ') || null, 'aria-label': `${lang(d.dato)}: ${hva}`,
                onclick: () => steng(k.stengt.find(s => s.fra <= d.dato && d.dato <= s.til) ?? { fra: d.dato, til: d.dato, arsak: '' })
            }, nr));
        };
        return h('div', {}, h('h3', {}, maanedsnavn(dager[0].dato)), h('table', {},
            h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Uke'), UKE.map(u => h('th', { scope: 'col' }, u)))),
            h('tbody', {}, [...uker].map(([uke, d]) => h('tr', {}, h('th', { scope: 'row' }, uke), UKE.map(u => celle(d.find(x => x.ukedag === u))))))));
    }

    const oversikt = h('div', {}, h('p', {}, 'Henter …'));
    kall(sti('kalender')).then(o => oversikt.replaceChildren(
        h('p', { id: 'skoledager' }, h('strong', {}, `${o.antall} skoledager i ${o.uker} uker. `),
            Object.entries(o.perUkedag).map(([d, n]) => `${DAGNAVN[d]} ${n}`).join(', '), '.'),
        h('div', { class: 'maaneder' }, [...Map.groupBy(o.dager, d => d.dato.slice(0, 7)).values()].map(maaned))
    ), e => oversikt.replaceChildren(h('p', { role: 'alert' }, e.message)));

    return h('section', { 'aria-label': 'Kalender' },
        h('div', { class: 'verktoy' },
            h('button', { type: 'button', class: 'hoved', onclick: () => steng() }, 'Steng dager'),
            h('button', { type: 'button', onclick: skoleaaret }, 'Endre første og siste skoledag')),
        h('p', { class: 'dempet' }, `Skoleåret går fra ${lang(k.start)} til ${lang(k.slutt)}. Trykk på en dag for å stenge den eller endre årsaken.`),
        oversikt,
        h('h2', {}, 'Stengte dager'),
        k.stengt.length === 0 ? h('p', {}, 'Ingen dager er stengt.') : h('div', { class: 'rulle' }, h('table', { class: 'liste' },
            h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Årsak'), h('th', { scope: 'col' }, 'Når'), h('th', { scope: 'col' }, h('span', { class: 'skjult' }, 'Handlinger')))),
            h('tbody', {}, k.stengt.map(s => h('tr', {}, h('th', { scope: 'row' }, s.arsak), h('td', {}, periode(s)), h('td', { class: 'handlinger' },
                h('button', { type: 'button', 'aria-label': `Rediger ${s.arsak}`, onclick: () => steng(s) }, 'Rediger'),
                h('button', { type: 'button', 'aria-label': `Fjern ${s.arsak}`, onclick: () => aapne(s) }, 'Fjern'))))))));
}
