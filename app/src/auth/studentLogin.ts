import type { SupabaseClient } from '@supabase/supabase-js';

export const STUDENT_LOGIN_DOMAIN = 'students.csca.applyforchina.com';

export function emailForLogin(identifier: string): string {
  const value = identifier.trim();
  if (/^CSCA-TEST-\d{3}$/i.test(value)) return `${value.toLowerCase()}@${STUDENT_LOGIN_DOMAIN}`;
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) return value;
  throw new Error('Enter your email address or your assigned student ID (CSCA-TEST-001).');
}

export async function signInWithIdentifier(client: SupabaseClient, identifier: string, password: string) {
  return client.auth.signInWithPassword({ email: emailForLogin(identifier), password });
}
