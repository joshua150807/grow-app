import { useCallback, useEffect, useRef, useState } from 'react';

import { convertGrowCoins, getGrowWallet } from '../services/growPoints';
import { subscribeGrowPointsEvents } from '../services/growPointsEvents';
import { getConvertErrorMessage } from '../services/growWalletModel';

export function useGrowWallet() {
  const [wallet, setWallet] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [converting, setConverting] = useState(false);
  const [convertMessage, setConvertMessage] = useState(null);
  const mountedRef = useRef(true);

  const reload = useCallback(async () => {
    try {
      const next = await getGrowWallet();
      if (!mountedRef.current) return;
      setWallet(next);
      setError(null);
    } catch (nextError) {
      if (mountedRef.current) setError(nextError);
    } finally {
      if (mountedRef.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    reload();
    const unsubscribe = subscribeGrowPointsEvents((event) => {
      if (!event.check) reload();
    });
    return () => {
      mountedRef.current = false;
      unsubscribe();
    };
  }, [reload]);

  const convert = useCallback(async (coins = 1) => {
    if (converting) return false;
    setConverting(true);
    setConvertMessage(null);
    try {
      const result = await convertGrowCoins(coins);
      if (mountedRef.current) {
        setConvertMessage({ kind: 'success', text: coins === 1 ? '1 Grow Coin erhalten.' : `${coins} Grow Coins erhalten.` });
      }
      await reload();
      return result.converted;
    } catch (nextError) {
      if (mountedRef.current) setConvertMessage({ kind: 'error', text: getConvertErrorMessage(nextError) });
      return false;
    } finally {
      if (mountedRef.current) setConverting(false);
    }
  }, [converting, reload]);

  return { wallet, loading, error, reload, convert, converting, convertMessage };
}
