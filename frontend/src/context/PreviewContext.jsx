/**
 * Design-preview context.
 *
 * The final authentication backend is a separate phase, so app pages cannot
 * load real data yet. Preview mode lets the redesigned interface be reviewed
 * with honest empty states — it never fabricates data, never fakes an API
 * success, and never touches the network. It is a design-review aid only and
 * is clearly labelled in the UI.
 */

import { createContext, useCallback, useContext, useMemo, useState } from 'react';

const PreviewContext = createContext(null);
const PREVIEW_KEY = 'ispp.designPreview';

function readStored() {
  try {
    return localStorage.getItem(PREVIEW_KEY) === '1';
  } catch {
    return false;
  }
}

export function PreviewProvider({ children }) {
  const [preview, setPreview] = useState(readStored);

  const enablePreview = useCallback(() => {
    try {
      localStorage.setItem(PREVIEW_KEY, '1');
    } catch {
      /* storage unavailable */
    }
    setPreview(true);
  }, []);

  const disablePreview = useCallback(() => {
    try {
      localStorage.removeItem(PREVIEW_KEY);
    } catch {
      /* storage unavailable */
    }
    setPreview(false);
  }, []);

  const value = useMemo(
    () => ({ preview, enablePreview, disablePreview }),
    [preview, enablePreview, disablePreview]
  );

  return <PreviewContext.Provider value={value}>{children}</PreviewContext.Provider>;
}

export function usePreview() {
  const ctx = useContext(PreviewContext);
  if (!ctx) throw new Error('usePreview must be used within PreviewProvider');
  return ctx;
}
