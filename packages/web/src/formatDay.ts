const dayFormat = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium' });

export const formatDay = (date: string) => dayFormat.format(new Date(date));
