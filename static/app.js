const API = "http://127.0.0.1:5000/api";

// Sections and elements
const createSection = document.getElementById("create-section");
const pollsSection = document.getElementById("polls-section");
const pollsList = document.getElementById("polls-list");
const emptyState = document.getElementById("empty-state");

// Nav
document.getElementById("nav-create").onclick = () => show("create");
document.getElementById("nav-polls").onclick = () => show("polls");

// Create form
document.getElementById("add-option").onclick = () => addOptionRow("");
document.getElementById("create-poll").onclick = () => createPoll();
document.getElementById("cancel").onclick = () => {
  resetCreateForm();
  hideCreateForm();
};

// Modal - close button
document.getElementById("close-modal").onclick = () => {
  document.getElementById("results-modal").classList.add("hidden");
};

// Click outside modal to close
document.getElementById("results-modal").onclick = (e) => {
  if (e.target.id === "results-modal") {
    document.getElementById("results-modal").classList.add("hidden");
  }
};

// View switch
function show(view) {
  if (view === "create") {
    createSection.classList.remove("hidden");
    pollsSection.classList.add("hidden");
  } else {
    createSection.classList.add("hidden");
    pollsSection.classList.remove("hidden");
    loadPolls();
  }
}

// Hide create form helper
function hideCreateForm() {
  createSection.classList.add("hidden");
  pollsSection.classList.remove("hidden");
}

// Form helpers
function addOptionRow(val) {
  const row = document.createElement("div");
  row.className = "option-row";
  row.innerHTML = `
    <input type="text" value="${val}" placeholder="Option" />
    <button class="del" type="button">✕</button>
  `;
  row.querySelector(".del").onclick = () => {
    // Don't allow deleting if only 2 options remain
    const optionsDiv = document.getElementById("options");
    if (optionsDiv.children.length > 2) {
      row.remove();
    } else {
      alert("You need at least 2 options");
    }
  };
  document.getElementById("options").appendChild(row);
}

function resetCreateForm() {
  document.getElementById("question").value = "";
  const optionsDiv = document.getElementById("options");
  optionsDiv.innerHTML = "";
  addOptionRow("Yellow");
  addOptionRow("Red");
  addOptionRow("Green");
  document.getElementById("visibility").value = "public";
  document.getElementById("expires").value = "";
}

// Create poll
async function createPoll() {
  const question = document.getElementById("question").value.trim();
  const optionInputs = Array.from(document.querySelectorAll("#options input"));
  const options = optionInputs.map(i => i.value.trim()).filter(v => v);
  const is_public = document.getElementById("visibility").value === "public";
  const expiresRaw = document.getElementById("expires").value;
  const expires_at = expiresRaw ? new Date(expiresRaw).toISOString() : null;

  if (!question) {
    alert("Please provide a poll question.");
    return;
  }

  if (options.length < 2) {
    alert("Please provide at least 2 options.");
    return;
  }

  if (options.length > 10) {
    alert("Maximum 10 options allowed.");
    return;
  }

  try {
    const res = await fetch(`${API}/polls`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question, options, is_public, expires_at })
    });

    const data = await res.json();
    
    if (!res.ok) {
      alert(data.error || "Failed to create poll");
      return;
    }

    alert("Poll created successfully!");
    resetCreateForm();
    show("polls");
  } catch (err) {
    console.error("Error creating poll:", err);
    alert("Failed to create poll. Make sure the server is running.");
  }
}

// Load polls
async function loadPolls() {
  try {
    const res = await fetch(`${API}/polls`);
    
    if (!res.ok) {
      throw new Error("Failed to fetch polls");
    }
    
    const polls = await res.json();

    pollsList.innerHTML = "";
    emptyState.style.display = polls.length ? "none" : "block";
    polls.forEach(p => renderPollCard(p));
  } catch (err) {
    console.error("Error loading polls:", err);
    emptyState.textContent = "Failed to load polls. Make sure the server is running.";
    emptyState.style.display = "block";
  }
}

// Render a poll card
function renderPollCard(poll) {
  const card = document.createElement("div");
  card.className = "poll-card";
  const vis = poll.is_public ? "Public" : "Private";
  const visClass = poll.is_public ? "public" : "private";

  card.innerHTML = `
    <div class="title">${escapeHtml(poll.question)}
      <span class="badge ${visClass}">${vis}</span>
      ${poll.expired ? '<span class="badge expired">Expired</span>' : ''}
    </div>
    <div class="options"></div>
  `;

  const optionsDiv = card.querySelector(".options");

  poll.options.forEach((opt, idx) => {
    const row = document.createElement("div");
    row.innerHTML = `
      <button type="button" ${poll.expired ? "disabled" : ""}>${escapeHtml(opt)}</button>
      <div class="progress"><div class="fill" style="width:0%"></div></div>
    `;

    const voteBtn = row.querySelector("button");
    voteBtn.onclick = async () => {
      if (poll.expired) {
        alert("This poll has expired.");
        return;
      }

      // Disable button to prevent double voting
      voteBtn.disabled = true;
      
      try {
        const res = await fetch(`${API}/polls/${poll.id}/vote`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ option_index: idx })
        });

        const data = await res.json();
        
        if (!res.ok) {
          alert(data.error || "Vote failed");
          voteBtn.disabled = false;
          return;
        }

        alert("Vote recorded successfully!");
        await showResults(poll.id);
      } catch (err) {
        console.error("Error voting:", err);
        alert("Failed to record vote. Make sure the server is running.");
        voteBtn.disabled = false;
      }
    };

    optionsDiv.appendChild(row);
  });

  const resultsBtn = document.createElement("button");
  resultsBtn.textContent = "View Results";
  resultsBtn.type = "button";
  resultsBtn.style.marginTop = "10px";
  resultsBtn.onclick = () => showResults(poll.id);
  card.appendChild(resultsBtn);

  pollsList.appendChild(card);
}

// Escape HTML to prevent XSS
function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

// Charts
let barChart, pieChart;

async function showResults(pollId) {
  try {
    const res = await fetch(`${API}/polls/${pollId}`);
    
    if (!res.ok) {
      throw new Error("Failed to fetch poll results");
    }
    
    const data = await res.json();

    // Update progress bars in the poll card
    const cards = Array.from(document.querySelectorAll(".poll-card"));
    const card = cards.find(c => {
      const titleText = c.querySelector(".title").textContent;
      return titleText.includes(data.question);
    });

    if (card) {
      const fills = card.querySelectorAll(".fill");
      const total = data.total_votes || 0;
      data.totals.forEach((count, i) => {
        const pct = total > 0 ? Math.round((count / total) * 100) : 0;
        if (fills[i]) {
          fills[i].style.width = `${pct}%`;
        }
      });
    }

    openModal(data);
  } catch (err) {
    console.error("Error loading results:", err);
    alert("Failed to load results. Make sure the server is running.");
  }
}

function openModal(data) {
  const modal = document.getElementById("results-modal");
  modal.classList.remove("hidden");
  document.getElementById("result-question").textContent = data.question;

  const labels = data.options;
  const values = data.totals;

  const barCtx = document.getElementById("barChart").getContext("2d");
  const pieCtx = document.getElementById("pieChart").getContext("2d");

  // Destroy existing charts
  if (barChart) barChart.destroy();
  if (pieChart) pieChart.destroy();

  // Create bar chart
  barChart = new Chart(barCtx, {
    type: "bar",
    data: {
      labels,
      datasets: [{
        label: "Votes",
        data: values,
        backgroundColor: "#3b82f6",
        borderColor: "#2563eb",
        borderWidth: 1
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: true,
      plugins: {
        legend: {
          display: true,
          labels: { color: '#fff' }
        },
        title: {
          display: true,
          text: 'Vote Distribution (Bar Chart)',
          color: '#fff'
        }
      },
      scales: {
        y: {
          beginAtZero: true,
          ticks: { 
            color: '#fff',
            stepSize: 1
          },
          grid: { color: '#374151' }
        },
        x: {
          ticks: { color: '#fff' },
          grid: { color: '#374151' }
        }
      }
    }
  });

  // Create pie chart
  pieChart = new Chart(pieCtx, {
    type: "pie",
    data: {
      labels,
      datasets: [{
        data: values,
        backgroundColor: [
          '#3b82f6', '#06b6d4', '#8b5cf6', '#ec4899', '#f59e0b',
          '#10b981', '#ef4444', '#6366f1', '#14b8a6', '#f97316'
        ],
        borderColor: '#0b1220',
        borderWidth: 2
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: true,
      plugins: {
        legend: {
          display: true,
          position: 'bottom',
          labels: { color: '#fff' }
        },
        title: {
          display: true,
          text: 'Vote Distribution (Pie Chart)',
          color: '#fff'
        }
      }
    }
  });
}

// Initialize app - setup delete buttons for initial options
document.addEventListener('DOMContentLoaded', () => {
  const deleteButtons = document.querySelectorAll('.option-row .del');
  deleteButtons.forEach(btn => {
    btn.onclick = () => {
      const optionsDiv = document.getElementById("options");
      if (optionsDiv.children.length > 2) {
        btn.closest('.option-row').remove();
      } else {
        alert("You need at least 2 options");
      }
    };
  });
  
  // Start with polls view
  show("polls");
});