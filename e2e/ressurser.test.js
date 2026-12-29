/** Fase 1 gjennom skjermbildene: alt kan registreres, feil forklares, og samtidige endringer går ikke tapt. */
const test = require('node:test');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { start } = require('./server');

let server, nettleser;
test.before(async () => { server = await start(); nettleser = await chromium.launch(); });
test.after(async () => { await nettleser?.close(); await server?.stopp(); });

async function side(roller = 'leser.planlegger') {
    const kontekst = await nettleser.newContext({ viewport: { width: 1100, height: 850 } });
    await kontekst.addCookies([{ name: 'roller', value: roller, url: server.adresse }]);
    const p = await kontekst.newPage();
    p.setDefaultTimeout(5000);
    p.feil = [];
    p.on('pageerror', e => p.feil.push(String(e)));
    // Svar som 400 og 409 er ventet her. Alt annet i konsollen er en feil, også brudd på CSP.
    p.on('console', m => { if (m.type() === 'error' && !/status of 4\d\d/.test(m.text())) p.feil.push(m.text()); });
    await p.goto(server.adresse);
    return p;
}
const fane = (p, navn) => p.getByRole('navigation', { name: 'Ressurser' }).getByRole('link', { name: navn }).click();
const melding = (p, tekst) => p.locator('#melding').getByText(tekst).waitFor();
const rad = (p, navn) => p.getByRole('row').filter({ has: p.getByRole('rowheader', { name: navn, exact: true }) });
const lagre = p => p.locator('dialog').getByRole('button', { name: 'Lagre' }).click();
const dialogLukket = p => p.waitForFunction(() => !document.getElementById('dialog').open);

/** Åpner «Ny …», fyller ut feltene og lagrer. */
async function ny(p, faneNavn, knapp, felter, mer = async () => {}) {
    await fane(p, faneNavn);
    await p.getByRole('button', { name: knapp }).click();
    const d = p.locator('dialog');
    for (const [navn, verdi] of Object.entries(felter)) {
        const f = d.getByLabel(navn, { exact: true });
        if (typeof verdi === 'boolean') await f.setChecked(verdi);
        else if (await f.evaluate(e => e.tagName) === 'SELECT') await f.selectOption({ label: verdi });
        else await f.fill(String(verdi));
    }
    await mer(d);
    await lagre(p);
    await dialogLukket(p);
}

test('en hel skole kan registreres, endres og slettes', async () => {
    const p = await side();
    await p.getByRole('button', { name: 'Nytt skoleår' }).click();
    await p.getByRole('textbox', { name: 'Skoleår' }).fill('2027-2028');
    await p.getByRole('button', { name: 'Opprett' }).click();
    await melding(p, 'Opprettet skoleåret 2027-2028');

    // Timerutenett, med en feil først
    await p.getByRole('button', { name: '+ Legg til time' }).click();
    await p.getByRole('button', { name: 'Lagre' }).click();
    await p.getByText('Time 7 mangler klokkeslett.').waitFor();
    await p.getByLabel('7. time til').fill('14:45');
    await p.getByRole('button', { name: 'Lagre' }).click();
    await melding(p, 'Lagret timerutenettet');

    await ny(p, /^Romtyper/, 'Ny romtype', { Navn: 'Gymsal' });
    await ny(p, /^Rom \(/, 'Nytt rom', { Navn: '101', Plasser: 30 });
    await ny(p, /^Rom \(/, 'Nytt rom', { Navn: 'Sal 1', Plasser: 60, Romtype: 'Gymsal' });
    await ny(p, /^Fag/, 'Nytt fag', { Navn: 'Matematikk' });
    await ny(p, /^Fag/, 'Nytt fag', { Navn: 'Kroppsøving', 'Romtype faget trenger': 'Gymsal' });
    await ny(p, /^Klasser/, 'Ny klasse', { Navn: '10A', 'Antall elever': 27, Matematikk: true, Kroppsøving: true });
    await ny(p, /^Klasser/, 'Ny klasse', { Navn: '10B', 'Antall elever': 25, Matematikk: true, Kroppsøving: true });
    await ny(p, /^Lærere/, 'Ny lærer', { 'Navn eller initialer': 'Lærer 1', 'Høyeste antall timer pr. uke': 20 });
    await ny(p, /^Lærere/, 'Ny lærer', { 'Navn eller initialer': 'Lærer 2', 'Høyeste antall timer pr. uke': 16, 'Hele fredag': true, 'Mandag time 2': true });
    assert.match(await rad(p, 'Lærer 2').innerText(), /Mandag time 2; Fredag/);

    await ny(p, /^Undervisning/, 'Ny undervisning', { Navn: '10. trinn', '10A': true, '10B': true }, async d => {
        const linje = n => d.locator('.linje').nth(n);
        await d.getByRole('button', { name: '+ Legg til fag' }).click();
        await linje(0).getByLabel('Fag', { exact: true }).selectOption({ label: 'Matematikk' });
        await linje(0).getByLabel('Timer pr. uke').fill('4');
        await linje(0).getByLabel('10A, lærer 1').selectOption({ label: 'Lærer 1' });
        await linje(0).getByLabel('10A, lærer 2').selectOption({ label: 'Lærer 2' });
        await d.getByRole('button', { name: '+ Legg til fag' }).click();
        await linje(1).getByLabel('Timer pr. uke').fill('2');
        await linje(1).getByLabel('Klassene har timene sammen').check();
        await linje(1).getByLabel('10A, 10B, lærer 1').selectOption({ label: 'Lærer 2' });
        assert.equal(await linje(0).getByLabel('Timer pr. uke').inputValue(), '4', 'verdier skal overleve at skjemaet tegnes på nytt');
    });
    const u = await rad(p, '10. trinn').innerText();
    assert.match(u, /Matematikk 4, Kroppsøving 2 \(sammen\)/);
    assert.match(u, /10B Matematikk/, 'mangler lærer');
    await fane(p, /^Klasser/);
    assert.match(await rad(p, '10A').innerText(), /6 av 35/);
    await fane(p, /^Lærere/);
    assert.match(await rad(p, 'Lærer 1').innerText(), /4 av høyst 20/);
    assert.match(await rad(p, 'Lærer 2').innerText(), /6 av høyst 16/, 'en fellestime teller én gang');

    // Åpne og lagre uendret: ingenting skal gå tapt på veien gjennom skjemaet
    const hent = () => p.evaluate(() => fetch('/api/skolear/2027-2028/grunnlag').then(r => r.json()));
    const utenVersjon = g => JSON.parse(JSON.stringify(g, (k, v) => (k === 'versjon' ? undefined : v)));
    const for_ = await hent();
    for (const [f, navn] of [[/^Undervisning/, '10. trinn'], [/^Lærere/, 'Lærer 2'], [/^Klasser/, '10A'], [/^Rom \(/, 'Sal 1'], [/^Fag/, 'Kroppsøving'], [/^Romtyper/, 'Gymsal']]) {
        await fane(p, f);
        await p.getByRole('button', { name: `Rediger ${navn}` }).click();
        await lagre(p);
        await dialogLukket(p);
    }
    const etter = await hent();
    assert.equal(etter.undervisning[0].versjon, 2);
    assert.deepEqual(utenVersjon(etter), utenVersjon(for_));

    // Sletting: først i bruk, så ledig
    await fane(p, /^Rom \(/);
    await p.getByRole('button', { name: 'Slett 101' }).click();
    await p.locator('dialog').getByRole('button', { name: 'Slett' }).click();
    await melding(p, 'Slettet «101»');
    await fane(p, /^Romtyper/);
    await p.getByRole('button', { name: 'Slett Gymsal' }).click();
    await p.locator('dialog').getByRole('button', { name: 'Slett' }).click();
    await p.getByText(/kan ikke slettes, fordi det brukes av «Kroppsøving», «Sal 1»/).waitFor();
    assert.deepEqual(p.feil, []);
    if (process.env.BILDER) {
        await p.getByRole('button', { name: 'Avbryt' }).click();
        await fane(p, /^Undervisning/);
        await p.screenshot({ path: `${process.env.BILDER}/undervisning.png` });
        await p.getByRole('button', { name: 'Rediger 10. trinn' }).click();
        await p.screenshot({ path: `${process.env.BILDER}/undervisning-skjema.png` });
        await p.getByRole('button', { name: 'Avbryt' }).click();
        await fane(p, /^Lærere/);
        await p.getByRole('button', { name: 'Rediger Lærer 2' }).click();
        await p.screenshot({ path: `${process.env.BILDER}/laerer.png` });
        await p.getByRole('button', { name: 'Avbryt' }).click();
        await p.setViewportSize({ width: 390, height: 800 });
        await fane(p, /^Klasser/);
        await p.screenshot({ path: `${process.env.BILDER}/mobil.png` });
    }
});

test('feil vises ved feltet, og det som er skrevet blir stående', async () => {
    const p = await side();
    await fane(p, /^Klasser/);
    await p.getByRole('button', { name: 'Ny klasse' }).click();
    await p.locator('dialog').getByLabel('Navn').fill('10a');
    await lagre(p);
    await p.getByText(/Antall elever: Må være et helt tall/).waitFor();
    await p.locator('dialog').getByLabel('Antall elever').fill('20');
    await lagre(p);
    await p.getByText(/Navn: Navnet «10a» er allerede i bruk/).waitFor();
    assert.equal(await p.locator('dialog').getByLabel('Navn').inputValue(), '10a');
    assert.deepEqual(p.feil, []);
});

test('to som redigerer samme klasse får velge utgave', async () => {
    const [a, b] = [await side(), await side()];
    for (const p of [a, b]) {
        await fane(p, /^Klasser/);
        await p.getByRole('button', { name: 'Rediger 10A' }).click();
    }
    const elever = p => p.locator('dialog').getByLabel('Antall elever');
    await elever(a).fill('28');
    await lagre(a);
    await melding(a, 'Lagret «10A»');
    await elever(b).fill('29');
    await lagre(b);
    await b.getByText('Noen andre har endret dette').waitFor();
    const ulik = b.locator('tr.ulik');
    assert.equal(await ulik.count(), 1);
    assert.match(await ulik.innerText(), /Elever\s+28\s+29/);
    if (process.env.BILDER) await b.screenshot({ path: `${process.env.BILDER}/konflikt.png` });
    await b.getByRole('button', { name: 'Bruk min utgave' }).click();
    await melding(b, 'Lagret «10A»');
    assert.match(await rad(b, '10A').innerText(), /29/);

    // Den første sitter nå med en gammel side, og velger å beholde det som er lagret.
    await a.getByRole('button', { name: 'Rediger 10A' }).click();
    await elever(a).fill('1');
    await lagre(a);
    await a.getByRole('button', { name: 'Behold det som er lagret' }).click();
    await melding(a, 'Beholdt utgaven');
    assert.match(await rad(a, '10A').innerText(), /29/);
    assert.deepEqual([...a.feil, ...b.feil], []);
});

test('bytte av lærer mellom klasser vises når to utgaver er ulike', async () => {
    const [a, b] = [await side(), await side()];
    for (const p of [a, b]) {
        await fane(p, /^Undervisning/);
        await p.getByRole('button', { name: 'Rediger 10. trinn' }).click();
    }
    const matte = p => p.locator('.linje').filter({ hasText: '10B' }).first();
    await matte(a).getByLabel('10A, lærer 2').selectOption('');
    await matte(a).getByLabel('10B, lærer 1').selectOption({ label: 'Lærer 2' });
    await lagre(a);
    await melding(a, 'Lagret «10. trinn»');
    await matte(b).getByLabel('10A, lærer 1').selectOption('');
    await matte(b).getByLabel('10B, lærer 1').selectOption({ label: 'Lærer 1' });
    await lagre(b);
    const ulik = b.locator('tr.ulik');
    await ulik.waitFor();
    assert.match(await ulik.innerText(), /10A Matematikk: Lærer 1; 10B Matematikk: Lærer 2.*10A Matematikk: Lærer 2; 10B Matematikk: Lærer 1/s);
    assert.deepEqual([...a.feil, ...b.feil], []);
});

test('en leser får ikke se ressursene', async () => {
    const p = await side('leser');
    await p.getByText('Ingen timeplaner er publisert ennå.').waitFor();
    assert.equal(await p.getByRole('button').count(), 0);
});
