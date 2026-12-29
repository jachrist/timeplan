/** En forespørsel vi forstår, men ikke utfører. Teksten vises til brukeren. */
const STATUS = { ugyldig: 400, finnesIkke: 404, konflikt: 409, iBruk: 409 };

class Avvist extends Error {
    constructor(kode, melding, ekstra = {}) {
        super(melding);
        this.kode = kode;
        this.status = STATUS[kode];
        this.ekstra = ekstra;
    }
}

module.exports = { Avvist };
