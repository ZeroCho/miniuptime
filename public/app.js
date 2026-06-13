const targetsEl = document.querySelector("#targets");
const alertsEl = document.querySelector("#alerts");
const runButton = document.querySelector("#run-checks");
const summaryUp = document.querySelector("#summary-up");
const summaryDown = document.querySelector("#summary-down");
const summarySlow = document.querySelector("#summary-slow");

runButton.addEventListener("click", async () => {
  runButton.disabled = true;
  runButton.textContent = "체크 중";
  try {
    const response = await fetch("/api/checks/run", { method: "POST" });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const payload = await response.json();
    render(payload.dashboard);
  } catch (error) {
    alertsEl.innerHTML = `<p class="empty">체크 실패: ${escapeHtml(error.message)}</p>`;
  } finally {
    runButton.disabled = false;
    runButton.textContent = "전체 체크";
  }
});

async function loadDashboard() {
  const response = await fetch("/api/dashboard");
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  render(await response.json());
}

function render(data) {
  const upCount = data.targets.filter((target) => target.status === "up").length;
  const downCount = data.targets.filter((target) => target.status === "down").length;
  const slowCount = data.targets.filter((target) => target.responseTimeMs >= 1000).length;
  summaryUp.textContent = upCount;
  summaryDown.textContent = downCount;
  summarySlow.textContent = slowCount;

  targetsEl.innerHTML = data.targets.map(renderTarget).join("");
  alertsEl.innerHTML = data.alerts.length
    ? data.alerts.map(renderAlert).join("")
    : `<p class="empty">아직 알림 로그가 없습니다.</p>`;
}

function renderTarget(target) {
  const responseClass = target.status === "down" ? "down" : target.responseTimeMs >= 1000 ? "slow" : "fast";
  return `
    <article class="target-card">
      <div class="target-header">
        <p class="target-url">${escapeHtml(target.url)}</p>
        <span class="badge ${escapeHtml(target.status)}">${escapeHtml(target.status)}</span>
      </div>
      <div class="metrics">
        <div class="metric">
          <small>HTTP</small>
          <strong>${target.statusCode ?? "-"}</strong>
        </div>
        <div class="metric">
          <small>응답 시간</small>
          <strong class="response ${responseClass}">${target.responseTimeMs == null ? "-" : `${target.responseTimeMs}ms`}</strong>
        </div>
        <div class="metric">
          <small>마지막 체크</small>
          <strong>${formatTime(target.lastCheckedAt)}</strong>
        </div>
      </div>
      <div class="history" aria-label="최근 30개 체크 기록">
        ${renderHistory(target.history)}
      </div>
    </article>
  `;
}

function renderHistory(history) {
  const padded = Array.from({ length: Math.max(0, 30 - history.length) }, () => null).concat(history);
  return padded
    .map((check) => {
      if (!check) return `<span class="bar" title="기록 없음"></span>`;
      const stateClass = check.status === "down" ? "down" : check.responseTimeMs >= 1000 ? "slow" : "up";
      const title = `${check.status} ${check.statusCode ?? "-"} ${check.responseTimeMs ?? "-"}ms ${formatTime(check.checkedAt)}`;
      return `<span class="bar ${stateClass}" title="${escapeHtml(title)}"></span>`;
    })
    .join("");
}

function renderAlert(alert) {
  return `
    <article class="alert ${escapeHtml(alert.type)}">
      <div>
        <p class="alert-message">${escapeHtml(alert.message)}</p>
        <time>${formatTime(alert.createdAt)}</time>
      </div>
    </article>
  `;
}

function formatTime(value) {
  if (!value) return "-";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("ko-KR", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).format(date);
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

loadDashboard().catch((error) => {
  targetsEl.innerHTML = `<p class="empty">대시보드 로딩 실패: ${escapeHtml(error.message)}</p>`;
});
