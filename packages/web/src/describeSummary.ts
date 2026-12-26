import type { TeamReport } from './toReport';

/** How many repositories follow the base. */
export const describeSummary = ({ repositories, following }: TeamReport['summary']) =>
  `${following} of ${repositories} ${
    repositories === 1 ? 'repository follows' : 'repositories follow'
  } the base`;
