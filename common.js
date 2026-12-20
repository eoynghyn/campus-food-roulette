// 혼자 룰렛(app.js)과 같이 정하기(group.js)가 함께 쓰는 값과 기록 함수
const MOOD_LABELS = { spicy: "🌶️ 매운", quick: "⚡ 빠른", hearty: "🍚 든든한", babyak: "🤝 밥약" };
const HISTORY_KEY = "food-roulette-history";
const EXCLUDE_COUNT = 2;
const DAY_MS = 24 * 60 * 60 * 1000;

const won = (n) => n.toLocaleString("ko-KR") + "원";

// 최근 기록은 브라우저(localStorage)에 [{ name, at }] 형태로, 가장 최근 EXCLUDE_COUNT개만 저장한다.
// 시크릿 모드처럼 저장소를 못 쓰는 환경에서도 앱이 멈추지 않도록 try/catch로 감싼다.
function loadHistory() {
  try {
    const saved = JSON.parse(localStorage.getItem(HISTORY_KEY));
    return Array.isArray(saved) ? saved.slice(0, EXCLUDE_COUNT) : [];
  } catch {
    return [];
  }
}

function saveHistory(history) {
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(history));
  } catch {
    // 저장하지 못해도 룰렛은 계속 쓸 수 있다
  }
}

function addToHistory(name) {
  const history = loadHistory().filter((h) => h.name !== name);
  history.unshift({ name, at: Date.now() });
  saveHistory(history.slice(0, EXCLUDE_COUNT));
}

function daysAgoLabel(at) {
  const startOfToday = new Date().setHours(0, 0, 0, 0);
  const days = Math.ceil((startOfToday - at) / DAY_MS);
  return days <= 0 ? "오늘" : days === 1 ? "어제" : `${days}일 전`;
}
