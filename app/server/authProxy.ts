import type {Request,Response,NextFunction} from 'express';
import type {ServerConfig} from './config';
import {ApiError} from './supabase';

/** First-party transport for the public Auth API. It never proxies database,
 * administration or arbitrary URLs, and never uses a privileged project key. */
export function authProxy(config:ServerConfig,limit:(key:string,max:number,duration:number)=>void){
  const methods:Record<string,string[]>={token:['POST'],signup:['POST'],recover:['POST'],user:['GET','PUT'],logout:['POST'],verify:['POST']};
  return async(req:Request,res:Response,next:NextFunction)=>{
    try{
      const operation=/^auth\/v1\/([a-z]+)$/.exec(req.params[0]||'')?.[1];
      if(!operation||!methods[operation]?.includes(req.method))throw new ApiError(404,'Account endpoint not found.');
      if(!config.cloudEnabled)throw new ApiError(503,'Account services are unavailable. Please try again.');
      limit(`auth:${req.ip}`,120,60_000);
      if(['token','signup'].includes(operation))limit(`signin:${req.ip}`,30,60_000);
      if(operation==='recover'){
        limit(`recover:${req.ip}`,5,60_000);
        if(!req.body||typeof req.body.email!=='string'||req.body.email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(req.body.email.trim()))throw new ApiError(400,'Enter your registered email address.');
      }
      const authorization=req.headers.authorization;
      if(authorization&&!/^Bearer \S+$/i.test(authorization))throw new ApiError(401,'Please sign in again.');
      const search=req.originalUrl.includes('?')?'?'+req.originalUrl.split('?').slice(1).join('?'):'';
      let upstream:globalThis.Response;
      try{
        upstream=await fetch(`${config.supabaseUrl}/auth/v1/${operation}${search}`,{
          method:req.method,headers:{apikey:config.supabaseAnonKey,'Content-Type':'application/json',...(authorization?{Authorization:authorization}:{})},
          ...(req.method==='GET'?{}:{body:JSON.stringify(req.body??{})}),signal:AbortSignal.timeout(20_000),redirect:'error',
        });
      }catch{throw new ApiError(503,'Account services could not be reached. Please try again.');}
      if(upstream.status===204){res.status(204).end();return;}
      if(!upstream.headers.get('content-type')?.includes('application/json'))throw new ApiError(503,'Account services are temporarily unavailable. Please try again.');
      res.status(upstream.status).json(await upstream.json());
    }catch(error){next(error);}
  };
}
