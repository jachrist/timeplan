/** Løseren i en egen tråd, så API-et i samme prosess kan svare mens den regner. */
const { parentPort, workerData } = require('node:worker_threads');
const { los } = require('./los');

const { grunnlag, ...valg } = workerData;
parentPort.postMessage({ svar: los(grunnlag, { ...valg, framdrift: framdrift => parentPort.postMessage({ framdrift }) }) });
