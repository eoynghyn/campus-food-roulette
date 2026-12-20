// 점심 결정 에이전트: 관찰(observe) → 판단(decide) → 행동(apply*)을 식당 하나가 정해질 때까지 반복한다.
// 화면(group.js)과 시뮬레이션(simulation.js)이 같은 코드를 쓰도록 DOM은 건드리지 않는다.

const SHORTLIST = 3; // 후보가 이만큼 줄면 추천하고 투표를 받는다
const MIN_SHARE = 0.25; // 남은 후보의 25%도 못 줄일 것 같은 질문은 하지 않는다 (질문도 시간을 쓰므로)
const EAT_MINUTES = { quick: 20, normal: 35 }; // 주문부터 식사까지 걸리는 시간(가정)
const LAST_ORDER = 20; // 문 닫기 20분 전까지는 도착해야 한다(가정)

const INGREDIENTS = ["돼지", "소", "닭", "해산물", "밀가루", "유제품"];
const CATEGORIES = ["한식", "중식", "일식", "양식", "분식"];

// prior는 "보통 이 정도 비율로 답할 것"이라는 가정이다. 질문의 효과를 예상할 때만 쓰고, 조건 판단에는 쓰지 않는다.
const TOPICS = {
  budget: {
    label: "예산", hard: true, none: Infinity,
    question: "오늘 점심에 최대 얼마까지 쓸 수 있어요?",
    options: [
      { value: 7000, label: "7천원", prior: 0.15 },
      { value: 9000, label: "9천원", prior: 0.25 },
      { value: 10000, label: "1만원", prior: 0.35 },
      { value: Infinity, label: "상관없음", prior: 0.25 },
    ],
  },
  avoid: {
    label: "못 먹는 음식", hard: true, multi: true,
    question: "못 먹는 음식이 있어요? (없으면 그대로 두세요)",
    options: [
      { value: "매운 음식", label: "매운 음식", prior: 0.15 },
      { value: "돼지", label: "돼지", prior: 0.05 },
      { value: "소", label: "소", prior: 0.03 },
      { value: "닭", label: "닭", prior: 0.03 },
      { value: "해산물", label: "해산물", prior: 0.1 },
      { value: "밀가루", label: "밀가루", prior: 0.05 },
      { value: "유제품", label: "유제품", prior: 0.08 },
    ],
  },
  time: {
    label: "남은 시간", hard: true, none: Infinity,
    question: "다음 수업까지 시간이 얼마나 남았어요?",
    options: [
      { value: 40, label: "40분", prior: 0.15 },
      { value: 60, label: "60분", prior: 0.3 },
      { value: 90, label: "90분", prior: 0.2 },
      { value: Infinity, label: "여유 있음", prior: 0.35 },
    ],
  },
  mood: {
    label: "기분", hard: false, weight: 2, none: null,
    question: "오늘은 어떤 게 당겨요?",
    options: [
      ...Object.entries(MOOD_LABELS).map(([value, label]) => ({ value, label, prior: 0.15 })),
      { value: null, label: "상관없음", prior: 0.4 },
    ],
  },
  skip: {
    label: "안 당기는 종류", hard: false, weight: 3, none: null,
    question: "오늘은 빼고 싶은 종류가 있어요?",
    options: [
      ...CATEGORIES.map((value) => ({ value, label: value, prior: 0.1 })),
      { value: null, label: "없음", prior: 0.5 },
    ],
  },
};
const FIXED_ORDER = ["budget", "avoid", "time", "mood", "skip"];
const SOFT_LABELS = { recent: "최근 2번 간 곳 제외", mood: "기분", skip: "안 당기는 종류" };

// ---------- 식당 하나에 대한 계산 ----------

const toMinutes = (hhmm) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3));
const minutesNeeded = (r) => r.walk * 2 + (r.moods.includes("quick") ? EAT_MINUTES.quick : EAT_MINUTES.normal);
const categoriesOf = (r) => r.category.split("·");
const tagsOf = (r) => [...(r.ingredients ?? []), ...(r.moods.includes("spicy") ? ["매운 음식"] : [])];

// 걸어서 도착하는 시각 기준 "open" | "closed" | "unknown"
function openStatus(r, departAt) {
  const at = new Date(departAt.getTime() + r.walk * 60000);
  const now = at.getHours() * 60 + at.getMinutes();
  if (r.closedDays?.includes(at.getDay())) return "closed";
  if (r.hours) {
    const open = toMinutes(r.hours[0]);
    let close = toMinutes(r.hours[1]);
    if (close <= open) close += 24 * 60; // 자정을 넘겨 영업
    if (now < open || now + LAST_ORDER > close) return "closed";
  }
  if (r.breakTime?.length) {
    const [start, end] = r.breakTime.map(toMinutes);
    if (now < end && now + LAST_ORDER > start) return "closed";
  }
  const weekday = at.getDay() >= 1 && at.getDay() <= 5;
  if (weekday && now >= toMinutes(WEEKDAY_LUNCH.from) && now <= toMinutes(WEEKDAY_LUNCH.to)) return "open";
  return r.hours && r.breakTime && r.closedDays ? "open" : "unknown";
}

// ---------- 상태 ----------

function createState({ members, departAt, recent = [], restaurants = RESTAURANTS, answers = {} }) {
  return {
    members, departAt, recent, restaurants,
    answers: { ...answers }, // { budget: [사람별 답], avoid: [[…], …], … }
    learned: { budget: Infinity, time: Infinity }, // 투표에서 "안 돼요"의 이유로 새로 알게 된 조건
    rejected: {}, // { 식당: 거부한 이유 }
    confirmed: {}, // { 식당: "ok" | "no" | "unsure" }
    relaxed: [],
    vote: null, // { places, likes }
    decided: null, gaveUp: false,
    questions: 0, votes: 0, log: [],
  };
}

const limitOf = (state, topic) => Math.min(state.learned[topic], ...(state.answers[topic] ?? []));

function topValues(values) {
  const counts = {};
  values.filter((v) => v !== null).forEach((v) => (counts[v] = (counts[v] ?? 0) + 1));
  const max = Math.max(0, ...Object.values(counts));
  return Object.keys(counts).filter((v) => counts[v] === max);
}

// 이 식당이 빠져야 하는 이유들. 비어 있으면 후보로 남는다.
function blockersOf(r, state) {
  const list = [];
  const add = (key, hard, text) => list.push({ key, hard, text });
  const { answers, relaxed } = state;

  if (openStatus(r, state.departAt) === "closed") add("open", true, "영업 안 함");
  if (state.confirmed[r.name] === "no") add("open", true, "확인 결과 안 됨");
  if (r.price > limitOf(state, "budget")) add("budget", true, "예산 초과");
  if (minutesNeeded(r) > limitOf(state, "time")) add("time", true, "시간 부족");
  const avoided = tagsOf(r).filter((t) => (answers.avoid ?? []).flat().includes(t));
  if (avoided.length) add("avoid", true, `${avoided.join("·")} 못 먹음`);
  if (state.rejected[r.name]) add("rejected", true, `투표에서 거부 (${state.rejected[r.name]})`);

  if (!relaxed.includes("recent") && state.recent.includes(r.name)) add("recent", false, "최근에 감");
  if (answers.mood && !relaxed.includes("mood")) {
    const top = topValues(answers.mood);
    if (top.length && !top.some((m) => r.moods.includes(m))) add("mood", false, "기분과 다름");
  }
  if (answers.skip && !relaxed.includes("skip")) {
    if (categoriesOf(r).some((c) => answers.skip.includes(c))) add("skip", false, "안 당기는 종류");
  }
  return list;
}

// 결정 전에 사람이 확인해야 하는 것
function unknownsOf(r, state) {
  if (state.confirmed[r.name]) return [];
  const list = [];
  if (openStatus(r, state.departAt) === "unknown") list.push("지금 영업하는지");
  const avoid = [...new Set((state.answers.avoid ?? []).flat())].filter((a) => INGREDIENTS.includes(a));
  if (r.ingredients === null && avoid.length) list.push(`${avoid.join("·")} 재료가 들어가는지`);
  return list;
}

// ---------- 관찰 ----------

function observe(state) {
  const places = state.restaurants.map((r) => ({ r, blockers: blockersOf(r, state) }));
  return { places, candidates: places.filter((p) => p.blockers.length === 0).map((p) => p.r) };
}

function describe(state, candidates) {
  const known = Object.keys(state.answers).map((t) => TOPICS[t].label);
  return [
    `남은 후보 ${candidates.length}곳`,
    known.length ? `아는 조건: ${known.join(", ")}` : "아직 아는 조건 없음",
    ...(state.relaxed.length ? [`푼 조건: ${state.relaxed.map((k) => SOFT_LABELS[k]).join(", ")}`] : []),
    ...(Object.keys(state.rejected).length ? [`거부된 식당 ${Object.keys(state.rejected).length}곳`] : []),
  ].join(" · ");
}

// ---------- 질문의 효과 예상 ----------

const moodWinnerCache = {};
// n명이 답했을 때 "가장 많이 고른 기분"이 무엇이 될지의 확률 분포
function moodWinners(n) {
  if (moodWinnerCache[n]) return moodWinnerCache[n];
  const dist = new Map();
  const walk = (picks, p) => {
    if (picks.length === n) {
      const key = topValues(picks).sort().join(",");
      dist.set(key, (dist.get(key) ?? 0) + p);
      return;
    }
    TOPICS.mood.options.forEach((o) => walk([...picks, o.value], p * o.prior));
  };
  walk([], 1);
  return (moodWinnerCache[n] = [...dist].map(([key, p]) => ({ moods: key ? key.split(",") : [], p })));
}

// 이 질문을 한 뒤에도 식당 r이 후보로 남을 확률
function survival(topic, r, n) {
  const { options } = TOPICS[topic];
  const sum = (list) => list.reduce((total, o) => total + o.prior, 0);
  switch (topic) {
    case "budget": return sum(options.filter((o) => o.value >= r.price)) ** n;
    case "time": return sum(options.filter((o) => o.value >= minutesNeeded(r))) ** n;
    case "avoid": return options.filter((o) => tagsOf(r).includes(o.value)).reduce((p, o) => p * (1 - o.prior) ** n, 1);
    case "skip": return (1 - sum(options.filter((o) => categoriesOf(r).includes(o.value)))) ** n;
    case "mood": return moodWinners(n).reduce((total, w) => total + (!w.moods.length || w.moods.some((m) => r.moods.includes(m)) ? w.p : 0), 0);
  }
}

const expectedGain = (topic, candidates, n) => candidates.reduce((total, r) => total + 1 - survival(topic, r, n), 0);

// ---------- 추천 점수 ----------

function placeScore(r, state) {
  const liked = (state.answers.mood ?? []).filter((m) => r.moods.includes(m)).length;
  return liked * 2 - r.walk / 5 - r.price / 5000 - (state.confirmed[r.name] === "unsure" ? 1 : 0);
}

// ---------- 판단: 다음 행동 하나를 고른다 ----------

// strategy는 시뮬레이션에서 비교할 때만 바꾼다
function decide(state, strategy = "agent") {
  const { candidates, places } = observe(state);
  const n = state.members.length;
  const options = [];
  const pick = (action, reason) => ({ ...action, reason, options, observed: describe(state, candidates) });

  // 투표 결과가 있으면 먼저 처리한다
  if (state.vote) {
    const left = state.vote.places.filter((r) => candidates.includes(r));
    if (left.length) {
      left.forEach((r) => options.push({ label: r.name, value: `좋아요 ${state.vote.likes[r.name]}표` }));
      const max = Math.max(...left.map((r) => state.vote.likes[r.name]));
      const top = left.filter((r) => state.vote.likes[r.name] === max);
      if (top.length === 1) return pick({ type: "decide", place: top[0] }, `거부한 사람이 없는 곳 중 좋아요가 ${max}표로 가장 많아서 결정해요.`);
      return pick({ type: "roulette", places: top }, `${top.length}곳이 ${max}표로 같아서, 동점인 곳만 룰렛으로 정해요.`);
    }
  }

  if (candidates.length === 0) {
    // 꼭 지켜야 하는 조건에는 안 걸리고, 풀 수 있는 조건에만 걸린 곳을 본다
    const soft = places.filter((p) => p.blockers.every((b) => !b.hard));
    if (!soft.length) {
      const counts = {};
      places.forEach((p) => p.blockers.filter((b) => b.hard).forEach((b) => (counts[b.key] = (counts[b.key] ?? 0) + 1)));
      const names = { open: "영업", budget: "예산", time: "남은 시간", avoid: "못 먹는 음식", rejected: "투표 거부" };
      Object.entries(counts).sort((a, b) => b[1] - a[1]).forEach(([k, c]) => options.push({ label: names[k], value: `${c}곳이 걸림` }));
      return pick({ type: "giveup" }, "꼭 지켜야 하는 조건을 모두 만족하는 곳이 없어요. 조건을 몰래 어기지 않고 여기서 멈춰요.");
    }
    const choices = [...new Set(soft.flatMap((p) => p.blockers.map((b) => b.key)))].map((key) => {
      const people = key === "recent" ? 1 : state.answers[key].filter((v) => v !== null).length;
      const recovered = soft.filter((p) => p.blockers.every((b) => b.key === key)).length;
      return { key, cost: (TOPICS[key]?.weight ?? 1) * people, recovered };
    });
    choices.forEach((c) => options.push({ label: SOFT_LABELS[c.key], value: `중요도 ${c.cost}, 풀면 ${c.recovered}곳` }));
    const useful = choices.filter((c) => c.recovered > 0);
    const best = (useful.length ? useful : choices).sort((a, b) => a.cost - b.cost)[0];
    return pick({ type: "relax", key: best.key }, `후보가 없어서, 풀 수 있는 조건 중 중요도가 가장 낮은 "${SOFT_LABELS[best.key]}" 조건을 풀어요.`);
  }

  // 질문마다 후보를 몇 곳 줄일지 예상한다
  const questions = FIXED_ORDER.filter((t) => !state.answers[t]).map((topic) => ({ topic, gain: expectedGain(topic, candidates, n) }));
  questions.forEach((q) => options.push({ label: `질문: ${TOPICS[q.topic].label}`, value: `예상 ${q.gain.toFixed(1)}곳 감소` }));
  const useful = questions.filter((q) => q.gain >= candidates.length * MIN_SHARE);

  // 비교용 전략: fixed는 판단 없이 순서대로 묻고, fixedStop은 순서는 고정하되 멈춤 판단만 에이전트와 같다
  if (strategy === "fixed" && candidates.length > SHORTLIST && questions.length) {
    return pick({ type: "ask", topic: questions[0].topic }, "정해진 순서대로 물어봐요.");
  }
  if (candidates.length > SHORTLIST && useful.length) {
    const best = strategy === "fixedStop" ? useful[0] : useful.reduce((a, b) => (b.gain > a.gain ? b : a));
    return pick({ type: "ask", topic: best.topic }, `후보가 ${candidates.length}곳이라 더 줄여야 해요. "${TOPICS[best.topic].label}" 질문이 평균 ${best.gain.toFixed(1)}곳을 줄일 것으로 예상돼서 효과가 가장 커요.`);
  }

  // 못 먹는 음식은 안전 문제라 효과가 작아도 추천 전에 반드시 묻는다
  if (!state.answers.avoid) {
    return pick({ type: "ask", topic: "avoid" }, "후보는 충분히 줄었지만, 못 먹는 음식은 안전과 관련돼서 추천하기 전에 꼭 물어봐요.");
  }

  const shortlist = [...candidates].sort((a, b) => placeScore(b, state) - placeScore(a, state)).slice(0, SHORTLIST);
  shortlist.forEach((r) => options.push({ label: r.name, value: `추천 점수 ${placeScore(r, state).toFixed(1)}` }));
  const checks = shortlist.map((r) => ({ r, unknowns: unknownsOf(r, state) })).filter((c) => c.unknowns.length);
  if (checks.length) {
    return pick({ type: "confirm", checks }, `추천할 ${shortlist.length}곳 중 ${checks.length}곳은 제가 모르는 정보가 있어서, 추측하지 않고 확인을 부탁해요.`);
  }
  const why = candidates.length <= SHORTLIST ? `후보가 ${candidates.length}곳으로 줄어서` : `더 물어봐도 후보가 ${MIN_SHARE * 100}% 넘게 줄 것 같지 않아서, 점수가 높은 ${shortlist.length}곳만 골라`;
  return pick({ type: "recommend", places: shortlist }, `${why} 투표를 받아요.`);
}

const ACTION_LABELS = {
  ask: (a) => `질문하기: ${TOPICS[a.topic].label}`,
  confirm: () => "확인 부탁하기",
  relax: (a) => `조건 풀기: ${SOFT_LABELS[a.key]}`,
  recommend: (a) => `추천하고 투표받기: ${a.places.map((r) => r.name).join(", ")}`,
  roulette: (a) => `동점 룰렛: ${a.places.map((r) => r.name).join(", ")}`,
  decide: (a) => `결정: ${a.place.name}`,
  giveup: () => "멈추기",
};

// 다음 행동을 고르고 기록을 남긴다
function nextAction(state, strategy) {
  const action = decide(state, strategy);
  state.log.push({
    step: state.log.length + 1, type: action.type, label: ACTION_LABELS[action.type](action),
    observed: action.observed, options: action.options, reason: action.reason,
  });
  return action;
}

// ---------- 행동의 결과를 상태에 반영한다 ----------

function applyAnswer(state, topic, answers) {
  state.answers[topic] = answers;
  state.questions += 1;
}

// results: { 식당: "ok" | "no" | "unsure" }
function applyConfirm(state, checks, results) {
  checks.forEach(({ r, unknowns }) => {
    const result = results[r.name];
    // 재료를 모르는 채로 추천하면 위험하므로, 재료 확인이 안 되면 뺀다
    const needsIngredient = unknowns.some((u) => u.includes("들어가는지"));
    state.confirmed[r.name] = result === "unsure" && needsIngredient ? "no" : result;
  });
  state.questions += 1;
}

const REJECT_REASONS = ["비싸요", "멀어요", "못 먹어요", "그냥 싫어요"];

// ballots: 사람별 { 식당: { choice: "like" | "ok" | "no", reason } }
function applyVote(state, places, ballots) {
  const likes = {};
  places.forEach((r) => {
    likes[r.name] = ballots.filter((b) => b[r.name].choice === "like").length;
    ballots.map((b) => b[r.name]).filter((v) => v.choice === "no").forEach(({ reason }) => {
      state.rejected[r.name] = reason;
      // 이유를 알면 비슷한 식당도 함께 뺄 수 있다
      if (reason === "비싸요") state.learned.budget = Math.min(state.learned.budget, r.price - 1);
      if (reason === "멀어요") state.learned.time = Math.min(state.learned.time, minutesNeeded(r) - 1);
    });
  });
  state.vote = { places, likes };
  state.votes += 1;
}

const applyRelax = (state, key) => state.relaxed.push(key);
const applyDecision = (state, place) => (state.decided = place);
const applyGiveUp = (state) => (state.gaveUp = true);
