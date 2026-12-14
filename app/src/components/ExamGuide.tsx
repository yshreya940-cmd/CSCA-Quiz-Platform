import React,{useState} from 'react';
import {ArrowUpRight,BookOpen,GraduationCap,FileCheck2,Languages,Clock3,Check,ChevronDown,ExternalLink} from 'lucide-react';
import type {Language} from '../types/csca';
import {siteImages} from '../data/siteImages';
import {guideSubjects,guideSources,guideComparisons,guideFaqs,guideText,type GuideSubject} from '../data/examGuide';

const order:GuideSubject[]=['mathematics','physics','chemistry','chinese'];
function SourceLink({source,label}: {source:keyof typeof guideSources;label?:string}){
  const value=guideSources[source];
  return <a className="guide-source-link" href={value.url} target="_blank" rel="noopener noreferrer" aria-label={value.label}>{label||value.label}<ArrowUpRight size={12} aria-hidden="true"/></a>;
}

export function ExamGuide({lang,onStartPractice}: {lang:Language;onStartPractice:()=>void}){
  const zh=lang==='zh';
  const [subject,setSubject]=useState<GuideSubject>('mathematics');
  const selected=guideSubjects[subject];
  const text=(copy:{en:string;zh:string})=>guideText(copy,lang);
  const jumpLinks=[['guide-why',zh?'为什么重要':'Why it matters'],['guide-syllabus',zh?'考试大纲':'The syllabus'],['guide-compare',zh?'与 SAT 比较':'CSCA & SAT'],['guide-plan',zh?'申请准备':'Your next steps'],['guide-questions',zh?'常见问题':'Common questions'],['practice-modes',zh?'开始练习':'Start practicing']];
  function changeTab(event:React.KeyboardEvent,index:number){
    let next:number;
    if(event.key==='ArrowRight')next=(index+1)%order.length;
    else if(event.key==='ArrowLeft')next=(index-1+order.length)%order.length;
    else if(event.key==='Home')next=0;
    else if(event.key==='End')next=order.length-1;
    else return;
    event.preventDefault();setSubject(order[next]);document.getElementById(`guide-tab-${order[next]}`)?.focus();
  }
  return <article id="exam-guide" className="exam-guide" lang={lang==='zh'?'zh-CN':'en'} aria-labelledby="guide-title">
    <section className="guide-home-heading">
      <div>
        <p className="guide-eyebrow"><span/>{zh?'写给学生与家长':'FOR STUDENTS & PARENTS'}</p>
        <h2 id="guide-title">{zh?'认识 CSCA。':'The CSCA,'}<em>{zh?'从这里开始。':'explained.'}</em></h2>
      </div>
      <div className="guide-home-definition">
        <p className="guide-full-name">{zh?'来华留学本科入学学业水平测试':'China Scholastic Competency Assessment'}</p>
        <p>{zh?'CSCA 是面向计划来中国攻读本科学位的国际学生的学业水平测试。了解考试的作用、各科大纲，以及它与 SAT 的异同，为你的大学申请做好准备。':'The CSCA is an academic assessment for international students planning an undergraduate degree in China. Understand its role in admissions, explore the syllabus, and see how it compares with the SAT.'}</p>
        <SourceLink source="introduction" label={zh?'官方考试介绍':'Official exam introduction'}/>
      </div>
    </section>
    <nav className="guide-jumps" aria-label={zh?'本页导航':'On this page'}>{jumpLinks.map(([id,label],index)=><a key={id} href={'#'+id}><span>0{index+1}</span>{label}</a>)}</nav>

    <section id="guide-why" className="guide-section">
      <div className="guide-section-heading"><div><p className="guide-eyebrow">01 / {zh?'认识它的作用':'THE BIG PICTURE'}</p><h2>{zh?'为什么 CSCA 值得认真准备？':'Why the CSCA matters.'}</h2></div><p>{zh?'CSCA 由国家留学基金管理委员会组织，联合中国高校专家研发，关注国际学生的语言能力与学术基础。':'Organised by the China Scholarship Council and developed with university experts, the CSCA assesses language skills and academic foundations.'}<SourceLink source="introduction" label={zh?'官方考试介绍':'Official introduction'}/></p></div>
      <div className="guide-reasons">
        {[
          {icon:FileCheck2,title:zh?'为申请做好准备':'Be application-ready',body:zh?'成绩单可能是正式申请材料的一部分。浙江大学2026年本科招生简章就明确要求国际本科申请人提供 CSCA 成绩。':'A score report can be a required application document. Zhejiang University’s 2026 undergraduate guide is one example.',source:'university' as const},
          {icon:GraduationCap,title:zh?'支持奖学金评审':'Support scholarship review',body:zh?'官方将 CSCA 成绩列为高校录取及奖学金评审的重要学术参考之一。':'The official introduction identifies CSCA results as an academic reference for admission and scholarship evaluation.',source:'introduction' as const},
          {icon:BookOpen,title:zh?'了解自己的学习基础':'Know your starting point',body:zh?'语言与学科能力的评估，能帮助你发现需要巩固的知识，为大学课程做好准备。':'Understanding your language and subject strengths can help you focus your preparation for university study.',source:'universityIntroduction' as const},
        ].map((item,index)=><div className="guide-reason" key={item.title}><div className="guide-reason-top"><item.icon size={26} strokeWidth={1.5}/><span>0{index+1}</span></div><h3>{item.title}</h3><p>{item.body}</p><SourceLink source={item.source} label={zh?'查看依据':'Read the source'}/></div>)}
      </div>
      <p className="guide-family-note"><span>{zh?'给家长的一点建议':'A note for families'}</span>{zh?'先核对目标院校与专业的招生要求，再安排考试和复习。一个分数并不能代表完整的录取决定。':'Begin with the university and programme, then plan the exam. A test result is one part of an application, not an admission decision.'}</p>
    </section>

    <section id="guide-syllabus" className="guide-section">
      <div className="guide-section-heading"><div><p className="guide-eyebrow">02 / {zh?'了解考查内容':'WHAT YOU WILL STUDY'}</p><h2>{zh?'从考试大纲，找到复习方向。':'A closer look at the syllabus.'}</h2></div><p>{zh?'点击科目查看核心内容与考试结构。以下为2025版大纲的简要概述，考试前请查阅官方资源中的更新。':'Choose a subject to see its core areas and test format. These summaries cover the 2025 syllabi; check official resources for updates before your test.'}</p></div>
      <div className="guide-subject-tabs" role="tablist" aria-label={zh?'考试科目':'Examination subjects'}>{order.map((key,index)=><button type="button" key={key} id={`guide-tab-${key}`} role="tab" aria-selected={subject===key} aria-controls="guide-subject-panel" tabIndex={subject===key?0:-1} onKeyDown={event=>changeTab(event,index)} onClick={()=>setSubject(key)}>{text(guideSubjects[key].name)}<ArrowUpRight size={15}/></button>)}</div>
      <div id="guide-subject-panel" className="guide-subject-panel" role="tabpanel" aria-labelledby={`guide-tab-${subject}`} tabIndex={0}>
        <div className="guide-subject-image"><img key={subject} src={siteImages[subject]} alt={text(selected.name)} decoding="async"/><div><span>{zh?'考试科目':'SUBJECT SPOTLIGHT'}</span><h3>{text(selected.name)}</h3><p>{text(selected.subtitle)}</p></div></div>
        <div className="guide-subject-content"><div className="guide-subject-facts"><div><Clock3 size={16}/><strong>{selected.minutes} <small>{zh?'分钟':'min'}</small></strong><span>{zh?'考试时长':'per paper'}</span></div><div><FileCheck2 size={16}/><strong>{selected.questions}</strong><span>{zh?'单项选择题':'single-answer questions'}</span></div><div><Languages size={16}/><strong className="guide-language-fact">{text(selected.language)}</strong><span>{zh?'试卷语言':'test language'}</span></div></div><p className="guide-topic-label">{zh?'主要学习范围':'AREAS TO PREPARE'}</p><ul>{selected.topics.map(topic=><li key={topic.en}><Check size={16}/><span>{text(topic)}</span></li>)}</ul>{subject==='chinese'&&<p className="guide-track-note">{zh?'专业中文分文科中文与理科中文，请按目标院校的专业要求选择类别。':'Professional Chinese has Humanities and STEM versions. Choose the category requested by your intended programme.'}</p>}<div className="guide-subject-footer"><span>{zh?'每科分数范围：0–100':'Score range: 0–100 per subject'}</span><SourceLink source="syllabi" label={zh?'官方完整大纲':'Full official syllabi'}/></div></div>
      </div>
      <div className="guide-subject-advice"><FileCheck2 size={21}/><p><strong>{zh?'按申请要求选科。':'Build the right subject combination.'}</strong> {zh?'官方通用介绍区分中国政府奖学金与其他申请渠道：所列渠道要求数学；专业中文在中国政府奖学金申请及中文授课申请中有相应要求。物理、化学及专业中文类别应按目标专业确认，同时核对院校的具体规则与豁免条件。':'The general guide distinguishes scholarship and other application routes. It lists Mathematics, and Professional Chinese for Chinese Government Scholarship applications and Chinese-taught study; confirm science subjects, Chinese category, and any exemptions with your university.'}<SourceLink source="universityIntroduction" label={zh?'阅读选科说明':'Read the subject-selection guidance'}/></p></div>
    </section>

    <section id="guide-compare" className="guide-section guide-comparison-section">
      <div className="guide-section-heading"><div><p className="guide-eyebrow">03 / {zh?'用熟悉的考试帮助理解':'A FAMILIAR POINT OF REFERENCE'}</p><h2>{zh?'CSCA 与 SAT，有哪些异同？':'How does it compare with the SAT?'}</h2></div><p>{zh?'两项考试都能帮助高校了解学术准备情况，但科目、语言和招生政策各有不同。应围绕自己的升学方向做准备。':'Both can help institutions consider academic preparation. Their subjects, languages and admissions policies serve different study pathways.'}</p></div>
      <div className="guide-comparison-scroll" role="region" aria-label={zh?'CSCA 与 SAT 对比表，可横向滚动':'CSCA and SAT comparison; scroll horizontally on smaller screens'} tabIndex={0}><table className="guide-comparison"><caption className="sr-only">{zh?'考试定位、内容、语言、形式、时长、分数与录取作用的对比':'Comparison of pathways, subjects, languages, format, timing, scores and admissions role'}</caption><thead><tr><th scope="col">{zh?'对比项目':'At a glance'}</th><th scope="col"><span>CSCA</span><small>{zh?'来华留学本科学习':'Undergraduate study in China'}</small></th><th scope="col"><span>SAT</span><small>College Board</small></th></tr></thead><tbody>{guideComparisons.map(row=><tr key={row.feature.en}><th scope="row">{text(row.feature)}</th><td>{text(row.csca)}</td><td>{text(row.sat)}</td></tr>)}</tbody></table></div>
      <div className="guide-comparison-sources"><span>{zh?'资料来源：':'Sources:'}</span><SourceLink source="introduction" label="CSCA"/><SourceLink source="satStructure" label={zh?'SAT 结构':'SAT structure'}/><SourceLink source="satScores" label={zh?'SAT 分数':'SAT scores'}/><SourceLink source="satRole" label={zh?'SAT 的作用':'SAT purpose'}/></div>
      <p className="guide-comparison-note"><strong>{zh?'相似的用途，不代表可以直接互换。':'A useful comparison, not a score conversion.'}</strong> {zh?'不要将 SAT 成绩自动视为 CSCA 成绩的替代品，也不要直接换算两者分数。请向目标大学确认认可范围与豁免政策。':'Do not treat an SAT result as an automatic substitute for a required CSCA report, or directly convert one score into the other. Ask your university about acceptance and exemptions.'}</p>
    </section>

    <section id="guide-plan" className="guide-section">
      <div className="guide-section-heading"><div><p className="guide-eyebrow">04 / {zh?'把了解变成行动':'TURN UNDERSTANDING INTO A PLAN'}</p><h2>{zh?'接下来，可以这样准备。':'Your next steps, in order.'}</h2></div><p>{zh?'把备考安排放进完整的申请计划。以下是给学生与家庭的准备建议。':'Make exam preparation part of your wider application plan. Here is a practical starting point for students and families.'}</p></div>
      <ol className="guide-steps">{[
        [zh?'先确认目标':'Choose your destination',zh?'列出院校、专业、授课语言与资助渠道。':'Shortlist universities, programmes, teaching languages and funding routes.'],
        [zh?'再核对要求':'Check the requirements',zh?'确认所需科目、语言、成绩标准及其他申请材料。':'Confirm required subjects, test languages, score requirements and other application materials.'],
        [zh?'安排考试时间':'Plan the exam date',zh?'核对官方考试安排，为出分与学校截止日期留出时间。':'Use the official schedule and allow time for results before your university deadlines.'],
        [zh?'有重点地练习':'Practise with purpose',zh?'对照大纲复习，练习原卷，及时回顾错题。':'Work from the syllabus, practise source papers and revisit the questions you miss.'],
      ].map(([title,body],index)=><li key={title}><span>0{index+1}</span><h3>{title}</h3><p>{body}</p></li>)}</ol>
    </section>

    <section id="guide-questions" className="guide-section guide-faq-section"><div><p className="guide-eyebrow">05 / {zh?'家庭常问的问题':'FOR THE QUESTIONS FAMILIES ASK'}</p><h2>{zh?'还有一些，你可能想了解。':'A few things worth knowing.'}</h2><p>{zh?'把关键问题问清楚，做更有把握的准备。':'Clear answers help you make a more confident plan.'}</p></div><div className="guide-faqs">{guideFaqs.map(item=><details key={item.question.en}><summary>{text(item.question)}<ChevronDown size={18}/></summary><div><p>{text(item.answer)}</p><SourceLink source={item.source} label={zh?'查看来源':'Read the source'}/></div></details>)}</div></section>

    <section className="guide-ready"><div><p className="guide-eyebrow">{zh?'从理解，走向准备':'UNDERSTAND. PREPARE. MAKE PROGRESS.'}</p><h2>{zh?'让每一次练习，':'Start with a clearer picture.'}<em>{zh?'更有方向。':'Take your next step.'}</em></h2><p>{zh?'了解考试之后，按自己的节奏开始练习。':'Now you know the exam. Build a preparation routine that works for you.'}</p></div><div><button type="button" className="guide-primary-button" onClick={onStartPractice}>{zh?'浏览历年试卷':'Explore past papers'}<ArrowUpRight size={19}/></button><a href={guideSources.registration.url} target="_blank" rel="noopener noreferrer">{zh?'官方考试报名说明':'Official exam registration'}<ExternalLink size={14}/></a></div></section>

    <footer className="guide-references"><div><strong>{zh?'资料来源与说明':'Sources & editorial notes'}</strong><p>{zh?'本页为 APPLY FOR CHINA 编写的独立说明，不代表 CSCA 官方或 College Board。科目摘要基于2025版大纲。具体申请与考试要求以目标院校及当期官方通知为准。':'An independent guide by Apply for China, without affiliation to CSCA or College Board. Subject summaries cover the 2025 syllabi. Follow your chosen university’s requirements and the official notice for your examination session.'}</p><p>{zh?'整理日期：2026年10月29日。':'Prepared 29 October 2026.'}</p></div><div>{Object.entries(guideSources).map(([key,source])=><a key={key} href={source.url} target="_blank" rel="noopener noreferrer">{source.label}<ArrowUpRight size={12}/></a>)}</div></footer>
  </article>;
}
