const COLORS = ["#9e1b32", "#e6dcc8", "#2b2824", "#c8a96a", "#6f1424", "#f3efe6"];
const SPIN_TURNS = 5;

function shortName(name) {
  return name.length > 9 ? name.slice(0, 8) + "…" : name;
}

function createWheel(canvas) {
  const ctx = canvas.getContext("2d");
  let rotation = 0;

  function draw(items, emptyLabel = "후보 없음") {
    const size = canvas.width;
    const c = size / 2;
    const radius = c - 6;
    ctx.clearRect(0, 0, size, size);

    if (items.length === 0) {
      ctx.beginPath();
      ctx.arc(c, c, radius, 0, Math.PI * 2);
      ctx.fillStyle = "#d8d1c3";
      ctx.fill();
      ctx.fillStyle = "#6e685e";
      ctx.font = "bold 30px sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(emptyLabel, c, c);
      return;
    }

    // 0번 칸이 맨 위(포인터 위치)에서 시작해 시계 방향으로 이어진다
    const seg = (Math.PI * 2) / items.length;
    items.forEach((r, i) => {
      const start = -Math.PI / 2 + i * seg;
      ctx.beginPath();
      ctx.moveTo(c, c);
      ctx.arc(c, c, radius, start, start + seg);
      ctx.closePath();
      // 칸 수가 홀수면 첫 칸과 마지막 칸 색이 겹치지 않게 조정
      const colorIndex = i === items.length - 1 && i % COLORS.length === 0 && i > 0 ? 1 : i % COLORS.length;
      ctx.fillStyle = COLORS[colorIndex];
      ctx.fill();
      ctx.strokeStyle = "#fbf9f4";
      ctx.lineWidth = 3;
      if (items.length > 1) ctx.stroke();

      ctx.save();
      ctx.translate(c, c);
      ctx.rotate(start + seg / 2);
      ctx.fillStyle = colorIndex % 2 === 1 ? "#1d1b18" : "#fbf9f4";
      ctx.font = `bold ${items.length > 10 ? 22 : 28}px sans-serif`;
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      ctx.fillText(shortName(r.name), radius - 24, 0);
      ctx.restore();
    });

    ctx.beginPath();
    ctx.arc(c, c, 36, 0, Math.PI * 2);
    ctx.fillStyle = "#fbf9f4";
    ctx.fill();
  }

  // 돌릴 필요가 없는 상태(후보 0~1곳)에서는 글자가 기울어 보이지 않게 회전을 애니메이션 없이 되돌린다
  function reset() {
    canvas.style.transition = "none";
    rotation = 0;
    canvas.style.transform = "rotate(0deg)";
    canvas.getBoundingClientRect();
    canvas.style.transition = "";
  }

  // 당첨 식당을 먼저 균등하게 뽑고, 포인터가 그 칸 안쪽에 멈추도록 회전한 뒤 당첨 식당을 돌려준다
  function spin(items) {
    const seg = 360 / items.length;
    const winner = Math.floor(Math.random() * items.length);
    const target = (winner + 0.2 + Math.random() * 0.6) * seg;
    const current = ((rotation % 360) + 360) % 360;
    const delta = (((360 - target) - current) % 360 + 360) % 360;
    rotation += SPIN_TURNS * 360 + delta;
    canvas.style.transform = `rotate(${rotation}deg)`;

    // transitionend는 탭이 백그라운드일 때 오지 않을 수 있어서, 애니메이션 시간만큼 타이머로 기다린다
    const duration = parseFloat(getComputedStyle(canvas).transitionDuration) * 1000;
    return new Promise((resolve) => setTimeout(() => resolve(items[winner]), duration + 50));
  }

  return { draw, reset, spin, getRotation: () => rotation };
}
