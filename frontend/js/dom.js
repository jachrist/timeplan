/** Lager et element. Tekst settes alltid som tekst, aldri som HTML. */
export function h(tagg, egenskaper = {}, ...barn) {
    const el = document.createElement(tagg);
    for (const [navn, verdi] of Object.entries(egenskaper)) {
        if (verdi === undefined || verdi === null || verdi === false) continue;
        if (navn.startsWith('on')) el.addEventListener(navn.slice(2), verdi);
        else if (navn === 'value' || navn === 'checked') el[navn] = verdi;
        else el.setAttribute(navn, verdi === true ? '' : verdi);
    }
    el.append(...barn.flat(Infinity).filter(b => b !== null && b !== undefined && b !== false));
    if (tagg === 'select' && egenskaper.value !== undefined) el.value = egenskaper.value;
    return el;
}

export const el = id => document.getElementById(id);
