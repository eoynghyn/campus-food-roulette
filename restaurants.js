// 세종캠퍼스 주변 식당 목록 (직접 조사)
//
// name      식당 이름
// category  음식 종류 (한식, 중식, 일식, 분식, 양식 등)
// price     대표 메뉴 1인 가격 (원)
// walk      학교 정문에서 걸어서 걸리는 시간 (분)
// moods     "spicy"(매운) "quick"(빠른) "hearty"(든든한) "babyak"(밥약) 중 해당하는 것
// mapUrl    네이버/카카오 지도 링크 (모르면 "")
//
// 아래 네 가지는 null이면 "아직 모름"이고, 에이전트가 결정하기 전에 사용자에게 확인한다.
// hours       영업시간 ["11:00", "21:00"]
// breakTime   브레이크타임 ["15:00", "17:00"], 없으면 []
// closedDays  쉬는 요일 [0]=일요일 … [6]=토요일, 없으면 []
// ingredients 대표 메뉴에 들어가는 것: "돼지" "소" "닭" "해산물" "밀가루" "유제품"

// 15곳 모두 평일 점심에는 영업하고 평일 휴무가 없다 (지도 앱이 아니라 직접 다녀 본 경험 기준).
// 그래서 이 시간에 도착하면 영업 여부를 묻지 않고, 주말이나 다른 시간에는 사용자에게 확인한다.
const WEEKDAY_LUNCH = { from: "11:30", to: "13:30" };

const RESTAURANTS = [
  { name: "필라프에빠지다", category: "양식", price: 12000, walk: 5, moods: ["quick", "hearty"], mapUrl: "", hours: null, breakTime: null, closedDays: null, ingredients: null },
  { name: "폴바나", category: "양식", price: 10000, walk: 2, moods: ["quick", "babyak"], mapUrl: "", hours: null, breakTime: null, closedDays: null, ingredients: null },
  { name: "애상금탕", category: "중식", price: 9000, walk: 2, moods: ["spicy", "hearty"], mapUrl: "", hours: null, breakTime: null, closedDays: null, ingredients: null },
  { name: "진미방마라탕", category: "중식", price: 9000, walk: 2, moods: ["spicy", "hearty"], mapUrl: "", hours: null, breakTime: null, closedDays: null, ingredients: null },
  { name: "맛나분식", category: "한식·분식", price: 10000, walk: 3, moods: ["quick", "hearty"], mapUrl: "", hours: null, breakTime: null, closedDays: null, ingredients: null },
  { name: "파랑새분식", category: "분식", price: 7000, walk: 2, moods: ["quick"], mapUrl: "", hours: null, breakTime: null, closedDays: null, ingredients: null },
  { name: "한솥도시락", category: "한식", price: 7000, walk: 1, moods: ["quick"], mapUrl: "", hours: null, breakTime: null, closedDays: null, ingredients: null },
  { name: "원미닭갈비", category: "한식", price: 10000, walk: 3, moods: ["spicy", "hearty"], mapUrl: "", hours: null, breakTime: null, closedDays: null, ingredients: null },
  { name: "더라멘", category: "일식", price: 10000, walk: 3, moods: ["babyak", "quick"], mapUrl: "", hours: null, breakTime: null, closedDays: null, ingredients: null },
  { name: "초밥발전소", category: "일식", price: 13000, walk: 6, moods: ["babyak"], mapUrl: "", hours: null, breakTime: null, closedDays: null, ingredients: null },
  { name: "서창해물칼국수", category: "한식", price: 9000, walk: 8, moods: ["hearty"], mapUrl: "", hours: null, breakTime: null, closedDays: null, ingredients: null },
  { name: "남해멸치국수", category: "한식", price: 8000, walk: 4, moods: ["quick", "hearty"], mapUrl: "", hours: null, breakTime: null, closedDays: null, ingredients: null },
  { name: "안쉐프", category: "중식", price: 13000, walk: 15, moods: ["hearty"], mapUrl: "", hours: null, breakTime: null, closedDays: null, ingredients: null },
  { name: "이모네수육국밥", category: "한식", price: 9000, walk: 8, moods: ["hearty"], mapUrl: "", hours: null, breakTime: null, closedDays: null, ingredients: null },
  { name: "조치원짬뽕", category: "중식", price: 10000, walk: 15, moods: ["quick", "spicy"], mapUrl: "", hours: null, breakTime: null, closedDays: null, ingredients: null },
];
