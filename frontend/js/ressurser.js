/** Ressurssiden: velg skoleår og fane, se tabellen, og opprett, endre og slett. */
import { h, el } from './dom.js';
import { kall } from './api.js';
import { visTopp } from './topp.js';
import { TYPER, VANLIG, DAGNAVN, sortert } from './typer.js';
import { kalenderside } from './kalender.js';
import { kontrollside } from './kontroll.js';
import { importdialog } from './importer.js';

const RUTENETT = 'timerutenett';
/** Fanene som ikke er en tabell med ressurser. */
const SIDER = {
    [RUTENETT]: ['Timerutenett', () => rutenett()],
    kalender: ['Kalender', () => kalenderside(verktoy())],
    kontroll: ['Kontroll', () => kontrollside(verktoy())]
};
const innhold = el('innhold'), dialog = el('dialog');
let aar = [], g = null;

const sti = (...deler) => ['skolear', g.skolear, ...deler].map(encodeURIComponent).join('/');
const aktivFane = () => {
    const f = location.hash.slice(1);
    return Object.hasOwn(SIDER, f) || Object.hasOwn(TYPER, f) ? f : RUTENETT;
};

// ---------- side ----------

function tegn(melding = '') {
    const fane = aktivFane();
    const side = id => [id, SIDER[id][0]];
    const faner = [side(RUTENETT), side('kalender'), ...Object.entries(TYPER).map(([id, t]) => [id, `${t.fane} (${g[id].length})`]), side('kontroll')];
    innhold.replaceChildren(
        h('div', { class: 'verktoy' },
            h('label', {}, 'Skoleår ', h('select', { value: g.skolear, onchange: e => velgAar(e.target.value) }, aar.map(a => h('option', { value: a }, a)))),
            h('button', { type: 'button', onclick: () => nyttAar() }, 'Nytt skoleår')),
        h('nav', { class: 'faner', 'aria-label': 'Ressurser' },
            faner.map(([id, navn]) => h('a', { href: `#${id}`, 'aria-current': id === fane ? 'page' : null }, navn))),
        h('p', { id: 'melding', role: 'status' }, melding),
        Object.hasOwn(SIDER, fane) ? SIDER[fane][1]() : tabell(fane));
}

function tabell(type) {
    const t = TYPER[type], rader = sortert(g[type]);
    return h('section', { 'aria-label': t.fane },
        h('div', { class: 'verktoy' }, h('button', { type: 'button', class: 'hoved', onclick: () => rediger(type) }, t.ny),
            h('button', { type: 'button', onclick: () => importdialog(type, verktoy()) }, 'Importer fra regneark')),
        t.hjelp && h('p', { class: 'dempet' }, t.hjelp),
        rader.length === 0 ? h('p', {}, 'Ingen er registrert ennå.')
            : h('div', { class: 'rulle' }, h('table', { class: 'liste' },
                h('thead', {}, h('tr', {}, t.kolonner.map(([navn]) => h('th', { scope: 'col' }, navn)), h('th', { scope: 'col' }, h('span', { class: 'skjult' }, 'Handlinger')))),
                h('tbody', {}, rader.map(x => h('tr', {},
                    t.kolonner.map(([, vis], i) => h(i ? 'td' : 'th', i ? {} : { scope: 'row' }, vis(g, x))),
                    h('td', { class: 'handlinger' },
                        h('button', { type: 'button', 'aria-label': `Rediger ${x.navn}`, onclick: () => rediger(type, x) }, 'Rediger'),
                        !(type === 'romtyper' && x.id === VANLIG)
                            && h('button', { type: 'button', 'aria-label': `Slett ${x.navn}`, onclick: () => slett(type, x) }, 'Slett'))))))));
}

// ---------- dialoger ----------

/** Det sidene i egne filer trenger. Lages på nytt ved hver tegning, så `g` er den gjeldende. */
const verktoy = () => ({ g, sti, visDialog, ferdig, lukk: () => dialog.close(), rediger });

function visFeil(boks, feil) {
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
const feilrute = () => h('div', { class: 'feil', role: 'alert', tabindex: -1, hidden: true });

/** Åpner dialogen med et skjema. `lagre` kaster ved feil, og dialogen blir da stående. */
function visDialog(tittel, felter, lagreTekst, lagre, avbryt = ['Avbryt', () => dialog.close()]) {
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

function ferdig(nytt, melding) {
    g = nytt;
    if (dialog.open) dialog.close();
    tegn(melding);
}

function rediger(type, x = {}) {
    const t = TYPER[type], felter = t.felt.map(f => f(g, x));
    for (const f of felter) if (f.navn) f.node.dataset.felt = f.navn;
    visDialog(x.id ? `Rediger ${t.en}` : t.ny, felter.map(f => f.node), 'Lagre', async () => {
        const verdier = Object.assign({}, ...felter.map(f => (f.navn ? { [f.navn]: f.les() } : f.les())));
        await send(type, x, verdier);
    });
}

async function send(type, x, verdier) {
    try {
        const nytt = x.id
            ? await kall(sti(type, x.id), { metode: 'PUT', innhold: { ...verdier, versjon: x.versjon } })
            : await kall(sti(type), { metode: 'POST', innhold: verdier });
        ferdig(nytt, `Lagret «${verdier.navn.trim()}».`);
    } catch (e) {
        if (e.data?.kode !== 'konflikt' || !e.data.gjeldende) throw e;
        await visKonflikt(type, x, verdier, e.data.gjeldende);
    }
}

/** Noen andre har lagret samme element. Vis begge utgavene, og la brukeren velge. */
async function visKonflikt(type, x, verdier, gjeldende) {
    g = await kall(sti('grunnlag')); // navnene i deres utgave kan være nye
    tegn();
    const min = { ...gjeldende, ...verdier };
    const rader = [...TYPER[type].kolonner, ...(TYPER[type].detaljer ?? [])].map(([navn, vis]) => [navn, String(vis(g, gjeldende)), String(vis(g, min))]);
    visDialog('Noen andre har endret dette', [
        h('p', {}, 'Dette ble lagret av noen andre mens du redigerte. Velg hvilken utgave som skal gjelde.'),
        h('div', { class: 'rulle' }, h('table', { class: 'liste' },
            h('thead', {}, h('tr', {}, h('td'), h('th', { scope: 'col' }, 'Lagret nå'), h('th', { scope: 'col' }, 'Din utgave'))),
            h('tbody', {}, rader.map(([navn, a, b]) => h('tr', { class: a === b ? null : 'ulik' }, h('th', { scope: 'row' }, navn), h('td', {}, a), h('td', {}, b))))))
    ], 'Bruk min utgave', () => send(type, gjeldende, verdier), ['Behold det som er lagret', () => ferdig(g, 'Beholdt utgaven som var lagret.')]);
}

function slett(type, x) {
    visDialog(`Slette ${TYPER[type].en}?`, h('p', {}, `«${x.navn}» blir slettet.`), 'Slett', async () => {
        try {
            ferdig(await kall(`${sti(type, x.id)}?versjon=${x.versjon}`, { metode: 'DELETE' }), `Slettet «${x.navn}».`);
        } catch (e) {
            if (e.data?.kode === 'konflikt') {
                g = await kall(sti('grunnlag'));
                tegn();
                x = e.data.gjeldende ?? x;
                throw new Error('Noen andre har endret dette nå nettopp. Se over i tabellen før du sletter.');
            }
            throw e;
        }
    });
}

function nyttAar() {
    const naa = new Date(), start = naa.getFullYear() + (naa.getMonth() >= 7 ? 1 : 0);
    const inn = h('input', { type: 'text', id: 'nytt-aar', value: `${start}-${start + 1}`, autocomplete: 'off' });
    visDialog('Nytt skoleår', h('div', { class: 'felt' }, h('label', { for: 'nytt-aar' }, 'Skoleår'), inn), 'Opprett', async () => {
        const nytt = await kall('skolear', { metode: 'POST', innhold: { skolear: inn.value.trim() } });
        aar = await kall('skolear');
        ferdig(nytt, `Opprettet skoleåret ${nytt.skolear}. Start med å rette timerutenettet.`);
    });
}

// ---------- timerutenett ----------

function rutenett() {
    const u = structuredClone(g.timerutenett);
    const dager = Object.keys(DAGNAVN).map(d => h('input', { type: 'checkbox', value: d, checked: u.dager.includes(d) }));
    const rader = h('tbody');
    const tid = (t, felt, i, tekst) => h('input', { type: 'time', value: t[felt], 'aria-label': `${i + 1}. time ${tekst}`, onchange: e => { t[felt] = e.target.value; } });
    const tegnRader = () => rader.replaceChildren(...u.timer.map((t, i) => h('tr', { 'data-felt': `timer.${i}` },
        h('th', { scope: 'row' }, `${i + 1}. time`), h('td', {}, tid(t, 'fra', i, 'fra')), h('td', {}, tid(t, 'til', i, 'til')),
        h('td', {}, h('button', { type: 'button', 'aria-label': `Fjern ${i + 1}. time`, onclick: () => { u.timer.splice(i, 1); tegnRader(); } }, 'Fjern')))));
    tegnRader();
    const skjema = h('form', {
        class: 'smal', novalidate: true,
        onsubmit: async e => {
            e.preventDefault();
            try {
                const verdier = { versjon: u.versjon, dager: dager.filter(d => d.checked).map(d => d.value), timer: u.timer };
                ferdig(await kall(sti(RUTENETT), { metode: 'PUT', innhold: verdier }), 'Lagret timerutenettet.');
            } catch (feil) {
                if (feil.data?.kode === 'konflikt') {
                    ferdig(await kall(sti('grunnlag')), 'Noen andre endret timerutenettet nå nettopp. Her er deres utgave. Gjør endringen din på nytt om den fortsatt trengs.');
                } else visFeil(skjema, feil);
            }
        }
    }, feilrute(),
    h('fieldset', { class: 'felt', 'data-felt': 'dager' }, h('legend', {}, 'Skoledager'),
        h('div', { class: 'valgliste' }, dager.map(d => h('label', { class: 'kryss' }, d, DAGNAVN[d.value])))),
    h('table', { class: 'liste', 'data-felt': 'timer' },
        h('thead', {}, h('tr', {}, h('td'), h('th', { scope: 'col' }, 'Fra'), h('th', { scope: 'col' }, 'Til'), h('td'))), rader),
    h('div', { class: 'knapper' },
        h('button', { type: 'submit', class: 'hoved' }, 'Lagre'),
        h('button', { type: 'button', onclick: () => { u.timer.push({ fra: u.timer.at(-1)?.til ?? '08:30', til: '' }); tegnRader(); } }, '+ Legg til time')));
    return h('section', { 'aria-label': 'Timerutenett' }, h('p', { class: 'dempet' }, 'Timene i uka som kan brukes til undervisning. Gjelder alle klasser.'), skjema);
}

// ---------- oppstart ----------

async function velgAar(skolear) {
    try {
        g = await kall(`skolear/${skolear}/grunnlag`);
        tegn();
    } catch (e) {
        innhold.replaceChildren(h('p', { role: 'alert' }, e.message));
    }
}

async function start() {
    try {
        const meg = await visTopp('ressurser');
        if (!meg.planlegger) {
            innhold.replaceChildren(h('p', {}, 'Ingen timeplaner er publisert ennå.'));
            return;
        }
        aar = await kall('skolear');
        if (aar.length) await velgAar(aar[0]);
        else innhold.replaceChildren(h('p', {}, 'Ingen skoleår er opprettet ennå.'), h('button', { type: 'button', class: 'hoved', onclick: nyttAar }, 'Nytt skoleår'));
    } catch (e) {
        innhold.replaceChildren(h('p', { role: 'alert' }, e.message));
    }
}

addEventListener('hashchange', () => { if (g) tegn(); });
start();
