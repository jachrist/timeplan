const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { rute, registrerte, TILGANG } = require('../src/lib/rute');
require('../src/index');
const { foresporsel, kontekst } = require('./hjelp');

const FUNKSJONER = path.join(__dirname, '../src/functions');
const appRuter = [...registrerte];

test('bare ping og rollekilden er åpne uten innlogging', () => {
    assert.deepEqual(appRuter.filter(r => r.tilgang === TILGANG.ALLE).map(r => r.sti).sort(), ['ping', 'roller-swa']);
});

test('ruter som endrer noe krever planlegger', () => {
    for (const r of appRuter.filter(r => r.sti !== 'roller-swa' && r.metoder.some(m => m !== 'GET'))) {
        assert.equal(r.tilgang, TILGANG.PLANLEGGER, r.navn);
    }
});

test('alle beskyttede ruter avviser uten innlogging og med for lav rolle', async () => {
    const beskyttet = appRuter.filter(r => r.tilgang !== TILGANG.ALLE);
    assert.ok(beskyttet.length > 0);
    for (const r of beskyttet) {
        assert.equal((await r.handler(foresporsel(), kontekst())).status, 401, r.navn);
        if (r.tilgang === TILGANG.INNLOGGET) continue;
        assert.equal((await r.handler(foresporsel({ roller: [] }), kontekst())).status, 403, r.navn);
        if (r.tilgang === TILGANG.PLANLEGGER) {
            assert.equal((await r.handler(foresporsel({ roller: ['leser'] }), kontekst())).status, 403, r.navn);
        }
    }
});

test('en rute uten gyldig tilgang kan ikke registreres', () => {
    const def = { metoder: ['GET'], sti: 'x', handler: () => ({}) };
    assert.throws(() => rute('x', def), /tilgang/);
    assert.throws(() => rute('x', { ...def, tilgang: 'alle sammen' }), /tilgang/);
});

test('ingen registrerer ruter utenom rute.js, og alle filer er lastet i index.js', () => {
    const index = fs.readFileSync(path.join(__dirname, '../src/index.js'), 'utf8');
    for (const fil of fs.readdirSync(FUNKSJONER)) {
        const kode = fs.readFileSync(path.join(FUNKSJONER, fil), 'utf8');
        assert.doesNotMatch(kode, /app\.(http|get|post|put|patch|deleteRequest)\s*\(/, fil);
        assert.ok(index.includes(`./functions/${path.parse(fil).name}'`), `${fil} mangler i index.js`);
    }
});

test('en feil i handleren gir 500 uten detaljer i svaret, men med detaljer i loggen', async () => {
    rute('smeller', { metoder: ['GET'], sti: 'smeller', tilgang: TILGANG.ALLE, handler: () => { throw new Error('hemmelig sti'); } });
    const ctx = kontekst();
    const svar = await registrerte.at(-1).handler(foresporsel(), ctx);
    assert.equal(svar.status, 500);
    assert.doesNotMatch(JSON.stringify(svar), /hemmelig/);
    assert.match(ctx.logg.join(), /hemmelig sti/);
});

test('rollekilden svarer med roller, og tåler søppel', async () => {
    const h = appRuter.find(r => r.sti === 'roller-swa').handler;
    const body = JSON.stringify({ claims: [{ typ: 'roles', val: 'Timeplan.Planlegger' }] });
    assert.deepEqual((await h(foresporsel({ body }), kontekst())).jsonBody, { roles: ['leser', 'planlegger'] });
    for (const b of ['', 'null', '{"claims":5}']) {
        assert.deepEqual((await h(foresporsel({ body: b }), kontekst())).jsonBody, { roles: [] });
    }
});
