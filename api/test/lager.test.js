const test = require('node:test');
const assert = require('node:assert/strict');
const { lagringsvalg } = require('../src/lib/lager');
const { foresporsel, kontekst, startAzurite } = require('./hjelp');

test('drift bruker alltid managed identity, også når en tilkoblingsstreng er satt', () => {
    const v = lagringsvalg({ MILJO: 'prod', STORAGE_ACCOUNT_NAME: 'sttest', AZURE_CLIENT_ID: 'id', STORAGE_CONNECTION_STRING: 'hemmelig' });
    assert.deepEqual(v, { maate: 'identitet', url: 'https://sttest.blob.core.windows.net', klientId: 'id' });
});

test('ufullstendig oppsett stopper med navnet på det som mangler', () => {
    assert.throws(() => lagringsvalg({ MILJO: 'dev', AZURE_CLIENT_ID: 'id' }), /STORAGE_ACCOUNT_NAME/);
    assert.throws(() => lagringsvalg({ MILJO: 'dev', STORAGE_ACCOUNT_NAME: 'sttest' }), /AZURE_CLIENT_ID/);
    assert.throws(() => lagringsvalg({ MILJO: 'lokal' }), /STORAGE_CONNECTION_STRING/);
    assert.throws(() => lagringsvalg({ STORAGE_CONNECTION_STRING: 'x' }), /MILJO/);
});

test('diagnosen går hele veien: start, kø, status, rydding', async t => {
    t.after(await startAzurite());
    require('../src/index');
    const { registrerte } = require('../src/lib/rute');
    const { behandle } = require('../src/functions/diagnose');
    const kall = (navn, params) => {
        const ctx = kontekst();
        return registrerte.find(r => r.navn === navn).handler(foresporsel({ roller: ['leser', 'planlegger'], params }), ctx)
            .then(svar => ({ svar, ctx }));
    };

    const { svar, ctx } = await kall('diagnoseStart');
    assert.equal(svar.status, 202, ctx.logg.join('\n'));
    const { id } = svar.jsonBody;
    const [melding] = [...ctx.extraOutputs.values()];
    assert.deepEqual(melding, { id });

    assert.equal((await kall('diagnoseStatus', { id })).svar.jsonBody.status, 'venter');
    await behandle(melding);
    assert.equal((await kall('diagnoseStatus', { id })).svar.jsonBody.status, 'ferdig');
    assert.equal((await kall('diagnoseStatus', { id })).svar.status, 404, 'blobben skal være ryddet');

    await behandle(melding); // samme melding levert på nytt
    assert.equal((await kall('diagnoseStatus', { id })).svar.status, 404, 'skal ikke gjenoppstå');
    assert.equal((await kall('diagnoseStatus', { id: '../2027-2028/grunnlag' })).svar.status, 404);
});
