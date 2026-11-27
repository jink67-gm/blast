/* =====================================================================
 * 과거형 블록 정원 — 동사 데이터 (교재 50개, 단일 원본)
 * ---------------------------------------------------------------------
 * 필드 설명
 *   id        : 교재 번호 (1~50)
 *   base      : 현재형
 *   past      : 정답으로 인정하는 과거형 목록 (첫 번째가 대표 형태)
 *   ko        : 교재의 한국어 뜻
 *   koClue    : (선택) 한국어 뜻만으로 답이 여러 개일 때 쓰는 단서.
 *               현재형을 괄호에 붙여 구분해요. 없으면 ko를 그대로 써요.
 *   confusers : (선택) 뜻이 비슷해서 객관식 오답 보기로 쓰지 않을 동사 id
 *   note      : (선택) 채점 뒤에 항상 보여 주는 설명 (발음 등)
 *   noRegular : (선택) '-ed'를 붙인 틀린 형태를 오답 보기로 쓰지 않음
 *   extraWrong: (선택) 직접 정한 오답 보기 후보
 *   be        : 1번(is / are) 전용. 문장 속 주어에 맞는 형태 하나만 정답
 *
 * 문제를 고치거나 추가하려면 이 배열만 수정하면 돼요.
 * ===================================================================== */
window.PTG = window.PTG || {};

PTG.VERBS = [
  { id: 1, base: 'is / are', past: ['was', 'were'], ko: '~이다', be: true,
    sentences: [
      { today: 'She is happy today.',            blank: 'She ___ happy yesterday.',            answer: 'was',  subject: 'She' },
      { today: 'He is at home today.',           blank: 'He ___ at home yesterday.',           answer: 'was',  subject: 'He' },
      { today: 'My cat is sleepy today.',        blank: 'My cat ___ sleepy yesterday.',        answer: 'was',  subject: 'My cat' },
      { today: 'The garden is quiet today.',     blank: 'The garden ___ quiet yesterday.',     answer: 'was',  subject: 'The garden' },
      { today: 'They are at school today.',      blank: 'They ___ at school yesterday.',       answer: 'were', subject: 'They' },
      { today: 'We are busy today.',             blank: 'We ___ busy yesterday.',              answer: 'were', subject: 'We' },
      { today: 'The flowers are pretty today.',  blank: 'The flowers ___ pretty yesterday.',   answer: 'were', subject: 'The flowers' },
      { today: 'My friends are in the park today.', blank: 'My friends ___ in the park yesterday.', answer: 'were', subject: 'My friends' },
    ] },
  { id: 2,  base: 'begin',  past: ['began'],   ko: '시작하다' },
  { id: 3,  base: 'break',  past: ['broke'],   ko: '부서지다' },
  { id: 4,  base: 'bring',  past: ['brought'], ko: '가져오다', koClue: '가져오다(bring)', confusers: [19] },
  { id: 5,  base: 'build',  past: ['built'],   ko: '짓다' },
  { id: 6,  base: 'buy',    past: ['bought'],  ko: '사다' },
  { id: 7,  base: 'catch',  past: ['caught'],  ko: '잡다' },
  { id: 8,  base: 'choose', past: ['chose'],   ko: '선택하다' },
  { id: 9,  base: 'come',   past: ['came'],    ko: '오다' },
  { id: 10, base: 'do',     past: ['did'],     ko: '하다' },
  { id: 11, base: 'drink',  past: ['drank'],   ko: '마시다' },
  { id: 12, base: 'drive',  past: ['drove'],   ko: '운전하다' },
  { id: 13, base: 'eat',    past: ['ate'],     ko: '먹다' },
  { id: 14, base: 'fall',   past: ['fell'],    ko: '떨어지다' },
  { id: 15, base: 'feel',   past: ['felt'],    ko: '느끼다' },
  { id: 16, base: 'find',   past: ['found'],   ko: '찾다' },
  { id: 17, base: 'fly',    past: ['flew'],    ko: '날다' },
  { id: 18, base: 'forget', past: ['forgot'],  ko: '잊다' },
  { id: 19, base: 'get',    past: ['got'],     ko: '가져오다', koClue: '가져오다(get)', confusers: [4] },
  { id: 20, base: 'give',   past: ['gave'],    ko: '주다' },
  { id: 21, base: 'go',     past: ['went'],    ko: '가다' },
  { id: 22, base: 'grow',   past: ['grew'],    ko: '자라다' },
  { id: 23, base: 'have',   past: ['had'],     ko: '가지다' },
  { id: 24, base: 'hear',   past: ['heard'],   ko: '듣다' },
  { id: 25, base: 'keep',   past: ['kept'],    ko: '지키다' },
  { id: 26, base: 'know',   past: ['knew'],    ko: '알다' },
  { id: 27, base: 'learn',  past: ['learned', 'learnt'], ko: '배우다',
    note: 'learned와 learnt 모두 정답이에요.', noRegular: true, extraWrong: ['learnd'] },
  { id: 28, base: 'leave',  past: ['left'],    ko: '떠나다' },
  { id: 29, base: 'lose',   past: ['lost'],    ko: '잃어버리다' },
  { id: 30, base: 'make',   past: ['made'],    ko: '만들다' },
  { id: 31, base: 'meet',   past: ['met'],     ko: '만나다' },
  { id: 32, base: 'pay',    past: ['paid'],    ko: '돈을 내다' },
  { id: 33, base: 'put',    past: ['put'],     ko: '놓다',
    note: 'put은 현재형과 과거형의 철자가 같아요.', noRegular: true, extraWrong: ['puts', 'puted'] },
  { id: 34, base: 'read',   past: ['read'],    ko: '읽다',
    note: '철자는 같고 발음이 달라요. 현재형 /riːd/, 과거형 /red/.', noRegular: true, extraWrong: ['reads', 'readed'] },
  { id: 35, base: 'ride',   past: ['rode'],    ko: '타다' },
  { id: 36, base: 'ring',   past: ['rang'],    ko: '전화하다' },
  { id: 37, base: 'run',    past: ['ran'],     ko: '달리다' },
  { id: 38, base: 'say',    past: ['said'],    ko: '말하다', koClue: '말하다(say)', confusers: [45] },
  { id: 39, base: 'see',    past: ['saw'],     ko: '보다' },
  { id: 40, base: 'sell',   past: ['sold'],    ko: '팔다' },
  { id: 41, base: 'send',   past: ['sent'],    ko: '보내다' },
  { id: 42, base: 'sing',   past: ['sang'],    ko: '노래부르다' },
  { id: 43, base: 'sit',    past: ['sat'],     ko: '앉다' },
  { id: 44, base: 'sleep',  past: ['slept'],   ko: '자다' },
  { id: 45, base: 'speak',  past: ['spoke'],   ko: '이야기하다', koClue: '이야기하다(speak)', confusers: [38] },
  { id: 46, base: 'stand',  past: ['stood'],   ko: '일어나다' },
  { id: 47, base: 'swim',   past: ['swam'],    ko: '수영하다' },
  { id: 48, base: 'take',   past: ['took'],    ko: '가져가다, 데리고 가다' },
  { id: 49, base: 'teach',  past: ['taught'],  ko: '가르치다' },
  { id: 50, base: 'think',  past: ['thought'], ko: '생각하다' },
];
