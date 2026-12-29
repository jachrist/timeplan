/** Skoleåret brukeren sist valgte, så det følger med mellom sidene. Ellers det som pågår, ellers det nyeste. */
const NOKKEL = 'skolear';

export function huskAar(skolear) {
    try { localStorage.setItem(NOKKEL, skolear); } catch { /* sperret lagring: da velges det nyeste året */ }
}
export function forsteAar(aar) {
    let sist = null;
    try { sist = localStorage.getItem(NOKKEL); } catch { /* som over */ }
    const naa = new Date(), start = naa.getFullYear() - (naa.getMonth() < 7 ? 1 : 0);
    return [sist, `${start}-${start + 1}`].find(a => aar.includes(a)) ?? aar[0];
}
