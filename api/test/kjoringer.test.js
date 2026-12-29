/** Kjøring av løseren gjennom API-et og køfunksjonen, mot ekte Azurite. */
const test = require('node:test');
const assert = require('node:assert/strict');
const { foresporsel, kontekst, startAzurite } = require('./hjelp');
require('../src/index');
const { registrerte } = require('../src/lib/rute');
const { behandle, kjoringsblob, planblob, endre, vis } = require('../src/lib/kjoring');
const { kontrollerPlan } = require('../src/lib/loser/plankontroll');
const lager = require('../src/lib/lager');

let stopp;
test.before(async () => { stopp = await startAzurite(); });
test.after(() => stopp());

const AAR = '2027-2028';
async function kall(navn, { params, body, roller = ['leser', 'planlegger'] } = {}) {
    const ctx = kontekst();
    const svar = await registrerte.find(r => r.navn === navn).handler(foresporsel({ roller, params: { skolear: AAR, ...params }, body }), ctx);
    assert.notEqual(svar.status, 500, ctx.logg.join('\n'));
    return { status: svar.status ?? 200, data: svar.jsonBody, melding: [...ctx.extraOutputs.values()][0] };
}
/** Bestiller en kjøring og korter den ned, så testen går fort. */
async function bestill(sekunder = 0.5) {
    const { status, data, melding } = await kall('kjoringStart', { body: { lengde: 'kort' } });
    assert.equal(status, 202, JSON.stringify(data));
    assert.deepEqual(melding, { skolear: AAR, id: data.id });
    await endre(kjoringsblob(AAR, data.id), () => true, { sekunder });
    return melding;
}
const status = async id => (await kall('kjoringHent', { params: { id } })).data;
const vent = async (test, hva) => { for (let i = 0; i < 100; i++) { if (await test()) return; await new Promise(r => setTimeout(r, 50)); } assert.fail(`ventet forgjeves på ${hva}`); };

test('testskole gir et ferdig utfylt år, men ikke i prod', async () => {
    for (const [miljo, testskole, status] of [['prod', 'liten', 400], ['lokal', 'enorm', 400], ['lokal', 'liten', 201]]) {
        const foer = process.env.MILJO;
        process.env.MILJO = miljo;
        try { assert.equal((await kall('skolearNytt', { body: { skolear: AAR, testskole } })).status, status, miljo); } finally { process.env.MILJO = foer; }
    }
});

test('fra bestilling til gyldig plan', async () => {
    const m = await bestill();
    assert.equal((await status(m.id)).status, 'venter');
    assert.equal((await kall('kjoringStart', { body: { lengde: 'kort' } })).status, 409, 'én om gangen');
    await behandle(m, kontekst());
    const k = await status(m.id);
    assert.equal(k.status, 'ferdig');
    assert.ok(k.maaltall.romIBruk >= k.maaltall.romMinst && k.gyldigEtterMs >= 0);
    const { data: plan } = await kall('planHent', { params: { id: m.id } });
    assert.deepEqual(kontrollerPlan(plan.grunnlag, plan.timer), []);

    const { ferdig } = k;
    await behandle(m, kontekst());
    assert.equal((await status(m.id)).ferdig, ferdig, 'samme melding to ganger regnes ikke på nytt');
    assert.equal((await lager.finn(`${AAR}/planer/`)).length, 1);
    assert.equal((await kall('kjoringAvbryt', { params: { id: m.id } })).data.status, 'ferdig', 'for sent å avbryte');

    assert.deepEqual((await kall('kjoringSlett', { params: { id: m.id } })).data, []);
    assert.equal((await kall('planHent', { params: { id: m.id } })).status, 404);
    await behandle(m, kontekst());
    assert.deepEqual(await lager.finn(`${AAR}/kjoringer/`), [], 'en slettet kjøring oppstår ikke igjen');
});

test('framdrift, og avbryt midt i', async () => {
    const m = await bestill(60), start = Date.now();
    const jobb = behandle(m, kontekst(), { pulsMs: 100 });
    await vent(async () => (await status(m.id)).framdrift?.andel > 0, 'framdrift');
    assert.equal((await kall('kjoringSlett', { params: { id: m.id } })).status, 409);
    await Promise.all([behandle(m, kontekst())]); // levert to ganger mens den går
    assert.equal((await status(m.id)).status, 'kjorer');
    assert.equal((await kall('kjoringAvbryt', { params: { id: m.id } })).data.status, 'avbrutt');
    await jobb;
    assert.ok(Date.now() - start < 20_000);
    assert.equal((await status(m.id)).status, 'avbrutt');
    assert.deepEqual(await lager.finn(`${AAR}/planer/`), []);
});

test('avbrutt mens den venter: regnes aldri', async () => {
    const m = await bestill();
    await kall('kjoringAvbryt', { params: { id: m.id } });
    await behandle(m, kontekst());
    assert.equal((await status(m.id)).status, 'avbrutt');
});

test('avbryt i siste liten: planen som akkurat ble lagret, blir fjernet', async () => {
    const m = await bestill(), ekte = lager.skrivJson;
    lager.skrivJson = async (navn, data) => { await ekte(navn, data); if (navn === planblob(AAR, m.id)) await kall('kjoringAvbryt', { params: { id: m.id } }); };
    try { await behandle(m, kontekst()); } finally { lager.skrivJson = ekte; }
    assert.equal((await status(m.id)).status, 'avbrutt');
    assert.deepEqual(await lager.finn(`${AAR}/planer/`), []);
});

test('en feil underveis lagres på kjøringen, uten detaljer', async () => {
    const m = await bestill(), ctx = kontekst(), ekte = lager.skrivJson;
    lager.skrivJson = async () => { throw new Error('hemmelig sti'); };
    try { await behandle(m, ctx); } finally { lager.skrivJson = ekte; }
    const k = await status(m.id);
    assert.equal(k.status, 'feilet');
    assert.doesNotMatch(JSON.stringify(k), /hemmelig/);
    assert.match(ctx.logg.join(), /hemmelig sti/);
});

test('en kjøring uten livstegn vises som feilet og sperrer ikke for en ny', async () => {
    const gammel = new Date(Date.now() - 11 * 60_000).toISOString();
    assert.equal(vis({ status: 'kjorer', puls: gammel }).status, 'feilet');
    assert.equal(vis({ status: 'venter', bestilt: gammel }).status, 'feilet');
    assert.equal(vis({ status: 'kjorer', puls: new Date().toISOString() }).status, 'kjorer');
    const m = await bestill();
    await endre(kjoringsblob(AAR, m.id), () => true, { status: 'kjorer', puls: gammel });
    assert.equal((await status(m.id)).status, 'feilet');
    const ny = await bestill();
    await kall('kjoringAvbryt', { params: { id: ny.id } });
});

test('publisering: lesere ser planen, men ikke det som er privat, og bare gyldige planer slipper gjennom', async () => {
    const leser = () => kall('publisertHent', { roller: ['leser'] });
    assert.deepEqual((await leser()).data, { plan: null });
    const a = await bestill(0.3);
    await behandle(a, kontekst());
    const params = { id: a.id };
    assert.equal((await kall('planPubliser', { params, roller: ['leser'] })).status, 403);
    assert.equal((await kall('planHent', { params, roller: ['leser'] })).status, 403);
    assert.equal((await kall('planPubliser', { params: { id: '00000000-0000-0000-0000-000000000000' } })).status, 404);
    assert.equal((await kall('planPubliser', { params })).status, 200);

    const { plan } = (await leser()).data, { data: full } = await kall('planHent', { params });
    assert.equal(plan.timer.length, full.timer.length);
    assert.ok(full.publisert && full.grunnlag.laerere.some(l => l.kanIkke.length), 'testen må ha noe privat å lete etter');
    assert.deepEqual(full.avvik, []);
    const felt = new Set();
    JSON.stringify(plan, (k, v) => { if (k && !/^\d+$/.test(k)) felt.add(k); return v; });
    assert.deepEqual([...felt].sort(), ['dag', 'dager', 'fag', 'fra', 'grunnlag', 'id', 'klasser', 'laerere', 'laget', 'navn', 'nr', 'publisert', 'rom', 'skolear', 'til', 'timer', 'timerutenett']);

    // En plan med regelbrudd: to timer i samme klasse samtidig
    const odelagt = structuredClone(full), [t1, t2] = odelagt.timer.filter(t => t.klasser[0] === full.timer[0].klasser[0]);
    Object.assign(t2, { dag: t1.dag, nr: t1.nr });
    const id = '11111111-1111-1111-1111-111111111111';
    await lager.skrivJson(planblob(AAR, id), { ...odelagt, id });
    const avvist = await kall('planPubliser', { params: { id } });
    assert.equal(avvist.status, 400);
    assert.match(avvist.data.detaljer.map(d => d.melding).join(), /har 2 timer samtidig/);
    assert.equal((await leser()).data.plan.id, a.id, 'den gamle gjelder fortsatt');
    await lager.slett(planblob(AAR, id));

    // Ressursene endres etterpå: planen står, og planleggeren får vite hva som ikke stemmer
    const { data: g } = await kall('grunnlagHent'), u = g.undervisning[0];
    const linje = { ...u.fag[0], timerPerUke: u.fag[0].timerPerUke - 1 };
    const ny = await kall('ressursEndre', { params: { type: 'undervisning', id: u.id }, body: { ...u, fag: [linje, ...u.fag.slice(1)] } });
    assert.match((await kall('planHent', { params })).data.avvik.join(), /har 5 timer i planen, men skal ha 4/);
    await kall('ressursEndre', { params: { type: 'undervisning', id: u.id }, body: { ...u, versjon: ny.data.undervisning[0].versjon } });

    assert.ok((await kall('kjoringListe')).data.find(k => k.id === a.id).publisert);
    assert.equal((await kall('kjoringSlett', { params })).status, 409, 'den som gjelder, kan ikke slettes');
    await kall('publisertTrekk');
    assert.deepEqual((await leser()).data, { plan: null });
    assert.equal((await kall('kjoringSlett', { params })).status, 200);
});

test('et grunnlag som ikke kan gå opp, avvises ved start, og forklares om det ble slik imens', async () => {
    const m = await bestill();
    const { data: g } = await kall('grunnlagHent');
    const l = g.laerere[0];
    await kall('ressursEndre', { params: { type: 'laerere', id: l.id }, body: { ...l, maksTimer: 1 } });
    await behandle(m, kontekst());
    const k = await status(m.id);
    assert.equal(k.status, 'utenPlan');
    assert.match(k.brudd[0], /Lærer 01 er satt opp med \d+ timer, men har høyst 1/);
    const avvist = await kall('kjoringStart', { body: { lengde: 'kort' } });
    assert.equal(avvist.status, 400);
    assert.match(avvist.data.detaljer[0].melding, /Lærer 01/);
    for (const body of [{}, { lengde: 'toString' }]) assert.match((await kall('kjoringStart', { body })).data.feil, /hvor lenge/);
    assert.equal((await kall('kjoringHent', { params: { id: '../grunnlag' } })).status, 404);
});
