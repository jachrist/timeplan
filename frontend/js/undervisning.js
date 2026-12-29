/** Skjemaet for undervisning: klasser, og én linje per fag med timer og lærere. */
import { h } from './dom.js';
import { navnPaa, sortert } from './typer.js';

export function undervisningsfelt(g, x) {
    const klasser = new Set(x.klasser ?? []);
    const linjer = (x.fag ?? []).map(l => ({
        fag: l.fag, timerPerUke: l.timerPerUke, romtype: l.romtype ?? '',
        sammen: l.grupper[0].klasser.length > 1,
        med: new Set(l.grupper.flatMap(gr => gr.klasser)), // et fag kan stå på flere linjer, med ulike klasser
        // Lærere per klasse. Står klassene sammen, har alle de samme.
        laerere: Object.fromEntries(l.grupper.flatMap(gr => gr.klasser.map(k => [k, [...gr.laerere]])))
    }));
    const boks = h('div');
    const valgteKlasser = () => sortert(g.klasser.filter(k => klasser.has(k.id)));
    const harFaget = l => valgteKlasser().filter(k => k.fag.includes(l.fag));
    const medFaget = l => harFaget(l).filter(k => l.med.has(k.id));
    /** Klassene som har faget, og ikke alt står på en annen linje med det. */
    const ledigeKlasser = l => harFaget(l).map(k => k.id).filter(id => !linjer.some(m => m !== l && m.fag === l.fag && m.med.has(id)));
    const nyLinje = fag => { const l = { fag, timerPerUke: null, romtype: '', sammen: false, laerere: {} }; l.med = new Set(ledigeKlasser(l)); return l; };
    function velgKlasse(id, paa) {
        klasser[paa ? 'add' : 'delete'](id);
        for (const l of linjer) if (!paa) l.med.delete(id); else if (ledigeKlasser(l).includes(id)) l.med.add(id);
    }

    /** Tegner på nytt etter en endring og setter fokus tilbake der brukeren var. */
    function endret(fn) {
        return e => {
            fn(e);
            const nokkel = document.activeElement?.dataset?.nokkel;
            tegn();
            if (nokkel) (boks.querySelector(`[data-nokkel="${CSS.escape(nokkel)}"]`) ?? boks.querySelector('[data-nokkel=ny]'))?.focus();
        };
    }

    function laerervalg(l, i, ider, ledetekst) {
        const valgte = l.laerere[ider[0]] ?? [];
        const sett = liste => { for (const id of ider) l.laerere[id] = [...liste]; };
        const velger = (id, n) => h('select', {
            value: id ?? '', 'data-nokkel': `l${i}-${ider[0]}-${n}`, 'aria-label': `${ledetekst}, lærer ${n + 1}`,
            onchange: endret(e => {
                const ny = [...valgte];
                ny[n] = e.target.value;
                sett([...new Set(ny.filter(Boolean))]);
            })
        }, h('option', { value: '' }, n ? '+ lærer til' : 'Ingen lærer'), sortert(g.laerere).map(o => h('option', { value: o.id }, o.navn)));
        return h('div', { class: 'laererrad' }, h('span', {}, ledetekst), valgte.map(velger), velger(null, valgte.length));
    }

    function linje(l, i) {
        const mulige = harFaget(l), med = medFaget(l), uten = valgteKlasser().filter(k => !k.fag.includes(l.fag));
        const ider = med.map(k => k.id);
        return h('div', { class: 'linje', 'data-felt': `fag.${i}` },
            h('div', { class: 'linjetopp' },
                h('label', {}, 'Fag', h('select', { value: l.fag, 'aria-label': 'Fag', 'data-nokkel': `f${i}`, onchange: endret(e => { l.fag = e.target.value; l.med = new Set(ledigeKlasser(l)); }) },
                    sortert(g.fag).map(f => h('option', { value: f.id }, f.navn)))),
                h('label', {}, 'Timer pr. uke', h('input', { type: 'number', min: 1, step: 1, value: l.timerPerUke ?? '',
                    oninput: e => { l.timerPerUke = e.target.value === '' ? null : Number(e.target.value); } })),
                h('label', {}, 'Romtype', h('select', { value: l.romtype, 'aria-label': 'Romtype', onchange: e => { l.romtype = e.target.value; } },
                    h('option', { value: '' }, `Som faget (${navnPaa(g, 'romtyper', g.fag.find(f => f.id === l.fag)?.romtype)})`),
                    sortert(g.romtyper).map(r => h('option', { value: r.id }, r.navn)))),
                h('button', { type: 'button', 'aria-label': `Fjern ${navnPaa(g, 'fag', l.fag)}`, onclick: endret(() => linjer.splice(i, 1)) }, 'Fjern')),
            mulige.length > 1 && h('div', { class: 'laererrad', role: 'group', 'aria-label': 'Gjelder' }, h('span', {}, 'Gjelder'),
                mulige.map(k => h('label', { class: 'kryss' }, h('input', { type: 'checkbox', checked: l.med.has(k.id), 'data-nokkel': `m${i}-${k.id}`,
                    onchange: endret(e => { l.med[e.target.checked ? 'add' : 'delete'](k.id); }) }), k.navn))),
            med.length > 1 && h('label', { class: 'kryss' }, h('input', { type: 'checkbox', checked: l.sammen, 'data-nokkel': `s${i}`,
                onchange: endret(e => {
                    l.sammen = e.target.checked;
                    if (l.sammen) for (const id of ider) l.laerere[id] = [...(l.laerere[ider[0]] ?? [])];
                }) }), 'Klassene har timene sammen'),
            l.sammen && med.length > 1 ? laerervalg(l, i, ider, med.map(k => k.navn).join(', ')) : med.map(k => laerervalg(l, i, [k.id], k.navn)),
            uten.length > 0 && h('small', {}, `${uten.map(k => k.navn).join(', ')} har ikke dette faget, og er ikke med.`));
    }

    function tegn() {
        const klassevalg = h('fieldset', { class: 'felt', 'data-felt': 'klasser' }, h('legend', {}, 'Klasser'),
            g.klasser.length ? h('div', { class: 'valgliste' }, sortert(g.klasser).map(k => h('label', { class: 'kryss' },
                h('input', { type: 'checkbox', checked: klasser.has(k.id), 'data-nokkel': `k${k.id}`,
                    onchange: endret(e => velgKlasse(k.id, e.target.checked)) }), k.navn)))
                : h('p', { class: 'dempet' }, 'Registrer klasser først.'));
        const ledige = sortert(g.fag).filter(f => valgteKlasser().some(k => k.fag.includes(f.id)));
        const neste = ledige.find(f => !linjer.some(l => l.fag === f.id)) ?? ledige[0];
        boks.replaceChildren(klassevalg, h('fieldset', { class: 'felt' }, h('legend', {}, 'Fag'), linjer.map(linje),
            neste ? h('button', { type: 'button', 'data-nokkel': 'ny',
                onclick: endret(() => linjer.push(nyLinje(neste.id))) }, '+ Legg til fag')
                : h('p', { class: 'dempet' }, 'Velg klasser som har fag.')));
    }
    tegn();

    const les = () => ({
        klasser: [...klasser],
        fag: linjer.map(l => {
            const ider = medFaget(l).map(k => k.id), laerere = id => l.laerere[id] ?? [];
            const grupper = l.sammen && ider.length > 1
                ? [{ klasser: ider, laerere: laerere(ider[0]) }]
                : ider.map(id => ({ klasser: [id], laerere: laerere(id) }));
            return { fag: l.fag, timerPerUke: l.timerPerUke, ...(l.romtype && { romtype: l.romtype }), grupper };
        })
    });
    return { navn: null, node: boks, les }; // navn null: gir flere felt på én gang
}
