import path from 'node:path';

export interface ServerConfig {
  production: boolean;
  port: number;
  supabaseUrl: string;
  supabaseAnonKey: string;
  cloudEnabled: boolean;
  geminiApiKey: string;
  geminiModel: string;
  aiProvider: 'gemini' | 'vertex';
  googleCloudProject: string;
  googleCloudLocation: string;
  googleCredentialsFile: string;
  googleWifSigningKeyFile: string;
  aiDisableAfter: number | null;
  aiEnabled: boolean;
  trustProxyHops: number;
}

export function loadConfig(env = process.env): ServerConfig {
  const production = env.NODE_ENV === 'production';
  const trustProxyHops = Number(env.TRUST_PROXY_HOPS || 0);
  if (!Number.isInteger(trustProxyHops) || trustProxyHops < 0 || trustProxyHops > 2) throw new Error('TRUST_PROXY_HOPS must be 0, 1 or 2.');
  const port = Number(env.PORT || 3000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT must be a valid TCP port.');
  const supabaseUrl = (env.SUPABASE_URL || '').replace(/\/+$/, '');
  const supabaseAnonKey = env.SUPABASE_ANON_KEY || env.SUPABASE_PUBLISHABLE_KEY || '';
  if (Boolean(supabaseUrl) !== Boolean(supabaseAnonKey)) throw new Error('Configure both SUPABASE_URL and SUPABASE_ANON_KEY.');
  if (supabaseUrl) {
    const url = new URL(supabaseUrl);
    if (url.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(url.hostname)) throw new Error('SUPABASE_URL must use HTTPS.');
    if (supabaseAnonKey.startsWith('sb_secret_')) throw new Error('Use a publishable/anon key for SUPABASE_ANON_KEY, never a secret key.');
    if (supabaseAnonKey.split('.').length === 3) {
      try {
        const payload = JSON.parse(Buffer.from(supabaseAnonKey.split('.')[1], 'base64url').toString());
        if (payload.role !== 'anon') throw new Error('wrong role');
      } catch {
        throw new Error('SUPABASE_ANON_KEY must be a valid publishable or anon key.');
      }
    } else if (!supabaseAnonKey.startsWith('sb_publishable_')) {
      throw new Error('SUPABASE_ANON_KEY must be a valid publishable or anon key.');
    }
  }
  const cloudEnabled = Boolean(supabaseUrl && supabaseAnonKey);
  if (production && !cloudEnabled) throw new Error('Production requires Supabase configuration.');
  const aiProvider = env.AI_PROVIDER || 'gemini';
  if (aiProvider !== 'gemini' && aiProvider !== 'vertex') throw new Error('AI_PROVIDER must be gemini or vertex.');
  // Vertex requests must use the explicitly selected Cloud project and ADC.
  // A leftover Developer API key must never become a billing fallback.
  const geminiApiKey = aiProvider === 'gemini' ? env.GEMINI_API_KEY || '' : '';
  const geminiModel = env.GEMINI_MODEL || '';
  const googleCloudProject = aiProvider === 'vertex' ? env.GOOGLE_CLOUD_PROJECT || '' : '';
  const googleCloudLocation = aiProvider === 'vertex' ? env.GOOGLE_CLOUD_LOCATION || 'global' : '';
  const googleCredentialsFile = aiProvider === 'vertex' ? env.GOOGLE_APPLICATION_CREDENTIALS || '' : '';
  const googleWifSigningKeyFile = aiProvider === 'vertex' ? env.GOOGLE_WIF_SIGNING_KEY || '' : '';
  if (aiProvider === 'vertex') {
    if (!/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(googleCloudProject)) throw new Error('Set GOOGLE_CLOUD_PROJECT to the Vertex AI project ID.');
    if (!/^(global|[a-z]+-[a-z]+\d)$/.test(googleCloudLocation)) throw new Error('Set GOOGLE_CLOUD_LOCATION to an available Vertex AI region or global.');
    if (!googleCredentialsFile || !path.isAbsolute(googleCredentialsFile)) throw new Error('Set GOOGLE_APPLICATION_CREDENTIALS to an absolute, private server credential file.');
    if (googleWifSigningKeyFile && !path.isAbsolute(googleWifSigningKeyFile)) throw new Error('GOOGLE_WIF_SIGNING_KEY must be an absolute private key path.');
    if (!geminiModel) throw new Error('Set GEMINI_MODEL to an available Vertex AI model.');
  }
  if (geminiApiKey && !geminiModel) throw new Error('Set GEMINI_MODEL to an available model when configuring GEMINI_API_KEY.');
  const aiDisableAfter = env.AI_DISABLE_AFTER ? Date.parse(env.AI_DISABLE_AFTER) : null;
  if (env.AI_DISABLE_AFTER && (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(env.AI_DISABLE_AFTER) || !Number.isFinite(aiDisableAfter) || new Date(aiDisableAfter!).toISOString() !== env.AI_DISABLE_AFTER.replace('Z', '.000Z'))) throw new Error('AI_DISABLE_AFTER must be an ISO UTC timestamp such as 2027-01-25T16:00:00Z.');
  return { production, port, supabaseUrl, supabaseAnonKey, cloudEnabled, geminiApiKey, geminiModel, aiProvider,
    googleCloudProject, googleCloudLocation, googleCredentialsFile, googleWifSigningKeyFile, aiDisableAfter,
    aiEnabled: aiProvider === 'vertex' || Boolean(geminiApiKey && geminiModel), trustProxyHops };
}

export function aiEnabledNow(config: ServerConfig, now = Date.now()) {
  return config.aiEnabled && (config.aiDisableAfter === null || now < config.aiDisableAfter);
}
