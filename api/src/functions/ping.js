/** GET /api/ping: hvilken versjon som kjører. Eneste rute uten innlogging utenom rollekilden. */
const { rute, TILGANG } = require('../lib/rute');
const { miljonavn, bygg } = require('../lib/miljo');

rute('ping', {
    metoder: ['GET'],
    sti: 'ping',
    tilgang: TILGANG.ALLE,
    handler: async () => ({ jsonBody: { ok: true, miljo: miljonavn(), node: process.version, bygg: bygg() } })
});
