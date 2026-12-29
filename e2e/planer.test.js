/** Fase 3 gjennom skjermbildene: lag en timeplan, følg den, avbryt og slett. */
const test = require('node:test');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { start } = require('./server');
const { kontrollerPlan } = require('../api/src/lib/loser/plankontroll');

let server, nettleser, p;
test.before(async () => {
    server = await start();
    nettleser = await chromium.launch();
    const kontekst = await nettleser.newContext({ viewport: { width: 1200, height: 800 } });
    await kontekst.addCookies([{ name: 'roller', value: 'leser.planlegger', url: server.adresse }]);
    p = await kontekst.newPage();
    p.setDefaultTimeout(8000);
    p.feil = [];
    p.on('pageerror', e => p.feil.push(String(e)));
    p.on('console', m => { if (m.type() === 'error' && !/status of 4\d\d/.test(m.text())) p.feil.push(m.text()); });
});
test.after(async () => { await nettleser?.close(); await server?.stopp(); });

const meny = navn => p.getByRole('navigation', { name: 'Hovedmeny' }).getByRole('link', { name: navn }).click();
const bilde = navn => process.env.BILDER && p.screenshot({ path: `${process.env.BILDER}/${navn}.png`, fullPage: true });

test('en testskole får en gyldig plan', async () => {
    await p.goto(`${server.adresse}/planer.html`);
    await p.getByText('Ingen skoleår er opprettet ennå.').waitFor();
    await meny('Ressurser');
    for (const [aar, fyll] of [['2027-2028', 'Oppdiktet skole med 9 klasser'], ['2028-2029', 'Ingenting']]) {
        await p.getByRole('button', { name: 'Nytt skoleår' }).click();
        await p.getByRole('textbox', { name: 'Skoleår' }).fill(aar);
        await p.getByLabel('Fyll med').selectOption({ label: fyll });
        await p.getByRole('button', { name: 'Opprett' }).click();
        await p.locator('#melding').getByText(`Opprettet skoleåret ${aar}`).waitFor();
    }
    await meny('Planer');
    assert.equal(await p.getByLabel('Skoleår').inputValue(), '2028-2029', 'året følger med mellom sidene');
    await p.getByRole('button', { name: 'Lag timeplan' }).click();
    await p.getByText('Registrer undervisning før du lager en timeplan.').waitFor();

    await p.getByLabel('Skoleår').selectOption('2027-2028');
    await p.getByText('Ingen planer er laget ennå.').waitFor();
    await p.getByLabel('Regnetid').selectOption('kort');
    await p.getByRole('button', { name: 'Lag timeplan' }).click();
    await p.getByText('Har funnet en gyldig plan, og gjør den bedre.').waitFor();
    await bilde('lager-plan');
    await p.locator('#melding').getByText('Planen er ferdig.').waitFor({ timeout: 20_000 });
    assert.match(await p.getByRole('row').nth(1).innerText(), /Ferdig \(gyldig etter [\d,]+ s\)\s+1\d \(minst 10\)/);
    await bilde('planer');
    const plan = await p.evaluate(async () => {
        const hent = s => fetch(`/api/skolear/2027-2028/${s}`).then(r => r.json());
        return hent(`planer/${(await hent('kjoringer'))[0].id}`);
    });
    assert.deepEqual(kontrollerPlan(plan.grunnlag, plan.timer), []);
    assert.deepEqual(p.feil, []);
});

test('avbryt, og last siden på nytt mens den regner', async () => {
    await p.getByLabel('Regnetid').selectOption('lang');
    await p.getByRole('button', { name: 'Lag timeplan' }).click();
    await p.getByRole('progressbar').waitFor();
    await p.reload();
    await p.getByRole('progressbar').waitFor();
    await p.getByRole('button', { name: 'Avbryt' }).click();
    await p.locator('#melding').getByText('Avbrutt.').waitFor();
    await p.getByRole('button', { name: 'Lag timeplan' }).waitFor();
    assert.equal(await p.getByRole('row').count(), 3);
    await p.getByRole('button', { name: /^Slett/ }).first().click();
    await p.locator('dialog').getByRole('button', { name: 'Slett' }).click();
    await p.locator('#melding').getByText('Slettet planen.').waitFor();
    assert.equal(await p.getByRole('row').count(), 2);
    assert.deepEqual(p.feil, []);
});

test('det som ikke kan gå opp, forklares', async () => {
    await meny('Ressurser');
    await p.getByRole('navigation', { name: 'Ressurser' }).getByRole('link', { name: /^Lærere/ }).click();
    await p.getByRole('button', { name: 'Rediger Lærer 01' }).click();
    await p.getByLabel('Høyeste antall timer pr. uke').fill('1');
    await p.getByRole('button', { name: 'Lagre' }).click();
    await p.locator('#melding').getByText('Lagret').waitFor();
    await meny('Planer');
    await p.getByRole('button', { name: 'Lag timeplan' }).click();
    await p.getByText('Timeplanen kan ikke gå opp. Rett dette først:').waitFor();
    await p.getByText(/Lærer 01 er satt opp med \d+ timer, men har høyst 1\./).waitFor();
    await bilde('umulig');
    assert.deepEqual(p.feil, []);
});

test('publiser, og en leser finner planen til en klasse og en lærer', async () => {
    const kontekst = await nettleser.newContext({ viewport: { width: 1100, height: 850 } });
    await kontekst.addCookies([{ name: 'roller', value: 'leser', url: server.adresse }]);
    const l = await kontekst.newPage(), feil = [];
    l.setDefaultTimeout(8000);
    l.on('pageerror', e => feil.push(String(e)));
    l.on('console', m => { if (m.type() === 'error') feil.push(m.text()); });
    await l.goto(server.adresse); // forsiden sender lesere videre
    await l.getByText(/Ingen timeplan er publisert for/).waitFor();
    assert.deepEqual(await l.getByRole('navigation', { name: 'Hovedmeny' }).getByRole('link').allInnerTexts(), ['Timeplan', 'Status']);

    await p.reload();
    await p.getByRole('link', { name: /^Åpne/ }).first().click();
    await p.getByText('Utkast').waitFor();
    await p.getByText(/Ressursene er endret etter at planen ble laget/).waitFor(); // Lærer 01 fikk en lavere grense i testen over
    await bilde('utkast');
    await p.getByRole('button', { name: 'Publiser' }).click();
    await p.locator('dialog').getByText(/1 ting stemmer ikke lenger/).waitFor();
    await p.locator('dialog').getByRole('button', { name: 'Publiser' }).click();
    await p.locator('#melding').getByText('Planen er publisert.').waitFor();
    const plan = await p.evaluate(() => fetch('/api/skolear/2027-2028/publisert').then(r => r.json()).then(x => x.plan));
    const navn = (type, id) => plan.grunnlag[type].find(x => x.id === id).navn;

    await l.getByLabel('Skoleår').selectOption('2027-2028');
    for (const [visning, type, hvem] of [['Klasse', 'klasser', '2B'], ['Lærer', 'laerere', 'Lærer 04'], ['Rom', 'rom', 'Gymsal 1']]) {
        await l.getByLabel('Vis', { exact: true }).selectOption({ label: visning });
        await l.getByLabel(visning, { exact: true }).selectOption({ label: hvem });
        await l.getByRole('heading', { name: `${visning} ${hvem}` }).waitFor();
        const { id } = plan.grunnlag[type].find(x => x.navn === hvem), dager = plan.grunnlag.timerutenett.dager;
        const venter = plan.timer.filter(t => [t[type]].flat().includes(id)).map(t => `${dager.indexOf(t.dag)} ${t.nr} ${navn('fag', t.fag)}`).sort();
        const vist = await l.locator('table.uke tbody tr').evaluateAll(rader => rader.flatMap((r, i) => [...r.querySelectorAll('td')].flatMap((c, d) => [...c.querySelectorAll('strong')].map(s => `${d} ${i + 1} ${s.textContent}`))));
        assert.ok(venter.length > 5);
        assert.deepEqual(vist.sort(), venter, hvem);
    }
    if (process.env.BILDER) { await l.getByLabel('Vis', { exact: true }).selectOption({ label: 'Klasse' }); await l.getByRole('heading', { name: 'Klasse 1A' }).waitFor(); await l.screenshot({ path: `${process.env.BILDER}/klasse.png` }); }
    await l.getByLabel('Vis', { exact: true }).selectOption({ label: 'Hele skolen' });
    await l.getByLabel('Dag').selectOption({ label: 'Tirsdag' });
    await l.getByRole('heading', { name: 'Hele skolen, tirsdag' }).waitFor();
    assert.equal(await l.locator('table.uke tbody strong').count(), plan.timer.filter(t => t.dag === 'tir').length);
    if (process.env.BILDER) await l.screenshot({ path: `${process.env.BILDER}/skole.png` });

    // Lenken i en rute går til læreren, og adressen kan deles
    await l.getByRole('link', { name: 'Lærer 01' }).first().click();
    await l.getByRole('heading', { name: 'Lærer 01' }).waitFor();
    await l.reload();
    await l.getByRole('heading', { name: 'Lærer 01' }).waitFor();
    assert.deepEqual(feil, []);

    // Den publiserte kan ikke slettes, og kan trekkes tilbake
    await p.getByRole('link', { name: 'Alle planer' }).click();
    await p.getByRole('row').getByText('Publisert').waitFor();
    await bilde('planer-publisert');
    await p.getByRole('button', { name: /^Slett/ }).first().click();
    await p.locator('dialog').getByRole('button', { name: 'Slett' }).click();
    await p.getByText('Planen er publisert. Trekk den tilbake').waitFor();
    await p.locator('dialog').getByRole('button', { name: 'Avbryt' }).click();
    await p.getByRole('link', { name: /^Åpne/ }).first().click();
    await p.getByRole('button', { name: 'Trekk tilbake' }).click();
    await p.locator('dialog').getByRole('button', { name: 'Trekk tilbake' }).click();
    await p.locator('#melding').getByText('trukket tilbake').waitFor();
    await l.reload();
    await l.getByText('Ingen timeplan er publisert for 2027-2028 ennå.').waitFor();
    assert.deepEqual(p.feil, []);
});
