/**
 * POST /api/roller-swa: rollekilden for Static Web Apps (`rolesSource`).
 *
 * Plattformen kaller denne én gang ved innlogging, før brukeren har noen
 * identitet hos oss, og må derfor slippe inn uten innlogging. Et kall utenfra
 * gir ingen tilgang: svaret brukes bare når det er plattformen som spør.
 */
const { rute, TILGANG } = require('../lib/rute');
const { rollerFraClaims } = require('../lib/auth');

rute('rollerSwa', {
    metoder: ['POST'],
    sti: 'roller-swa',
    tilgang: TILGANG.ALLE,
    handler: async (request, context) => {
        let bruker = null;
        try {
            bruker = await request.json();
        } catch {
            context.warn('roller-swa: uleselig innhold, gir ingen roller');
        }
        const roller = rollerFraClaims(bruker?.claims);
        // Antall, ikke navn: en innlogging uten roller må kunne feilsøkes.
        context.log(`roller-swa: ${bruker?.claims?.length ?? 0} claims ga rollene [${roller.join(', ')}]`);
        return { jsonBody: { roles: roller } };
    }
});
