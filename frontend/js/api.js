/**
 * Kaller API-et. Kaster en feil med tekst som kan vises til brukeren. Svaret fra
 * API-et ligger i `data`, med `kode` og eventuelt `detaljer` eller `gjeldende`.
 */
export async function kall(sti, { metode = 'GET', innhold } = {}) {
    const valg = { method: metode };
    if (innhold !== undefined) {
        valg.headers = { 'Content-Type': 'application/json' };
        valg.body = JSON.stringify(innhold);
    }
    let svar;
    try {
        svar = await fetch(`/api/${sti}`, { redirect: 'manual', ...valg });
    } catch {
        throw new Error('Fikk ikke kontakt med serveren. Prøv igjen.');
    }
    // Utløpt innlogging gir en omdirigering til Entra, som fetch ikke kan følge.
    if (svar.type === 'opaqueredirect' || svar.status === 401) {
        throw new Error('Innloggingen er utløpt. Last siden på nytt.');
    }
    const data = await svar.json().catch(() => null);
    if (!svar.ok) throw Object.assign(new Error(data?.feil || `Serveren svarte med feil ${svar.status}.`), { data });
    if (data === null) throw new Error('Serveren ga et svar siden ikke forstår.');
    return data;
}
