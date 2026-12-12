import { useCallback, useMemo, useReducer } from "react";

import type { PaymentIntentOut, ProductOut, SaleOut } from "@/api/types";
import { newKey } from "@/logic/money";

import {
  cartCount,
  cartTotalCents,
  initialSaleFlowState,
  saleFlowReducer,
  showsChargeButtons,
  type SaleFlowState,
} from "./saleFlowReducer";

export function useSaleFlow() {
  const [state, dispatch] = useReducer(saleFlowReducer, initialSaleFlowState);

  const addItem = useCallback(
    (product: ProductOut, opts?: { stock?: number | null; stale?: boolean }) => {
      dispatch({
        type: "addItem",
        product,
        nextKey: newKey(),
        stock: opts?.stock,
        stale: opts?.stale,
      });
    },
    [],
  );

  const bump = useCallback(
    (productId: string, delta: number, opts?: { stock?: number | null; stale?: boolean }) => {
      dispatch({
        type: "bump",
        productId,
        delta,
        nextKey: newKey(),
        stock: opts?.stock,
        stale: opts?.stale,
      });
    },
    [],
  );

  const openCash = useCallback((received: string) => {
    dispatch({ type: "openCash", received });
  }, []);

  const openCodi = useCallback((intent: PaymentIntentOut) => {
    dispatch({ type: "openCodi", intent });
  }, []);

  const intentUpdated = useCallback((intent: PaymentIntentOut) => {
    dispatch({ type: "intentUpdated", intent });
  }, []);

  const paid = useCallback((sale: SaleOut) => {
    dispatch({ type: "paid", sale });
  }, []);

  const closeCodi = useCallback(() => {
    dispatch({ type: "closeCodi" });
  }, []);

  const renewDraftKey = useCallback((nextKey?: string) => {
    const key = nextKey ?? newKey();
    dispatch({ type: "renewDraftKey", nextKey: key });
    return key;
  }, []);

  const cancel = useCallback(() => {
    dispatch({ type: "cancel" });
  }, []);

  const reset = useCallback(() => {
    dispatch({ type: "reset" });
  }, []);

  const setError = useCallback((message: string) => {
    dispatch({ type: "setError", message });
  }, []);

  const selectStall = useCallback((stallId: string | null) => {
    dispatch({ type: "selectStall", stallId });
  }, []);

  const total = useMemo(() => cartTotalCents(state.cart), [state.cart]);
  const count = useMemo(() => cartCount(state.cart), [state.cart]);
  const canCharge = showsChargeButtons(state);

  return {
    state,
    total,
    count,
    canCharge,
    addItem,
    bump,
    openCash,
    openCodi,
    intentUpdated,
    paid,
    closeCodi,
    renewDraftKey,
    cancel,
    reset,
    setError,
    selectStall,
  };
}

export type { SaleFlowState };
