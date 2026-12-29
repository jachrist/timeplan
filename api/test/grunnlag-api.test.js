/** Rutene for skoleår og ressurser, mot ekte Azurite. */
const test = require('node:test');
const assert = require('node:assert/strict');
const { foresporsel, kontekst, startAzurite } = require('./hjelp');
require('../src/index');
const { registrerte } = require('../src/lib/rute');

let stopp;
test.before(async () => { stopp = await startAzurite(); });
test.after(() => stopp());

const AAR = '2027-2028';
async function kall(navn, { params, body, query, roller = ['leser', 'planlegger'] } = {}) {
    const ctx = kontekst();
    const svar = await registrerte.find(r => r.navn === navn).handler(foresporsel({ roller, params: { skolear: AAR, ...params }, body, query }), ctx);
    assert.notEqual(svar.status, 500, ctx.logg.join('\n'));
    return { status: svar.status ?? 200, data: svar.jsonBody };
}
const rom = navn => ({ navn, kapasitet: 30, romtype: 'vanlig', aktiv: true });

test('skoleår: tom liste, opprett, avvis duplikat og ugyldig', async () => {
    assert.deepEqual((await kall('skolearListe')).data, []);
    assert.equal((await kall('grunnlagHent')).status, 404);
    assert.equal((await kall('skolearNytt', { body: { skolear: AAR } })).status, 201);
    assert.equal((await kall('skolearNytt', { body: { skolear: '2028-2029' } })).status, 201);
    assert.equal((await kall('skolearNytt', { body: { skolear: AAR } })).status, 409);
    for (const body of [{ skolear: 'diagnose' }, [], 'tull']) assert.equal((await kall('skolearNytt', { body })).status, 400);
    assert.deepEqual((await kall('skolearListe', { roller: ['leser'] })).data, ['2028-2029', AAR]);
});

test('ressurs: opprett, endre, konflikt, slett', async () => {
    const ny = await kall('ressursNy', { params: { type: 'rom' }, body: rom('101') });
    assert.equal(ny.status, 201);
    const { id } = ny.data.rom[0];
    const params = { type: 'rom', id };
    assert.equal((await kall('ressursEndre', { params, body: { ...rom('101'), kapasitet: 40, versjon: 1 } })).data.rom[0].kapasitet, 40);
    const k = await kall('ressursEndre', { params, body: { ...rom('101'), kapasitet: 20, versjon: 1 } });
    assert.equal(k.status, 409);
    assert.equal(k.data.kode, 'konflikt');
    assert.equal(k.data.gjeldende.kapasitet, 40);
    assert.equal((await kall('ressursSlett', { params, query: { versjon: 1 } })).status, 409);
    assert.equal((await kall('ressursSlett', { params, query: { versjon: 2 } })).status, 200);
    assert.deepEqual((await kall('grunnlagHent')).data.rom, []);
});

test('ukjent år, ukjent ressurs og ugyldig innhold', async () => {
    const body = rom('1');
    assert.equal((await kall('ressursNy', { params: { skolear: '2030-2031', type: 'rom' }, body })).status, 404);
    for (const type of ['timerutenett', 'skolear', 'constructor', '__proto__']) assert.equal((await kall('ressursNy', { params: { type }, body })).status, 404, type);
    const u = await kall('ressursNy', { params: { type: 'rom' }, body: { ...body, kapasitet: 0 } });
    assert.equal(u.status, 400);
    assert.deepEqual(u.data.detaljer.map(d => d.felt), ['kapasitet']);
});

test('samtidige endringer av ulike ting går ikke tapt', async () => {
    const svar = await Promise.all(Array.from({ length: 8 }, (_, i) => kall('ressursNy', { params: { type: 'rom' }, body: rom(`S${i}`) })));
    assert.deepEqual(svar.map(s => s.status), Array(8).fill(201));
    const { data } = await kall('grunnlagHent');
    assert.deepEqual(data.rom.map(r => r.navn).sort(), Array.from({ length: 8 }, (_, i) => `S${i}`));
});

test('samtidige endringer av samme element: én vinner, resten får konflikt', async () => {
    const { id } = (await kall('grunnlagHent')).data.rom[0];
    const svar = await Promise.all([1, 2, 3, 4].map(k => kall('ressursEndre', { params: { type: 'rom', id }, body: { ...rom('Kappløp'), kapasitet: k, versjon: 1 } })));
    assert.deepEqual(svar.map(s => s.status).sort(), [200, 409, 409, 409]);
    const vinner = svar.findIndex(s => s.status === 200) + 1;
    assert.equal((await kall('grunnlagHent')).data.rom.find(r => r.id === id).kapasitet, vinner);
});

test('timerutenett lagres', async () => {
    const { timerutenett } = (await kall('grunnlagHent')).data;
    const { data } = await kall('timerutenettLagre', { body: { ...timerutenett, dager: ['man'] } });
    assert.deepEqual(data.timerutenett.dager, ['man']);
});

test('lesere ser skoleår, men ikke grunnlaget med lærerne', async () => {
    assert.equal((await kall('grunnlagHent', { roller: ['leser'] })).status, 403);
});

test('kalender, kontroll og import gjennom API-et', async () => {
    const params = { skolear: '2028-2029' }, fagParams = { ...params, type: 'fag' };
    const { data: g } = await kall('grunnlagHent', { params });
    const { versjon, ...k } = g.kalender;
    const ny = await kall('kalenderLagre', { params, body: { ...k, stengt: [], versjon } });
    assert.equal(ny.data.kalender.versjon, versjon + 1);
    assert.equal((await kall('kalenderLagre', { params, body: { ...k, versjon } })).status, 409);
    assert.ok((await kall('kalenderHent', { params, roller: ['leser'] })).data.antall > 180);
    assert.equal((await kall('kontroll', { params, roller: ['leser'] })).status, 403);
    assert.equal((await kall('kontroll', { params })).data[0].regel, 'tomt');

    const tekst = 'Navn\nNorsk\nEngelsk';
    assert.deepEqual((await kall('ressursImport', { params: fagParams, body: { tekst, prov: true } })).data, { nye: 2, endret: 0, uendret: 0 });
    assert.equal((await kall('grunnlagHent', { params })).data.fag.length, 0, 'prøving lagrer ikke');
    assert.equal((await kall('ressursImport', { params: fagParams, body: { tekst } })).data.grunnlag.fag.length, 2);
    assert.equal((await kall('grunnlagHent', { params })).data.fag.length, 2);
    assert.equal((await kall('ressursImport', { params: fagParams, body: {} })).status, 400);
    assert.equal((await kall('ressursImport', { params: fagParams, body: { tekst }, roller: ['leser'] })).status, 403);
    assert.equal((await kall('ressursImport', { params: { ...params, type: 'x' }, body: { tekst } })).status, 404);
});
