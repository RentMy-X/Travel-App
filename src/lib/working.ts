/**
 * What the app is busy with after a tap, for components/Working.tsx, which shows it on the thing that was tapped
 * (Jesse, Dec 27: there is always a spinner while the app is working). Saves report here through useWork, changes of
 * screen through useRouter below. Links need nothing: Working.tsx sees them itself.
 */
type Host = { work: (on: boolean) => void; go: (href: string) => void };
let host: Host | null = null;
export const setHost = (h: Host | null) => { host = h; };
export const working = (on: boolean) => host?.work(on);
/** The app is on its way to another screen. */
export const going = (href: string) => host?.go(href);
/** Opens an address with a full load, for screens that must start fresh. */
export const openFresh = (href: string) => { going(href); location.assign(href); };
