// 같이 정하기 화면: 폰 한 대를 돌려 가며 답하고, 다음에 무엇을 할지는 agent.js가 고른다
const stage = document.getElementById("stage");
const boardEl = document.getElementById("board");
const logCard = document.getElementById("log-card");

let state = null;

const esc = (text) => String(text).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const placeMeta = (r) => `${r.category} · 약 ${won(r.price)} · 도보 ${r.walk}분 · 다녀오는 데 약 ${minutesNeeded(r)}분`;

// 화면을 그리고, 폼을 제출하면 입력값(FormData)을 돌려준다
function ask(html, button) {
  stage.innerHTML = `<form>${html}<button class="spin">${button}</button></form>`;
  stage.scrollIntoView({ behavior: "smooth", block: "nearest" });
  return new Promise((resolve) => {
    stage.querySelector("form").addEventListener("submit", (e) => {
      e.preventDefault();
      resolve(new FormData(e.target));
    });
  });
}

const chip = (type, name, value, label, attrs = "") =>
  `<label><input type="${type}" name="${esc(name)}" value="${esc(value)}" ${attrs}><span>${esc(label)}</span></label>`;

function renderBoard() {
  const { places, candidates } = observe(state);
  document.getElementById("board-title").textContent = `남은 후보 ${candidates.length}곳 / ${places.length}곳`;
  document.getElementById("board-list").innerHTML = [...places]
    .sort((a, b) => (a.blockers.length > 0) - (b.blockers.length > 0))
    .map(({ r, blockers }) => `<li class="${blockers.length ? "out" : ""}"><span>${r.name}</span><span class="when">${
      blockers.length ? esc(blockers.map((b) => b.text).join(", ")) : "후보"}</span></li>`)
    .join("");
  boardEl.hidden = false;
}

function renderLog() {
  // 최신 행동이 맨 위에 오게 한다
  document.getElementById("log").innerHTML = [...state.log].reverse().map((e) => `
    <li>
      <p class="log-title"><b>${e.step}. ${esc(e.label)}</b></p>
      <p><span class="tag">관찰</span> ${esc(e.observed)}</p>
      <p><span class="tag">이유</span> ${esc(e.reason)}</p>
      ${e.options.length ? `<details><summary>비교한 점수 보기</summary><ul>${e.options.map((o) => `<li>${esc(o.label)} — ${esc(o.value)}</li>`).join("")}</ul></details>` : ""}
    </li>`).join("");
  logCard.hidden = false;
}

async function setup() {
  boardEl.hidden = logCard.hidden = true;
  const now = new Date();
  const hhmm = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
  const recent = loadHistory();
  const form = ask(`
    <div class="group"><h2>몇 명이서 먹어요?</h2>
      <div class="chips">${[2, 3, 4, 5].map((n) => chip("radio", "count", n, `${n}명`, n === 3 ? "checked" : "")).join("")}</div></div>
    <div class="group"><h2>이름 <small>(비워 둬도 돼요)</small></h2><div class="names">${[1, 2, 3, 4, 5]
      .map((i) => `<input type="text" name="name${i}" maxlength="8" placeholder="친구 ${i}" aria-label="${i}번째 사람 이름">`).join("")}</div></div>
    <div class="group"><h2>언제 출발해요?</h2><input type="time" name="depart" value="${hhmm}" required></div>
    ${recent.length ? `<p class="note">최근에 간 ${recent.map((h) => h.name).join(", ")}은(는) 우선 빼고 시작해요.</p>` : ""}`, "에이전트 시작");
  const showNames = () => {
    const count = Number(stage.querySelector("input[name=count]:checked").value);
    stage.querySelectorAll(".names input").forEach((el, i) => (el.hidden = i >= count));
  };
  stage.querySelectorAll("input[name=count]").forEach((el) => el.addEventListener("change", showNames));
  showNames();

  const data = await form;
  const departAt = new Date();
  departAt.setHours(...data.get("depart").split(":").map(Number), 0, 0);
  const members = Array.from({ length: Number(data.get("count")) }, (_, i) => data.get(`name${i + 1}`).trim() || `친구 ${i + 1}`);
  state = createState({ members, departAt, recent: recent.map((h) => h.name) });
  run();
}

const turn = (i) => `<p class="turn">📱 <b>${esc(state.members[i])}</b> 차례 (${i + 1}/${state.members.length})</p>`;
const nextLabel = (i) => (i < state.members.length - 1 ? `${esc(state.members[i + 1])}에게 넘기기` : "에이전트에게 전달");

// ---------- 행동별 화면 ----------

const perform = {
  async ask({ topic, reason }) {
    const t = TOPICS[topic];
    const answers = [];
    for (let i = 0; i < state.members.length; i++) {
      const chips = t.options.map((o, k) => chip(t.multi ? "checkbox" : "radio", "a", k, o.label, t.multi ? "" : "required")).join("");
      const data = await ask(`${turn(i)}<h2>${t.question}</h2><div class="chips">${chips}</div><p class="note">💡 ${esc(reason)}</p>`, nextLabel(i));
      const values = data.getAll("a").map((k) => t.options[k].value);
      answers.push(t.multi ? values : values[0]);
    }
    applyAnswer(state, topic, answers);
  },

  async confirm({ checks, reason }) {
    const rows = checks.map(({ r, unknowns }) => `
      <div class="group"><h2>${r.name} <small>${placeMeta(r)}</small></h2>
        <p class="note">확인할 것: ${esc(unknowns.join(", "))}</p>
        <div class="chips">${chip("radio", r.name, "ok", "가도 괜찮아요", "required")}${chip("radio", r.name, "no", "안 돼요")}${chip("radio", r.name, "unsure", "모르겠어요")}</div></div>`).join("");
    const data = await ask(`<h2>🔎 지도 앱이나 전화로 확인해 주세요</h2><p class="note">💡 ${esc(reason)}</p>${rows}`, "확인 결과 전달");
    applyConfirm(state, checks, Object.fromEntries(data));
  },

  async relax({ key, reason }) {
    await ask(`<h2>🔓 조건 하나를 풀게요: ${SOFT_LABELS[key]}</h2><p>${esc(reason)}</p>
      <p class="note">예산, 못 먹는 음식, 남은 시간, 영업 여부는 풀지 않아요.</p>`, "계속하기");
    applyRelax(state, key);
  },

  async recommend({ places, reason }) {
    const ballots = [];
    for (let i = 0; i < state.members.length; i++) {
      const rows = places.map((r) => `
        <div class="group vote"><h2>${r.name} <small>${placeMeta(r)}</small></h2>
          <div class="chips">${chip("radio", r.name, "like", "👍 좋아요", "required")}${chip("radio", r.name, "ok", "👌 괜찮아요")}${chip("radio", r.name, "no", "🙅 안 돼요")}</div>
          <div class="chips reasons">${REJECT_REASONS.map((x, k) => chip("radio", `${r.name}-reason`, x, x, k === 3 ? "checked" : "")).join("")}</div></div>`).join("");
      const data = await ask(`${turn(i)}<h2>이 중에 어디가 좋아요?</h2><p class="note">💡 ${esc(reason)}</p>${rows}`, nextLabel(i));
      ballots.push(Object.fromEntries(places.map((r) => [r.name, { choice: data.get(r.name), reason: data.get(`${r.name}-reason`) }])));
    }
    applyVote(state, places, ballots);
  },

  async roulette({ places, reason }) {
    stage.innerHTML = `<h2>🎲 동점이에요!</h2><p class="note">💡 ${esc(reason)}</p>
      <div class="wheel-wrap"><div class="pointer" aria-hidden="true"></div><canvas id="wheel" width="600" height="600" aria-label="동점 룰렛"></canvas></div>
      <button class="spin">룰렛 돌리기</button>`;
    const wheel = createWheel(document.getElementById("wheel"));
    const button = stage.querySelector("button");
    wheel.draw(places);
    await new Promise((resolve) => button.addEventListener("click", resolve, { once: true }));
    button.disabled = true;
    applyDecision(state, await wheel.spin(places));
  },

  async decide({ place }) {
    applyDecision(state, place);
  },

  async giveup() {
    applyGiveUp(state);
  },
};

// 관찰 → 판단 → 행동을 결정이 날 때까지 반복한다
async function run() {
  while (!state.decided && !state.gaveUp) {
    const action = nextAction(state);
    renderBoard();
    renderLog();
    await perform[action.type](action);
  }
  finish();
}

function finish() {
  renderBoard();
  const r = state.decided;
  if (r) addToHistory(r.name);
  const relaxed = state.relaxed.length ? ` · 푼 조건: ${state.relaxed.map((k) => SOFT_LABELS[k]).join(", ")}` : "";
  const warning = r && state.confirmed[r.name] === "unsure" ? `<p class="note">⚠️ 영업 여부를 확인하지 못했어요. 출발 전에 꼭 확인하세요.</p>` : "";
  stage.innerHTML = r
    ? `<div class="result"><p class="result-label">${state.members.length}명의 점심은</p><h2 class="result-name">${r.name}</h2>
       <p class="result-meta">${placeMeta(r)}</p><p class="note">질문 ${state.questions}번, 투표 ${state.votes}번 만에 결정${relaxed}</p>${warning}</div>`
    : `<h2>😥 조건에 맞는 곳을 못 찾았어요</h2><p>${esc(state.log.at(-1).reason)}</p>
       <ul>${state.log.at(-1).options.map((o) => `<li>${esc(o.label)} — ${esc(o.value)}</li>`).join("")}</ul>`;
  stage.insertAdjacentHTML("beforeend", `<button class="spin" id="again">처음부터 다시</button>`);
  document.getElementById("again").addEventListener("click", setup);
  stage.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

setup();
