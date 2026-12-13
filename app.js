const STORAGE_KEY = "ironclad_discipline_v1";

const DEFAULT_STATE = {
  points: 0,
  totalEarned: 0,
  streak: 0,
  bestStreak: 0,
  shields: 0,
  shieldProgress: 0,
  lastEvaluatedDate: null,
  templates: [
    { id: "t1", title: "No oily or junk food", weight: 20 },
    { id: "t2", title: "30 mins Exercise / Workout", weight: 20 },
    { id: "t3", title: "2 Hours Deep Study", weight: 35 },
    { id: "t4", title: "Drink 3L Water", weight: 10 }
  ],
  rewards: [
    { id: "r1", title: "Guilt-free Cheat Snack / Biryani", cost: 150 },
    { id: "r2", title: "2-Hour Movie or Gaming Break", cost: 200 },
    { id: "r3", title: "Full Rest Evening Off", cost: 350 }
  ],
  history: {}, // { "YYYY-MM-DD": { status: "gold"|"silver"|"shield"|"miss", pct, earned, tasks } }
  today: {
    date: null,
    locked: false,
    finalized: false,
    tasks: [] // { id, title, weight, status: "pending"|"done"|"partial"|"fail", failReason: "" }
  }
};

let state = loadState();
let pendingFailTaskId = null;

function getTodayKey(offsetDays = 0) {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return structuredClone(DEFAULT_STATE);
    return { ...structuredClone(DEFAULT_STATE), ...JSON.parse(raw) };
  } catch {
    return structuredClone(DEFAULT_STATE);
  }
}

function saveState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function handleDayRollover() {
  const todayKey = getTodayKey();
  if (!state.today.date) {
    state.today.date = todayKey;
    saveState();
    return;
  }

  if (state.today.date !== todayKey) {
    // Evaluate yesterday if it was locked but never finalized
    const prevDate = state.today.date;
    if (state.today.locked && !state.today.finalized && !state.history[prevDate]) {
      evaluateDayRecord(prevDate, state.today.tasks, true);
    }

    // Check if any completely unlogged gap days broke the streak
    const yesterdayKey = getTodayKey(-1);
    if (state.lastEvaluatedDate && state.lastEvaluatedDate < yesterdayKey && state.streak > 0) {
      if (state.shields > 0) {
        state.shields -= 1;
        state.history[yesterdayKey] = { status: "shield", pct: 0, earned: 0, tasks: [] };
        showToast("🛡️ A Discipline Shield saved your streak!");
      } else {
        state.streak = 0;
        state.shieldProgress = 0;
      }
    }

    state.today = {
      date: todayKey,
      locked: false,
      finalized: false,
      tasks: []
    };
    saveState();
  }
}

function evaluateDayRecord(dateKey, tasks, silent = false) {
  const maxPts = tasks.reduce((sum, t) => sum + Number(t.weight), 0);
  const rawEarned = tasks.reduce((sum, t) => {
    if (t.status === "done") return sum + Number(t.weight);
    if (t.status === "partial") return sum + Math.round(Number(t.weight) * 0.5);
    return sum;
  }, 0);

  const pct = maxPts > 0 ? Math.round((rawEarned / maxPts) * 100) : 0;
  let status = "miss";
  let finalPoints = rawEarned;

  if (pct === 100 && tasks.length > 0) {
    status = "gold";
    finalPoints = Math.round(rawEarned * 1.5); // 1.5x Gold Day Bonus
    state.streak += 1;
    state.shieldProgress += 1;
  } else if (pct >= 80) {
    status = "silver";
    state.streak += 1;
    state.shieldProgress += 1;
  } else {
    if (state.shields > 0 && state.streak > 0) {
      state.shields -= 1;
      status = "shield";
    } else {
      state.streak = 0;
      state.shieldProgress = 0;
      status = "miss";
    }
  }

  if (state.shieldProgress >= 7) {
    state.shieldProgress = 0;
    if (state.shields < 2) {
      state.shields += 1;
      if (!silent) showToast("🛡️ 7-Day Streak! Earned +1 Discipline Shield!");
    }
  }

  if (state.streak > state.bestStreak) {
    state.bestStreak = state.streak;
  }

  state.points += finalPoints;
  state.totalEarned += finalPoints;
  state.lastEvaluatedDate = dateKey;
  state.history[dateKey] = {
    status,
    pct,
    earned: finalPoints,
    tasks: structuredClone(tasks)
  };
}

function showToast(msg) {
  const el = document.getElementById("toast");
  el.textContent = msg;
  el.classList.remove("hidden");
  clearTimeout(window._toastTimer);
  window._toastTimer = setTimeout(() => el.classList.add("hidden"), 3000);
}

// --- RENDER FUNCTIONS ---
function renderAll() {
  handleDayRollover();
  renderHeader();
  renderToday();
  renderStats();
  renderVault();
}

function renderHeader() {
  const options = { weekday: "short", month: "short", day: "numeric" };
  document.getElementById("todayDateLabel").textContent = new Date().toLocaleDateString(undefined, options);
  document.getElementById("headerStreak").textContent = state.streak;
  document.getElementById("headerShields").textContent = state.shields;
  document.getElementById("headerPoints").textContent = state.points;
}

function renderToday() {
  const banner = document.getElementById("todayBanner");
  const morningBuilder = document.getElementById("morningBuilder");
  const activeCard = document.getElementById("activeContractCard");

  if (!state.today.locked) {
    banner.innerHTML = `<strong>Morning Pledge:</strong> Choose your targets carefully. Hit <b>80%+</b> tonight to keep your streak alive, or <b>100%</b> for a <b>1.5x Gold Bonus</b>.`;
    morningBuilder.classList.remove("hidden");
    activeCard.classList.add("hidden");
    renderDraftTasks();
    renderQuickChips();
  } else {
    morningBuilder.classList.add("hidden");
    activeCard.classList.remove("hidden");

    if (state.today.finalized) {
      const rec = state.history[state.today.date];
      banner.innerHTML = `<strong>Day Audited (${rec.pct}%):</strong> You earned <b>+${rec.earned} pts</b> (${rec.status.toUpperCase()} DAY). Rest well and come back tomorrow.`;
      document.getElementById("contractTitle").textContent = "Completed Contract";
      document.getElementById("finalizeDayBtn").classList.add("hidden");
    } else {
      banner.innerHTML = `<strong>Contract Locked 🔒:</strong> Stay disciplined. Complete your Night Audit before sleeping.`;
      document.getElementById("contractTitle").textContent = "Active Daily Contract";
      document.getElementById("finalizeDayBtn").classList.remove("hidden");
    }
    renderLockedTasks();
  }
}

function renderQuickChips() {
  const container = document.getElementById("quickTemplateChips");
  container.innerHTML = "";
  state.templates.forEach(tpl => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "chip";
    btn.textContent = `+ ${tpl.title} (${tpl.weight})`;
    btn.onclick = () => addDraftTask(tpl.title, tpl.weight);
    container.appendChild(btn);
  });
}

function addDraftTask(title, weight) {
  if (state.today.tasks.length >= 8) {
    showToast("Max 8 targets per day to stay focused.");
    return;
  }
  state.today.tasks.push({
    id: "task_" + Date.now() + Math.random().toString(36).slice(2, 6),
    title: title.trim(),
    weight: Number(weight),
    status: "pending",
    failReason: ""
  });
  saveState();
  renderDraftTasks();
}

function renderDraftTasks() {
  const list = document.getElementById("draftTaskList");
  const lockBtn = document.getElementById("lockContractBtn");
  list.innerHTML = "";

  state.today.tasks.forEach(task => {
    const li = document.createElement("li");
    li.className = "task-item";
    li.innerHTML = `
      <div class="task-top">
        <span class="task-title">${escapeHtml(task.title)}</span>
        <div style="display:flex;align-items:center;gap:6px;">
          <span class="weight-tag w-${task.weight}">+${task.weight} pts</span>
          <button class="del-btn" title="Remove">✕</button>
        </div>
      </div>
    `;
    li.querySelector(".del-btn").onclick = () => {
      state.today.tasks = state.today.tasks.filter(t => t.id !== task.id);
      saveState();
      renderDraftTasks();
    };
    list.appendChild(li);
  });

  const totalPts = state.today.tasks.reduce((s, t) => s + t.weight, 0);
  lockBtn.disabled = state.today.tasks.length === 0;
  lockBtn.textContent = state.today.tasks.length > 0
    ? `🔒 Lock ${state.today.tasks.length} Targets (${totalPts} pts)`
    : "🔒 Add at least 1 target to lock";
}

function renderLockedTasks() {
  const list = document.getElementById("lockedTaskList");
  list.innerHTML = "";

  let maxPts = 0;
  let currentPts = 0;

  state.today.tasks.forEach(task => {
    maxPts += task.weight;
    if (task.status === "done") currentPts += task.weight;
    if (task.status === "partial") currentPts += Math.round(task.weight * 0.5);

    const li = document.createElement("li");
    li.className = "task-item";
    li.innerHTML = `
      <div class="task-top">
        <span class="task-title">${escapeHtml(task.title)}</span>
        <span class="weight-tag w-${task.weight}">+${task.weight} pts</span>
      </div>
      ${task.failReason ? `<div class="fail-reason-badge">Reason: ${escapeHtml(task.failReason)}</div>` : ""}
      <div class="audit-controls">
        <button class="state-btn ${task.status === "done" ? "active-done" : ""}" data-act="done">✅ Done (100%)</button>
        <button class="state-btn ${task.status === "partial" ? "active-partial" : ""}" data-act="partial">🌗 Half (50%)</button>
        <button class="state-btn ${task.status === "fail" ? "active-fail" : ""}" data-act="fail">❌ Missed</button>
      </div>
    `;

    if (!state.today.finalized) {
      li.querySelectorAll(".state-btn").forEach(btn => {
        btn.onclick = () => {
          const act = btn.dataset.act;
          if (act === "fail") {
            pendingFailTaskId = task.id;
            document.getElementById("failModal").classList.remove("hidden");
          } else {
            task.status = act;
            task.failReason = "";
            saveState();
            renderLockedTasks();
          }
        };
      });
    }
    list.appendChild(li);
  });

  const pct = maxPts > 0 ? Math.round((currentPts / maxPts) * 100) : 0;
  document.getElementById("liveScoreBadge").textContent = `${currentPts} / ${maxPts} pts`;
  document.getElementById("completionPctText").textContent = `${pct}% (${pct >= 80 ? "Streak Safe!" : "Need 80% for streak"})`;
  const fill = document.getElementById("completionFill");
  fill.style.width = `${pct}%`;
  fill.style.background = pct === 100 ? "var(--gold)" : pct >= 80 ? "var(--accent)" : "var(--danger)";
}

function renderStats() {
  document.getElementById("statCurrentStreak").textContent = state.streak;
  document.getElementById("statBestStreak").textContent = state.bestStreak;
  document.getElementById("statTotalEarned").textContent = state.totalEarned;
  document.getElementById("shieldProgressText").textContent = `${state.shieldProgress}/7`;

  const allRecords = Object.values(state.history);
  const goldCount = allRecords.filter(r => r.status === "gold").length;
  document.getElementById("statGoldDays").textContent = goldCount;

  // Render 30-day Heatmap
  const grid = document.getElementById("heatmapGrid");
  grid.innerHTML = "";
  for (let i = 29; i >= 0; i--) {
    const key = getTodayKey(-i);
    const dayNum = key.slice(-2);
    const rec = state.history[key];
    const cell = document.createElement("div");
    cell.className = "heat-cell" + (rec ? ` ${rec.status}` : "");
    cell.textContent = dayNum;
    cell.title = rec ? `${key}: ${rec.status.toUpperCase()} (${rec.pct}%)` : `${key}: No record`;
    grid.appendChild(cell);
  }

  // Aggregate Failure Reasons
  const reasonCounts = {};
  allRecords.forEach(rec => {
    (rec.tasks || []).forEach(t => {
      if (t.status === "fail" && t.failReason) {
        reasonCounts[t.failReason] = (reasonCounts[t.failReason] || 0) + 1;
      }
    });
  });

  const failList = document.getElementById("failureStatsList");
  const sortedReasons = Object.entries(reasonCounts).sort((a, b) => b[1] - a[1]);
  if (sortedReasons.length === 0) {
    failList.innerHTML = `<p class="hint">No missed task tags logged yet. Keep it clean!</p>`;
  } else {
    failList.innerHTML = sortedReasons
      .map(([reason, count]) => `<div class="failure-row"><span>${escapeHtml(reason)}</span><b>${count}x</b></div>`)
      .join("");
  }
}

function renderVault() {
  document.getElementById("vaultBalance").textContent = state.points;

  // Rewards
  const rList = document.getElementById("rewardList");
  rList.innerHTML = "";
  state.rewards.forEach(rw => {
    const li = document.createElement("li");
    li.className = "task-item";
    const canAfford = state.points >= rw.cost;
    li.innerHTML = `
      <div class="task-top">
        <span class="task-title">${escapeHtml(rw.title)}</span>
        <div style="display:flex;align-items:center;gap:6px;">
          <button class="btn ${canAfford ? "btn-gold" : "btn-secondary"}" style="padding:6px 10px;font-size:0.78rem;" ${canAfford ? "" : "disabled"}>
            Redeem (${rw.cost} pts)
          </button>
          <button class="del-btn">✕</button>
        </div>
      </div>
    `;
    li.querySelector(".btn").onclick = () => {
      if (state.points >= rw.cost) {
        state.points -= rw.cost;
        saveState();
        renderAll();
        showToast(`🎉 Redeemed: ${rw.title}! Enjoy guilt-free.`);
      }
    };
    li.querySelector(".del-btn").onclick = () => {
      state.rewards = state.rewards.filter(r => r.id !== rw.id);
      saveState();
      renderVault();
    };
    rList.appendChild(li);
  });

  // Templates
  const tList = document.getElementById("templateList");
  tList.innerHTML = "";
  state.templates.forEach(tpl => {
    const li = document.createElement("li");
    li.className = "task-item";
    li.innerHTML = `
      <div class="task-top">
        <span class="task-title">${escapeHtml(tpl.title)}</span>
        <div style="display:flex;align-items:center;gap:6px;">
          <span class="weight-tag w-${tpl.weight}">+${tpl.weight} pts</span>
          <button class="del-btn">✕</button>
        </div>
      </div>
    `;
    li.querySelector(".del-btn").onclick = () => {
      state.templates = state.templates.filter(t => t.id !== tpl.id);
      saveState();
      renderAll();
    };
    tList.appendChild(li);
  });
}

function escapeHtml(str) {
  return str.replace(/[&<>"']/g, m => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m]));
}

// --- EVENT LISTENERS ---
document.getElementById("addTaskForm").addEventListener("submit", e => {
  e.preventDefault();
  const input = document.getElementById("taskInput");
  const weight = document.getElementById("taskWeight").value;
  if (!input.value.trim()) return;
  addDraftTask(input.value, weight);
  input.value = "";
});

document.getElementById("lockContractBtn").addEventListener("click", () => {
  if (state.today.tasks.length === 0) return;
  state.today.locked = true;
  saveState();
  renderAll();
  showToast("🔒 Contract Locked! Go execute.");
});

document.getElementById("finalizeDayBtn").addEventListener("click", () => {
  const unreviewed = state.today.tasks.some(t => t.status === "pending");
  if (unreviewed) {
    showToast("Mark every target as Done, Half, or Missed first.");
    return;
  }
  state.today.finalized = true;
  evaluateDayRecord(state.today.date, state.today.tasks, false);
  saveState();
  renderAll();
  showToast("✅ Night Audit Complete!");
});

document.querySelectorAll(".tag-btn").forEach(btn => {
  btn.addEventListener("click", () => {
    const task = state.today.tasks.find(t => t.id === pendingFailTaskId);
    if (task) {
      task.status = "fail";
      task.failReason = btn.dataset.reason;
      saveState();
      renderLockedTasks();
    }
    document.getElementById("failModal").classList.add("hidden");
    pendingFailTaskId = null;
  });
});

document.getElementById("closeFailModalBtn").addEventListener("click", () => {
  document.getElementById("failModal").classList.add("hidden");
  pendingFailTaskId = null;
});

document.getElementById("addRewardForm").addEventListener("submit", e => {
  e.preventDefault();
  const title = document.getElementById("rewardTitleInput").value.trim();
  const cost = Number(document.getElementById("rewardCostInput").value);
  if (!title || cost <= 0) return;
  state.rewards.push({ id: "r_" + Date.now(), title, cost });
  document.getElementById("rewardTitleInput").value = "";
  saveState();
  renderVault();
  showToast("Reward added to Vault!");
});

document.getElementById("addTemplateForm").addEventListener("submit", e => {
  e.preventDefault();
  const title = document.getElementById("templateTitleInput").value.trim();
  const weight = Number(document.getElementById("templateWeightInput").value);
  if (!title) return;
  state.templates.push({ id: "t_" + Date.now(), title, weight });
  document.getElementById("templateTitleInput").value = "";
  saveState();
  renderAll();
  showToast("Saved to Daily Standards!");
});

document.querySelectorAll(".nav-btn").forEach(btn => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".nav-btn").forEach(b => b.classList.remove("active"));
    document.querySelectorAll(".tab-view").forEach(v => v.classList.remove("active"));
    btn.classList.add("active");
    document.getElementById("tab-" + btn.dataset.tab).classList.add("active");
  });
});

document.getElementById("exportDataBtn").addEventListener("click", () => {
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `ironclad-backup-${getTodayKey()}.json`;
  a.click();
});

document.getElementById("importDataInput").addEventListener("change", e => {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const imported = JSON.parse(reader.result);
      if (imported && typeof imported.points === "number") {
        state = { ...structuredClone(DEFAULT_STATE), ...imported };
        saveState();
        renderAll();
        showToast("Backup restored successfully!");
      }
    } catch {
      showToast("Invalid backup file.");
    }
  };
  reader.readAsText(file);
});

// Register Service Worker for Offline PWA Support
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("./sw.js").catch(() => {});
}

renderAll();
