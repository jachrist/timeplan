/** Felles for testene: falske forespørsler i samme form som plattformen sender. */
function principal(roller, navn = 'test@eksempel.no') {
    const p = { identityProvider: 'aad', userId: 'abc123', userDetails: navn, userRoles: ['anonymous', 'authenticated', ...roller] };
    return Buffer.from(JSON.stringify(p)).toString('base64');
}

function foresporsel({ roller, header, params = {}, query = {}, body } = {}) {
    const headers = new Headers();
    if (roller) headers.set('x-ms-client-principal', principal(roller));
    if (header) headers.set('x-ms-client-principal', header);
    const tekst = typeof body === 'string' || body === undefined ? body : JSON.stringify(body);
    return { headers, params, query: new URLSearchParams(query), json: async () => JSON.parse(tekst) };
}

function kontekst() {
    const ut = new Map(), logg = [];
    const skriv = (...a) => logg.push(a.map(String).join(' '));
    return { invocationId: 'test-1', log: skriv, warn: skriv, error: skriv, logg, extraOutputs: ut };
}

// ---------- Azurite på en ledig port, for tester mot ekte lagring ----------
const fs = require('node:fs');
const os = require('node:os');
const net = require('node:net');
const path = require('node:path');
const { spawn } = require('node:child_process');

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

/** Starter Azurite og peker lib/lager.js dit. Gir en funksjon som stopper og rydder. */
async function startAzurite() {
    const mappe = fs.mkdtempSync(path.join(os.tmpdir(), 'azurite-'));
    const port = await ledigPort();
    const prosess = spawn(process.execPath, [require.resolve('azurite/dist/src/blob/main.js'), '--silent', '--disableTelemetry',
        '--skipApiVersionCheck', '--location', mappe, '--blobPort', String(port)], { stdio: ['ignore', 'ignore', 'inherit'] });
    await venterPaa(port);
    // Azurites faste, offentlig dokumenterte testkonto.
    process.env.MILJO = 'lokal';
    process.env.STORAGE_CONNECTION_STRING = 'DefaultEndpointsProtocol=http;AccountName=devstoreaccount1;'
        + 'AccountKey=Eby8vdM02xNOcqFlqUwJPLlmEtlCDXJ1OUzFT50uSRZ6IFsuFq2UVErCz4I6tq/K1SZFPTOtr/KBHBeksoGMGw==;'
        + `BlobEndpoint=http://127.0.0.1:${port}/devstoreaccount1;`;
    return async () => {
        const slutt = new Promise(r => prosess.once('exit', r));
        prosess.kill();
        await slutt;
        fs.rmSync(mappe, { recursive: true, force: true });
    };
}

module.exports = { principal, foresporsel, kontekst, startAzurite };
