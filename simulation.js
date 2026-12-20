// 합격 기준 5개를 확인하는 시뮬레이션. 화면 대신 가상의 사람들이 에이전트에게 답한다.

// 같은 씨앗(seed)이면 항상 같은 결과가 나오는 난수
function seeded(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const person = (budget, time, avoid = [], mood = null, skip = null) => ({ budget: budget ?? Infinity, time: time ?? Infinity, avoid, mood, skip });
const at = (day, hh, mm) => new Date(2026, 11, day, hh, mm); // 2026년 12월, 21일이 월요일

// 기준 2, 3: 미리 만든 상황 10개
const SITUATIONS = [
  { name: "조건이 거의 없는 2명", when: at(21, 12, 0), people: [person(), person(10000)] },
  { name: "돈을 아끼는 3명", when: at(21, 12, 10), people: [person(7000), person(9000), person(10000)] },
  { name: "수업이 곧 있는 3명", when: at(22, 12, 20), people: [person(null, 40), person(10000, 60), person()] },
  { name: "매운 걸 못 먹는 사람이 있는 4명", when: at(22, 12, 0), people: [person(10000, 60, ["매운 음식"]), person(null, 90, [], "hearty"), person(10000), person()] },
  { name: "해산물을 못 먹는 사람이 있는 2명", when: at(23, 11, 40), people: [person(null, 90, ["해산물"], "babyak"), person(10000, null, [], "hearty")] },
  { name: "기분이 서로 다른 3명", when: at(23, 12, 0), people: [person(null, null, [], "spicy"), person(10000, null, [], "hearty"), person(null, 90, [], "quick")] },
  { name: "안 당기는 종류가 다른 4명", when: at(24, 12, 0), people: [person(10000, null, [], null, "중식"), person(null, null, [], null, "양식"), person(), person(null, 90, [], null, "분식")] },
  { name: "조건이 많은 5명", when: at(24, 12, 30), people: [person(9000, 60), person(10000, 90, ["해산물"]), person(null, 60, [], "hearty"), person(10000, 60, [], null, "일식"), person()] },
  { name: "밥약 2명", when: at(28, 12, 0), people: [person(null, null, [], "babyak"), person(null, null, [], "babyak")] },
  { name: "최근에 두 곳을 다녀온 3명", when: at(28, 12, 0), recent: ["한솥도시락", "맛나분식"], people: [person(9000, 60), person(10000, 60, [], "quick"), person(null, 60)] },
];

// 기준 4: 중간에 후보가 0곳이 되도록 만든 상황 3개
const DEAD_ENDS = [
  { name: "싼 곳 2곳을 이미 다 다녀옴", when: at(21, 12, 0), recent: ["파랑새분식", "한솥도시락"], people: [person(7000), person(7000)] },
  { name: "매운 게 당기는데 중식은 싫음", when: at(22, 12, 0), people: [person(9000, null, [], "spicy", "중식"), person(9000, null, [], "spicy", "중식")] },
  { name: "밥약인데 갈 만한 곳은 최근에 다녀옴", when: at(23, 12, 0), recent: ["폴바나", "더라멘"], people: [person(10000, null, [], "babyak"), person(10000, null, [], "babyak")] },
];

const AVOID_TAGS = TOPICS.avoid.options.map((o) => o.value);

// 앱이 모르는(null) 정보의 "실제 값". 시뮬레이션에서만 쓰는 가상의 값이다.
function makeTruth(random, { closedRate, ingredientRate }) {
  return Object.fromEntries(RESTAURANTS.map((r) => [r.name, {
    open: random() >= closedRate,
    ingredients: r.ingredients ?? INGREDIENTS.filter(() => random() < ingredientRate),
  }]));
}

// 에이전트의 함수를 쓰지 않고 원본 데이터로 따로 계산한다 (같은 버그를 공유하지 않도록)
function violations(r, people, when, truth) {
  const found = [];
  const total = r.walk + r.walk + (r.moods.includes("quick") ? 20 : 35);
  const eats = truth[r.name].ingredients.concat(r.moods.includes("spicy") ? "매운 음식" : []);
  people.forEach((p, i) => {
    if (r.price > p.budget) found.push(`${i + 1}번 예산`);
    if (total > p.time) found.push(`${i + 1}번 시간`);
    if (p.avoid.some((a) => eats.includes(a))) found.push(`${i + 1}번 못 먹는 음식`);
  });
  const arrive = new Date(when.getTime() + r.walk * 60000);
  const clock = arrive.toTimeString().slice(0, 5);
  const weekdayLunch = ![0, 6].includes(arrive.getDay()) && clock >= WEEKDAY_LUNCH.from && clock <= WEEKDAY_LUNCH.to;
  const known = weekdayLunch || (r.hours !== null && r.breakTime !== null && r.closedDays !== null);
  if (r.closedDays && r.closedDays.includes(arrive.getDay())) found.push("휴무일");
  if (r.hours && r.hours[0] < r.hours[1] && (clock < r.hours[0] || clock >= r.hours[1])) found.push("영업시간 밖");
  if (r.breakTime && r.breakTime.length && clock >= r.breakTime[0] && clock < r.breakTime[1]) found.push("브레이크타임");
  if (!known && !truth[r.name].open) found.push("영업 안 함");
  return found;
}

// 가상의 사람이 투표하는 방식: 자기 조건에 안 맞으면 이유를 대고 거부한다
function ballot(p, places, state, truth) {
  return Object.fromEntries(places.map((r) => {
    const broken = violations(r, [p], state.departAt, truth).join();
    if (broken.includes("예산")) return [r.name, { choice: "no", reason: "비싸요" }];
    if (broken.includes("1번 시간")) return [r.name, { choice: "no", reason: "멀어요" }];
    if (broken.includes("못 먹는")) return [r.name, { choice: "no", reason: "못 먹어요" }];
    if (p.skip && r.category.includes(p.skip) && !state.relaxed.includes("skip")) return [r.name, { choice: "no", reason: "그냥 싫어요" }];
    return [r.name, { choice: r.moods.includes(p.mood) ? "like" : "ok" }];
  }));
}

function simulate({ people, when, recent = [] }, truth, random, strategy = "agent") {
  const state = createState({ members: people.map((_, i) => `${i + 1}번`), departAt: when, recent });
  let steps = 0;
  while (!state.decided && !state.gaveUp && steps < 100) {
    const action = nextAction(state, strategy);
    steps += 1;
    if (action.type === "ask") applyAnswer(state, action.topic, people.map((p) => p[action.topic]));
    if (action.type === "confirm") {
      const avoid = people.flatMap((p) => p.avoid);
      applyConfirm(state, action.checks, Object.fromEntries(action.checks.map(({ r }) => {
        const closed = violations(r, [], when, truth).length > 0;
        const bad = closed || truth[r.name].ingredients.some((x) => avoid.includes(x));
        return [r.name, bad ? "no" : "ok"];
      })));
    }
    if (action.type === "relax") applyRelax(state, action.key);
    if (action.type === "recommend") applyVote(state, action.places, people.map((p) => ballot(p, action.places, state, truth)));
    if (action.type === "roulette") applyDecision(state, action.places[Math.floor(random() * action.places.length)]);
    if (action.type === "decide") applyDecision(state, action.place);
    if (action.type === "giveup") applyGiveUp(state);
  }
  return {
    state, steps,
    broken: state.decided ? violations(state.decided, people, when, truth) : [],
    explained: state.log.length === steps && state.log.every((e) => e.observed && e.reason && e.label),
  };
}

function randomSituation(random) {
  const pick = (topic) => {
    let x = random() * TOPICS[topic].options.reduce((s, o) => s + o.prior, 0);
    return TOPICS[topic].options.find((o) => (x -= o.prior) < 0)?.value ?? TOPICS[topic].none;
  };
  const people = Array.from({ length: 2 + Math.floor(random() * 4) }, () =>
    person(pick("budget"), pick("time"), AVOID_TAGS.filter((_, i) => random() < TOPICS.avoid.options[i].prior), pick("mood"), pick("skip")));
  const recent = RESTAURANTS.map((r) => ({ name: r.name, key: random() })).sort((a, b) => a.key - b.key).map((x) => x.name).slice(0, Math.floor(random() * 3));
  return { people, recent, when: at(21 + Math.floor(random() * 7), 11 + Math.floor(random() * 4), Math.floor(random() * 60)) };
}

const average = (list) => list.reduce((a, b) => a + b, 0) / list.length;

function runCriteria(seed = 2026) {
  const random = seeded(seed);
  const hundred = Array.from({ length: 100 }, () => simulate(randomSituation(random), makeTruth(random, { closedRate: 0.15, ingredientRate: 0.25 }), random));
  // 상황 10개와 3개에서는 앱이 모르는 정보를 "영업함, 못 먹는 재료 없음"으로 둔다
  const calm = makeTruth(random, { closedRate: 0, ingredientRate: 0 });
  const agent = SITUATIONS.map((s) => simulate(s, calm, random));
  const fixed = SITUATIONS.map((s) => simulate(s, calm, random, "fixed"));
  const fixedStop = SITUATIONS.map((s) => simulate(s, calm, random, "fixedStop"));
  const deadEnds = DEAD_ENDS.map((s) => simulate(s, calm, random));

  const all = [...hundred, ...agent, ...deadEnds];
  const decided = hundred.filter((x) => x.state.decided);
  const broken = hundred.filter((x) => x.broken.length);
  const quick = agent.filter((x) => x.state.decided && x.state.questions <= 5);
  const q = (list) => average(list.map((x) => x.state.questions));
  const v = (list) => average(list.map((x) => x.state.votes));
  const recovered = deadEnds.filter((x) => x.state.relaxed.length === 1 && x.state.decided);
  const steps = all.reduce((sum, x) => sum + x.steps, 0);

  return {
    hundred, agent, fixed, deadEnds,
    criteria: [
      { name: "조건 위반 0건", pass: broken.length === 0 && decided.length > 0, detail: `100회 중 결정 ${decided.length}회, 조건에 맞는 곳이 없어 멈춤 ${100 - decided.length}회, 위반 ${broken.length}회` },
      { name: "빠른 결정", pass: quick.length >= 9, detail: `상황 10개 중 ${quick.length}개가 질문 5개 이하로 결정` },
      { name: "질문 선택의 효과", pass: q(agent) < q(fixed), detail: `평균 질문 수: 에이전트 ${q(agent).toFixed(1)}개, 정해진 순서 ${q(fixed).toFixed(1)}개 (평균 투표 ${v(agent).toFixed(1)}번, ${v(fixed).toFixed(1)}번). 참고: 정해진 순서에 에이전트의 멈춤 판단만 더하면 ${q(fixedStop).toFixed(1)}개` },
      { name: "막힐 때 회복", pass: recovered.length === 3, detail: `막히는 상황 3개 중 ${recovered.length}개가 조건 하나를 풀고 결정` },
      { name: "설명 가능", pass: all.every((x) => x.explained), detail: `행동 ${steps}개 중 관찰과 이유가 모두 남은 실행 ${all.filter((x) => x.explained).length}/${all.length}회` },
    ],
  };
}
