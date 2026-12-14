export type GuideSubject = 'mathematics' | 'physics' | 'chemistry' | 'chinese';
export type GuideCopy = {en:string;zh:string};
export const guideText=(copy:GuideCopy,lang:'en'|'zh')=>copy[lang];
export const guideSources = {
  introduction: {label:'CSCA · examination introduction',url:'https://csca.cn/about/examintro'},
  syllabi: {label:'CSCA · official syllabus resources',url:'https://csca.cn/testprep/examsv'},
  registration: {label:'CSCA · registration process',url:'https://csca.cn/about/registprocess'},
  university: {label:'Zhejiang University · 2026 undergraduate application guide',url:'https://iczu.zju.edu.cn/admissionsen/2024/1030/c68988a2981659/page.htm'},
  universityIntroduction: {label:'GDUFS · CSCA introduction and syllabus overview',url:'https://iie-en.gdufs.edu.cn/info/1167/2621.htm'},
  satStructure: {label:'College Board · SAT structure',url:'https://satsuite.collegeboard.org/sat/whats-on-the-test/structure'},
  satScores: {label:'College Board · understanding SAT scores',url:'https://satsuite.collegeboard.org/scores/what-scores-mean'},
  satRole: {label:'College Board · SAT and college success',url:'https://satsuite.collegeboard.org/higher-ed-professionals/sat-college-success'},
} as const;

export const guideSubjects:Record<GuideSubject,{
  name:GuideCopy; subtitle:GuideCopy; minutes:number; questions:number; language:GuideCopy; topics:GuideCopy[];
}>={
  mathematics:{name:{en:'Mathematics',zh:'数学'},subtitle:{en:'The foundations behind confident problem-solving.',zh:'从基础知识出发，培养严谨的解题能力。'},minutes:60,questions:48,language:{en:'Chinese or English',zh:'中文或英文'},topics:[
    {en:'Sets, their operations, and inequalities',zh:'集合及其运算，不等式'},
    {en:'Functions, sequences, and elementary derivatives',zh:'函数、数列与基础导数'},
    {en:'Coordinate geometry, vectors, complex numbers, and space',zh:'解析几何、向量、复数与空间几何'},
    {en:'Probability, data summaries, and the normal distribution',zh:'概率、数据特征与正态分布'},
  ]},
  physics:{name:{en:'Physics',zh:'物理'},subtitle:{en:'Understand the laws. Learn to apply them.',zh:'理解物理规律，学会分析实际问题。'},minutes:60,questions:48,language:{en:'Chinese or English',zh:'中文或英文'},topics:[
    {en:'Motion, forces, momentum, and energy',zh:'运动、力、动量与能量'},
    {en:'Electricity, magnetism, and induction',zh:'电学、磁学与电磁感应'},
    {en:'Heat, gases, and thermodynamic processes',zh:'热学、气体与热力学过程'},
    {en:'Light, waves, and optical effects',zh:'光、波动与光学现象'},
    {en:'Atoms, photoelectric effects, and nuclear basics',zh:'原子、光电效应与原子核基础'},
  ]},
  chemistry:{name:{en:'Chemistry',zh:'化学'},subtitle:{en:'Connect chemical ideas with experiments and everyday applications.',zh:'将化学原理与实验及实际应用联系起来。'},minutes:60,questions:48,language:{en:'Chinese or English',zh:'中文或英文'},topics:[
    {en:'Chemical notation, quantities, solutions, and calculations',zh:'化学用语、物质的量、溶液与相关计算'},
    {en:'Substance properties, reactions, and basic organic chemistry',zh:'物质性质、反应与基础有机化学'},
    {en:'Atomic structure, bonding, equilibrium, and electrolytes',zh:'原子结构、化学键、平衡与电解质'},
    {en:'Laboratory methods, safety, and chemical applications',zh:'实验方法、安全与化学应用'},
  ]},
  chinese:{name:{en:'Professional Chinese',zh:'专业中文'},subtitle:{en:'Chinese for learning in a university classroom.',zh:'面向大学课堂与专业学习的汉语能力。'},minutes:90,questions:80,language:{en:'Chinese',zh:'中文'},topics:[
    {en:'Recognising characters and understanding words in context',zh:'识解汉字，理解语境中的词语'},
    {en:'Choosing vocabulary and completing sentences and passages',zh:'选词填空，补全语句与篇章'},
    {en:'Reading academic material and identifying key ideas',zh:'阅读专业材料，提取关键信息'},
    {en:'Humanities or STEM contexts, according to your chosen paper',zh:'根据所选类别，理解文科或理工科学习情境'},
  ]},
};

export const guideComparisons:{feature:GuideCopy;csca:GuideCopy;sat:GuideCopy;source:keyof typeof guideSources}[]=[
  {feature:{en:'Main pathway',zh:'主要申请方向'},csca:{en:'International undergraduate study in China.',zh:'国际学生赴中国攻读本科学位。'},sat:{en:'Admission to institutions accepting SAT scores, especially in the U.S.',zh:'接受 SAT 成绩的院校，尤其是美国高校。'},source:'satRole'},
  {feature:{en:'Subjects',zh:'考查科目'},csca:{en:'Mathematics, Physics, Chemistry, and Professional Chinese; the combination depends on your application.',zh:'数学、物理、化学和专业中文；报考组合依申请要求确定。'},sat:{en:'Reading and Writing, plus Math.',zh:'阅读与写作，以及数学。'},source:'satStructure'},
  {feature:{en:'Language',zh:'考试语言'},csca:{en:'Chinese or English for mathematics and sciences; Chinese for Professional Chinese.',zh:'数学及理化科目提供中文或英文；专业中文使用中文。'},sat:{en:'English.',zh:'英文。'},source:'satStructure'},
  {feature:{en:'Test design',zh:'考试形式'},csca:{en:'Separate subject papers with single-answer multiple-choice questions.',zh:'按科目分别考试，采用单项选择题。'},sat:{en:'Digital testing, with two adaptive modules per section; some Math answers are entered.',zh:'数字化考试，每部分包含两个自适应模块；部分数学题需输入答案。'},source:'satStructure'},
  {feature:{en:'Testing time',zh:'考试时长'},csca:{en:'60 minutes per mathematics/science paper; 90 minutes for Professional Chinese.',zh:'数学、物理、化学每科60分钟；专业中文90分钟。'},sat:{en:'2 hours 14 minutes of testing, plus a 10-minute break.',zh:'作答共2小时14分钟，另有10分钟休息。'},source:'satStructure'},
  {feature:{en:'Score scale',zh:'分数范围'},csca:{en:'0–100 for each subject.',zh:'每科0至100分。'},sat:{en:'400–1600 total; 200–800 for each section.',zh:'总分400至1600分；每部分200至800分。'},source:'satScores'},
  {feature:{en:'Admissions role',zh:'录取中的作用'},csca:{en:'An academic reference for admission and scholarship review. Universities set their requirements.',zh:'作为录取与奖学金评审的学术参考，具体要求由高校确定。'},sat:{en:'A college-readiness measure used in admissions and some scholarship decisions. Policies vary by institution.',zh:'用于评估大学学习准备情况，也用于部分院校的录取与奖学金评审；具体政策由院校决定。'},source:'satRole'},
];

export const guideFaqs:{question:GuideCopy;answer:GuideCopy;source:keyof typeof guideSources}[]=[
  {question:{en:'Is the CSCA only for scholarship applicants?',zh:'只有申请奖学金才需要 CSCA 吗？'},answer:{en:'No. University requirements can also cover self-funded applicants. For example, Zhejiang University’s 2026 guide requests a CSCA report for international undergraduate applications. Check your own university and intake.',zh:'不是。自费申请人也可能需要提交成绩。例如，浙江大学2026年本科招生简章要求国际本科申请人提供 CSCA 成绩单。请核对你所申请院校与入学年度的具体要求。'},source:'university'},
  {question:{en:'Do I need every CSCA subject?',zh:'需要报考所有科目吗？'},answer:{en:'Your university, major, funding route, and teaching language determine the combination. Physics and Chemistry are subject to programme requirements. Confirm the exact subjects and test languages before registering.',zh:'报考组合由院校、专业、资助渠道及授课语言要求决定。是否需要物理、化学应以专业要求为准。报名前请确认所需科目及试卷语言。'},source:'universityIntroduction'},
  {question:{en:'Does Professional Chinese replace HSK?',zh:'专业中文可以代替 HSK 吗？'},answer:{en:'Do not assume so. A university may ask for a language qualification separately. Zhejiang University lists language evidence and the CSCA report as separate application materials.',zh:'不要直接视为可以替代。高校可能另行要求语言证明。浙江大学的招生简章将语言证明与 CSCA 成绩单分别列为申请材料。'},source:'university'},
  {question:{en:'Is there one CSCA passing score for every university?',zh:'所有大学都使用同一个 CSCA 合格分数吗？'},answer:{en:'The official introduction says universities set their own admissions standards. Check the published score requirements for your chosen programme.',zh:'官方考试介绍说明，各高校根据自身专业要求设置录取标准。请查阅目标专业公布的具体成绩要求。'},source:'introduction'},
  {question:{en:'Does a strong result guarantee an offer or scholarship?',zh:'取得好成绩就一定能录取或获得奖学金吗？'},answer:{en:'A result supports your application; it does not guarantee an outcome. Universities assess other materials and may also use interviews in their selection.',zh:'考试成绩能够为申请提供支持，但不保证录取或奖学金结果。高校还会审核其他材料，并可能通过面试等方式进行选拔。'},source:'university'},
  {question:{en:'Can I register for the official exam here?',zh:'可以在这个练习平台报名参加正式考试吗？'},answer:{en:'This is Apply for China’s independent practice platform. Register for the official examination through csca.cn and follow its current session instructions.',zh:'这里是 APPLY FOR CHINA 的独立备考练习平台。正式考试请通过 csca.cn 报名，并遵循当期考试的官方通知。'},source:'registration'},
];
