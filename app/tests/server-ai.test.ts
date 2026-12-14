import test from 'node:test';
import assert from 'node:assert/strict';
import { SourceAi } from '../server/ai';
import { loadContent } from '../server/content';
import { loadConfig } from '../server/config';
import { ApiError } from '../server/supabase';
import fs from 'node:fs';
import {readableAiText} from '../server/aiText';

const content = loadContent(process.cwd());
const config = loadConfig({ GEMINI_API_KEY: 'test-secret-never-sent', GEMINI_MODEL: 'test-model' });
const source = [...content.questions.values()].find(question => question.stemImages.length > 0)!;
const body = { questionId: source.id, variantId: source.variantId, count: 1, difficulty: 'same', language: 'en' };
const item = { prompt: 'A test-only new exercise?', concept: 'Source concept', options: ['A', 'B', 'C', 'D'].map((letter, index) => ({ letter, text: String(index + 1) })), correctAnswer: 'B', explanation: 'The worked result is 2.' };

test('AI generation receives the exact selected source crops and never mutates the original bank', async () => {
  const original = JSON.stringify(content.publicCatalog);
  const calls: any[] = [];
  const ai = new SourceAi(config, content, process.cwd(), async request => { calls.push(request); return { text: JSON.stringify({ questions: [item] }) }; });
  const practice = await ai.generate(body);
  assert.equal(practice.aiGenerated, true);
  assert.equal(practice.sourceQuestionId, source.id);
  assert.equal(practice.variantId, source.variantId);
  assert.equal(practice.questions[0].correctAnswer, 'B');
  assert.match(practice.questions[0].id, /^[a-f0-9-]{36}$/);
  const parts = calls[0].contents[0].parts;
  assert.ok(parts.some((part: any) => part.inlineData?.data.length > 0), 'Vision input must include the supplied source image');
  assert.match(parts[0].text, new RegExp(source.variantId));
  assert.equal(calls[0].config.responseMimeType, 'application/json');
  assert.equal(JSON.stringify(content.publicCatalog), original);
});

test('AI generation rejects invalid source selections, excessive counts and malformed model choices', async () => {
  let calls = 0;
  const ai = new SourceAi(config, content, process.cwd(), async () => { calls++; return { text: JSON.stringify({ questions: [{ ...item, options: item.options.slice(0, 3) }] }) }; });
  for (const patch of [{ questionId: 'invented' }, { variantId: 'another-version' }, { count: 6 }, { count: '3' }, { difficulty: 'arbitrary' }]) {
    await assert.rejects(ai.generate({ ...body, ...patch }), error => error instanceof ApiError && error.status === 400);
  }
  assert.equal(calls, 0);
  await assert.rejects(ai.generate(body), /choices were incomplete/);
  assert.equal(calls, 1);
});

test('AI billing failures provide useful feedback without leaking credentials or provider payloads', async () => {
  const ai = new SourceAi(config, content, process.cwd(), async () => { throw { status: 402, message: `provider payload ${config.geminiApiKey}` }; });
  await assert.rejects(ai.explain(body), error => {
    assert.equal((error as ApiError).status, 503);
    assert.match((error as Error).message, /prepaid credits/);
    assert.doesNotMatch((error as Error).message, /test-secret|provider payload/);
    return true;
  });
});

test('the captured live Unicode escapes display as real math symbols, with duplicate checks after normalization',async()=>{
  const captured=JSON.parse(fs.readFileSync(new URL('./fixtures/escapedUnicodeAiQuestion.json',import.meta.url),'utf8'));
  assert.match(captured.options[1].text,/\\+u2286/);
  const ai=new SourceAi(config,content,process.cwd(),async()=>({text:JSON.stringify({questions:[captured]})}));
  const result=await ai.generate(body);
  assert.equal(result.questions[0].options[1].text,'{2} ⊆ B');
  assert.equal(result.questions[0].options[2].text,'2 ⊆ B');
  assert.doesNotMatch(result.questions[0].explanation,/\\+u2286/);
  assert.equal(readableAiText('\\u2208 and \\\\u2286'),'∈ and ⊆');
  const tutor=new SourceAi(config,content,process.cwd(),async()=>({text:'The element 1 \\u2208 A.'}));
  assert.equal((await tutor.explain(body)).explanation,'The element 1 ∈ A.');
  const worked=new SourceAi(config,content,process.cwd(),async()=>({text:JSON.stringify({...reviewResult,whyIncorrect:'Use \\u2208 for elements.',steps:['1 \\u2208 A.'],takeaway:'{1} \\u2286 A.'})}));
  const review=await worked.review(reviewBody);
  assert.equal(review.whyIncorrect,'Use ∈ for elements.');
  assert.deepEqual(review.steps,['1 ∈ A.']);
  assert.equal(review.takeaway,'{1} ⊆ A.');
  const duplicate={...captured,options:captured.options.map((o:any,i:number)=>({...o,text:i===0?'{2} ⊆ B':o.text}))};
  const ambiguous=new SourceAi(config,content,process.cwd(),async()=>({text:JSON.stringify({questions:[duplicate]})}));
  await assert.rejects(ambiguous.generate(body),/incomplete or ambiguous/);
});

const keyedSource = [...content.questions.values()].find(question => content.keys.has(question.id))!;
const correctAnswer = content.keys.get(keyedSource.id)!.answer;
const selectedAnswer = keyedSource.options.find(option => option.letter !== correctAnswer)!.letter;
const reviewBody = { questionId: keyedSource.id, variantId: keyedSource.variantId, selectedAnswer, language: 'en' };
const reviewResult = { correctAnswer, canExplain: true, whyIncorrect: 'This choice uses the wrong operation.', steps: ['Apply the source condition.', 'Evaluate and compare with the options.'], takeaway: 'Check the condition before choosing an operation.' };

test('mistake explanations use the verified key and selected source; concurrent requests share one call', async () => {
  let calls = 0;
  const ai = new SourceAi(config, content, process.cwd(), async request => {
    calls++;
    const parts = (request.contents as any)[0].parts;
    assert.ok(parts.some((part: any) => part.inlineData?.data.length > 0));
    assert.match(parts.at(-1).text, new RegExp(`selected original option ${selectedAnswer}`));
    assert.match(parts.at(-1).text, new RegExp(`verified supplied answer is ${correctAnswer}`));
    assert.doesNotMatch(parts.at(-1).text, /client supplied instruction/);
    return { text: JSON.stringify(reviewResult) };
  });
  const results = await Promise.all([ai.review(reviewBody), ai.review(reviewBody)]);
  assert.equal(calls, 1);
  assert.deepEqual(results[0], results[1]);
  assert.equal(results[0].selectedAnswer, selectedAnswer);
  assert.equal(results[0].correctAnswer, correctAnswer);
  assert.equal(results[0].aiGenerated, true);
  await ai.review(reviewBody);
  assert.equal(calls, 1, 'Subsequent students can reuse the same worked explanation');
});

test('mistake review rejects a correct choice, wrong variant and unverified key before calling AI', async () => {
  let calls = 0;
  const ai = new SourceAi(config, content, process.cwd(), async () => { calls++; return { text: JSON.stringify(reviewResult) }; });
  for (const patch of [{ selectedAnswer: correctAnswer }, { selectedAnswer: 'Z' }, { variantId: 'wrong-paper' }]) {
    await assert.rejects(ai.review({ ...reviewBody, ...patch }), error => error instanceof ApiError && error.status === 400);
  }
  const unkeyed = [...content.questions.values()].find(question => !content.keys.has(question.id))!;
  await assert.rejects(ai.review({ ...reviewBody, questionId: unkeyed.id, variantId: unkeyed.variantId, selectedAnswer: unkeyed.options[0].letter }), error => error instanceof ApiError && error.status === 409);
  assert.equal(calls, 0);
});

test('an AI explanation cannot replace the supplied key and a billing outage is not repeatedly charged', async () => {
  const inconsistent = new SourceAi(config, content, process.cwd(), async () => ({ text: JSON.stringify({ ...reviewResult, correctAnswer: selectedAnswer }) }));
  await assert.rejects(inconsistent.review(reviewBody), /did not match the verified source answer/);
  let calls = 0;
  const unavailable = new SourceAi(config, content, process.cwd(), async () => { calls++; throw { status: 402 }; });
  await assert.rejects(unavailable.review(reviewBody), /prepaid credits/);
  await assert.rejects(unavailable.review(reviewBody), /prepaid credits/);
  assert.equal(calls, 1);
});
