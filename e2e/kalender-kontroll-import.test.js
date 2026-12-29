/** Fase 2 gjennom skjermbildene: import, kalender og forhåndskontroll. */
const test = require('node:test');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { start } = require('./server');

let server, nettleser;
test.before(async () => { server = await start(); nettleser = await chromium.launch(); });
test.after(async () => { await nettleser?.close(); await server?.stopp(); });

async function side() {
    const kontekst = await nettleser.newContext({ viewport: { width: 1100, height: 850 } });
    await kontekst.addCookies([{ name: 'roller', value: 'leser.planlegger', url: server.adresse }]);
    const p = await kontekst.newPage();
    p.setDefaultTimeout(5000);
    p.feil = [];
    p.on('pageerror', e => p.feil.push(String(e)));
    p.on('console', m => { if (m.type() === 'error' && !/status of 4\d\d/.test(m.text())) p.feil.push(m.text()); });
    await p.goto(server.adresse);
    return p;
}
const fane = (p, navn) => p.getByRole('navigation', { name: 'Ressurser' }).getByRole('link', { name: navn }).click();
/** Dialogen må være lukket først: ellers kan meldingen være fra forrige lagring. */
async function melding(p, tekst) {
    await p.waitForFunction(() => !document.getElementById('dialog').open);
    await p.locator('#melding').getByText(tekst).waitFor();
}
const knapp = (p, navn) => p.locator('dialog').getByRole('button', { name: navn, exact: true }).click();
const bilde = (p, navn) => process.env.BILDER && p.screenshot({ path: `${process.env.BILDER}/${navn}.png`, fullPage: true });

async function importer(p, faneNavn, tekst) {
    await fane(p, faneNavn);
    await p.getByRole('button', { name: 'Importer fra regneark' }).click();
    if (typeof tekst === 'string') await p.getByLabel('Celler fra regnearket').fill(tekst);
    else await p.getByLabel('Eller velg en CSV-fil').setInputFiles({ name: 'x.csv', mimeType: 'text/csv', buffer: tekst });
    if (typeof tekst !== 'string') await p.waitForFunction(() => document.getElementById('importtekst').value);
    await knapp(p, 'Kontroller');
}

test('en skole importeres fra regneark', async () => {
    const p = await side();
    await p.getByRole('button', { name: 'Nytt skoleår' }).click();
    await p.getByRole('textbox', { name: 'Skoleår' }).fill('2027-2028');
    await knapp(p, 'Opprett');
    await melding(p, 'Opprettet');

    await importer(p, /^Romtyper/, 'Navn\nGymsal');
    await p.getByText('1 nye, 0 endret og 0 uendret. Ingenting er lagret ennå.').waitFor();
    await knapp(p, 'Importer');
    await melding(p, 'Importert: 1 nye');
    for (const [f, tekst] of [[/^Rom \(/, 'Navn\tPlasser\tRomtype\n101\t30\t\n102\t30\t\nSal 1\t60\tGymsal'],
        [/^Fag/, Buffer.from('Navn;Romtype\nMatematikk;\nKroppsøving;Gymsal', 'latin1')], // Excels vanlige CSV på Windows
        [/^Klasser/, 'Navn;Elever;Fag\n10A;27;Matematikk, Kroppsøving\n10B;25;Matematikk, Kroppsøving'], [/^Lærere/, 'Navn;Høyeste antall timer\nLærer 1;20\nLærer 2;4']]) {
        await importer(p, f, tekst);
        await knapp(p, 'Importer');
        await melding(p, 'Importert');
    }
    await fane(p, /^Fag/);
    await p.getByRole('rowheader', { name: 'Kroppsøving' }).waitFor();

    // Feil vises med linjenummer, og teksten blir stående så den kan rettes
    await importer(p, /^Undervisning/, 'Undervisning;Klasse;Fag;Timer;Lærer\n10. trinn;10A;Matematikk;4;Lærer 1\n10. trinn;10B;Matte;5;Lærer 2');
    await p.getByText('Linje 3: Fant ikke faget «Matte»').waitFor();
    await bilde(p, 'import');
    const felt = p.getByLabel('Celler fra regnearket');
    await felt.fill((await felt.inputValue()).replace('Matte', 'Matematikk'));
    await knapp(p, 'Kontroller');
    await knapp(p, 'Tilbake');
    assert.match(await felt.inputValue(), /10B;Matematikk;5/);
    await knapp(p, 'Kontroller');
    await knapp(p, 'Importer');
    await melding(p, 'Importert');
    assert.deepEqual(p.feil, []);
});

test('ulikt timetall per klasse overlever redigering, og kan settes opp i skjemaet', async () => {
    const p = await side();
    await fane(p, /^Undervisning/);
    await p.getByText('Matematikk 4 for 10A, Matematikk 5 for 10B').waitFor();
    const hent = () => p.evaluate(() => fetch('/api/skolear/2027-2028/grunnlag').then(r => r.json()).then(g => g.undervisning[0].fag));
    const for_ = await hent();
    await p.getByRole('button', { name: 'Rediger 10. trinn' }).click();
    await bilde(p, 'to-linjer');
    await knapp(p, 'Lagre');
    await melding(p, 'Lagret');
    assert.deepEqual(await hent(), for_);

    // Slå sammen til én linje, og del igjen
    const linje = n => p.locator('.linje').nth(n);
    await p.getByRole('button', { name: 'Rediger 10. trinn' }).click();
    await linje(1).getByRole('button', { name: 'Fjern' }).click();
    await linje(0).getByRole('group', { name: 'Gjelder' }).getByLabel('10B').check();
    await knapp(p, 'Lagre');
    await melding(p, 'Lagret');
    assert.deepEqual((await hent()).map(l => [l.timerPerUke, l.grupper.length]), [[4, 2]]);
    await p.getByRole('button', { name: 'Rediger 10. trinn' }).click();
    await linje(0).getByRole('group', { name: 'Gjelder' }).getByLabel('10B').uncheck();
    await p.locator('dialog').getByRole('button', { name: '+ Legg til fag' }).click();
    await linje(1).getByLabel('Fag', { exact: true }).selectOption({ label: 'Matematikk' });
    await linje(1).getByLabel('Timer pr. uke').fill('5');
    await linje(1).getByLabel('10B, lærer 1').selectOption({ label: 'Lærer 2' });
    await knapp(p, 'Lagre');
    await melding(p, 'Lagret');
    assert.deepEqual(await hent(), for_);
    assert.deepEqual(p.feil, []);
});

test('kontrollen viser hva som må rettes, og leder dit', async () => {
    const p = await side();
    await fane(p, 'Kontroll');
    const feil = p.getByRole('region', { name: 'Må rettes' });
    await feil.getByText('Lærer 2 er satt opp med 5 timer, men har høyst 4.').waitFor();
    await p.getByRole('region', { name: 'Bør ses på' }).getByText('10A skal ha Kroppsøving').waitFor();
    await bilde(p, 'kontroll');
    await feil.getByRole('button', { name: 'Rediger Lærer 2' }).click();
    await p.locator('dialog').getByLabel('Høyeste antall timer pr. uke').fill('16');
    await knapp(p, 'Lagre');
    await p.getByText('Kontrollen fant ingenting som gjør en timeplan umulig.').waitFor();
    assert.deepEqual(p.feil, []);
});

test('kalenderen: steng, endre og åpne dager, med tellingen oppdatert', async () => {
    const [p, annen] = [await side(), await side()];
    await fane(annen, 'Kalender');
    await fane(p, 'Kalender');
    const antall = async () => Number.parseInt(await p.locator('#skoledager').innerText(), 10);
    const forst = await antall();
    await bilde(p, 'kalender');

    await p.getByRole('button', { name: 'Steng dager' }).click();
    const d = p.locator('dialog');
    await d.getByLabel('Fra og med').fill('2027-10-04');
    await d.getByLabel('Til og med').fill('2027-10-01');
    await d.getByLabel('Årsak').fill('Høstferie');
    await knapp(p, 'Lagre');
    await p.getByText('Siste dag må være etter første dag.').waitFor();
    await d.getByLabel('Til og med').fill('2027-10-08');
    await knapp(p, 'Lagre');
    await melding(p, 'Lagret «Høstferie»');
    await p.getByRole('button', { name: 'onsdag 6. oktober 2027: Høstferie' }).waitFor();
    assert.equal(await antall(), forst - 5);

    await p.getByRole('button', { name: 'mandag 11. oktober 2027: skoledag' }).click();
    assert.equal(await d.getByLabel('Til og med').inputValue(), '2027-10-11');
    await d.getByLabel('Årsak').fill('Planleggingsdag');
    await knapp(p, 'Lagre');
    await p.getByRole('button', { name: 'mandag 11. oktober 2027: Planleggingsdag' }).waitFor();
    assert.equal(await antall(), forst - 6);

    await p.getByRole('button', { name: 'Fjern Høstferie' }).click();
    await knapp(p, 'Åpne dagene');
    await melding(p, 'Fjernet «Høstferie»');
    await p.getByRole('button', { name: 'onsdag 6. oktober 2027: skoledag' }).waitFor();
    assert.equal(await antall(), forst - 1);

    // Den andre sitter med en gammel kalender, og skal ikke overskrive
    await annen.getByRole('button', { name: 'Endre første og siste skoledag' }).click();
    await annen.locator('dialog').getByLabel('Siste skoledag').fill('2028-06-20');
    await knapp(annen, 'Lagre');
    await melding(annen, 'Noen andre endret kalenderen');
    await annen.getByRole('button', { name: 'Rediger Planleggingsdag' }).waitFor();
    assert.deepEqual([...p.feil, ...annen.feil], []);
});
