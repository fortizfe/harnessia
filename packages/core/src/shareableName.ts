import type { Repository } from './model';

/** Without a remote it is that of its folder, which in a home is the user. */
export const shareableName = (repository?: Repository) =>
  /^(\/Users|\/home|[A-Z]:\\Users)[\\/][^\\/]+$/i.test(repository?.path ?? '')
    ? 'Home folder'
    : (repository?.name ?? '');
