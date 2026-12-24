/** The first page: the sign-in form, or the person's own home when they are still signed in. */
import React, { useEffect } from 'react';
import { useRouter } from 'expo-router';
import { getToken } from '../src/api/client';
import { getSession, isLocked, staffHome, useSession } from '../src/shell';
import { SignInPage } from '../src/signin/SignInPage';

/** The first page is the sign-in form. Somebody still signed in goes to their own home; a locked app goes to its PIN first (StartLock). */
export default function Home() {
  const router = useRouter();
  const { hydrated } = useSession();
  // Only when the page opens: after a sign-in the form itself goes on.
  useEffect(() => {
    if (!hydrated) return;
    void getToken().then((token) => {
      const { kind, role } = getSession();
      if (token && kind === 'staff' && !isLocked()) router.replace(staffHome(role) as never);
    });
  }, [hydrated, router]);
  return <SignInPage />;
}
