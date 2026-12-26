/** The same for whoever reads it, wherever they are. */
export const formatMoment = (date: string) =>
  `${new Date(date).toLocaleString('en-GB', { dateStyle: 'long', timeStyle: 'short', timeZone: 'UTC' })} UTC`;
