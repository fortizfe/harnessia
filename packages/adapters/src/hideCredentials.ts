/** A name that may be an address, without what could be a secret in it. */
export const hideCredentials = (name: string) =>
  name.replace(/\S*:\S*@/, '').replace(/\?\S*/, '');
