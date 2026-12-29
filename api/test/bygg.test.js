const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { swaKonfig, byggInfo } = require('../../scripts/bygg');
const { registrerte, TILGANG } = require('../src/lib/rute');
require('../src/index');

const mal = fs.readFileSync(path.join(__dirname, '../../staticwebapp.config.mal.json'), 'utf8');
const TENANT = '11111111-2222-3333-4444-555555555555';

test('drift krever tenant og commit, lokalt er innloggingen utelatt', () => {
    assert.match(JSON.stringify(swaKonfig(mal, 'dev', { AAD_TENANT_ID: TENANT })), new RegExp(`/${TENANT}/v2.0`));
    assert.throws(() => swaKonfig(mal, 'dev', {}), /AAD_TENANT_ID/);
    assert.throws(() => byggInfo('prod', {}), /GITHUB_SHA/);
    assert.equal(swaKonfig(mal, 'lokal', {}).auth, undefined);
});

/** Første regel som treffer gjelder, slik Static Web Apps leser dem. */
function gatewayRoller(sti, metode) {
    const treff = JSON.parse(mal).routes.find(r => (!r.methods || r.methods.includes(metode))
        && (r.route.endsWith('*') ? sti.startsWith(r.route.slice(0, -1)) : r.route === sti));
    return treff.allowedRoles;
}

test('ruteregler og API-et er enige om hvem som slipper inn', () => {
    const venter = {
        [TILGANG.ALLE]: ['anonymous'],
        [TILGANG.INNLOGGET]: ['authenticated'],
        [TILGANG.LESER]: ['leser', 'planlegger']
    };
    for (const r of registrerte) for (const metode of r.metoder) {
        const roller = gatewayRoller(`/api/${r.sti}`, metode);
        if (r.tilgang === TILGANG.PLANLEGGER) {
            // GET slipper også leser gjennom porten; API-et er det som avviser.
            assert.ok(roller.includes('planlegger') && !roller.includes('authenticated') && !roller.includes('anonymous'), r.navn);
        } else assert.deepEqual(roller, venter[r.tilgang], r.navn);
    }
});

test('sidene krever en rolle', () => {
    assert.deepEqual(gatewayRoller('/index.html', 'GET'), ['leser', 'planlegger']);
});
