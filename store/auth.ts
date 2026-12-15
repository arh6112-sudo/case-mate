/** Who is signed in. One subscription for the whole app, started by components/account/AccountHost.tsx. */
import { create } from 'zustand';
import { getSupabase, takeLinkResult } from '@/services/supabase';
import { toAccountUser, type AccountUser } from '@/services/auth';

interface AuthStore {
  /** disabled: this site has no accounts (local mode) */
  status: 'loading' | 'disabled' | 'guest' | 'user';
  user: AccountUser | null;
  /** a password reset link was opened: the new password still has to be chosen */
  recovery: boolean;
  /** why the email link that led here did not work */
  linkError: string | null;
  /** the first of the two links of an address change was opened */
  linkHalf: boolean;
}

export const useAuth = create<AuthStore>(() => ({ status: 'loading', user: null, recovery: false, linkError: null, linkHalf: false }));

let started: Promise<void> | null = null;
/** Resolves once it is known whether somebody is signed in. */
export function startAuth(): Promise<void> {
  return (started ??= new Promise<void>((ready) => {
    const sb = getSupabase();
    if (!sb) { useAuth.setState({ status: 'disabled' }); ready(); return; }
    const link = takeLinkResult();
    useAuth.setState({ recovery: link.recovery, linkError: link.error, linkHalf: link.half });
    // the first event (INITIAL_SESSION) arrives after the link in the URL was processed
    sb.auth.onAuthStateChange((event, session) => {
      const user = session?.user ? toAccountUser(session.user) : null;
      const before = useAuth.getState().user;
      useAuth.setState({
        status: user ? 'user' : 'guest',
        // the same object while nothing changed: token refreshes must not restart anything
        user: user && before && user.id === before.id && user.email === before.email && user.newEmail === before.newEmail ? before : user,
        ...(event === 'PASSWORD_RECOVERY' ? { recovery: true } : user ? {} : { recovery: false }),
      });
      ready();
    });
  }));
}

export const currentUserId = () => useAuth.getState().user?.id ?? null;
