import {GoogleGenAI, type GoogleGenAIOptions} from '@google/genai';
import type {ServerConfig} from './config';
import {refreshWorkloadIdentityToken} from './workloadIdentity';

export function modelClientOptions(config: ServerConfig): GoogleGenAIOptions {
  const httpOptions = {timeout: 60_000};
  if (config.aiProvider === 'vertex') return {
    vertexai: true, project: config.googleCloudProject, location: config.googleCloudLocation,
    googleAuthOptions: {keyFilename: config.googleCredentialsFile, scopes: ['https://www.googleapis.com/auth/cloud-platform']},
    httpOptions,
  };
  return {vertexai: false, apiKey: config.geminiApiKey, httpOptions};
}

export function createModelClient(config: ServerConfig) {
  refreshWorkloadIdentityToken(config);
  return new GoogleGenAI(modelClientOptions(config));
}
