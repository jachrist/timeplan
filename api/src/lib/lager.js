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

async function skrivJson(navn, data) {
    const tekst = JSON.stringify(data);
    await container().getBlockBlobClient(navn).upload(tekst, Buffer.byteLength(tekst), {
        blobHTTPHeaders: { blobContentType: 'application/json; charset=utf-8' }
    });
}

/**
 * Leser en JSON-blob med merket (ETag) som trengs for å skrive den trygt tilbake.
 * Leser i ett kall. downloadToBuffer() spør først om størrelsen, og kutter
 * innholdet hvis noen skriver blobben imellom.
 */
async function lesMedMerke(navn) {
    try {
        const svar = await container().getBlobClient(navn).download();
        const biter = [];
        for await (const b of svar.readableStreamBody) biter.push(b);
        return { data: JSON.parse(Buffer.concat(biter).toString('utf8')), merke: svar.etag };
    } catch (e) {
        if (e.statusCode === 404) return null;
        throw e;
    }
}

/** Leser en JSON-blob. Gir null når den ikke finnes. */
const lesJson = async navn => (await lesMedMerke(navn))?.data ?? null;

/**
 * Skriver bare hvis blobben er uendret siden den ble lest. `merke` null betyr
 * «skal ikke finnes fra før». Gir false når noen andre kom først.
 */
async function skrivHvisUendret(navn, data, merke) {
    const tekst = JSON.stringify(data);
    try {
        await container().getBlockBlobClient(navn).upload(tekst, Buffer.byteLength(tekst), {
            blobHTTPHeaders: { blobContentType: 'application/json; charset=utf-8' },
            conditions: merke ? { ifMatch: merke } : { ifNoneMatch: '*' }
        });
        return true;
    } catch (e) {
        if (e.statusCode === 412 || (!merke && e.statusCode === 409)) return false;
        throw e;
    }
}

/** Navnene på «mappene» øverst i containeren. */
async function mapper() {
    const ut = [];
    for await (const x of container().listBlobsByHierarchy('/')) if (x.kind === 'prefix') ut.push(x.name.slice(0, -1));
    return ut;
}

/** Navnene på blobbene som begynner med `prefiks`. */
async function finn(prefiks) {
    const ut = [];
    for await (const x of container().listBlobsFlat({ prefix: prefiks })) ut.push(x.name);
    return ut;
}

const slett = navn => container().getBlobClient(navn).deleteIfExists();

/** I drift er containeren laget av infra/main.bicep. Lokalt lages den ved behov. */
const klargjor = () => (erDrift() ? Promise.resolve() : container().createIfNotExists());

module.exports = { lagringsvalg, lesJson, skrivJson, lesMedMerke, skrivHvisUendret, mapper, finn, slett, klargjor };
