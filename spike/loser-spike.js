#!/usr/bin/env node
/**
 * Forprøve: finner en løser i ren JavaScript gode nok timeplaner, raskt nok?
 *
 * Dette er kastekode som gir tallene i docs/LOSNINGSSKISSE.md. Den skal ikke
 * inn i api/. Dataene er syntetiske.
 *
 *   node spike/loser-spike.js [sekunder] [frø, f.eks. 1 eller 1,2,3] [skole: Liten, Middels eller Stor] [lærerhull]
 *
 * Siste argument er vekten på hull i lærernes dager (0 = teller ikke), eller
 * «uten» for å utelate lærerne.
 */
'use strict';

// ---------- tilfeldige tall med frø, så kjøringer kan gjentas ----------
function lagRng(s) {
    return () => {
        s = (s + 0x6D2B79F5) | 0;
        let t = Math.imul(s ^ (s >>> 15), 1 | s);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

// ---------- syntetisk skole ----------
// Fagene summerer til 28 timer av 30 mulige. De to siste fagene har klassene
// parvis sammen, og trenger derfor rom som er store nok til begge.
const FAG = [['Norsk', 5], ['Matematikk', 4], ['Engelsk', 3], ['Naturfag', 3], ['Samfunnsfag', 3],
    ['KRLE', 2], ['Språk', 3], ['Kunst', 2], ['Kroppsøving', 2, true], ['Musikk', 1, true]];

function lagSkole({ klasser, smaaRom, storeRom, dager = 5, okter = 6 }, rng, medLaerere) {
    const elever = Array.from({ length: klasser }, () => 18 + Math.floor(rng() * 13)); // 18–30
    const timer = []; // én post per undervisningstime
    const legg = (kl, fag, n) => {
        const antall = kl.reduce((s, k) => s + elever[k], 0);
        for (let i = 0; i < n; i++) timer.push({ kl, fag, antall, l: null });
    };
    FAG.forEach(([, n, felles], f) => {
        if (felles) for (let k = 0; k < klasser; k += 2) legg(k + 1 < klasser ? [k, k + 1] : [k], f, n);
        else for (let k = 0; k < klasser; k++) legg([k], f, n);
    });
    // Én lærer per gruppe og fag, bestemt på forhånd. Heltid har inntil 20 timer.
    // Hver fjerde lærer er deltid: inntil 16 timer og én fast fridag.
    const laerere = [];
    if (medLaerere) {
        const oppdrag = new Map();
        for (const x of timer) {
            const n = x.fag + ':' + x.kl.join();
            if (!oppdrag.has(n)) oppdrag.set(n, []);
            oppdrag.get(n).push(x);
        }
        for (const o of oppdrag.values()) {
            let l = laerere.findIndex((x, i) => i >= laerere.length - 3 && x.last + o.length <= x.maks);
            if (l < 0) {
                l = laerere.length;
                laerere.push(l % 4 === 3 ? { maks: 16, last: 0, fri: l % dager } : { maks: 20, last: 0, fri: -1 });
            }
            laerere[l].last += o.length;
            for (const x of o) x.l = l;
        }
    }
    const rom = [];
    for (let i = 0; i < smaaRom; i++) rom.push([24, 28, 30, 32][i % 4]);
    for (let i = 0; i < storeRom; i++) rom.push(60);
    return { klasser, timer, laerere, rom: rom.sort((a, b) => a - b), dager, okter };
}

// ---------- rom: største gruppe først, minste ledige rom som er stort nok ----------
// Optimalt per tidspunkt når kapasitet er eneste krav: rommene som passer en
// stor gruppe er alltid en delmengde av dem som passer en mindre.
function fordelRom(grupper, rom) {
    const ledig = rom.slice();
    const ut = [];
    for (const g of grupper.slice().sort((a, b) => b.antall - a.antall)) {
        const i = ledig.findIndex(c => c >= g.antall);
        if (i < 0) { ut.push(null); continue; }
        ut.push({ g, kap: ledig[i] });
        ledig.splice(i, 1);
    }
    return ut;
}

// ---------- løser: simulert avkjøling over tidspunkter ----------
const LAERERHULL = Number(process.argv[5]) || 0;
const HARD = 60, DOBBELT = 3, HULL = 6, TOPP = 4;

function los(skole, sekunder, rng) {
    const { klasser, timer, laerere, rom, dager, okter } = skole;
    const S = dager * okter;
    const maal = Math.ceil(timer.length / S); // nedre grense for samtidige rom
    const tid = new Int32Array(timer.length);
    const kt = Array.from({ length: klasser }, () => new Int32Array(S));                    // klasse × tid
    const kfd = Array.from({ length: klasser }, () => new Int32Array(FAG.length * dager));  // klasse × fag × dag
    const lt = laerere.map(() => new Int32Array(S));                                        // lærer × tid
    const iTid = Array.from({ length: S }, () => []);

    const klasseKost = k => {
        let c = 0;
        for (let d = 0; d < dager; d++) {
            let forst = -1, sist = -1, n = 0;
            for (let o = 0; o < okter; o++) {
                const a = kt[k][d * okter + o];
                if (a) { if (forst < 0) forst = o; sist = o; n++; if (a > 1) c += HARD * (a - 1); }
            }
            if (n) c += HULL * (sist - forst + 1 - n);
        }
        for (const a of kfd[k]) if (a > 1) c += DOBBELT * (a - 1) * (a - 1);
        return c;
    };
    const laererKost = l => {
        let c = 0;
        for (let t = 0; t < S; t++) {
            const a = lt[l][t];
            if (a > 1) c += HARD * (a - 1);
            if (a && Math.floor(t / okter) === laerere[l].fri) c += HARD * a;
        }
        if (LAERERHULL) for (let d = 0; d < dager; d++) {
            let forst = -1, sist = -1, n = 0;
            for (let o = 0; o < okter; o++) if (lt[l][d * okter + o]) { if (forst < 0) forst = o; sist = o; n++; }
            if (n) c += LAERERHULL * (sist - forst + 1 - n);
        }
        return c;
    };
    const tidKost = t => {
        const mangler = fordelRom(iTid[t], rom).filter(x => !x).length;
        return HARD * mangler + TOPP * Math.max(0, iTid[t].length - maal);
    };
    const flytt = (i, til) => {
        const x = timer[i], fra = tid[i];
        for (const k of x.kl) {
            kt[k][fra]--; kt[k][til]++;
            kfd[k][x.fag * dager + Math.floor(fra / okter)]--;
            kfd[k][x.fag * dager + Math.floor(til / okter)]++;
        }
        if (x.l !== null) { lt[x.l][fra]--; lt[x.l][til]++; }
        iTid[fra].splice(iTid[fra].indexOf(x), 1);
        iTid[til].push(x);
        tid[i] = til;
    };

    timer.forEach((x, i) => {
        const t = Math.floor(rng() * S);
        tid[i] = t; iTid[t].push(x);
        if (x.l !== null) lt[x.l][t]++;
        for (const k of x.kl) { kt[k][t]++; kfd[k][x.fag * dager + Math.floor(t / okter)]++; }
    });

    const avKlasse = Array.from({ length: klasser }, () => []);
    timer.forEach((x, i) => x.kl.forEach(k => avKlasse[k].push(i)));

    const avLaerer = laerere.map(() => []);
    timer.forEach((x, i) => { if (x.l !== null) avLaerer[x.l].push(i); });

    let kost = 0;
    for (let l = 0; l < laerere.length; l++) kost += laererKost(l);
    for (let k = 0; k < klasser; k++) kost += klasseKost(k);
    for (let t = 0; t < S; t++) kost += tidKost(t);
    let best = kost, bestTid = tid.slice(), trekk = 0, T = 20, forsteGyldigMs = null;
    const start = Date.now(), T0 = 20, T1 = 0.3;

    while (true) {
        if ((trekk++ & 255) === 0) {
            const andel = (Date.now() - start) / (sekunder * 1000);
            if (andel >= 1 || best === 0) break;
            T = T0 * Math.pow(T1 / T0, andel);
        }
        const i = Math.floor(rng() * timer.length), fra = tid[i], til = Math.floor(rng() * S);
        if (fra === til) continue;
        // Kjedetrekk: det som står i veien for klassene i `til`, flyttes til `fra`.
        const ut = [i];
        if (rng() < 0.8) for (const k of timer[i].kl) {
            if (kt[k][til]) for (const j of avKlasse[k]) if (tid[j] === til && !ut.includes(j)) ut.push(j);
        }
        // Samme for læreren, men sjeldnere: lengre kjeder blir oftere avvist.
        const l = timer[i].l;
        if (l !== null && lt[l][til] && rng() < 0.5) for (const j of avLaerer[l]) if (tid[j] === til && !ut.includes(j)) ut.push(j);
        const la = new Set(); for (const j of ut) if (timer[j].l !== null) la.add(timer[j].l);
        const kl = new Set(); for (const j of ut) for (const k of timer[j].kl) kl.add(k);
        let for_ = tidKost(fra) + tidKost(til); for (const k of kl) for_ += klasseKost(k); for (const m of la) for_ += laererKost(m);
        const gammel = ut.map(j => tid[j]);
        ut.forEach((j, n) => flytt(j, n === 0 ? til : fra));
        let etter = tidKost(fra) + tidKost(til); for (const k of kl) etter += klasseKost(k); for (const m of la) etter += laererKost(m);
        const d = etter - for_;
        if (d <= 0 || rng() < Math.exp(-d / T)) {
            kost += d;
            if (kost < best) {
                best = kost; bestTid = tid.slice();
                if (forsteGyldigMs === null && kontroller(skole, bestTid).brudd === 0) forsteGyldigMs = Date.now() - start;
            }
        } else ut.forEach((j, n) => flytt(j, gammel[n]));
    }
    return { tid: bestTid, trekk, ms: Date.now() - start, forsteGyldigMs };
}

// ---------- uavhengig kontroll: regner alt på nytt fra resultatet ----------
function kontroller(skole, tid) {
    const { klasser, timer, dager, okter } = skole;
    const S = dager * okter;
    const perTid = Array.from({ length: S }, () => []);
    timer.forEach((x, i) => perTid[tid[i]].push(x));
    let kollisjoner = 0, utenRom = 0, hull = 0, dobbelt = 0;
    for (const g of perTid) {
        const sett = new Set();
        for (const x of g) for (const k of x.kl) { if (sett.has(k)) kollisjoner++; sett.add(k); }
    }
    let laererbrudd = 0, laererhull = 0;
    skole.laerere.forEach((l, n) => {
        const mine = []; timer.forEach((x, i) => { if (x.l === n) mine.push(tid[i]); });
        laererbrudd += mine.length - new Set(mine).size + mine.filter(t => Math.floor(t / okter) === l.fri).length;
        for (let d = 0; d < dager; d++) {
            const o = [...new Set(mine.filter(t => Math.floor(t / okter) === d))];
            if (o.length) laererhull += Math.max(...o) - Math.min(...o) + 1 - o.length;
        }
    });
    for (let k = 0; k < klasser; k++) for (let d = 0; d < dager; d++) {
        const o = []; const fag = {};
        timer.forEach((x, i) => {
            if (x.kl.includes(k) && Math.floor(tid[i] / okter) === d) { o.push(tid[i] % okter); fag[x.fag] = (fag[x.fag] || 0) + 1; }
        });
        if (o.length) hull += Math.max(...o) - Math.min(...o) + 1 - new Set(o).size;
        for (const n of Object.values(fag)) dobbelt += n - 1;
    }
    // Steng rom så lenge alle tidspunkter fortsatt går opp, minste rom først.
    const passer = r => perTid.every(g => fordelRom(g, r).every(Boolean));
    let rom = skole.rom.slice();
    if (passer(rom)) for (let i = 0; i < rom.length;) {
        const uten = rom.filter((_, j) => j !== i);
        if (passer(uten)) rom = uten; else i++;
    }
    let elever = 0, plasser = 0, brukt = 0;
    for (const g of perTid) for (const p of fordelRom(g, rom)) {
        if (!p) { utenRom++; continue; }
        elever += p.g.antall; plasser += p.kap; brukt++;
    }
    return { brudd: kollisjoner + utenRom + laererbrudd, laererhull, hull, dobbelt, rom: rom.length,
        romsbruk: brukt / (rom.length * S), setefylling: elever / plasser };
}

// ---------- kjøring ----------
const sek = Number(process.argv[2] || 10), fro = (process.argv[3] || '1').split(',').map(Number), bare = process.argv[4] || '', medLaerere = process.argv[5] !== 'uten';
const SKOLER = {
    'Liten (9 klasser, 12 rom)': { klasser: 9, smaaRom: 10, storeRom: 2 },
    'Middels (18 klasser, 21 rom)': { klasser: 18, smaaRom: 19, storeRom: 2 },
    'Stor (40 klasser, 42 rom)': { klasser: 40, smaaRom: 38, storeRom: 4 }
};
const pst = x => (100 * x).toFixed(0) + ' %';
for (const [navn, def] of Object.entries(SKOLER)) {
    if (!navn.startsWith(bare)) continue;
    for (const f of fro) {
        const rng = lagRng(f), skole = lagSkole(def, rng, medLaerere);
        const r = los(skole, sek, rng), k = kontroller(skole, r.tid);
        console.log(`${navn} frø ${f}: ${skole.timer.length} timer, ${skole.laerere.length} lærere | brudd ${k.brudd} | hull ${k.hull} | samme fag samme dag ${k.dobbelt} | lærerhull ${k.laererhull}`
            + ` | rom ${k.rom} (nedre grense ${Math.ceil(skole.timer.length / 30)}, har ${skole.rom.length})`
            + ` | romsbruk ${pst(k.romsbruk)} | setefylling ${pst(k.setefylling)}`
            + ` | første gyldige ${r.forsteGyldigMs} ms | ferdig ${r.ms} ms | ${Math.round(r.trekk / 1000)}k trekk`);
    }
}
