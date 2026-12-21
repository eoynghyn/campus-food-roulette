const filtersEl = document.getElementById("filters");
const wheel = createWheel(document.getElementById("wheel"));
const spinBtn = document.getElementById("spin");
const countEl = document.getElementById("match-count");
const resultEl = document.getElementById("result");
const overrideBtn = document.getElementById("override");
const historyEl = document.getElementById("history");
const historyListEl = document.getElementById("history-list");

let candidates = [];
let spinning = false;
let ignoreHistory = false;

function renderHistory() {
  const history = loadHistory();
  historyEl.hidden = history.length === 0;
  historyListEl.innerHTML = history
    .map((h) => `<li><span>${h.name}</span><span class="when">${daysAgoLabel(h.at)}</span></li>`)
    .join("");
}

function readFilters() {
  return {
    budget: Number(filtersEl.querySelector("input[name=budget]:checked").value),
    moods: [...filtersEl.querySelectorAll("input[name=mood]:checked")].map((el) => el.value),
  };
}

// 예산은 꼭 만족해야 하고, 기분은 하나라도 맞으면 통과 (선택 안 하면 전부 통과)
function getCandidates({ budget, moods }) {
  return RESTAURANTS.filter(
    (r) =>
      (budget === 0 || r.price <= budget) &&
      (moods.length === 0 || moods.some((m) => r.moods.includes(m)))
  );
}

// 조건에 맞는 식당 중 최근에 뽑힌 곳을 뺀 목록을 만든다 ("기록 무시"를 누르면 빼지 않는다)
function computeCandidates() {
  const matched = getCandidates(readFilters());
  const recent = new Set(loadHistory().map((h) => h.name));
  const fresh = matched.filter((r) => !recent.has(r.name));
  const list = ignoreHistory ? matched : fresh;
  return { list, matched: matched.length, excluded: matched.length - list.length };
}

function updateControls({ list, matched, excluded }) {
  const allRecent = matched > 0 && list.length === 0;
  overrideBtn.hidden = !allRecent;
  spinBtn.disabled = list.length === 0;
  spinBtn.textContent = list.length === 1 ? "결과 보기" : "룰렛 돌리기";

  if (matched === 0) {
    countEl.textContent = "조건에 맞는 식당이 없어요. 조건을 조금 넓혀 보세요.";
  } else if (allRecent) {
    countEl.textContent = `조건에 맞는 ${matched}곳이 모두 최근 ${EXCLUDE_COUNT}번 안에 뽑혔어요.`;
  } else {
    const note = excluded > 0 ? ` · 최근에 뽑힌 ${excluded}곳 제외` : "";
    countEl.textContent =
      (list.length === 1 ? "조건에 맞는 식당이 딱 1곳이에요!" : `후보 ${list.length}곳`) + note;
  }
}

function render() {
  const state = computeCandidates();
  candidates = state.list;
  if (candidates.length <= 1) wheel.reset();
  wheel.draw(candidates, state.matched > 0 ? "모두 최근에 뽑음" : "후보 없음");
  resultEl.hidden = true;
  updateControls(state);
  renderHistory();
}

function showResult(r) {
  const moods = r.moods.map((m) => MOOD_LABELS[m] ?? m).join(" · ");
  const map = r.mapUrl
    ? `<a class="map-link" href="${r.mapUrl}" target="_blank" rel="noopener">지도에서 보기 →</a>`
    : "";
  resultEl.innerHTML = `
    <p class="result-label">오늘의 점심은</p>
    <h2 class="result-name">${r.name}</h2>
    <p class="result-meta">${r.category} · 1인 약 ${won(r.price)} · 정문에서 도보 ${r.walk}분</p>
    <p class="result-moods">${moods}</p>
    ${map}`;
  resultEl.hidden = false;
  resultEl.scrollIntoView({ behavior: "smooth", block: "nearest" });

  // 결과는 기록에 남기고, 룰렛은 그대로 둔 채 다음에 돌릴 후보 수만 갱신한다
  addToHistory(r.name);
  renderHistory();
  updateControls(computeCandidates());
}

async function spin() {
  if (spinning) return;
  // 직전 결과가 기록에 추가됐을 수 있으니 돌리기 전에 후보를 다시 계산한다
  render();
  if (candidates.length === 0) return;
  if (candidates.length === 1) {
    showResult(candidates[0]);
    return;
  }

  spinning = true;
  spinBtn.disabled = true;
  filtersEl.disabled = true;
  resultEl.hidden = true;
  const picked = await wheel.spin(candidates);
  spinning = false;
  spinBtn.disabled = false;
  filtersEl.disabled = false;
  showResult(picked);
}

filtersEl.addEventListener("change", () => {
  ignoreHistory = false;
  render();
});
spinBtn.addEventListener("click", spin);
overrideBtn.addEventListener("click", () => {
  ignoreHistory = true;
  render();
});
document.getElementById("clear-history").addEventListener("click", () => {
  if (spinning) return;
  saveHistory([]);
  ignoreHistory = false;
  render();
});
render();
