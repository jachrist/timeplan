import { kall } from './api.js';
import { BYGG } from './bygg.js';

const el = id => document.getElementById(id);
const kort = commit => commit.slice(0, 7);
const vent = ms => new Promise(r => setTimeout(r, ms));

async function visStatus() {
    el('versjon-frontend').textContent = kort(BYGG.commit);
    try {
        const p = await kall('ping');
        el('miljo').textContent = p.miljo;
        el('versjon-api').textContent = `${kort(p.bygg.commit)} (Node ${p.node})`;
    } catch (e) {
        el('miljo').textContent = 'Ukjent';
        el('versjon-api').textContent = e.message;
    }
}

async function visBruker() {
    try {
        const meg = await kall('meg');
        el('bruker').textContent = meg.navn;
        el('roller').textContent = meg.roller.join(', ') || 'Ingen';
        el('diagnose').hidden = !meg.roller.includes('planlegger');
    } catch (e) {
        el('roller').textContent = e.message;
    }
}

async function prov() {
    const ut = el('resultat'), start = Date.now();
    el('prov').disabled = true;
    ut.textContent = 'Prøver …';
    try {
        const { id } = await kall('diagnose', { method: 'POST' });
        while (Date.now() - start < 90_000) {
            const { status } = await kall(`diagnose/${id}`);
            if (status === 'ferdig') {
                ut.textContent = `Lager og kø virker. Det tok ${((Date.now() - start) / 1000).toFixed(1).replace('.', ',')} sekunder.`;
                return;
            }
            await vent(1000);
        }
        ut.textContent = 'Lageret virker, men køen svarte ikke innen 90 sekunder. Se loggen til funksjonen diagnoseKo.';
    } catch (e) {
        ut.textContent = `Prøven feilet. ${e.message}`;
    } finally {
        el('prov').disabled = false;
    }
}

el('prov').addEventListener('click', prov);
visStatus();
visBruker();
