/**
 * Prøver at lager og kø virker i miljøet vi står i.
 *
 *   POST /api/diagnose        skriver en blob og legger en melding i køen
 *   køfunksjonen              fullfører blobben
 *   GET  /api/diagnose/{id}   leser resultatet, og rydder når det er ferdig
 *
 * Løseren skal bruke den samme veien, så virker denne, er plattformen klar.
 */
const { app, output } = require('@azure/functions');
const { randomUUID } = require('node:crypto');
const { rute, TILGANG, feil } = require('../lib/rute');
const lager = require('../lib/lager');

const KO = 'diagnose';
const blobnavn = id => `diagnose/${id}.json`;
const koUt = output.storageQueue({ queueName: KO, connection: 'AzureWebJobsStorage' });
const ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

rute('diagnoseStart', {
    metoder: ['POST'],
    sti: 'diagnose',
    tilgang: TILGANG.PLANLEGGER,
    extraOutputs: [koUt],
    handler: async (request, context) => {
        const id = randomUUID();
        await lager.klargjor();
        await lager.skrivJson(blobnavn(id), { id, status: 'venter', startet: new Date().toISOString() });
        context.extraOutputs.set(koUt, { id });
        return { status: 202, jsonBody: { id } };
    }
});

rute('diagnoseStatus', {
    metoder: ['GET'],
    sti: 'diagnose/{id}',
    tilgang: TILGANG.PLANLEGGER,
    handler: async request => {
        const { id } = request.params;
        const data = ID.test(id) ? await lager.lesJson(blobnavn(id)) : null;
        if (!data) return feil(404, 'Fant ikke denne prøven.');
        if (data.status === 'ferdig') await lager.slett(blobnavn(id));
        return { jsonBody: data };
    }
});

async function behandle(melding) {
    const data = await lager.lesJson(blobnavn(melding.id));
    if (!data) return; // allerede lest og ryddet: samme melding levert to ganger
    await lager.skrivJson(blobnavn(melding.id), { ...data, status: 'ferdig', ferdig: new Date().toISOString() });
}

app.storageQueue('diagnoseKo', { queueName: KO, connection: 'AzureWebJobsStorage', handler: behandle });

module.exports = { behandle };
