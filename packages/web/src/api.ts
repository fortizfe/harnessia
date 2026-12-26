export const UNREACHABLE =
  'Could not reach Harnessia. Is it still running in your terminal? ' +
  'If you restarted it, open the new address.';
export const NO_KEY =
  'This address has no valid access key. Open the address printed in your terminal.';

/** The fragment of the address is `#<session key>` or `#<session key>/<skill id>`. */
export const sessionKey = () => window.location.hash.slice(1).split('/')[0] ?? '';

export const keyHeader = () => ({ 'X-Harnessia-Token': sessionKey() });
