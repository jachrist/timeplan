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
async function kall(navn, { params, body } = {}) {
    const ctx = kontekst();
    const svar = await registrerte.find(r => r.navn === navn).handler(foresporsel({ roller: ['leser', 'planlegger'], params: { skolear: AAR, ...params }, body }), ctx);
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
