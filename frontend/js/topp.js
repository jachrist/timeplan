/** Toppen som er lik på alle sider. Gir den innloggede brukeren tilbake. */
import { h } from './dom.js';
import { kall } from './api.js';

export async function visTopp(aktiv) {
    const lenke = (id, href, tekst) => h('a', { href, 'aria-current': id === aktiv ? 'page' : null }, tekst);
    const bruker = h('span');
    document.querySelector('header').append(
        h('h1', {}, 'Timeplan'),
        h('nav', { 'aria-label': 'Hovedmeny' }, lenke('ressurser', '/', 'Ressurser'), lenke('planer', '/planer.html', 'Planer'), lenke('status', '/status.html', 'Status')),
        h('p', {}, bruker, ' ', h('a', { href: '/.auth/logout' }, 'Logg ut'))
    );
    const meg = await kall('meg');
    bruker.textContent = meg.navn;
    return { ...meg, planlegger: meg.roller.includes('planlegger') };
}
