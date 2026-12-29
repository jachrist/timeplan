/** Toppen som er lik på alle sider. Gir den innloggede brukeren tilbake. */
import { h } from './dom.js';
import { kall } from './api.js';

const SIDER = [['timeplan', '/timeplan.html', 'Timeplan'], ['ressurser', '/', 'Ressurser', true], ['planer', '/planer.html', 'Planer', true], ['status', '/status.html', 'Status']];

export async function visTopp(aktiv) {
    const bruker = h('span'), meny = h('nav', { 'aria-label': 'Hovedmeny' });
    const tegnMeny = planlegger => meny.replaceChildren(...SIDER.filter(([, , , bare]) => planlegger || !bare)
        .map(([id, href, tekst]) => h('a', { href, 'aria-current': id === aktiv ? 'page' : null }, tekst)));
    tegnMeny(false);
    document.querySelector('header').append(h('h1', {}, 'Timeplan'), meny, h('p', {}, bruker, ' ', h('a', { href: '/.auth/logout' }, 'Logg ut')));
    const meg = await kall('meg'), planlegger = meg.roller.includes('planlegger');
    bruker.textContent = meg.navn;
    tegnMeny(planlegger);
    return { ...meg, planlegger };
}
