const test = require('node:test');
const assert = require('node:assert/strict');
const G = require('../src/lib/grunnlag');

/** En liten, gyldig skole, bygget gjennom de samme endringene som API-et bruker. */
function skole() {
    let g = G.nyttGrunnlag('2027-2028');
    const ny = (type, id, data) => { g = G.opprett(g, type, id, data); };
    ny('romtyper', 'gym', { navn: 'Gymsal', apenForVanlige: true });
    ny('fag', 'mat', { navn: 'Matematikk', romtype: 'vanlig' });
    ny('fag', 'kro', { navn: 'Kroppsøving', romtype: 'gym' });
    ny('klasser', 'a', { navn: '10A', antallElever: 27, fag: ['mat', 'kro'] });
    ny('klasser', 'b', { navn: '10B', antallElever: 25, fag: ['mat', 'kro'] });
    ny('laerere', 'l1', { navn: 'Lærer 1', maksTimer: 20, kanIkke: [] });
    ny('rom', 'r1', { navn: '101', kapasitet: 30, romtype: 'vanlig', aktiv: true });
    ny('undervisning', 'u', undervisning());
    return g;
}
const gruppe = (klasser, laerere = []) => ({ klasser, laerere });
const undervisning = (fag = [{ fag: 'mat', timerPerUke: 4, grupper: [gruppe(['a'], ['l1']), gruppe(['b'])] }], klasser = ['a', 'b']) =>
    ({ navn: '10. trinn', klasser, fag });

/** Kjører noe som skal avvises, og gir feilen. */
function avvist(fn) {
    try { fn(); } catch (e) {
        assert.equal(e.constructor.name, 'Avvist', e.stack);
        return e;
    }
    assert.fail('ble ikke avvist');
}
const detaljer = fn => avvist(fn).ekstra.detaljer;

test('skoleår må være to år på rad', () => {
    assert.ok(G.gyldigSkolear('2027-2028'));
    for (const s of ['2027-2029', '2027', '2028-2027', '../2027-2028', '2027-2028/x', '', undefined]) assert.ok(!G.gyldigSkolear(s), String(s));
});

test('hver ressurs kan opprettes, endres og slettes', () => {
    const nye = {
        romtyper: { navn: 'Lab', apenForVanlige: false }, fag: { navn: 'Norsk', romtype: 'vanlig' },
        klasser: { navn: '9A', antallElever: 20, fag: [] }, laerere: { navn: 'Lærer 2', maksTimer: 16, kanIkke: [{ dag: 'fre' }] },
        rom: { navn: '102', kapasitet: 24, romtype: 'gym', aktiv: false }, undervisning: { navn: 'Annet', klasser: ['a'], fag: [] }
    };
    assert.deepEqual(Object.keys(nye).sort(), [...G.TYPER].sort());
    for (const [type, data] of Object.entries(nye)) {
        const start = skole(), kopi = structuredClone(start);
        const g1 = G.opprett(start, type, 'x', data);
        assert.deepEqual(g1[type].at(-1), { id: 'x', versjon: 1, ...data });
        const g2 = G.oppdater(g1, type, 'x', { ...data, navn: '  Nytt   navn ', versjon: 1, tull: 1 });
        assert.deepEqual(g2[type].at(-1), { id: 'x', versjon: 2, ...data, navn: 'Nytt navn' });
        assert.deepEqual(G.slett(g2, type, 'x', 2), start);
        assert.deepEqual(start, kopi, 'grunnlaget inn skal ikke endres');
    }
});

test('ugyldige verdier avvises med feltet de gjelder', () => {
    const tilfeller = [
        ['fag', { navn: ' ', romtype: 'vanlig' }, 'navn'], ['fag', { navn: 'x'.repeat(101), romtype: 'vanlig' }, 'navn'],
        ['fag', { navn: 'matematikk', romtype: 'vanlig' }, 'navn'], ['fag', { navn: 'X' }, 'romtype'], ['fag', { navn: 'X', romtype: 'borte' }, 'romtype'],
        ['klasser', { navn: 'X', antallElever: 0 }, 'antallElever'], ['klasser', { navn: 'X', antallElever: '20' }, 'antallElever'],
        ['klasser', { navn: 'X', antallElever: 2.5 }, 'antallElever'], ['klasser', { navn: 'X', antallElever: 20, fag: ['borte'] }, 'fag'],
        ['klasser', { navn: 'X', antallElever: 20, fag: 'mat' }, 'fag'],
        ['rom', { navn: 'X', kapasitet: -1, romtype: 'vanlig' }, 'kapasitet'], ['rom', { navn: 'X', kapasitet: 10, romtype: 'borte' }, 'romtype'],
        ['laerere', { navn: 'X', maksTimer: null }, 'maksTimer'],
        ['laerere', { navn: 'X', maksTimer: 9, kanIkke: [{ dag: 'søn' }] }, 'kanIkke'],
        ['laerere', { navn: 'X', maksTimer: 9, kanIkke: [{ dag: 'man', timer: [0] }] }, 'kanIkke'],
        ['laerere', { navn: 'X', maksTimer: 9, kanIkke: [null] }, 'kanIkke'],
        ['undervisning', { navn: 'X', klasser: [] }, 'klasser'], ['undervisning', { navn: 'X', klasser: ['borte'] }, 'klasser']
    ];
    for (const [type, data, felt] of tilfeller) {
        const d = detaljer(() => G.opprett(skole(), type, 'x', data));
        assert.deepEqual(d.map(x => x.felt), [felt], JSON.stringify(data));
        assert.ok(d[0].melding);
    }
});

test('undervisning kontrolleres linje for linje', () => {
    const linje = l => ({ fag: 'mat', timerPerUke: 4, grupper: [gruppe(['a'])], ...l });
    const prov = (...linjer) => detaljer(() => G.oppdater(skole(), 'undervisning', 'u', { ...undervisning(linjer), versjon: 1 }));
    const en = (d, felt, re) => { assert.equal(d.length, 1, JSON.stringify(d)); assert.equal(d[0].felt, felt); assert.match(d[0].melding, re); };

    en(prov(linje(), linje({ fag: 'kro', timerPerUke: 0 })), 'fag.1', /helt tall/);
    en(prov(linje({ fag: 'borte' })), 'fag.0', /Faget finnes ikke/);
    en(prov(linje({ romtype: 'borte' })), 'fag.0', /Romtypen/);
    en(prov(linje({ grupper: [] })), 'fag.0', /minst én klasse/);
    en(prov(linje({ grupper: [gruppe(['a'], ['borte'])] })), 'fag.0', /lærerne/);
    en(prov(linje({ grupper: [gruppe(['a']), gruppe(['a'])] })), 'fag.0', /to ganger/);
    en(prov(linje(), linje()), 'fag.1', /to ganger/);
    en(detaljer(() => G.oppdater(skole(), 'undervisning', 'u', { ...undervisning(undefined, ['a']), versjon: 1 })), 'fag.0', /10B er ikke med/);

    const g = G.opprett(skole(), 'klasser', 'c', { navn: '10C', antallElever: 20, fag: ['mat'] });
    const u = (id, linjer, klasser) => () => G.opprett(g, 'undervisning', id, { ...undervisning(linjer, klasser), navn: 'Ny' });
    en(detaljer(u('v', [linje({ fag: 'kro', grupper: [gruppe(['c'])] })], ['c'])), 'fag.0', /10C har ikke Kroppsøving/);
    en(detaljer(u('v', [linje()], ['a'])), 'fag.0', /allerede Matematikk i undervisningen «10\. trinn»/);
    en(detaljer(u('v', [linje({ fag: 'kro', grupper: [gruppe(['a', 'b']), gruppe(['c'])] })], ['a', 'b', 'c'])), 'fag.0', /enten alle sammen/);
});

test('to klasser kan ha en time sammen, og et fag kan deles på to romtyper', () => {
    const g = G.oppdater(skole(), 'undervisning', 'u', {
        versjon: 1, ...undervisning([
            { fag: 'kro', timerPerUke: 2, grupper: [gruppe(['a', 'b'], ['l1'])] },
            { fag: 'mat', timerPerUke: 3, grupper: [gruppe(['a']), gruppe(['b'])] },
            { fag: 'mat', timerPerUke: 1, romtype: 'gym', grupper: [gruppe(['a'])] }
        ])
    });
    assert.equal(g.undervisning[0].fag.length, 3);
    assert.equal(g.undervisning[0].fag[2].romtype, 'gym');
});

test('det som er i bruk kan ikke slettes, og svaret sier hvor', () => {
    const f = (type, id) => avvist(() => G.slett(skole(), type, id, 1));
    for (const [type, id, re] of [['romtyper', 'gym', /«Kroppsøving»/], ['fag', 'mat', /«10A», «10B», «10\. trinn»/],
        ['klasser', 'a', /«10\. trinn»/], ['laerere', 'l1', /«10\. trinn»/], ['romtyper', 'vanlig', /kan ikke slettes/]]) {
        const e = f(type, id);
        assert.equal(e.kode, 'iBruk');
        assert.match(e.message, re);
    }
    // Etter at brukeren er borte, går det.
    const g = G.slett(skole(), 'undervisning', 'u', 1);
    assert.equal(G.slett(g, 'laerere', 'l1', 1).laerere.length, 0);
});

test('en endring som ødelegger for et annet element avvises og navngir det', () => {
    const d = detaljer(() => G.oppdater(skole(), 'klasser', 'a', { versjon: 1, navn: '10A', antallElever: 27, fag: ['kro'] }));
    assert.deepEqual(d, [{ felt: null, melding: '«10. trinn»: 10A har ikke Matematikk blant fagene sine.' }]);
});

test('feil som fantes fra før hindrer ikke andre endringer', () => {
    const g = skole();
    g.klasser[0].fag = ['borte'];
    assert.equal(G.oppdater(g, 'rom', 'r1', { versjon: 1, navn: '101', kapasitet: 31, romtype: 'vanlig', aktiv: true }).rom[0].kapasitet, 31);
    assert.ok(detaljer(() => G.oppdater(g, 'klasser', 'a', { versjon: 1, navn: '10A', antallElever: 28, fag: ['borte'] })).length);
});

test('feil versjon gir konflikt med gjeldende utgave, også ved sletting', () => {
    const ny = { navn: '101', kapasitet: 40, romtype: 'vanlig', aktiv: true };
    const g = G.oppdater(skole(), 'rom', 'r1', { ...ny, versjon: 1 });
    for (const fn of [() => G.oppdater(g, 'rom', 'r1', { ...ny, versjon: 1 }), () => G.oppdater(g, 'rom', 'r1', ny), () => G.slett(g, 'rom', 'r1', 1), () => G.slett(g, 'rom', 'r1', NaN)]) {
        const e = avvist(fn);
        assert.equal(e.kode, 'konflikt');
        assert.equal(e.ekstra.gjeldende.kapasitet, 40);
    }
    assert.equal(avvist(() => G.oppdater(g, 'rom', 'borte', { ...ny, versjon: 1 })).kode, 'finnesIkke');
});

test('timerutenettet må henge sammen', () => {
    const t = (fra, til) => ({ fra, til });
    const ok = { versjon: 1, dager: ['tir', 'man'], timer: [t('08:30', '09:15'), t('09:15', '10:00')] };
    const g = G.settRutenett(skole(), ok);
    assert.deepEqual(g.timerutenett, { versjon: 2, dager: ['man', 'tir'], timer: [{ nr: 1, ...ok.timer[0] }, { nr: 2, ...ok.timer[1] }] });
    for (const [endring, felt] of [[{ dager: [] }, 'dager'], [{ dager: ['søn'] }, 'dager'], [{ timer: [] }, 'timer'],
        [{ timer: Array(16).fill(t('08:00', '09:00')) }, 'timer'], [{ timer: [t('9:00', '10:00')] }, 'timer.0'], [{ timer: [t('10:00', '09:00')] }, 'timer.0'],
        [{ timer: [t('08:30', '09:15'), t('09:00', '10:00')] }, 'timer.1'], [{ timer: [null] }, 'timer.0']]) {
        assert.ok(detaljer(() => G.settRutenett(skole(), { ...ok, ...endring })).some(d => d.felt === felt), JSON.stringify(endring));
    }
    assert.equal(avvist(() => G.settRutenett(g, ok)).kode, 'konflikt');
});

test('nytt skoleår er gyldig og kan lagres uendret', () => {
    const g = G.nyttGrunnlag('2027-2028');
    assert.deepEqual(G.kryssjekk(g), []);
    assert.deepEqual(G.settRutenett(g, g.timerutenett).timerutenett, { ...g.timerutenett, versjon: 2 });
});
