/**
 * Løseren: simulert avkjøling over tidspunktene, og så romfordeling.
 *
 * Leser verken lagring eller miljø. Med samme `fro` og `maksTrekk` blir planen
 * den samme hver gang. Med `sekunder` avhenger den av hvor rask maskinen er.
 */
const { VANLIG } = require('../grunnlag');
const { lagOppgave, rompuljer } = require('./oppgave');
const { velgRom, fordel, samleKlassene } = require('./rom');
const { kontrollerPlan } = require('./plankontroll');
const { maaltall } = require('./maaltall');

/** `brudd` er straffen for å bryte en regel som må holde. Resten er ønsker. */
const VEKTER = Object.freeze({ brudd: 60, klassehull: 6, romtopp: 4, sammeDag: 3, laererhull: 1 });
const RUNDER = 3;
const VARM = 20, KALD = 0.3;

function lagRng(s) {
    return () => {
        s = (s + 0x6D2B79F5) | 0;
        let t = Math.imul(s ^ (s >>> 15), 1 | s);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

/** Kostnaden ved rommene på ett tidspunkt, regnet fra hvor mange timer som har hvert romkrav. */
function lagRomkost(o) {
    const puljer = rompuljer(o), krav = [], kravNr = new Map();
    const nr = t => {
        const n = `${t.romtype} ${t.elever}`;
        if (!kravNr.has(n)) { kravNr.set(n, krav.length); krav.push({ romtype: t.romtype, elever: t.elever }); }
        return kravNr.get(n);
    };
    const avTime = Int32Array.from(o.timer, nr);
    // Kravene i den rekkefølgen rom fordeles: spesialrom først, så største gruppe.
    const plan = puljer.map(p => {
        const mine = krav.map((k, i) => ({ ...k, i })).filter(k => p.typer.includes(k.romtype))
            .sort((a, b) => (a.romtype === VANLIG) - (b.romtype === VANLIG) || b.elever - a.elever);
        const kan = k => o.rom.map((r, i) => ({ ...r, i })).filter(r => r.kapasitet >= k.elever && (r.romtype === k.romtype || (k.romtype === VANLIG && o.apne.has(r.romtype)))).map(r => r.i);
        const rom = mine.map(kan);
        return { nr: mine.map(k => k.i), rom, storeNok: rom.map(r => r.length), enkel: new Set(mine.map(k => k.romtype)).size === 1, minst: p.minst };
    });
    const brukt = new Int32Array(o.rom.length);
    let merke = 0;
    const antall = new Int32Array(o.S * krav.length), K = krav.length;

    /** Gir [timer uten rom, timer over målet for samtidige rom] i `ut`. */
    function regn(t, ut) {
        let mangler = 0, topp = 0;
        for (const p of plan) {
            let sum = 0;
            if (p.enkel) {
                // Én romtype: de n største gruppene må ha n rom som er store nok.
                let m = 0;
                for (let j = 0; j < p.nr.length; j++) { sum += antall[t * K + p.nr[j]]; if (sum - p.storeNok[j] > m) m = sum - p.storeNok[j]; }
                mangler += m;
            } else {
                merke++;
                for (let j = 0; j < p.nr.length; j++) for (let n = antall[t * K + p.nr[j]]; n > 0; n--) {
                    sum++;
                    const mulige = p.rom[j];
                    let i = 0;
                    while (i < mulige.length && brukt[mulige[i]] === merke) i++;
                    if (i < mulige.length) brukt[mulige[i]] = merke; else mangler++;
                }
            }
            if (sum > p.minst) topp += sum - p.minst;
        }
        ut[0] = mangler; ut[1] = topp;
    }
    return { regn, legg: (i, t, n) => { antall[t * K + avTime[i]] += n; } };
}

/** Én avkjøling. Gir beste tidspunkter, og om alle reglene som må holde, holder. */
function avkjol(o, { rng, vekter: v, sekunder, maksTrekk, framdrift }) {
    const { timer, S, D, okter, sperret } = o, N = timer.length;
    const tid = new Int32Array(N), romkost = lagRomkost(o);
    const kt = new Int32Array(o.antallKlasser * S), lt = new Int32Array(o.antallLaerere * S), fagdag = new Int32Array(o.antallKlassefag * D);
    const kfAv = Array.from({ length: o.antallKlasser }, () => []), avKlasse = kfAv.map(() => []), avLaerer = Array.from({ length: o.antallLaerere }, () => []);
    timer.forEach((x, i) => {
        x.k.forEach((k, j) => { avKlasse[k].push(i); if (!kfAv[k].includes(x.kf[j])) kfAv[k].push(x.kf[j]); });
        for (const l of x.l) avLaerer[l].push(i);
    });

    // Hver kost legges i `kost`, og antall regelbrudd i `brudd`, på plassen til klassen, læreren eller tidspunktet.
    const A = o.antallKlasser, B = A + o.antallLaerere;
    const kost = new Float64Array(B + S), brudd = new Int32Array(B + S), par = new Int32Array(2);
    let nyKost = 0, nyBrudd = 0;
    function hull(tab, start) {
        let sum = 0;
        for (let d = 0; d < D; d++) {
            let forst = -1, sist = -1, n = 0;
            for (let u = 0; u < okter; u++) if (tab[start + d * okter + u]) { if (forst < 0) forst = u; sist = u; n++; }
            if (n) sum += sist - forst + 1 - n;
        }
        return sum;
    }
    function regn(p) {
        let b = 0, c = 0;
        if (p < A) {
            for (let t = p * S; t < (p + 1) * S; t++) if (kt[t] > 1) b += kt[t] - 1;
            c = v.klassehull * hull(kt, p * S);
            for (const f of kfAv[p]) for (let d = 0; d < D; d++) { const n = fagdag[f * D + d]; if (n > 1) c += v.sammeDag * (n - 1) * (n - 1); }
        } else if (p < B) {
            const l = (p - A) * S;
            for (let t = l; t < l + S; t++) if (lt[t]) { b += lt[t] - 1; if (sperret[t]) b += lt[t]; }
            if (v.laererhull) c = v.laererhull * hull(lt, l);
        } else {
            romkost.regn(p - B, par);
            b = par[0]; c = v.romtopp * par[1];
        }
        nyBrudd = b; nyKost = c + v.brudd * b;
    }
    function sett(i, t, n) {
        const x = timer[i], d = Math.floor(t / okter);
        for (let j = 0; j < x.k.length; j++) { kt[x.k[j] * S + t] += n; fagdag[x.kf[j] * D + d] += n; }
        for (let j = 0; j < x.l.length; j++) lt[x.l[j] * S + t] += n;
        romkost.legg(i, t, n);
    }
    const flytt = (i, til) => { sett(i, tid[i], -1); sett(i, til, 1); tid[i] = til; };

    const alle = Array.from({ length: S }, (_, t) => t), kan = timer.map(x => (x.kan.length ? x.kan : alle));
    for (let i = 0; i < N; i++) { tid[i] = kan[i][Math.floor(rng() * kan[i].length)]; sett(i, tid[i], 1); }
    let sum = 0, sumBrudd = 0;
    for (let p = 0; p < B + S; p++) { regn(p); kost[p] = nyKost; brudd[p] = nyBrudd; sum += nyKost; sumBrudd += nyBrudd; }

    let best = sum, bestTid = tid.slice(), gyldig = sumBrudd === 0, gyldigEtterMs = gyldig ? 0 : null, T = VARM;
    const start = Date.now(), ut = [], rort = [], merket = new Int32Array(B + S), lagret = new Float64Array(B + S), lagretBrudd = new Int32Array(B + S);
    let trekk = 0, forrige = start;
    const rorVed = p => { if (merket[p] !== trekk) { merket[p] = trekk; rort.push(p); } };

    while (N) {
        if ((trekk++ & 255) === 0) {
            const naa = Date.now(), andel = maksTrekk ? trekk / maksTrekk : (naa - start) / (sekunder * 1000);
            if (andel >= 1 || (gyldig && best === 0)) break;
            T = VARM * Math.pow(KALD / VARM, andel);
            if (framdrift && naa - forrige > 500) { forrige = naa; framdrift({ andel, gyldig, gyldigEtterMs }); }
        }
        const i = Math.floor(rng() * N), fra = tid[i], til = kan[i][Math.floor(rng() * kan[i].length)];
        if (fra === til) continue;
        // Kjedetrekk: det som står i veien for klassene eller lærerne i `til`, flyttes til `fra`.
        ut.length = 0; ut.push(i);
        const x = timer[i];
        if (rng() < 0.8) for (const k of x.k) if (kt[k * S + til]) for (const j of avKlasse[k]) if (tid[j] === til && !ut.includes(j)) ut.push(j);
        for (const l of x.l) if (lt[l * S + til] && rng() < 0.5) for (const j of avLaerer[l]) if (tid[j] === til && !ut.includes(j)) ut.push(j);

        rort.length = 0; rorVed(B + fra); rorVed(B + til);
        for (const j of ut) { for (const k of timer[j].k) rorVed(k); for (const l of timer[j].l) rorVed(A + l); }
        for (let n = 0; n < ut.length; n++) flytt(ut[n], n ? fra : til);
        let d = 0, db = 0;
        for (const p of rort) { regn(p); lagret[p] = nyKost; lagretBrudd[p] = nyBrudd; d += nyKost - kost[p]; db += nyBrudd - brudd[p]; }
        if (d > 0 && rng() >= Math.exp(-d / T)) {
            for (let n = 0; n < ut.length; n++) flytt(ut[n], n ? til : fra);
            continue;
        }
        for (const p of rort) { kost[p] = lagret[p]; brudd[p] = lagretBrudd[p]; }
        sum += d; sumBrudd += db;
        // En plan uten regelbrudd slår alltid en med, uansett hvor pen den andre er.
        const ok = sumBrudd === 0;
        if (ok === gyldig ? sum < best : ok) {
            best = sum; bestTid = tid.slice();
            if (ok && !gyldig) { gyldig = true; gyldigEtterMs = Date.now() - start; }
        }
    }
    return { tid: bestTid, gyldig, gyldigEtterMs, trekk, ms: Date.now() - start };
}

function tilTimer(o, tid) {
    const perTid = Array.from({ length: o.S }, () => []);
    o.timer.forEach((x, i) => perTid[tid[i]].push(x));
    const rom = velgRom(perTid, o.rom, o.apne);
    const tildelt = new Map(perTid.flatMap(timer => [...fordel(timer, rom, o.apne)]));
    samleKlassene(perTid, tildelt, rom, o.apne);
    return o.timer.map((x, i) => ({
        id: `t${i + 1}`, undervisning: x.undervisning, fag: x.fag, romtype: x.romtype, klasser: x.klasser, laerere: x.laerere,
        dag: o.dager[Math.floor(tid[i] / o.okter)], nr: o.nr[tid[i] % o.okter], rom: tildelt.get(x)?.id ?? null
    }));
}

/**
 * Lager en plan. `sekunder` (eller `maksTrekk`) gjelder én runde. Går den ikke opp,
 * prøves det på nytt fra en annen start, inntil tre runder.
 */
function los(g, { fro = 1, sekunder = 10, maksTrekk, vekter, framdrift } = {}) {
    const o = lagOppgave(g), rng = lagRng(fro), v = { ...VEKTER, ...vekter };
    let ms = 0, trekk = 0, svar;
    for (let runde = 1; runde <= RUNDER; runde++) {
        const for_ = ms;
        const r = avkjol(o, { rng, vekter: v, sekunder, maksTrekk, framdrift: framdrift && (f => framdrift({ runde, runder: RUNDER, ...f, gyldigEtterMs: f.gyldig ? for_ + f.gyldigEtterMs : null })) });
        ms += r.ms; trekk += r.trekk;
        const timer = tilTimer(o, r.tid), brudd = kontrollerPlan(g, timer);
        // Kontrollen har siste ord. Er den uenig med løseren, er det en feil i koden, ikke i grunnlaget.
        // Har en lærer fått for mange timer i grunnlaget, kan ingen plassering rette det.
        const mine = brudd.filter(b => b.regel !== 'laerertimer');
        if (r.gyldig && mine.length) throw new Error(`Løseren godtok en plan med regelbrudd: ${[...new Set(mine.map(b => b.regel))].join(', ')}`);
        if (!svar || brudd.length < svar.brudd.length) svar = { timer, brudd, gyldig: !brudd.length, gyldigEtterMs: r.gyldig ? for_ + r.gyldigEtterMs : null };
        if (r.gyldig) break;
    }
    return { ...svar, maaltall: maaltall(g, svar.timer), ms, trekk };
}

module.exports = { los, VEKTER, RUNDER };
