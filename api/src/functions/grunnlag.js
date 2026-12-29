/**
 * Skoleår og ressursene i dem.
 *
 *   GET    /api/skolear                         årene som finnes
 *   POST   /api/skolear                         nytt, tomt år
 *   GET    /api/skolear/{skolear}/grunnlag      alt i ett år
 *   PUT    /api/skolear/{skolear}/timerutenett
 *   PUT    /api/skolear/{skolear}/kalender
 *   GET    /api/skolear/{skolear}/kalender      hver dato, og antall skoledager
 *   GET    /api/skolear/{skolear}/kontroll      forhåndskontrollen
 *   POST   /api/skolear/{skolear}/import/{type} CSV, prøvd eller lagret
 *   POST   /api/skolear/{skolear}/{type}
 *   PUT    /api/skolear/{skolear}/{type}/{id}
 *   DELETE /api/skolear/{skolear}/{type}/{id}?versjon=n
 *
 * Endringer svarer med hele grunnlaget, så siden også får med det andre har gjort.
 */
const { randomUUID } = require('node:crypto');
const { rute, TILGANG } = require('../lib/rute');
const { Avvist } = require('../lib/avvist');
const lager = require('../lib/lager');
const G = require('../lib/grunnlag');
const kalender = require('../lib/kalender');
const { kontroller } = require('../lib/kontroll');
const { importer } = require('../lib/importer');

const FORSOK = 10;
const blobnavn = skolear => `${skolear}/grunnlag.json`;

function lesSkolear(request) {
    const { skolear } = request.params;
    if (!G.gyldigSkolear(skolear)) throw new Avvist('finnesIkke', 'Skoleåret finnes ikke.');
    return skolear;
}

function lesType(request) {
    const { type } = request.params;
    if (!G.typeFinnes(type)) throw new Avvist('finnesIkke', 'Denne ressursen finnes ikke.');
    return type;
}

async function lesInnhold(request) {
    let data = null;
    try {
        data = await request.json();
    } catch { /* samme svar som for annet uventet innhold */ }
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Avvist('ugyldig', 'Innholdet kunne ikke leses.');
    return data;
}

async function hent(skolear) {
    const x = await lager.lesMedMerke(blobnavn(skolear));
    if (!x) throw new Avvist('finnesIkke', 'Skoleåret finnes ikke.');
    return { ...x, data: G.oppgrader(x.data) };
}

/** Leser, endrer og skriver. Kom noen andre imellom, gjøres endringen på nytt på deres utgave. */
async function endre(skolear, endring) {
    for (let i = 0; i < FORSOK; i++) {
        const { data, merke } = await hent(skolear);
        const nytt = endring(data);
        if (await lager.skrivHvisUendret(blobnavn(skolear), nytt, merke)) return nytt;
        await new Promise(r => setTimeout(r, Math.random() * 50 * (i + 1)));
    }
    throw new Avvist('konflikt', 'Mange lagrer samtidig akkurat nå. Prøv igjen.');
}

rute('skolearListe', {
    metoder: ['GET'], sti: 'skolear', tilgang: TILGANG.LESER,
    handler: async () => {
        await lager.klargjor();
        return { jsonBody: (await lager.mapper()).filter(G.gyldigSkolear).sort().reverse() };
    }
});

rute('skolearNytt', {
    metoder: ['POST'], sti: 'skolear', tilgang: TILGANG.PLANLEGGER,
    handler: async request => {
        const { skolear } = await lesInnhold(request);
        if (!G.gyldigSkolear(skolear)) throw new Avvist('ugyldig', 'Skriv skoleåret som 2027-2028.');
        await lager.klargjor();
        const nytt = G.nyttGrunnlag(skolear);
        if (!await lager.skrivHvisUendret(blobnavn(skolear), nytt, null)) throw new Avvist('konflikt', `Skoleåret ${skolear} finnes allerede.`);
        return { status: 201, jsonBody: nytt };
    }
});

// Krever planlegger: grunnlaget viser når hver lærer ikke kan, og det trenger ikke lesere.
rute('grunnlagHent', {
    metoder: ['GET'], sti: 'skolear/{skolear}/grunnlag', tilgang: TILGANG.PLANLEGGER,
    handler: async request => ({ jsonBody: (await hent(lesSkolear(request))).data })
});

rute('timerutenettLagre', {
    metoder: ['PUT'], sti: 'skolear/{skolear}/timerutenett', tilgang: TILGANG.PLANLEGGER,
    handler: async request => {
        const skolear = lesSkolear(request), data = await lesInnhold(request);
        return { jsonBody: await endre(skolear, g => G.settRutenett(g, data)) };
    }
});

rute('kalenderLagre', {
    metoder: ['PUT'], sti: 'skolear/{skolear}/kalender', tilgang: TILGANG.PLANLEGGER,
    handler: async request => {
        const skolear = lesSkolear(request), data = await lesInnhold(request);
        return { jsonBody: await endre(skolear, g => G.settKalender(g, data)) };
    }
});

rute('kalenderHent', {
    metoder: ['GET'], sti: 'skolear/{skolear}/kalender', tilgang: TILGANG.LESER,
    handler: async request => ({ jsonBody: kalender.oversikt((await hent(lesSkolear(request))).data) })
});

rute('kontroll', {
    metoder: ['GET'], sti: 'skolear/{skolear}/kontroll', tilgang: TILGANG.PLANLEGGER,
    handler: async request => ({ jsonBody: kontroller((await hent(lesSkolear(request))).data) })
});

/** `{ tekst, prov: true }` sier hva som ville skjedd, uten å lagre. */
rute('ressursImport', {
    metoder: ['POST'], sti: 'skolear/{skolear}/import/{type}', tilgang: TILGANG.PLANLEGGER,
    handler: async request => {
        const skolear = lesSkolear(request), type = lesType(request), { tekst, prov } = await lesInnhold(request);
        if (typeof tekst !== 'string' || tekst.length > 1_000_000) throw new Avvist('ugyldig', 'Teksten mangler eller er for lang.');
        let svar;
        const kjor = g => { svar = importer(g, type, tekst, randomUUID); return svar.grunnlag; };
        if (prov) kjor((await hent(skolear)).data);
        else await endre(skolear, kjor);
        const { grunnlag, ...antall } = svar;
        return { jsonBody: prov ? antall : { ...antall, grunnlag } };
    }
});

rute('ressursNy', {
    metoder: ['POST'], sti: 'skolear/{skolear}/{type}', tilgang: TILGANG.PLANLEGGER,
    handler: async request => {
        const skolear = lesSkolear(request), type = lesType(request), data = await lesInnhold(request);
        const id = randomUUID();
        return { status: 201, jsonBody: await endre(skolear, g => G.opprett(g, type, id, data)) };
    }
});

rute('ressursEndre', {
    metoder: ['PUT'], sti: 'skolear/{skolear}/{type}/{id}', tilgang: TILGANG.PLANLEGGER,
    handler: async request => {
        const skolear = lesSkolear(request), type = lesType(request), data = await lesInnhold(request);
        return { jsonBody: await endre(skolear, g => G.oppdater(g, type, request.params.id, data)) };
    }
});

rute('ressursSlett', {
    metoder: ['DELETE'], sti: 'skolear/{skolear}/{type}/{id}', tilgang: TILGANG.PLANLEGGER,
    handler: async request => {
        const skolear = lesSkolear(request), type = lesType(request), versjon = Number(request.query.get('versjon'));
        return { jsonBody: await endre(skolear, g => G.slett(g, type, request.params.id, versjon)) };
    }
});
