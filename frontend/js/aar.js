/** Skoleåret brukeren sist valgte, så det følger med mellom sidene. */
const NOKKEL = 'skolear';

export function huskAar(skolear) {
    try { localStorage.setItem(NOKKEL, skolear); } catch { /* sperret lagring: da velges det nyeste året */ }
}
export function forsteAar(aar) {
    let sist = null;
    try { sist = localStorage.getItem(NOKKEL); } catch { /* som over */ }
    return aar.includes(sist) ? sist : aar[0];
}
