/**
 * En kjøring av løseren, fra bestilling til plan.
 *
 *   venter → kjorer → ferdig (planen er lagret), utenPlan, feilet eller avbrutt
 *
 * Kjøringen og planen har samme id. Kommer den samme kømeldingen to ganger, blir
 * det derfor aldri to planer. Tilstanden skrives med ETag, så «avbryt» og
 * «ferdig» ikke kan overskrive hverandre.
 */
const path = require('node:path');
const { Worker } = require('node:worker_threads');
const lager = require('./lager');
const { hent } = require('./skolear');
const { kontroller } = require('./kontroll');

const PULS_MS = 2000;
/** Så lenge uten livstegn betyr at kjøringen er død. God margin til PULS_MS. */
const DOED_ETTER_MS = 60_000;
/** Så lenge i kø betyr at noe er galt med køen. Oppstart fra null tar normalt sekunder. */
const KO_MAKS_MS = 10 * 60_000;
const AKTIV = ['venter', 'kjorer'];

const kjoringsblob = (skolear, id) => `${skolear}/kjoringer/${id}.json`;
const planblob = (skolear, id) => `${skolear}/planer/${id}.json`;
const naa = () => new Date().toISOString();
const siden = tid => Date.now() - Date.parse(tid);

/** Kjøringen slik den skal vises. En død kjøring ser ellers ut som om den går for alltid. */
function vis(k) {
    if (k.status === 'kjorer' && siden(k.puls) > DOED_ETTER_MS) return { ...k, status: 'feilet', feil: 'Kjøringen stoppet uventet. Prøv på nytt.' };
    if (k.status === 'venter' && siden(k.bestilt) > KO_MAKS_MS) return { ...k, status: 'feilet', feil: 'Kjøringen ble aldri startet. Prøv på nytt.' };
    return k;
}
const erAktiv = k => AKTIV.includes(vis(k).status);

/** Endrer kjøringen hvis `lov(kjøring)` fortsatt stemmer. Gir den nye, eller null. */
async function endre(navn, lov, felter) {
    for (let i = 0; i < 10; i++) {
        const x = await lager.lesMedMerke(navn);
        if (!x || !lov(x.data)) return null;
        const ny = { ...x.data, ...felter };
        if (await lager.skrivHvisUendret(navn, ny, x.merke)) return ny;
    }
    throw new Error('Fikk ikke lagret tilstanden til kjøringen');
}

const avbryt = (skolear, id) => endre(kjoringsblob(skolear, id), erAktiv, { status: 'avbrutt', ferdig: naa() });

/** Regner i en egen tråd. `puls(framdrift)` kalles jevnlig, og gir false når kjøringen skal stoppe. */
async function regn(grunnlag, valg, puls, pulsMs) {
    const traad = new Worker(path.join(__dirname, 'loser/traad.js'), { workerData: { grunnlag, ...valg } });
    let framdrift = null, ferdig = false, vekk;
    const resultat = new Promise((ok, nei) => {
        traad.on('message', m => { if (m.svar) ok(m.svar); else framdrift = m.framdrift; });
        traad.once('error', nei);
        traad.once('exit', kode => nei(new Error(`Løseren stoppet med kode ${kode}`)));
    }).finally(() => { ferdig = true; vekk?.(); });
    resultat.catch(() => {}); // kastes videre under; her bare for at det ikke skal være ubehandlet imens
    try {
        while (!ferdig) {
            await new Promise(r => { vekk = r; setTimeout(r, pulsMs).unref(); });
            if (!ferdig && !await puls(framdrift)) return null;
        }
        return await resultat;
    } finally {
        await traad.terminate();
    }
}

/** Behandler én kømelding. Kaster ikke: en feil lagres på kjøringen, så siden slutter å vente. */
async function behandle({ skolear, id }, context, { pulsMs = PULS_MS } = {}) {
    const navn = kjoringsblob(skolear, id);
    // Bare den som får flyttet kjøringen fra «venter», regner. Er den i gang, avbrutt eller slettet, er det ikke mer å gjøre.
    const kjoring = await endre(navn, k => k.status === 'venter', { status: 'kjorer', startet: naa(), puls: naa() });
    if (!kjoring) return;
    const min = k => k.status === 'kjorer';
    try {
        const { data: grunnlag } = await hent(skolear);
        const feil = kontroller(grunnlag).filter(m => m.alvor === 'feil').map(m => m.melding);
        if (feil.length) return void await endre(navn, min, { status: 'utenPlan', ferdig: naa(), brudd: feil });
        const svar = await regn(grunnlag, { sekunder: kjoring.sekunder, fro: kjoring.fro },
            async framdrift => !!await endre(navn, min, { framdrift, puls: naa() }), pulsMs);
        if (!svar) return; // avbrutt eller slettet
        const { timer, brudd, gyldig, maaltall, gyldigEtterMs, ms, trekk } = svar;
        const felles = { ferdig: naa(), framdrift: null, ms, trekk };
        if (!gyldig) {
            await endre(navn, min, { ...felles, status: 'utenPlan', brudd: brudd.map(b => b.melding) });
            return;
        }
        // Planen har med grunnlaget den ble laget av, så den kan leses selv om ressursene endres senere.
        await lager.skrivJson(planblob(skolear, id), { id, skolear, laget: felles.ferdig, timer, maaltall, grunnlag });
        if (!await endre(navn, min, { ...felles, status: 'ferdig', gyldigEtterMs, maaltall })) await lager.slett(planblob(skolear, id));
    } catch (e) {
        context.error(e);
        await endre(navn, min, { status: 'feilet', ferdig: naa(), feil: `Noe gikk galt. Referanse: ${context.invocationId}` });
    }
}

module.exports = { behandle, avbryt, endre, vis, erAktiv, kjoringsblob, planblob };
