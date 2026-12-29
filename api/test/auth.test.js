const test = require('node:test');
const assert = require('node:assert/strict');
const { rollerFraClaims, innlogget } = require('../src/lib/auth');
const { foresporsel, principal } = require('./hjelp');

test('app-roller fra Entra gir riktige roller', () => {
    const c = val => [{ typ: 'roles', val }];
    assert.deepEqual(rollerFraClaims(c('Timeplan.Leser')), ['leser']);
    assert.deepEqual(rollerFraClaims(c('Timeplan.Planlegger')), ['leser', 'planlegger']);
    assert.deepEqual(rollerFraClaims([{ typ: 'http://schemas.microsoft.com/ws/2008/06/identity/claims/role', val: 'Timeplan.Leser' }]), ['leser']);
});

test('alt annet gir ingen roller', () => {
    for (const c of [undefined, null, 'tull', [], [null], [{ typ: 'roles', val: 'planlegger' }],
        [{ typ: 'name', val: 'Timeplan.Planlegger' }], [{ typ: 'roles', val: 'constructor' }]]) {
        assert.deepEqual(rollerFraClaims(c), []);
    }
});

test('innlogget leser navn og roller, og tar ikke med ukjente roller', () => {
    assert.deepEqual(innlogget(foresporsel({ roller: ['leser', 'admin'] })), { id: 'abc123', navn: 'test@eksempel.no', roller: ['leser'] });
});

test('manglende, uleselig eller uautentisert header er ikke innlogget', () => {
    const anonym = Buffer.from(JSON.stringify({ userId: 'x', userRoles: ['anonymous', 'planlegger'] })).toString('base64');
    for (const header of [undefined, '%%%', Buffer.from('null').toString('base64'), anonym]) {
        assert.equal(innlogget(foresporsel({ header })), null);
    }
    assert.ok(innlogget(foresporsel({ header: principal([]) })));
});

test('app-rollene som registreres i Entra er de samme som API-et kjenner', () => {
    const { APPROLLER } = require('../src/lib/auth');
    const registrert = require('../../infra/approller.json').map(r => r.value);
    assert.deepEqual(registrert.sort(), Object.keys(APPROLLER).sort());
});
