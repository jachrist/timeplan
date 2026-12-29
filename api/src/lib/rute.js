/**
 * Den eneste veien til å registrere en HTTP-rute.
 *
 * Hver rute må si hvem som har tilgang. Glemmes det, stopper oppstarten, i
 * stedet for at ruta blir stående åpen. En test krever at ingen kaller
 * app.http() utenom denne fila.
 */
const { app } = require('@azure/functions');
const { LESER, PLANLEGGER, innlogget } = require('./auth');
const { Avvist } = require('./avvist');

const TILGANG = Object.freeze({
    ALLE: 'alle',             // også uten innlogging
    INNLOGGET: 'innlogget',   // uansett rolle
    LESER,
    PLANLEGGER
});
const KJENTE = new Set(Object.values(TILGANG));
const registrerte = [];

const feil = (status, melding) => ({ status, jsonBody: { feil: melding } });

function medTilgang(tilgang, handler) {
    return async (request, context) => {
        const bruker = innlogget(request);
        if (tilgang !== TILGANG.ALLE) {
            if (!bruker) return feil(401, 'Du må logge inn.');
            if (tilgang !== TILGANG.INNLOGGET && !bruker.roller.includes(tilgang)) {
                return feil(403, `Dette krever rollen ${tilgang}.`);
            }
        }
        try {
            return await handler(request, context, bruker);
        } catch (e) {
            if (e instanceof Avvist) return { status: e.status, jsonBody: { feil: e.message, kode: e.kode, ...e.ekstra } };
            // Detaljene hører hjemme i loggen, ikke i svaret.
            context.error(e);
            return feil(500, `Noe gikk galt. Referanse: ${context.invocationId}`);
        }
    };
}

function rute(navn, { metoder, sti, tilgang, handler, ...resten }) {
    if (!KJENTE.has(tilgang)) throw new Error(`Ruta ${navn} mangler gyldig tilgang`);
    if (!metoder?.length || !sti) throw new Error(`Ruta ${navn} mangler metoder eller sti`);
    const pakket = medTilgang(tilgang, handler);
    registrerte.push({ navn, metoder, sti, tilgang, handler: pakket });
    app.http(navn, { ...resten, methods: metoder, route: sti, authLevel: 'anonymous', handler: pakket });
}

module.exports = { rute, TILGANG, feil, registrerte };
