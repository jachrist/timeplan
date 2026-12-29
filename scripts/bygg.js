#!/usr/bin/env node
/**
 * Skriver filene som er ulike per miljø. Alle er gitignorert.
 *
 *   node scripts/bygg.js lokal
 *   AAD_TENANT_ID=... GITHUB_SHA=... node scripts/bygg.js dev|prod
 *
 * Lokalt utelates `auth`, så SWA CLI bruker sin egen falske innlogging.
 */
const fs = require('node:fs');
const path = require('node:path');

const MILJOER = ['lokal', 'dev', 'prod'];
const GUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

function swaKonfig(mal, miljo, env) {
    const konfig = JSON.parse(mal);
    if (miljo === 'lokal') {
        delete konfig.auth;
        return konfig;
    }
    const tenant = String(env.AAD_TENANT_ID || '').trim();
    if (!GUID.test(tenant)) throw new Error('AAD_TENANT_ID mangler eller er ikke en GUID');
    const reg = konfig.auth.identityProviders.azureActiveDirectory.registration;
    reg.openIdIssuer = reg.openIdIssuer.replace('{{AAD_TENANT_ID}}', tenant);
    return konfig;
}

function byggInfo(miljo, env, naa = new Date()) {
    if (miljo === 'lokal') return { commit: 'lokal', tid: null };
    if (!/^[0-9a-f]{40}$/.test(env.GITHUB_SHA || '')) throw new Error('GITHUB_SHA mangler');
    return { commit: env.GITHUB_SHA, tid: naa.toISOString() };
}

function main(miljo, env) {
    if (!MILJOER.includes(miljo)) throw new Error(`Oppgi miljø: ${MILJOER.join(', ')}`);
    const rot = path.join(__dirname, '..');
    const skriv = (fil, tekst) => fs.writeFileSync(path.join(rot, fil), tekst);
    const konfig = swaKonfig(fs.readFileSync(path.join(rot, 'staticwebapp.config.mal.json'), 'utf8'), miljo, env);
    const info = byggInfo(miljo, env);
    skriv('frontend/staticwebapp.config.json', JSON.stringify(konfig, null, 2) + '\n');
    skriv('frontend/js/bygg.js', `export const BYGG = ${JSON.stringify(info)};\n`);
    skriv('api/src/bygg.json', JSON.stringify(info) + '\n');
    console.log(`Bygget for ${miljo}, commit ${info.commit}`);
}

if (require.main === module) {
    try {
        main(process.argv[2], process.env);
    } catch (e) {
        console.error(`Feil: ${e.message}`);
        process.exit(1);
    }
}

module.exports = { swaKonfig, byggInfo };
