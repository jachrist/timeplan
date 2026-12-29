const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const G = require('../src/lib/grunnlag');
const { importer, lesTabell } = require('../src/lib/importer');

let nr = 0;
const nyId = () => `id${++nr}`;
const inn = (g, type, tekst) => importer(g, type, tekst, nyId);
const eksempler = async () => (await import(pathToFileURL(path.join(__dirname, '../../frontend/js/eksempler.js')))).EKSEMPLER;
async function skole() {
    let g = G.nyttGrunnlag('2027-2028');
    for (const [type, tekst] of Object.entries(await eksempler())) g = inn(g, type, tekst).grunnlag;
    return g;
}
const feil = fn => { try { fn(); } catch (e) { assert.equal(e.kode, 'ugyldig', e.stack); return [e.message, ...(e.ekstra.detaljer ?? []).map(d => d.melding)]; } assert.fail('ble ikke avvist'); };

test('tabeller leses likt fra Excel, CSV og med anførselstegn', () => {
    const fasit = [['a', 'b'], ['1', '2']];
    for (const t of ['a;b\n1;2', '\uFEFFa;b\r\n1;2\r\n\r\n', 'a\tb\n1\t2', 'a,b\n1,2', ' "a" ; b\n;\n1;"2"']) assert.deepEqual(lesTabell(t).map(r => r.celler), fasit, JSON.stringify(t));
    assert.deepEqual(lesTabell('a;b\n"x;""y""\nz";2\n3;4'), [{ linje: 1, celler: ['a', 'b'] }, { linje: 2, celler: ['x;"y"\nz', '2'] }, { linje: 4, celler: ['3', '4'] }]);
    assert.deepEqual(lesTabell('a\tb\nx, y;z\t2')[1].celler, ['x, y;z', '2'], 'tabulator går foran');
});

test('eksemplene i nettsiden kan importeres, og på nytt uten at noe endres', async () => {
    const g = await skole(), e = await eksempler();
    assert.deepEqual(Object.keys(e), G.TYPER.filter(t => e[t]).sort((a, b) => Object.keys(e).indexOf(a) - Object.keys(e).indexOf(b)));
    assert.equal(Object.keys(e).length, G.TYPER.length);
    const id = (type, navn) => g[type].find(x => x.navn === navn).id;
    assert.deepEqual(g.laerere[1].kanIkke, [{ dag: 'man', timer: [2] }, { dag: 'fre' }]);
    assert.deepEqual(g.rom.map(r => [r.navn, r.kapasitet, r.romtype, r.aktiv]), [['101', 30, 'vanlig', true], ['Sal 1', 60, id('romtyper', 'Gymsal'), true]]);
    assert.deepEqual(g.undervisning[0].fag, [
        { fag: id('fag', 'Matematikk'), timerPerUke: 4, grupper: [{ klasser: [id('klasser', '10A')], laerere: [id('laerere', 'Lærer 1')] }, { klasser: [id('klasser', '10B')], laerere: [id('laerere', 'Lærer 2')] }] },
        { fag: id('fag', 'Kroppsøving'), timerPerUke: 2, grupper: [{ klasser: [id('klasser', '10A'), id('klasser', '10B')], laerere: [id('laerere', 'Lærer 1'), id('laerere', 'Lærer 2')] }] }]);
    for (const [type, tekst] of Object.entries(e)) {
        const { grunnlag, ...antall } = inn(g, type, tekst);
        assert.deepEqual(antall, { nye: 0, endret: 0, uendret: g[type].length - (type === 'romtyper' ? 1 : 0) }, type);
        assert.deepEqual(grunnlag, g);
    }
});

test('bare kolonnene som er med, endres', async () => {
    const g = await skole();
    const { grunnlag, ...antall } = inn(g, 'klasser', 'elever\tNAVN\n30\t10a\n20\t10C');
    assert.deepEqual(antall, { nye: 1, endret: 1, uendret: 0 });
    const [a, , c] = grunnlag.klasser;
    assert.deepEqual([a.antallElever, a.fag, a.versjon], [30, g.klasser[0].fag, 2]);
    assert.deepEqual([c.navn, c.antallElever, c.fag], ['10C', 20, []]);
});

test('ulikt timetall per klasse blir to linjer', async () => {
    const g = await skole();
    const { grunnlag } = inn(g, 'undervisning', 'Undervisning;Klasse;Fag;Timer\n10. trinn;10A;Matematikk;4\n10. trinn;10B;Matematikk;5');
    assert.deepEqual(grunnlag.undervisning[0].fag.map(l => [l.timerPerUke, l.grupper.length]), [[4, 1], [5, 1]]);
});

test('feil samles med linjenummer, og ingenting importeres', async () => {
    const g = await skole(), kopi = structuredClone(g);
    const f = (type, tekst) => feil(() => inn(g, type, tekst));
    assert.deepEqual(f('klasser', 'Navn;Elever;Fag\n9A;tjue;\n9B;20;Latin\n9C;20;\n;20;\n9c;21;\n9D;0;'), ['Ingenting er importert. Rett dette først:',
        'Linje 2: «tjue» er ikke et helt tall.', 'Linje 3: Fant ikke faget «Latin». Registrer først, eller rett skrivemåten.',
        'Linje 5: Navn mangler.', 'Linje 6: «9c» står også på linje 4.', 'Linje 7: «9D»: Må være et helt tall fra 1 til 500.']);
    assert.match(f('laerere', 'Navn;Høyeste antall timer;Kan ikke\nX;5;Frydag')[1], /Forstår ikke «Frydag»/);
    assert.match(f('klasser', 'Navn\n9A')[0], /Mangler kolonnen Elever/);
    assert.match(f('klasser', 'Navn;Elver\n9A;2')[0], /Kjenner ikke kolonnen «Elver»/);
    assert.match(f('klasser', 'Navn;Elever;Navn\n9A;2;x')[0], /flere ganger/);
    assert.match(f('klasser', 'Navn;Elever\n9A;2;x')[1], /flere celler/);
    assert.match(f('klasser', '')[0], /ingenting å importere/);
    assert.match(f('klasser', 'Navn;Elever')[0], /ingen rader/);
    assert.match(f('klasser', 'Navn;Elever\n"9A;2')[0], /anførselstegn/);
    assert.match(f('undervisning', 'Undervisning;Klasse;Fag;Timer\nX;10A;Matematikk;2')[1], /10A har allerede Matematikk i undervisningen «10. trinn»/);
    assert.deepEqual(g, kopi);
});
