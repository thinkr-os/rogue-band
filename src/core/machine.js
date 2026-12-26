/** Which computer this is, only for texts that send somebody to its settings. Nothing in the game behaves differently because of it. */
export const isMac = (nav = globalThis.navigator) => /mac/i.test(nav?.userAgentData?.platform || nav?.platform || '');
export const MAC = isMac();
/** The words for this computer. */
export const here = (mac, windows) => MAC ? mac : windows;
export const SYSTEM = here('macOS', 'Windows');
/** Where the system itself lets Chrome at the 'Microphone' or the 'Camera'. */
export const MAC_ACCESS = (what) => `Open System Settings, then Privacy & Security, then ${what}, and switch on Google Chrome. Then start Chrome again.`;
