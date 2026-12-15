import { useCallback, useEffect, useRef, useState } from 'react';
import { Lang } from '../types/app';

export function useToast(lang: Lang) {
  const [toastMsg, setToastMsg] = useState<string>('');
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  const showToast = useCallback(
    (msgHi: string, msgEn: string) => {
      const msg = lang === 'hi' ? msgHi : msgEn || msgHi;
      setToastMsg(msg);
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
      timerRef.current = window.setTimeout(() => {
        setToastMsg('');
        timerRef.current = null;
      }, 3200);
    },
    [lang]
  );

  return { toastMsg, showToast };
}
