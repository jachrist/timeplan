/** Kjører mot en ekte Azurite, startet her, på egne porter. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const net = require('node:net');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { lagringsvalg } = require('../src/lib/lager');
const { foresporsel, kontekst } = require('./hjelp');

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

const ledigPort = () => new Promise((ok, nei) => {
    const s = net.createServer().once('error', nei).listen(0, '127.0.0.1', () => {
        const { port } = s.address();
        s.close(() => ok(port));
    });
});

async function venterPaa(port) {
    for (let i = 0; i < 100; i++) {
        const oppe = await new Promise(ok => {
            const s = net.connect(port, '127.0.0.1', () => { s.destroy(); ok(true); }).once('error', () => ok(false));
        });
        if (oppe) return;
        await new Promise(r => setTimeout(r, 100));
    }
    throw new Error('Azurite startet ikke');
}

test('diagnosen går hele veien: start, kø, status, rydding', async t => {
    const mappe = fs.mkdtempSync(path.join(os.tmpdir(), 'azurite-'));
    const port = await ledigPort();
    const azurite = spawn(process.execPath, [require.resolve('azurite/dist/src/blob/main.js'), '--silent', '--disableTelemetry', '--skipApiVersionCheck',
        '--location', mappe, '--blobPort', String(port)], { stdio: 'inherit' });
    t.after(async () => {
        const slutt = new Promise(r => azurite.once('exit', r));
        azurite.kill();
        await slutt;
        fs.rmSync(mappe, { recursive: true, force: true });
    });
    await venterPaa(port);

    // Azurites faste, offentlig dokumenterte testkonto.
    process.env.MILJO = 'lokal';
    process.env.STORAGE_CONNECTION_STRING = 'DefaultEndpointsProtocol=http;AccountName=devstoreaccount1;'
        + 'AccountKey=Eby8vdM02xNOcqFlqUwJPLlmEtlCDXJ1OUzFT50uSRZ6IFsuFq2UVErCz4I6tq/K1SZFPTOtr/KBHBeksoGMGw==;'
        + `BlobEndpoint=http://127.0.0.1:${port}/devstoreaccount1;`;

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
