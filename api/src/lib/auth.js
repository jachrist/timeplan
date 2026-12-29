/**
 * Hvem som er innlogget, og hva de har lov til.
 *
 * Static Web Apps logger inn mot Entra ID og sender identiteten videre i
 * `x-ms-client-principal`. Headeren kan bare stoles på fordi Function App-en
 * er lenket: da avviser plattformen kall som ikke kommer gjennom SWA-en.
 *
 * Rollene settes ved innlogging, i functions/roller-swa.js.
 */
const LESER = 'leser';
const PLANLEGGER = 'planlegger';

/** App-rollene i Entra og hvilke roller de gir her. Planlegger kan alt leser kan. */
const APPROLLER = {
    'Timeplan.Leser': [LESER],
    'Timeplan.Planlegger': [LESER, PLANLEGGER]
};

const ROLLE_CLAIMS = ['roles', 'http://schemas.microsoft.com/ws/2008/06/identity/claims/role'];

/** Rollene en bruker skal ha, fra claims-lista Static Web Apps sender ved innlogging. */
function rollerFraClaims(claims) {
    const ut = new Set();
    for (const c of Array.isArray(claims) ? claims : []) {
        if (!ROLLE_CLAIMS.includes(c?.typ)) continue;
        const roller = Object.hasOwn(APPROLLER, c.val) ? APPROLLER[c.val] : [];
        for (const r of roller) ut.add(r);
    }
    return [...ut];
}

/** Den innloggede brukeren, eller null. En uleselig header regnes som ikke innlogget. */
function innlogget(request) {
    const header = request.headers.get('x-ms-client-principal');
    if (!header) return null;
    let p;
    try {
        p = JSON.parse(Buffer.from(header, 'base64').toString('utf8'));
    } catch {
        return null;
    }
    const roller = Array.isArray(p?.userRoles) ? p.userRoles : [];
    if (!p?.userId || !roller.includes('authenticated')) return null;
    return {
        id: String(p.userId),
        navn: String(p.userDetails || ''),
        roller: roller.filter(r => r === LESER || r === PLANLEGGER)
    };
}

module.exports = { LESER, PLANLEGGER, APPROLLER, rollerFraClaims, innlogget };
