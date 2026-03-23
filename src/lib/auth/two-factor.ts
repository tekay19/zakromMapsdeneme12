export type TwoFactorState = {
  twoFactorEnabled?: boolean | null;
  twoFactorEmailEnabled?: boolean | null;
  twoFactorTotpEnabled?: boolean | null;
};

export function resolveTwoFactorEnabled(state: TwoFactorState | null | undefined) {
  if (!state) {
    return false;
  }

  return Boolean(
    state.twoFactorEnabled ||
      state.twoFactorEmailEnabled ||
      state.twoFactorTotpEnabled
  );
}

export function hasEnabledTwoFactor(state: TwoFactorState | null | undefined) {
  return resolveTwoFactorEnabled(state);
}

export function normalizeTwoFactorState<T extends TwoFactorState>(state: T) {
  return {
    ...state,
    twoFactorEnabled: resolveTwoFactorEnabled(state),
  };
}

export function buildTwoFactorStateUpdate(state: {
  twoFactorEmailEnabled?: boolean | null;
  twoFactorTotpEnabled?: boolean | null;
}) {
  const twoFactorEmailEnabled = Boolean(state.twoFactorEmailEnabled);
  const twoFactorTotpEnabled = Boolean(state.twoFactorTotpEnabled);

  return {
    twoFactorEnabled: twoFactorEmailEnabled || twoFactorTotpEnabled,
    twoFactorEmailEnabled,
    twoFactorTotpEnabled,
  };
}

export function getTwoFactorStateSyncPatch(state: TwoFactorState | null | undefined) {
  if (!state) {
    return null;
  }

  const twoFactorEnabled = resolveTwoFactorEnabled(state);
  if (state.twoFactorEnabled === twoFactorEnabled) {
    return null;
  }

  return { twoFactorEnabled };
}
