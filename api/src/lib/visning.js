/**
 * Planen slik lesere får den: hvem som har hva, når og hvor.
 *
 * Feltene plukkes ut ett for ett, så noe nytt i grunnlaget ikke følger med av seg
 * selv. Når en lærer ikke kan, timegrenser og elevtall skal aldri ut her.
 */
const navn = liste => liste.map(x => ({ id: x.id, navn: x.navn }));

function forLesere({ id, skolear, laget, timer, grunnlag: g }, publisert) {
    return {
        id, skolear, laget, publisert,
        timer: timer.map(t => ({ id: t.id, fag: t.fag, klasser: t.klasser, laerere: t.laerere, dag: t.dag, nr: t.nr, rom: t.rom })),
        grunnlag: {
            timerutenett: { dager: g.timerutenett.dager, timer: g.timerutenett.timer.map(t => ({ nr: t.nr, fra: t.fra, til: t.til })) },
            klasser: navn(g.klasser), laerere: navn(g.laerere), rom: navn(g.rom), fag: navn(g.fag)
        }
    };
}

module.exports = { forLesere };
