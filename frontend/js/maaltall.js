/** Måltallene for en plan. `retning` er -1 når lavt er best, og 1 når høyt er best. */
export const tall = (n, desimaler = 0) => n.toLocaleString('nb', { minimumFractionDigits: desimaler, maximumFractionDigits: desimaler });
export const pst = n => `${tall(100 * n)} %`;

/** Navn, visning, forklaring, verdien som sammenlignes, retning. */
export const KOLONNER = [
    ['Rom i bruk', m => `${m.romIBruk} (minst ${m.romMinst})`, 'Antall rom planen trenger, og det laveste antallet som kan være mulig', m => m.romIBruk, -1],
    ['Romsbruk', m => pst(m.romsbruk), 'Hvor stor del av uka rommene som er i bruk, er opptatt', m => m.romsbruk, 1],
    ['Setefylling', m => pst(m.setefylling), 'Hvor stor del av plassene i rommene som er fylt', m => m.setefylling, 1],
    ['Hull, klasser', m => tall(m.klassehull), 'Ledige timer midt i dagen, alle klasser til sammen', m => m.klassehull, -1],
    ['Hull, lærere', m => tall(m.laererhull), 'Ledige timer midt i dagen, alle lærere til sammen', m => m.laererhull, -1],
    ['Fag to ganger samme dag', m => tall(m.sammeDag), 'Hvor ofte en klasse har samme fag flere ganger en dag', m => m.sammeDag, -1],
    ['Rom per klasse', m => tall(m.romPerKlasse, 1), 'Hvor mange ulike vanlige klasserom en klasse er innom, i snitt', m => m.romPerKlasse, -1]
];

/** For hver kolonne: verdien som er best, eller null når alle er like og ingen skiller seg ut. */
export function beste(planer) {
    return KOLONNER.map(([, vis, , verdi, retning]) => {
        if (new Set(planer.map(vis)).size < 2) return null;
        const best = planer.reduce((a, b) => (retning * (verdi(b) - verdi(a)) > 0 ? b : a));
        return vis(best);
    });
}
