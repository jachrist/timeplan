/**
 * Nettsiden og API-et i én prosess, for testene. Erstatter Static Web Apps og
 * Functions-verten: handlerne er de ekte, lagringen er en ekte Azurite.
 * Rutereglene i staticwebapp.config testes for seg, i api/test/bygg.test.js.
 */
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { startAzurite, principal, kontekst } = require('../api/test/hjelp');
require('../api/src/index');
const { registrerte } = require('../api/src/lib/rute');
const { behandle } = require('../api/src/lib/kjoring');

const FRONTEND = path.join(__dirname, '../frontend');
const TYPE = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const { 'Content-Security-Policy': CSP } = require('../staticwebapp.config.mal.json').globalHeaders;

function finnRute(metode, sti) {
    const deler = sti.split('/');
    const treff = registrerte.filter(r => r.metoder.includes(metode)).flatMap(r => {
        const mal = r.sti.split('/');
        if (mal.length !== deler.length) return [];
        const params = {};
        const ok = mal.every((m, i) => (m.startsWith('{') ? (params[m.slice(1, -1)] = deler[i], true) : m === deler[i]));
        return ok ? [{ r, params, faste: mal.filter(m => !m.startsWith('{')).length }] : [];
    });
    return treff.sort((a, b) => b.faste - a.faste)[0];
}

async function start() {
    let koen = Promise.resolve(); // står for køen og køfunksjonen
    const stoppAzurite = await startAzurite();
    const server = http.createServer(async (inn, ut) => {
        const url = new URL(inn.url, 'http://x');
        if (url.pathname.startsWith('/api/')) {
            const biter = [];
            for await (const b of inn) biter.push(b);
            const headers = new Headers();
            const roller = /roller=([\w.]*)/.exec(inn.headers.cookie ?? '');
            if (roller) headers.set('x-ms-client-principal', principal(roller[1].split('.').filter(Boolean)));
            const treff = finnRute(inn.method, decodeURIComponent(url.pathname.slice(5)));
            if (!treff) { ut.writeHead(404); return ut.end(); }
            const ctx = kontekst();
            const svar = await treff.r.handler({ headers, params: treff.params, query: url.searchParams, json: async () => JSON.parse(Buffer.concat(biter).toString()) }, ctx);
            if (svar.status === 500) console.error(ctx.logg.join('\n'));
            for (const m of ctx.extraOutputs.values()) if (m.skolear) koen = koen.then(() => behandle(m, kontekst()));
            ut.writeHead(svar.status ?? 200, { 'Content-Type': 'application/json' });
            return ut.end(JSON.stringify(svar.jsonBody));
        }
        const fil = path.join(FRONTEND, url.pathname === '/' ? 'index.html' : path.normalize(url.pathname));
        const tekst = url.pathname === '/js/bygg.js' ? 'export const BYGG = {"commit":"e2e"};' : fs.existsSync(fil) && fs.readFileSync(fil);
        ut.writeHead(tekst ? 200 : 404, { 'Content-Type': TYPE[path.extname(fil)] ?? 'text/plain', 'Content-Security-Policy': CSP });
        ut.end(tekst || '');
    });
    await new Promise(r => server.listen(0, '127.0.0.1', r));
    return {
        adresse: `http://127.0.0.1:${server.address().port}`,
        stopp: async () => { await koen; server.closeAllConnections(); await new Promise(r => server.close(r)); await stoppAzurite(); }
    };
}

module.exports = { start };
