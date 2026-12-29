#!/usr/bin/env node
/**
 * Måler løseren på testskolene, på denne maskinen.
 *
 *   node scripts/maal-loser.js [skole] [sekunder] [frø, f.eks. 1,2,3]
 */
const { lagTestskole, STORRELSER } = require('../api/src/lib/testskole');
const { kontroller } = require('../api/src/lib/kontroll');
const { los } = require('../api/src/lib/loser/los');

const [skole, sekunder = '10', fro = '1,2,3,4,5'] = process.argv.slice(2);
const pst = x => `${Math.round(100 * x)} %`;
for (const s of STORRELSER) {
    if (skole && s !== skole) continue;
    const g = lagTestskole('2027-2028', s), feil = kontroller(g).filter(m => m.alvor === 'feil');
    if (feil.length) throw new Error(feil.map(f => f.melding).join('\n'));
    for (const f of fro.split(',').map(Number)) {
        const r = los(g, { fro: f, sekunder: Number(sekunder) }), m = r.maaltall;
        console.log(`${s} frø ${f}: ${r.gyldig ? `gyldig etter ${(r.gyldigEtterMs / 1000).toFixed(1)} s` : `IKKE GYLDIG, ${r.brudd.length} brudd`} | rom ${m.romIBruk} (minst ${m.romMinst})`
            + ` | romsbruk ${pst(m.romsbruk)} | setefylling ${pst(m.setefylling)} | klassehull ${m.klassehull} | lærerhull ${(m.laererhull / g.laerere.length).toFixed(1)} per lærer`
            + ` | samme dag ${m.sammeDag} | rom per klasse ${m.romPerKlasse.toFixed(1)} | ${Math.round(r.trekk / r.ms)}k trekk/s | ${(r.ms / 1000).toFixed(0)} s`);
    }
}
