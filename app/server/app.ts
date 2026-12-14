import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import { SourceAi } from './ai';
import {aiEnabledNow, type ServerConfig} from './config';
import type { ContentStore } from './content';
import { ApiError, SupabaseApi } from './supabase';
import { gradePractice } from './grading';
import {authProxy} from './authProxy';

type SignedRequest = Request & { accessToken?: string; userId?: string };
const asyncRoute = (fn: (req: SignedRequest, res: Response) => Promise<unknown>) => (req: Request, res: Response, next: NextFunction) => { Promise.resolve(fn(req, res)).catch(next); };
const objectBody = (req: Request): Record<string, any> => {
  if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) throw new ApiError(400, 'A JSON object is required.');
  return req.body;
};
const uuid = (value: string) => {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)) throw new ApiError(400, 'Invalid attempt ID.');
  return value;
};

export function createApp(config: ServerConfig, content: ContentStore, root: string, db = new SupabaseApi(config), ai = new SourceAi(config, content, root)) {
  const app = express();
  app.set('trust proxy', config.trustProxyHops);
  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.set({ 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin', 'X-Frame-Options': 'DENY' });
    next();
  });
  app.use('/api', express.json({ limit: '160kb' }));
  app.use('/api', (_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
  const buckets = new Map<string, { count: number; reset: number }>();
  const limit = (key: string, maximum: number, duration: number) => {
    const now = Date.now();
    const value = buckets.get(key);
    if (!value || value.reset <= now) buckets.set(key, { count: 1, reset: now + duration });
    else if (++value.count > maximum) throw new ApiError(429, 'Please wait before trying again.');
    if (buckets.size > 10_000) for (const [k, v] of buckets) if (v.reset <= now) buckets.delete(k);
  };
  const authenticate = (req: SignedRequest, _res: Response, next: NextFunction) => {
    const token = /^Bearer (\S+)$/i.exec(req.headers.authorization || '')?.[1];
    if (!token) return next(new ApiError(401, 'Sign in to access CSCA Practice.'));
    db.user(token).then(user => { req.accessToken = token; req.userId = user.id; limit(`user:${user.id}`, 180, 60_000); next(); }).catch(next);
  };
  app.get('/api/health', (_req, res) => res.json({ status: 'ok', cloudEnabled: config.cloudEnabled, aiEnabled: aiEnabledNow(config), contentRevision: content.revision, sourceQuestions: content.questions.size }));
  app.get('/api/config', (_req, res) => res.json({ supabaseUrl: config.supabaseUrl, supabaseAnonKey: config.supabaseAnonKey, cloudEnabled: config.cloudEnabled, aiEnabled: aiEnabledNow(config) }));
  app.all('/api/account-service/*',authProxy(config,limit));
  function pageNumber(value: unknown) {
    if (value === undefined) return 0;
    if (typeof value !== 'string' || !/^\d{1,8}$/.test(value)) throw new ApiError(400, 'Invalid page.');
    return Number(value);
  }
  app.get('/api/admin/students', authenticate, asyncRoute(async (req, res) => {
    const search = req.query.search ?? '';
    if (typeof search !== 'string' || search.length > 200) throw new ApiError(400, 'Invalid search.');
    res.json(await db.rpc('admin_student_list', req.accessToken!, {p_search: search, p_page: pageNumber(req.query.page)}));
  }));
  app.get('/api/admin/students/:id', authenticate, asyncRoute(async (req, res) => {
    res.json(await db.rpc('admin_student_record', req.accessToken!, {p_student: uuid(req.params.id), p_page: pageNumber(req.query.page)}));
  }));
  app.post('/api/admin/students/:id/confirm', authenticate, asyncRoute(async (req, res) => {
    const email = objectBody(req).email;
    if (typeof email !== 'string' || !email.trim()) throw new ApiError(400, 'The student email is required.');
    await db.rpc('admin_confirm_student', req.accessToken!, {p_student: uuid(req.params.id), p_email: email.trim()});
    res.json({confirmed: true});
  }));
  app.delete('/api/admin/students/:id', authenticate, asyncRoute(async (req, res) => {
    const email = objectBody(req).email;
    if (typeof email !== 'string' || !email.trim()) throw new ApiError(400, 'Confirm the student email.');
    await db.rpc('admin_remove_student', req.accessToken!, {p_student: uuid(req.params.id), p_email: email});
    res.json({removed: true});
  }));
  app.get('/api/catalog', authenticate, (_req, res) => { res.set('ETag', `"${content.revision}"`); res.json(content.publicCatalog); });
  app.get('/api/questions/:id', authenticate, (req, res, next) => {
    const question = content.questions.get(req.params.id);
    if (!question) return next(new ApiError(404, 'Source question not found.'));
    res.json({ question });
  });
  app.post('/api/practice/grade', authenticate, (req, res, next) => {
    try { limit(`grade:${req.ip}`, 60, 60_000); res.json(gradePractice(content, objectBody(req).answers)); } catch (error) { next(error); }
  });
  app.post('/api/practice/explanation', authenticate, asyncRoute(async (req, res) => {
    limit(`review:${req.ip}`, 120, 60 * 60_000);
    const body = objectBody(req);
    // Only fixed source/choice/language input is forwarded; arbitrary student
    // prompts remain confined to the authenticated tutor endpoints.
    res.json(await ai.review({ questionId: body.questionId, variantId: body.variantId, selectedAnswer: body.selectedAnswer, language: body.language }));
  }));
  app.get('/api/attempts', authenticate, asyncRoute(async (req, res) => res.json({ attempts: await db.rpc('list_practice_attempts', req.accessToken!) })));
  app.get('/api/attempts/:id', authenticate, asyncRoute(async (req, res) => res.json({ attempt: await db.rpc('get_practice_attempt', req.accessToken!, { p_id: uuid(req.params.id) }) })));
  app.post('/api/attempts', authenticate, asyncRoute(async (req, res) => {
    const body = objectBody(req);
    if (body.variantId !== undefined && typeof body.variantId !== 'string') throw new ApiError(400, 'Invalid source variant.');
    if (body.questionIds !== undefined && (!Array.isArray(body.questionIds) || body.questionIds.some((id: unknown) => typeof id !== 'string'))) throw new ApiError(400, 'Question IDs must be an array.');
    if (body.timed !== undefined && typeof body.timed !== 'boolean') throw new ApiError(400, 'Invalid timer setting.');
    if (body.requestId !== undefined && typeof body.requestId !== 'string') throw new ApiError(400, 'Invalid request ID.');
    const attempt = await db.rpc('create_practice_attempt', req.accessToken!, { p_variant_id: body.variantId ?? null, p_question_ids: body.questionIds ?? null, p_mode: body.mode || (body.variantId ? 'paper' : 'practice'), p_timed: body.timed ?? false, p_request_id: body.requestId === undefined ? null : uuid(body.requestId) });
    res.status(201).json({ attempt });
  }));
  app.patch('/api/attempts/:id', authenticate, asyncRoute(async (req, res) => {
    const body = objectBody(req);
    if (!Number.isInteger(body.expectedVersion) || body.expectedVersion < 1) throw new ApiError(400, 'A saved attempt version is required.');
    if (body.currentPosition !== undefined && !Number.isInteger(body.currentPosition)) throw new ApiError(400, 'Invalid question position.');
    res.json({ attempt: await db.rpc('save_practice_attempt', req.accessToken!, { p_id: uuid(req.params.id), p_answers: body.answers ?? {}, p_flags: body.flags ?? {}, p_current_position: body.currentPosition ?? null, p_expected_version: body.expectedVersion }) });
  }));
  app.post('/api/attempts/:id/submit', authenticate, asyncRoute(async (req, res) => {
    const body = req.body ? objectBody(req) : {};
    if (body.expectedVersion !== undefined && !Number.isInteger(body.expectedVersion)) throw new ApiError(400, 'Invalid attempt version.');
    res.json({ attempt: await db.rpc('submit_practice_attempt', req.accessToken!, { p_id: uuid(req.params.id), p_expected_version: body.expectedVersion ?? null }) });
  }));
  app.get('/api/progress', authenticate, asyncRoute(async (req, res) => res.json({ progress: await db.rpc('get_practice_progress', req.accessToken!) })));
  app.patch('/api/profile', authenticate, asyncRoute(async (req, res) => {
    const b = objectBody(req);
    for (const field of ['displayName', 'targetUniversity', 'applicationType']) if (b[field] !== undefined && typeof b[field] !== 'string') throw new ApiError(400, 'Invalid profile field.');
    if (b.registeredSubjects !== undefined && (!Array.isArray(b.registeredSubjects) || b.registeredSubjects.some((x: unknown) => typeof x !== 'string'))) throw new ApiError(400, 'Invalid registered subjects.');
    res.json(await db.rpc('update_practice_profile', req.accessToken!, { p_display_name: b.displayName ?? null, p_target_university: b.targetUniversity ?? null, p_application_type: b.applicationType ?? null, p_registered_subjects: b.registeredSubjects ?? null }));
  }));
  app.patch('/api/mistakes/:questionId', authenticate, asyncRoute(async (req, res) => {
    const b = objectBody(req);
    if (typeof b.resolved !== 'boolean') throw new ApiError(400, 'Resolved must be true or false.');
    res.json(await db.rpc('resolve_practice_mistake', req.accessToken!, { p_question_id: req.params.questionId, p_resolved: b.resolved }));
  }));
  app.post('/api/ai/explain', authenticate, asyncRoute(async (req, res) => {
    limit(`tutor:${req.userId}`, 20, 60 * 60_000);
    res.json(await ai.explain(objectBody(req)));
  }));
  app.post('/api/ai/generate-questions', authenticate, asyncRoute(async (req, res) => {
    limit(`generate:${req.userId}`, 10, 60 * 60_000);
    res.json(await ai.generate(objectBody(req)));
  }));
  app.use('/api', (_req, _res, next) => next(new ApiError(404, 'API endpoint not found.')));
  app.use((error: any, _req: Request, res: Response, _next: NextFunction) => {
    if (error instanceof ApiError) return res.status(error.status).json({ success: false, error: error.message, ...(error.code ? { code: error.code } : {}) });
    if (error.type === 'entity.too.large') return res.status(413).json({ success: false, error: 'Request is too large.' });
    if (error instanceof SyntaxError && 'body' in error) return res.status(400).json({ success: false, error: 'Invalid JSON request.' });
    console.error('Request failed:', error?.name || 'Error');
    return res.status(500).json({ success: false, error: 'The request could not be completed.' });
  });
  return app;
}
