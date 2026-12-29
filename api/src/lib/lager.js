/**
 * Tilgang til Blob Storage.
 *
 * I drift går lagringen alltid på managed identity. En tilkoblingsstreng leses
 * bare lokalt, der den peker på Azurite.
 */
const { erDrift, miljonavn } = require('./miljo');

const CONTAINER = 'timeplan';

/** Hvordan vi skal koble til. Egen funksjon så valget kan testes uten nettverk. */
function lagringsvalg(env = process.env) {
    if (erDrift(env)) {
        const konto = String(env.STORAGE_ACCOUNT_NAME || '').trim();
        if (!/^[a-z0-9]{3,24}$/.test(konto)) {
            throw new Error('STORAGE_ACCOUNT_NAME mangler eller er ikke et gyldig kontonavn');
        }
        if (!env.AZURE_CLIENT_ID) throw new Error('AZURE_CLIENT_ID mangler');
        return { maate: 'identitet', url: `https://${konto}.blob.core.windows.net`, klientId: env.AZURE_CLIENT_ID };
    }
    if (miljonavn(env) !== 'lokal') throw new Error('MILJO må være dev, prod eller lokal');
    if (!env.STORAGE_CONNECTION_STRING) throw new Error('STORAGE_CONNECTION_STRING mangler');
    return { maate: 'streng', streng: env.STORAGE_CONNECTION_STRING };
}

let klient = null;
function container() {
    if (!klient) {
        const { BlobServiceClient } = require('@azure/storage-blob');
        const valg = lagringsvalg();
        if (valg.maate === 'identitet') {
            const { ManagedIdentityCredential } = require('@azure/identity');
            klient = new BlobServiceClient(valg.url, new ManagedIdentityCredential({ clientId: valg.klientId }));
        } else {
            klient = BlobServiceClient.fromConnectionString(valg.streng);
        }
    }
    return klient.getContainerClient(CONTAINER);
}

/** Leser en JSON-blob. Gir null når den ikke finnes. */
async function lesJson(navn) {
    try {
        const buf = await container().getBlobClient(navn).downloadToBuffer();
        return JSON.parse(buf.toString('utf8'));
    } catch (e) {
        if (e.statusCode === 404) return null;
        throw e;
    }
}

async function skrivJson(navn, data) {
    const tekst = JSON.stringify(data);
    await container().getBlockBlobClient(navn).upload(tekst, Buffer.byteLength(tekst), {
        blobHTTPHeaders: { blobContentType: 'application/json; charset=utf-8' }
    });
}

const slett = navn => container().getBlobClient(navn).deleteIfExists();

/** I drift er containeren laget av infra/main.bicep. Lokalt lages den ved behov. */
const klargjor = () => (erDrift() ? Promise.resolve() : container().createIfNotExists());

module.exports = { lagringsvalg, lesJson, skrivJson, slett, klargjor };
