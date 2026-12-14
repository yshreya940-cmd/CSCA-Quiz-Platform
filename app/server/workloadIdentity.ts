import fs from 'node:fs';
import {createPrivateKey, randomUUID, sign} from 'node:crypto';
import type {ServerConfig} from './config';

export const WIF_KEY_ID = 'csca-vertex-20261027';
export const WIF_ISSUER = 'https://csca.applyforchina.com';
export const WIF_SUBJECT = 'droplet-458632561';
export const WIF_TOKEN_FILE = '/tmp/csca-wif-subject-token';

/** File-sourced ADC exchanges this short-lived workload assertion through
 * Google's STS and service-account impersonation APIs. The signing key belongs
 * to this Droplet's identity issuer; it is never a Google service-account key.
 */
export function refreshWorkloadIdentityToken(config: ServerConfig, now = Date.now()) {
  if (config.aiProvider !== 'vertex' || !config.googleWifSigningKeyFile) return;
  const adc = JSON.parse(fs.readFileSync(config.googleCredentialsFile, 'utf8'));
  const impersonation = `https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/csca-tutor@${config.googleCloudProject}.iam.gserviceaccount.com:generateAccessToken`;
  if (adc.type !== 'external_account' || !/^\/\/iam\.googleapis\.com\/projects\/\d+\/locations\/global\/workloadIdentityPools\/csca-practice\/providers\/droplet$/.test(adc.audience) ||
      adc.token_url !== 'https://sts.googleapis.com/v1/token' || adc.subject_token_type !== 'urn:ietf:params:oauth:token-type:jwt' ||
      adc.service_account_impersonation_url !== impersonation || adc.credential_source?.file !== WIF_TOKEN_FILE ||
      Object.keys(adc.credential_source).some(key => key !== 'file' && key !== 'format') ||
      (adc.credential_source.format && (adc.credential_source.format.type !== 'text' || Object.keys(adc.credential_source.format).length !== 1))) {
    throw new Error('The workload federation configuration does not match the CSCA Cloud identity.');
  }
  const key = createPrivateKey(fs.readFileSync(config.googleWifSigningKeyFile));
  if (key.asymmetricKeyType !== 'rsa' || (key.asymmetricKeyDetails?.modulusLength || 0) < 2048) throw new Error('The workload identity requires an RSA signing key of at least 2048 bits.');
  const iat = Math.floor(now / 1000);
  const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const unsigned = `${encode({alg: 'RS256', typ: 'JWT', kid: WIF_KEY_ID})}.${encode({iss: WIF_ISSUER, sub: WIF_SUBJECT, aud: `https:${adc.audience}`, iat, exp: iat + 300})}`;
  const jwt = `${unsigned}.${sign('RSA-SHA256', Buffer.from(unsigned), key).toString('base64url')}`;
  const temporary = `${WIF_TOKEN_FILE}.${randomUUID()}`;
  try {
    fs.writeFileSync(temporary, jwt, {mode: 0o600, flag: 'wx'});
    fs.renameSync(temporary, WIF_TOKEN_FILE);
  } finally {
    if (fs.existsSync(temporary)) fs.unlinkSync(temporary);
  }
}
