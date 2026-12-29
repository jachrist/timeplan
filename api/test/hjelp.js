/** Felles for testene: falske forespørsler i samme form som plattformen sender. */
function principal(roller, navn = 'test@eksempel.no') {
    const p = { identityProvider: 'aad', userId: 'abc123', userDetails: navn, userRoles: ['anonymous', 'authenticated', ...roller] };
    return Buffer.from(JSON.stringify(p)).toString('base64');
}

function foresporsel({ roller, header, params = {}, body } = {}) {
    const headers = new Headers();
    if (roller) headers.set('x-ms-client-principal', principal(roller));
    if (header) headers.set('x-ms-client-principal', header);
    return { headers, params, json: async () => JSON.parse(body) };
}

function kontekst() {
    const ut = new Map(), logg = [];
    const skriv = (...a) => logg.push(a.map(String).join(' '));
    return { invocationId: 'test-1', log: skriv, warn: skriv, error: skriv, logg, extraOutputs: ut };
}

module.exports = { principal, foresporsel, kontekst };
