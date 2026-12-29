/**
 * Lage timeplaner: bestille en kjøring av løseren, følge den, og hente planen.
 *
 *   GET    /api/skolear/{skolear}/kjoringer              alle, nyeste først
 *   POST   /api/skolear/{skolear}/kjoringer              { lengde }, svarer 202 med kjøringen
 *   GET    /api/skolear/{skolear}/kjoringer/{id}
 *   DELETE /api/skolear/{skolear}/kjoringer/{id}         sletter også planen
 *   POST   /api/skolear/{skolear}/kjoringer/{id}/avbryt
 *   GET    /api/skolear/{skolear}/planer/{id}
 *   POST   /api/skolear/{skolear}/planer/{id}/publiser
 *   GET    /api/skolear/{skolear}/publisert              det lesere får se
 *   DELETE /api/skolear/{skolear}/publisert              trekk tilbake
 */
const { app, output } = require('@azure/functions');
const { randomInt, randomUUID } = require('node:crypto');
const { rute, TILGANG } = require('../lib/rute');
const { kontrollerPlan } = require('../lib/loser/plankontroll');
const { forLesere } = require('../lib/visning');
const { Avvist } = require('../lib/avvist');
const { lesSkolear, lesInnhold, hent } = require('../lib/skolear');
const { kontroller, grupper } = require('../lib/kontroll');
const { behandle, avbryt, vis, erAktiv, kjoringsblob, planblob } = require('../lib/kjoring');
const lager = require('../lib/lager');

const KO = 'kjoringer';
const koUt = output.storageQueue({ queueName: KO, connection: 'AzureWebJobsStorage' });
const MAKS_KJORINGER = 50;
const ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

/** Hvor lenge løseren får regne per runde. Tre runder må få plass i functionTimeout (10 min). */
const LENGDER = { kort: 0.4, vanlig: 1, lang: 3 };
const sekunderFor = (antallTimer, lengde) => Math.round(Math.min(150, Math.max(5, antallTimer / 20) * LENGDER[lengde]));

/** Hvilken plan som gjelder: `{ id, publisert }`. Planen selv ligger der den alltid har ligget. */
const publisertblob = skolear => `${skolear}/publisert.json`;

async function hentPlan(skolear, id) {
    const plan = await lager.lesJson(planblob(skolear, id));
    if (!plan) throw new Avvist('finnesIkke', 'Fant ikke planen.');
    return plan;
}

function lesId(request) {
    if (!ID.test(request.params.id)) throw new Avvist('finnesIkke', 'Fant ikke planen.');
    return request.params.id;
}
async function hentKjoring(request) {
    const skolear = lesSkolear(request), id = lesId(request), k = await lager.lesJson(kjoringsblob(skolear, id));
    if (!k) throw new Avvist('finnesIkke', 'Fant ikke kjøringen. Noen andre kan ha slettet den.');
    return { skolear, id, k };
}
async function alle(skolear) {
    const [peker, ...k] = await Promise.all([publisertblob(skolear), ...await lager.finn(`${skolear}/kjoringer/`)].map(lager.lesJson));
    return k.filter(Boolean).map(x => ({ ...vis(x), publisert: peker?.id === x.id })).sort((a, b) => (a.bestilt < b.bestilt ? 1 : -1));
}

rute('kjoringListe', {
    metoder: ['GET'], sti: 'skolear/{skolear}/kjoringer', tilgang: TILGANG.PLANLEGGER,
    handler: async request => ({ jsonBody: await alle(lesSkolear(request)) })
});

rute('kjoringStart', {
    metoder: ['POST'], sti: 'skolear/{skolear}/kjoringer', tilgang: TILGANG.PLANLEGGER,
    extraOutputs: [koUt],
    handler: async (request, context) => {
        const skolear = lesSkolear(request), { lengde } = await lesInnhold(request);
        if (!Object.hasOwn(LENGDER, String(lengde))) throw new Avvist('ugyldig', 'Velg hvor lenge løseren skal regne.');
        const { data: g } = await hent(skolear);
        const antallTimer = grupper(g).reduce((s, x) => s + x.timer, 0);
        if (!antallTimer) throw new Avvist('ugyldig', 'Registrer undervisning før du lager en timeplan.');
        const feil = kontroller(g).filter(m => m.alvor === 'feil');
        if (feil.length) throw new Avvist('ugyldig', 'Timeplanen kan ikke gå opp. Rett dette først:', { detaljer: feil.map(m => ({ felt: null, melding: m.melding })) });
        const finnes = await alle(skolear);
        if (finnes.some(erAktiv)) throw new Avvist('konflikt', 'En timeplan blir laget nå. Vent til den er ferdig, eller avbryt den.');
        if (finnes.length >= MAKS_KJORINGER) throw new Avvist('ugyldig', `Det kan være høyst ${MAKS_KJORINGER} planer i et skoleår. Slett noen først.`);

        const id = randomUUID();
        const k = { id, status: 'venter', bestilt: new Date().toISOString(), lengde, sekunder: sekunderFor(antallTimer, lengde), fro: randomInt(2 ** 31) };
        await lager.skrivJson(kjoringsblob(skolear, id), k);
        context.extraOutputs.set(koUt, { skolear, id });
        return { status: 202, jsonBody: k };
    }
});

rute('kjoringHent', {
    metoder: ['GET'], sti: 'skolear/{skolear}/kjoringer/{id}', tilgang: TILGANG.PLANLEGGER,
    handler: async request => ({ jsonBody: vis((await hentKjoring(request)).k) })
});

rute('kjoringAvbryt', {
    metoder: ['POST'], sti: 'skolear/{skolear}/kjoringer/{id}/avbryt', tilgang: TILGANG.PLANLEGGER,
    handler: async request => {
        const { skolear, id } = await hentKjoring(request);
        // Var den alt ferdig, er det den tilstanden som gjelder.
        return { jsonBody: await avbryt(skolear, id) ?? vis((await hentKjoring(request)).k) };
    }
});

rute('kjoringSlett', {
    metoder: ['DELETE'], sti: 'skolear/{skolear}/kjoringer/{id}', tilgang: TILGANG.PLANLEGGER,
    handler: async request => {
        const { skolear, id, k } = await hentKjoring(request);
        if (erAktiv(k)) throw new Avvist('iBruk', 'Planen blir laget nå. Avbryt den før du sletter.');
        if ((await lager.lesJson(publisertblob(skolear)))?.id === id) throw new Avvist('iBruk', 'Planen er publisert. Trekk den tilbake, eller publiser en annen, før du sletter.');
        await lager.slett(planblob(skolear, id));
        await lager.slett(kjoringsblob(skolear, id));
        return { jsonBody: await alle(skolear) };
    }
});

/**
 * Krever planlegger: planen har med grunnlaget, og viser når hver lærer ikke kan.
 * `avvik` er det som ikke lenger stemmer, fordi ressursene er endret etterpå.
 */
rute('planHent', {
    metoder: ['GET'], sti: 'skolear/{skolear}/planer/{id}', tilgang: TILGANG.PLANLEGGER,
    handler: async request => {
        const skolear = lesSkolear(request), id = lesId(request);
        const [plan, { data: naa }, peker] = await Promise.all([hentPlan(skolear, id), hent(skolear), lager.lesJson(publisertblob(skolear))]);
        return { jsonBody: { ...plan, publisert: peker?.id === id ? peker.publisert : null, avvik: kontrollerPlan(naa, plan.timer).map(b => b.melding) } };
    }
});

rute('planPubliser', {
    metoder: ['POST'], sti: 'skolear/{skolear}/planer/{id}/publiser', tilgang: TILGANG.PLANLEGGER,
    handler: async request => {
        const skolear = lesSkolear(request), id = lesId(request), plan = await hentPlan(skolear, id);
        const brudd = kontrollerPlan(plan.grunnlag, plan.timer);
        if (brudd.length) throw new Avvist('ugyldig', 'Planen bryter regler og kan ikke publiseres.', { detaljer: brudd.map(b => ({ felt: null, melding: b.melding })) });
        const peker = { id, publisert: new Date().toISOString() };
        await lager.skrivJson(publisertblob(skolear), peker);
        return { jsonBody: peker };
    }
});

/** Det eneste lesere får se av en plan. `plan` er null når ingen er publisert. */
rute('publisertHent', {
    metoder: ['GET'], sti: 'skolear/{skolear}/publisert', tilgang: TILGANG.LESER,
    handler: async request => {
        const skolear = lesSkolear(request), peker = await lager.lesJson(publisertblob(skolear));
        const plan = peker && await lager.lesJson(planblob(skolear, peker.id));
        return { jsonBody: { plan: plan ? forLesere(plan, peker.publisert) : null } };
    }
});

rute('publisertTrekk', {
    metoder: ['DELETE'], sti: 'skolear/{skolear}/publisert', tilgang: TILGANG.PLANLEGGER,
    handler: async request => {
        await lager.slett(publisertblob(lesSkolear(request)));
        return { jsonBody: { plan: null } };
    }
});

app.storageQueue('kjoringKo', { queueName: KO, connection: 'AzureWebJobsStorage', handler: (melding, context) => behandle(melding, context) });
