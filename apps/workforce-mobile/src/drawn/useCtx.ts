/** Who is working and at which desk. Null while the person has no drawn desk. */
import { useMemo } from 'react';
import { useA11y } from '../a11y/A11yProvider';
import { useSession } from '../shell/session';
import { deskFor } from './spec';
import type { Ctx } from './wire/types';

export function useCtx(): Ctx & { desk: string } | null {
  const session = useSession();
  const { language } = useA11y();
  const desk = deskFor(session), userId = session.id == null ? '' : String(session.id);
  return useMemo(() => (desk ? { desk, userId, lang: language === 'fr' ? 'fr' : 'en' } : null), [desk, userId, language]);
}
