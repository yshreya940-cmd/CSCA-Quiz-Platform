import React, {createContext, useContext, useEffect, useRef, useState} from 'react';
import {createClient, type Session, type SupabaseClient, type User} from '@supabase/supabase-js';
import {getRuntimeConfig, setTokenProvider, type RuntimeConfig} from '../services/api';
import {accountCanAccess} from './accountAccess';
import {clearPasswordRecovery, hasPasswordRecovery, passwordRecoveryIntent, rememberPasswordRecovery, type PasswordRecoveryStatus} from './passwordRecovery';

export interface AuthState {
  client: SupabaseClient | null;
  user: User | null;
  session: Session | null;
  cloudEnabled: boolean;
  loading: boolean;
  config: RuntimeConfig | null;
  error: string | null;
  passwordRecovery?: PasswordRecoveryStatus;
  completePasswordRecovery?: () => void;
  invalidatePasswordRecovery?: () => void;
  exitPasswordRecovery?: () => void;
}
const AuthContext = createContext<AuthState>({client:null,user:null,session:null,cloudEnabled:false,loading:true,config:null,error:null});
export const useAuth = () => useContext(AuthContext);

export function AuthProvider({children}: {children: React.ReactNode}) {
  const [intent] = useState(() => passwordRecoveryIntent(window.location));
  const recoveryStatus = useRef<PasswordRecoveryStatus>(intent.requested ? 'pending' : 'none');
  const [state, setState] = useState<AuthState>({client:null,user:null,session:null,cloudEnabled:false,loading:true,config:null,error:null,passwordRecovery:recoveryStatus.current});
  const completePasswordRecovery = () => {clearPasswordRecovery(); recoveryStatus.current='complete'; setState(s=>({...s,passwordRecovery:'complete'}));};
  const invalidatePasswordRecovery = () => {clearPasswordRecovery(); recoveryStatus.current='invalid'; setState(s=>({...s,passwordRecovery:'invalid'}));};
  const exitPasswordRecovery = () => {clearPasswordRecovery(); recoveryStatus.current='none'; setState(s=>({...s,passwordRecovery:'none'}));};
  useEffect(() => {
    let disposed = false;
    let verification = 0;
    let unsubscribe: (() => void) | undefined;
    let stopRechecking: (() => void) | undefined;
    let authClient: SupabaseClient | undefined;
    let acceptedRecoveryCallback = false;
    let recoveryRemembered = false;
    void (async () => {
      try {
        const config = await getRuntimeConfig();
        if (disposed) return;
        if (!config.cloudEnabled || !config.supabaseUrl || !config.supabaseAnonKey) {
          if (recoveryStatus.current==='pending') recoveryStatus.current='invalid';
          setState(s=>({...s,config,loading:false,passwordRecovery:recoveryStatus.current})); return;
        }
        const client = createClient(`${window.location.origin}/api/account-service`, config.supabaseAnonKey, {
          auth: {persistSession:true,autoRefreshToken:true,detectSessionInUrl:true,storageKey:'csca-auth-session'},
        });
        authClient=client;
        setTokenProvider(async (refresh) => {
          const result = refresh ? await client.auth.refreshSession() : await client.auth.getSession();
          if (result.error) return null;
          return result.data.session?.access_token || null;
        });
        const verifySession = async (session: Session | null) => {
          const current = ++verification;
          if (disposed) return;
          if (!session) {
            if (['pending','ready'].includes(recoveryStatus.current)) {clearPasswordRecovery(); recoveryStatus.current='invalid';}
            setState(s=>({...s,client,config,cloudEnabled:true,loading:false,session:null,user:null,passwordRecovery:recoveryStatus.current}));return;
          }
          setState(s=>({...s,client,config,cloudEnabled:true,loading:!s.user || s.user.id!==session.user.id}));
          // Storage and auth-event user objects cannot establish access. Verify
          // the current user remotely before mounting any dashboard components.
          const {data,error} = await client.auth.getUser(session.access_token);
          if (disposed || current!==verification) return;
          if (error || !accountCanAccess(data.user)) {
            if (['pending','ready'].includes(recoveryStatus.current)) {clearPasswordRecovery(); recoveryStatus.current='invalid';}
            setState(s=>({...s,client,config,cloudEnabled:true,loading:false,user:null,session:null,
              passwordRecovery:recoveryStatus.current,error:error && ![401,403].includes(error.status??0)?'Your account could not be verified. Please try connecting again.':'This account is unavailable. Please sign in with an active account.'}));
            if (!error || [401,403].includes(error.status??0)) void client.auth.signOut({scope:'local'});
            return;
          }
          if (['pending','ready'].includes(recoveryStatus.current)) {
            if (acceptedRecoveryCallback || hasPasswordRecovery(session)) {
              recoveryStatus.current='ready';
              if (acceptedRecoveryCallback && !recoveryRemembered) {rememberPasswordRecovery(session); recoveryRemembered=true;}
            } else {clearPasswordRecovery(); recoveryStatus.current='invalid';}
          }
          setState({client,config,cloudEnabled:true,loading:false,session,user:data.user,error:null,passwordRecovery:recoveryStatus.current});
        };
        const {data: listener} = client.auth.onAuthStateChange((event, session)=> {
          if (event === 'PASSWORD_RECOVERY') {
            acceptedRecoveryCallback=true;
            recoveryStatus.current='pending';
            setState(s=>({...s,loading:true,passwordRecovery:'pending'}));
          }
          // Leave the SDK's auth callback before another auth call takes its lock.
          queueMicrotask(()=>{void verifySession(session);});
        });
        unsubscribe = () => listener.subscription.unsubscribe();
        const initialized = await client.auth.initialize();
        // A failed link must never adopt an unrelated session already stored on
        // this device. Only a successfully consumed recovery callback can start it.
        if (intent.requested) {
          acceptedRecoveryCallback = intent.callback && !intent.error && !initialized.error;
          if (intent.error || initialized.error) {clearPasswordRecovery(); recoveryStatus.current='invalid';}
          window.history.replaceState(null,'','/reset-password');
        }
        const {data,error} = await client.auth.getSession();
        if (disposed) return;
        if (error) throw error;
        await verifySession(data.session);
        const recheck=()=>{void client.auth.getSession().then(({data})=>verifySession(data.session));};
        const onVisible=()=>{if(document.visibilityState==='visible')recheck();};
        window.addEventListener('focus',recheck);document.addEventListener('visibilitychange',onVisible);
        const timer=window.setInterval(recheck,60_000);
        stopRechecking=()=>{window.clearInterval(timer);window.removeEventListener('focus',recheck);document.removeEventListener('visibilitychange',onVisible);};
      } catch {
        if (!disposed) {
          if (recoveryStatus.current==='pending') recoveryStatus.current='invalid';
          setState(s=>({...s,loading:false,passwordRecovery:recoveryStatus.current,error:'Account connection could not be loaded. Please reload to try again.'}));
        }
      }
    })();
    return () => {disposed=true;++verification;unsubscribe?.();stopRechecking?.();void authClient?.auth.stopAutoRefresh();setTokenProvider(null);};
  }, []);
  return <AuthContext.Provider value={{...state,completePasswordRecovery,invalidatePasswordRecovery,exitPasswordRecovery}}>{children}</AuthContext.Provider>;
}
