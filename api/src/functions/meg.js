/** GET /api/meg: hvem den innloggede er, og hvilke roller de har. */
const { rute, TILGANG } = require('../lib/rute');

rute('meg', {
    metoder: ['GET'],
    sti: 'meg',
    tilgang: TILGANG.INNLOGGET,
    handler: async (request, context, bruker) => ({ jsonBody: { navn: bruker.navn, roller: bruker.roller } })
});
