'use strict';
// The lessons and tests. Shared by the kids' app (app.js) and the Grown-ups page (parent.js).
window.MathWhizz = (() => {
  const rand = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

  const LESSON_QUESTIONS = 10;
  const TEST_QUESTIONS = 15;

  // ---------- Problem generators ----------
  // A problem is { tokens: [...], answer }. '?' marks the blank the child fills in.
  const A = (a, b) => ({ tokens: [a, '+', b, '=', '?'], answer: a + b });
  const S = (a, b) => ({ tokens: [a, '-', b, '=', '?'], answer: a - b });

  const add5 = () => { const a = rand(1, 4); return A(a, rand(1, 5 - a)); };
  const sub5 = () => { const a = rand(2, 5); return S(a, rand(1, a - 1)); };
  const add10 = () => { const a = rand(1, 9); return A(a, rand(1, 10 - a)); };
  const sub10 = () => { const a = rand(3, 10); return S(a, rand(1, a)); };
  const add20 = () => A(rand(2, 9), rand(2, 9));
  const sub20 = () => { const a = rand(10, 18); return S(a, rand(a - 9, 9)); };
  const addMissing = () => { const c = rand(4, 15), a = rand(1, c - 1); return { tokens: [a, '+', '?', '=', c], answer: c - a }; };
  const subMissing = () => { const a = rand(5, 15), b = rand(1, a - 1); return { tokens: [a, '-', '?', '=', a - b], answer: b }; };
  const addTens = () => { const a = rand(1, 8); return A(a * 10, rand(1, 9 - a) * 10); };
  const subTens = () => { const a = rand(2, 9); return S(a * 10, rand(1, a - 1) * 10); };
  const add2d1 = () => { let a; do { a = rand(10, 88); } while (a % 10 === 9); return A(a, rand(1, 9 - (a % 10))); };
  const sub2d1 = () => { let a; do { a = rand(11, 99); } while (a % 10 === 0); return S(a, rand(1, a % 10)); };
  const add2d1Carry = () => { let a; do { a = rand(11, 89); } while (a % 10 === 0); return A(a, rand(Math.max(2, 10 - (a % 10)), 9)); };
  const sub2d1Borrow = () => { let a; do { a = rand(20, 98); } while (a % 10 === 9); return S(a, rand((a % 10) + 1, 9)); };
  const add2d = () => { const ta = rand(1, 8), tb = rand(1, 9 - ta), ua = rand(0, 9), ub = rand(0, 9 - ua); return A(ta * 10 + ua, tb * 10 + ub); };
  const sub2d = () => { const ta = rand(2, 9), tb = rand(1, ta - 1), ua = rand(0, 9), ub = rand(0, ua); return S(ta * 10 + ua, tb * 10 + ub); };
  const add2dCarry = () => { const ta = rand(1, 7), tb = rand(1, 8 - ta), ua = rand(1, 9), ub = rand(10 - ua, 9); return A(ta * 10 + ua, tb * 10 + ub); };
  const sub2dBorrow = () => { const ta = rand(3, 9), tb = rand(1, ta - 1), ua = rand(0, 8), ub = rand(ua + 1, 9); return S(ta * 10 + ua, tb * 10 + ub); };
  const add3 = () => { const a = rand(1, 9), b = rand(1, 9), c = rand(1, 9); return { tokens: [a, '+', b, '+', c, '=', '?'], answer: a + b + c }; };
  const sub3 = () => { const a = rand(10, 20), b = rand(1, 9), c = rand(1, Math.min(9, a - b)); return { tokens: [a, '-', b, '-', c, '=', '?'], answer: a - b - c }; };

  // ---------- Curriculum ----------
  // Each grade is a milestone: lessons that alternate adding and taking away, then a harder Big Test.
  // mode: 'choice' (tap an answer) or 'keypad' (type it). n = number of choices. pics = show objects to count.
  // ids are saved with progress, so keep them stable if lessons are reordered or renamed.
  const L = (id, title, op, mode, gen, o = {}) => ({ id, title, op, mode, gen, n: o.n || 4, pics: !!o.pics, step: o.step || 1 });
  const GRADES = [
    {
      id: 'k', name: 'Kindergarten', badge: 'K', color: '#ff5d8f', testMode: 'choice',
      lessons: [
        L('k-add5', 'Adding within 5 (pictures)', 'add', 'choice', add5, { n: 3, pics: true }),
        L('k-sub5', 'Taking away within 5 (pictures)', 'sub', 'choice', sub5, { n: 3, pics: true }),
        L('k-add5n', 'Adding within 5 (no pictures)', 'add', 'choice', add5, { n: 3 }),
        L('k-sub5n', 'Taking away within 5 (no pictures)', 'sub', 'choice', sub5, { n: 3 }),
        L('k-add10p', 'Adding within 10 (pictures)', 'add', 'choice', add10, { n: 3, pics: true }),
        L('k-sub10p', 'Taking away within 10 (pictures)', 'sub', 'choice', sub10, { n: 3, pics: true }),
        L('k-add10', 'Adding within 10', 'add', 'choice', add10),
        L('k-sub10', 'Taking away within 10', 'sub', 'choice', sub10),
        // Typing the answer, no choices. (Ids kept from when these opened First grade, so earned stars stay.)
        L('g1-add10', 'Typing: adding within 10', 'add', 'keypad', add10),
        L('g1-sub10', 'Typing: taking away within 10', 'sub', 'keypad', sub10),
      ],
    },
    {
      id: 'g1', name: 'First grade', badge: '1', color: '#14b8a6', testMode: 'keypad',
      lessons: [
        L('g1-add20c', 'Adding within 20 (choices)', 'add', 'choice', add20),
        L('g1-sub20c', 'Taking away within 20 (choices)', 'sub', 'choice', sub20),
        L('g1-add20', 'Typing: adding within 20', 'add', 'keypad', add20),
        L('g1-sub20', 'Typing: taking away within 20', 'sub', 'keypad', sub20),
        L('g1-addmiss', 'Missing number: 4 + ? = 9', 'add', 'keypad', addMissing),
        L('g1-submiss', 'Missing number: 9 − ? = 4', 'sub', 'keypad', subMissing),
        L('g1-addtens', 'Adding tens: 40 + 30', 'add', 'choice', addTens, { step: 10 }),
        L('g1-subtens', 'Taking away tens: 70 − 20', 'sub', 'choice', subTens, { step: 10 }),
        L('g1-add2d1', '2-digit + 1-digit, no carrying', 'add', 'keypad', add2d1),
        L('g1-sub2d1', '2-digit − 1-digit, no borrowing', 'sub', 'keypad', sub2d1),
      ],
    },
    {
      id: 'g2', name: 'Second grade', badge: '2', color: '#3b82f6', testMode: 'keypad',
      lessons: [
        L('g2-add2d1c', '2-digit + 1-digit, carrying', 'add', 'keypad', add2d1Carry),
        L('g2-sub2d1b', '2-digit − 1-digit, borrowing', 'sub', 'keypad', sub2d1Borrow),
        L('g2-add2d', '2-digit + 2-digit, no carrying', 'add', 'keypad', add2d),
        L('g2-sub2d', '2-digit − 2-digit, no borrowing', 'sub', 'keypad', sub2d),
        L('g2-add2dc', '2-digit + 2-digit, carrying', 'add', 'keypad', add2dCarry),
        L('g2-sub2db', '2-digit − 2-digit, borrowing', 'sub', 'keypad', sub2dBorrow),
        L('g2-add3', 'Adding three numbers', 'add', 'keypad', add3),
        L('g2-sub3', 'Taking away three numbers', 'sub', 'keypad', sub3),
      ],
    },
  ];

  // Flatten into one path: [K lessons..., K test, 1st lessons..., 1st test, ...]
  const ITEMS = [];
  GRADES.forEach((g, gi) => {
    g.lessons.forEach((l, k) => ITEMS.push({ ...l, type: 'lesson', grade: gi, number: k + 1, count: LESSON_QUESTIONS }));
    // The Big Test mixes every lesson in the grade, with no pictures or hints, more questions, and a higher bar.
    g.test = {
      id: g.id + '-test', title: `${g.name} Big Test`, op: 'test', type: 'test', grade: gi, mode: g.testMode,
      n: 4, pics: false, step: 1, count: TEST_QUESTIONS, gen: () => pick(g.lessons).gen(),
    };
    ITEMS.push(g.test);
  });
  ITEMS.forEach((it, i) => { it.index = i; });
  const itemById = Object.fromEntries(ITEMS.map((it) => [it.id, it]));

  function starsFor(item, score) {
    if (item.type === 'test') return score >= 15 ? 3 : score >= 14 ? 2 : score >= 12 ? 1 : 0; // pass = 12 of 15
    return score >= 10 ? 3 : score >= 9 ? 2 : score >= 8 ? 1 : 0; // pass = 8 of 10
  }
  // Fewest first-try right answers that pass (8 of 10 for a lesson, 12 of 15 for a Big Test).
  const passScore = (item) => (item.type === 'test' ? 12 : 8);

  return { GRADES, ITEMS, itemById, starsFor, passScore, LESSON_QUESTIONS, TEST_QUESTIONS };
})();
