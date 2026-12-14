import React, {useEffect} from 'react';
import {LoaderCircle} from 'lucide-react';
import {useAuth, type AuthState} from './AuthProvider';
import {StudentDirectory} from './StudentDirectory';
import {SignInPage} from './SignInPage';
import {accountCanAccess, isStudentAdmin} from './accountAccess';
import {PasswordRecoveryPage} from './PasswordRecoveryPage';
import type {Language} from '../types/csca';

type Props={children:React.ReactNode;lang:Language;onToggleLang:()=>void};
export function AuthGateView({auth,children,lang,onToggleLang}:Props & {auth:AuthState}){
  const allowed=!auth.loading&&accountCanAccess(auth.user);
  const admin = allowed && isStudentAdmin(auth.user);
  const practice = admin && window.location.pathname === '/practice';
  const recovering = auth.passwordRecovery && auth.passwordRecovery !== 'none';
  const path = recovering ? '/reset-password' : !allowed ? '/sign-in' : !admin ? '/' : practice ? '/practice' : '/admin/students';
  useEffect(()=>{
    if(auth.loading)return;
    if(window.location.pathname!==path)window.history.replaceState(null,'',path);
  },[auth.loading,path]);
  if(auth.loading)return <div className="flex min-h-svh flex-col items-center justify-center gap-4 bg-blue-50 text-blue-800" role="status"><LoaderCircle className="animate-spin" size={28}/><p className="text-sm font-medium">{lang==='zh'?'正在验证账户…':'Checking your account…'}</p></div>;
  if(recovering)return <PasswordRecoveryPage client={auth.client} status={auth.passwordRecovery==='ready'&&!allowed?'invalid':auth.passwordRecovery!} lang={lang} onToggleLang={onToggleLang} onComplete={auth.completePasswordRecovery} onInvalid={auth.invalidatePasswordRecovery} onExit={auth.exitPasswordRecovery} connectionError={auth.error||(!auth.client?(lang==='zh'?'暂时无法连接账户服务，请重新加载页面。':'Account services are unavailable. Please reload this page.'):null)}/>;
  if(!allowed)return <SignInPage client={auth.client} connectionError={auth.error||(!auth.cloudEnabled?(lang==='zh'?'暂时无法连接账户服务，请稍后重试。':'Account services could not be connected. Please try again.'):null)} lang={lang} onToggleLang={onToggleLang}/>;
  if(admin && !practice)return <StudentDirectory lang={lang} onToggleLang={onToggleLang} client={auth.client}/>;
  return <>{children}</>;
}
export function AuthGate(props:Props){return <AuthGateView {...props} auth={useAuth()}/>;}
