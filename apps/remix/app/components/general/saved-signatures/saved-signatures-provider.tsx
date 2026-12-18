import { createContext, useContext, useMemo } from 'react';

type SavedSignaturesContextValue = {
  token: string;
  email: string;
};

const SavedSignaturesContext = createContext<SavedSignaturesContextValue | null>(null);

export const useOptionalSavedSignaturesContext = () => {
  return useContext(SavedSignaturesContext);
};

export type SavedSignaturesProviderProps = {
  token: string;
  email: string;
  children: React.ReactNode;
};

/**
 * Offers the recipient's saved signatures in the signature dialogs below it. Only top-level signing pages provide
 * it: embeds cannot carry the host-only session cookie.
 */
export const SavedSignaturesProvider = ({ token, email, children }: SavedSignaturesProviderProps) => {
  const value = useMemo(() => ({ token, email }), [token, email]);

  return <SavedSignaturesContext.Provider value={value}>{children}</SavedSignaturesContext.Provider>;
};
