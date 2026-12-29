/** Felles for rutene under /api/skolear/{skolear}: lese forespørselen og hente grunnlaget. */
const lager = require('./lager');
const G = require('./grunnlag');
const { Avvist } = require('./avvist');

const blobnavn = skolear => `${skolear}/grunnlag.json`;

function lesSkolear(request) {
    const { skolear } = request.params;
    if (!G.gyldigSkolear(skolear)) throw new Avvist('finnesIkke', 'Skoleåret finnes ikke.');
    return skolear;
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

module.exports = { blobnavn, lesSkolear, lesInnhold, hent };
