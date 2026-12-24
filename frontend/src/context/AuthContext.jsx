/* eslint-disable react-refresh/only-export-components */
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { api, getStoredAuthToken, setStoredAuthToken } from "../services/api";

const AuthContext = createContext({
  user: null,
  authenticated: false,
  authRequiredForWrites: false,
  checking: false,
  signIn: async () => {},
  signOut: async () => {},
});

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [authenticated, setAuthenticated] = useState(false);
  const [authRequiredForWrites, setAuthRequiredForWrites] = useState(false);
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    let active = true;
    api
      .getAuthStatus()
      .then((data) => {
        if (!active || !data) return;
        setAuthenticated(Boolean(data.authenticated));
        setUser(data.user || null);
        setAuthRequiredForWrites(Boolean(data.auth_required_for_writes));
        if (!data.authenticated && getStoredAuthToken()) {
          setStoredAuthToken("");
        }
      })
      .catch(() => {
        if (!active) return;
        setAuthenticated(false);
        setUser(null);
      })
      .finally(() => {
        if (active) setChecking(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const signIn = useCallback(async (username, password) => {
    const data = await api.login(username, password);
    setStoredAuthToken(data.token);
    setUser(data.user);
    setAuthenticated(true);
    return data.user;
  }, []);

  const signOut = useCallback(async () => {
    try {
      await api.logout();
    } catch {
      // Clear local session even if server token was already revoked.
    } finally {
      setStoredAuthToken("");
      setUser(null);
      setAuthenticated(false);
    }
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        authenticated,
        authRequiredForWrites,
        checking,
        signIn,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
