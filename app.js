const STORAGE_KEY = "elsa_collections_v1";
const PREFS_KEY = "elsa_prefs_v1";
const IPA_MAP_KEY = "elsa_ipa_v1";

const GEMINI_MODELS = ["gemini-4-hydrogen"];
let lastWorkingModel = null;

const GENERATION_MODES = [
  "Từ đơn (1 từ)",
  "Câu ngắn (5-8 từ)",
  "Câu nối âm (8-12 từ)",
];

const PRONUNCIATION_LEVELS = [
  "1. Cơ bản (1 âm tiết)",
  "2. Trung bình (2 âm tiết)",
  "3. Nâng cao (cụm phụ âm)",
  "4. Phức tạp (nhiều âm tiết / dễ sai)",
];

const SOUND_GROUPS = {
  "Tất cả âm": ["Ngẫu nhiên tất cả âm"],
  "Nguyên âm đơn": [
    "/iː/ (sheep)", "/ɪ/ (ship)", "/æ/ (cat)", "/e/ (bed)",
    "/ɑː/ (car)", "/ʌ/ (cup)", "/ɔː/ (door)", "/ɒ/ (hot)",
    "/uː/ (pool)", "/ʊ/ (book)", "/ə/ (about)", "/ɜː/ (bird)",
  ],
  "Nguyên âm đôi": ["/eɪ/ (say)", "/aɪ/ (my)", "/ɔɪ/ (boy)", "/aʊ/ (now)", "/əʊ/ (go)"],
  "Phụ âm lẻ": [
    "/θ/ (think)", "/ð/ (this)", "/ʃ/ (she)", "/ʒ/ (vision)",
    "/tʃ/ (watch)", "/dʒ/ (job)", "/r/ (red)", "/l/ (light)",
    "/s/ (sun)", "/z/ (zoo)", "/p, t, k/ (bật hơi)",
  ],
  "Cặp âm đối chiếu": [
    "/iː/ vs /ɪ/ (sheep - ship)",
    "/æ/ vs /e/ (bad - bed)",
    "/ɑː/ vs /ʌ/ (calm - come)",
    "/ɔː/ vs /ɒ/ (caught - cot)",
    "/uː/ vs /ʊ/ (pool - pull)",
    "/θ/ vs /ð/ (think - this)",
    "/ʃ/ vs /s/ (she - see)",
    "/tʃ/ vs /dʒ/ (cheap - jeep)",
    "/r/ vs /l/ (right - light)",
    "/p/ vs /b/ (pat - bat)",
  ],
  "Cụm phụ âm": [
    "Cụm đầu (bl-, cr-, str-, spr-)",
    "Cụm cuối (-st, -sts, -ed, -s)",
  ],
};

const IPA_SECTIONS = [
  { title: "Nguyên âm đơn (12)", items: ["iː", "ɪ", "ʊ", "uː", "e", "ə", "ɜː", "ɔː", "æ", "ʌ", "ɑː", "ɒ"] },
  { title: "Nguyên âm đôi (8)", items: ["ɪə", "eɪ", "ʊə", "ɔɪ", "əʊ", "eə", "aɪ", "aʊ"] },
  {
    title: "Phụ âm (24)",
    items: [
      "p", "b", "t", "d", "k", "g", "tʃ", "dʒ",
      "f", "v", "θ", "ð", "s", "z", "ʃ", "ʒ",
      "m", "n", "ŋ", "h", "l", "r", "w", "j",
    ],
  },
];

let collections = { "Mặc định": {} };
let prefs = { currentCollection: "Mặc định", apiKey: "" };
let ipaMap = {};
const copiedSession = new Set();
let ipaPickCallback = null;
let collNameCallback = null;

const $ = (id) => document.getElementById(id);

function normalize(word) {
  return word.trim().toLowerCase().replace(/\s+/g, " ");
}

function nowVn() {
  return new Date().toLocaleString("sv-SE", { timeZone: "Asia/Ho_Chi_Minh" });
}

function showToast(msg) {
  const t = $("toast");
  t.textContent = msg;
  t.classList.remove("hidden");
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => t.classList.add("hidden"), 2000);
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    ta.remove();
    return ok;
  }
}

function loadStorage() {
  try {
    const rawC = localStorage.getItem(STORAGE_KEY);
    if (rawC) {
      const parsed = JSON.parse(rawC);
      if (parsed && typeof parsed === "object" && Object.keys(parsed).length > 0) {
        collections = parsed;
      }
    }
  } catch {}
  try {
    const rawP = localStorage.getItem(PREFS_KEY);
    if (rawP) Object.assign(prefs, JSON.parse(rawP));
  } catch {}
  try {
    const rawI = localStorage.getItem(IPA_MAP_KEY);
    if (rawI) ipaMap = JSON.parse(rawI) || {};
  } catch {}
  if (!collections[prefs.currentCollection]) {
    prefs.currentCollection = Object.keys(collections)[0];
  }
}

function saveStorage() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(collections));
  localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  localStorage.setItem(IPA_MAP_KEY, JSON.stringify(ipaMap));
}

function getAllNormalizedWords() {
  const set = new Set();
  Object.values(collections).forEach((bucket) => {
    Object.keys(bucket).forEach((k) => set.add(k));
  });
  return set;
}

function getEditorWords() {
  return $("wordsInput").value.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
}

function refreshCollectionsUI() {
  const sel = $("collectionSelect");
  sel.innerHTML = "";
  Object.keys(collections).forEach((name) => {
    const opt = document.createElement("option");
    opt.value = name;
    opt.textContent = name;
    if (name === prefs.currentCollection) opt.selected = true;
    sel.appendChild(opt);
  });
  updateStats();
}

function updateStats() {
  const curr = prefs.currentCollection;
  const currCount = Object.keys(collections[curr] || {}).length;
  const totalCount = getAllNormalizedWords().size;
  const boxCount = getEditorWords().length;
  $("statsText").textContent = `Ô nhập: ${boxCount} | Bộ [${curr}]: ${currCount} | Tổng kho: ${totalCount}`;
}

function addWordToCurrent(word) {
  const clean = word.trim();
  const key = normalize(clean);
  if (!key) return false;
  const bucket = collections[prefs.currentCollection] || (collections[prefs.currentCollection] = {});
  const isNew = !bucket[key];
  bucket[key] = { original: clean, added_at: nowVn() };
  saveStorage();
  updateStats();
  return isNew;
}

function renderCopyList() {
  const list = $("copyList");
  const words = getEditorWords();
  const allSaved = getAllNormalizedWords();
  list.innerHTML = "";

  if (words.length === 0) {
    list.innerHTML = `<div class="hint">Chưa có từ nào. Dán từ hoặc bấm Trợ lý AI để tạo danh sách.</div>`;
    return;
  }

  words.forEach((word, idx) => {
    const norm = normalize(word);
    const isCopied = copiedSession.has(norm) || allSaved.has(norm);

    const row = document.createElement("div");
    row.className = "copy-item" + (isCopied ? " copied" : "");

    const left = document.createElement("div");
    left.className = "word-info";

    const span = document.createElement("span");
    span.className = "word-text";
    span.textContent = `${idx + 1}. ${word}`;
    left.appendChild(span);

    const ipa = ipaMap[norm];
    if (ipa) {
      const ipaSpan = document.createElement("span");
      ipaSpan.className = "word-ipa";
      ipaSpan.textContent = ipa;
      left.appendChild(ipaSpan);
    }

    const btn = document.createElement("button");
    btn.className = `btn copy-btn ${isCopied ? "btn-green" : "btn-blue"}`;
    btn.textContent = isCopied ? "Đã chép ✓" : "Copy";
    btn.onclick = async () => {
      await copyText(word);
      copiedSession.add(norm);
      addWordToCurrent(word);
      row.classList.add("copied");
      btn.className = "btn copy-btn btn-green";
      btn.textContent = "Đã chép ✓";
      showToast(`Đã copy: ${word}`);
    };

    row.appendChild(left);
    row.appendChild(btn);
    list.appendChild(row);
  });
}

function openModal(id) { $(id).classList.remove("hidden"); }
function closeModal(id) { $(id).classList.add("hidden"); }

function openIpaModal(onPick = null) {
  ipaPickCallback = onPick;
  $("ipaModalTitle").textContent = onPick ? "Chạm để chèn âm IPA" : "Bảng IPA (Chạm để copy /âm/)";
  const body = $("ipaBody");
  body.innerHTML = "";
  IPA_SECTIONS.forEach((sec) => {
    const title = document.createElement("div");
    title.className = "ipa-section-title";
    title.textContent = sec.title;
    body.appendChild(title);

    const grid = document.createElement("div");
    grid.className = "ipa-grid";
    sec.items.forEach((sym) => {
      const b = document.createElement("button");
      b.className = "ipa-btn";
      b.textContent = sym;
      b.onclick = async () => {
        if (ipaPickCallback) {
          ipaPickCallback(sym);
          closeModal("ipaModal");
        } else {
          await copyText(`/${sym}/`);
          showToast(`Đã copy: /${sym}/`);
        }
      };
      grid.appendChild(b);
    });
    body.appendChild(grid);
  });
  openModal("ipaModal");
}

function openCollNameModal(title, initialVal, onConfirm) {
  $("collNameTitle").textContent = title;
  $("collNameInput").value = initialVal;
  collNameCallback = onConfirm;
  openModal("collNameModal");
  setTimeout(() => $("collNameInput").focus(), 50);
}

function renderViewCollModal() {
  const curr = prefs.currentCollection;
  const bucket = collections[curr] || {};
  const query = $("viewCollSearch").value.trim().toLowerCase();
  const entries = Object.entries(bucket)
    .reverse()
    .filter(([k, meta]) => !query || k.includes(query) || (meta.original || "").toLowerCase().includes(query));

  $("viewCollTitle").textContent = `Bộ [${curr}] (${Object.keys(bucket).length} mục)`;
  const list = $("viewCollList");
  list.innerHTML = "";

  if (entries.length === 0) {
    list.innerHTML = `<div class="hint">Không có mục nào.</div>`;
    return;
  }

  entries.forEach(([key, meta]) => {
    const row = document.createElement("div");
    row.className = "history-row";
    const txt = document.createElement("span");
    txt.textContent = `${meta.original || key} (${meta.added_at || ""})`;
    const del = document.createElement("button");
    del.className = "btn btn-red";
    del.textContent = "Xóa";
    del.onclick = () => {
      delete bucket[key];
      saveStorage();
      updateStats();
      renderCopyList();
      renderViewCollModal();
    };
    row.appendChild(txt);
    row.appendChild(del);
    list.appendChild(row);
  });
}

async function discoverAvailableModels(apiKey) {
  try {
    const resp = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`
    );
    if (!resp.ok) return [];
    const data = await resp.json();
    return (data.models || [])
      .filter((m) => (m.supportedGenerationMethods || []).includes("generateContent"))
      .map((m) => String(m.name || "").replace("models/", ""))
      .filter((n) => /hydrogen|flash/i.test(n))
      .sort()
      .reverse();
  } catch {
    return [];
  }
}

async function callGemini(apiKey, prompt) {
  const ordered = [...GEMINI_MODELS];
  if (lastWorkingModel && ordered.includes(lastWorkingModel)) {
    ordered.splice(ordered.indexOf(lastWorkingModel), 1);
    ordered.unshift(lastWorkingModel);
  }
  const retriable = new Set([404, 429, 500, 502, 503, 504]);
  let lastErr = "";

  const tryList = async (models) => {
    for (const model of models) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 12000);
      try {
        const resp = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            signal: controller.signal,
            body: JSON.stringify({
              contents: [{ parts: [{ text: prompt }] }],
              generationConfig: { temperature: 0.4, maxOutputTokens: 4096, responseMimeType: "application/json" },
            }),
          }
        );
        clearTimeout(timer);
        const data = await resp.json();
        if (resp.ok) {
          lastWorkingModel = model;
          return data.candidates[0].content.parts[0].text;
        }
        lastErr = `Lỗi (${resp.status} - ${model}): ${data?.error?.message || ""}`;
        if (!retriable.has(resp.status)) throw new Error(lastErr);
      } catch (err) {
        clearTimeout(timer);
        lastErr = err.name === "AbortError" ? `Model ${model} quá thời gian (12s)` : err.message;
      }
    }
    return null;
  };

  const first = await tryList(ordered);
  if (first !== null) return first;

  const discovered = (await discoverAvailableModels(apiKey)).filter((m) => !ordered.includes(m));
  if (discovered.length > 0) {
    const second = await tryList(discovered);
    if (second !== null) return second;
  }
  throw new Error(lastErr || "Không kết nối được Gemini API.");
}

function extractJsonArray(raw) {
  let clean = raw.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  clean = clean.replace(/,\s*([}\]])/g, "$1");
  try {
    return JSON.parse(clean);
  } catch {
    const m = clean.match(/\[[\s\S]*\]/);
    if (m) return JSON.parse(m[0].replace(/,\s*([}\]])/g, "$1"));
    throw new Error("AI trả về dữ liệu chưa hoàn chỉnh, hãy bấm tạo lại.");
  }
}

async function runAiGenerate() {
  const apiKey = $("aiApiKey").value.trim();
  if (!apiKey) return showToast("Vui lòng nhập Gemini API Key!");
  prefs.apiKey = apiKey;
  saveStorage();

  const mode = $("aiMode").value;
  const level = $("aiLevel").value;
  const sound = $("aiSound").value;
  const topic = $("aiTopic").value.trim() || "General English";
  const count = Math.max(3, Math.min(40, parseInt($("aiCount").value, 10) || 15));
  const useDedup = $("aiDedup").checked;

  const excludeSet = new Set();
  if (useDedup) {
    getEditorWords().forEach((w) => excludeSet.add(normalize(w)));
    if ($("aiDedupAll").checked) {
      getAllNormalizedWords().forEach((w) => excludeSet.add(w));
    } else {
      document.querySelectorAll(".dedup-coll-cb:checked").forEach((cb) => {
        const bucket = collections[cb.value] || {};
        Object.keys(bucket).forEach((k) => excludeSet.add(k));
      });
    }
  }

  const isSentence = !mode.startsWith("Từ đơn");
  let unitRule = `Generate ${count} SINGLE English words (strictly 1 word per item, NO spaces, NO phrases, NO hyphens) for English PRONUNCIATION practice.\n`;
  let schema = `- "word": a single English word (letters A-Z only, NO spaces)`;
  if (mode.startsWith("Câu ngắn")) {
    unitRule = `Generate ${count} SHORT natural English SENTENCES (5-8 words each) loaded with words containing the target sound.\n`;
    schema = `- "word": natural English sentence (ASCII letters/spaces/basic punctuation only)`;
  } else if (mode.startsWith("Câu nối âm")) {
    unitRule = `Generate ${count} natural English SENTENCES (8-12 words each) focused on connected speech, linking sounds, and sentence stress with the target sound.\n`;
    schema = `- "word": natural English sentence (ASCII letters/spaces/basic punctuation only)`;
  }

  const pairHint = sound.includes(" vs ") ? "Since the target is a minimal pair, contrast both sounds clearly.\n" : "";
  const excludedStr = excludeSet.size ? [...excludeSet].slice(0, 150).join(", ") : "none";
  const prompt =
    `${unitRule}Focus strictly on ARTICULATION COMPLEXITY (NOT vocabulary meaning difficulty):\n` +
    `- Pronunciation complexity: '${level}'\n` +
    `- Target vowel/consonant sound: '${sound}' (every item MUST clearly practice this sound)\n` +
    `${pairHint}- Context/theme (optional): '${topic}'\n` +
    `Do NOT include any of these already-learned items: [${excludedStr}].\n` +
    `Return ONLY a JSON array of objects, each with keys:\n${schema}\n- "ipa": IPA transcription\n- "level": short tag`;

  const status = $("aiStatus");
  status.classList.remove("hidden");
  status.textContent = `Đang gọi AI tạo ${count} mục [${sound}]...`;
  $("btnRunAi").disabled = true;

  try {
    const raw = await callGemini(apiKey, prompt);
    const arr = extractJsonArray(raw);
    const filteredItems = arr
      .map((item) => ({
        word: (item?.word || "").trim().replace(/\s+/g, " "),
        ipa: (item?.ipa || "").trim(),
      }))
      .filter(({ word: w }) => {
        if (!w) return false;
        if (isSentence) return w.split(" ").length >= 2 && /^[A-Za-z0-9 ,.'?!-]+$/.test(w);
        return !w.includes(" ") && /^[A-Za-z']+$/.test(w);
      })
      .filter(({ word: w }) => !useDedup || !excludeSet.has(normalize(w)));

    filteredItems.forEach(({ word: w, ipa }) => {
      if (ipa) ipaMap[normalize(w)] = ipa;
    });
    saveStorage();

    const words = filteredItems.map((i) => i.word);
    $("wordsInput").value = words.join("\n");
    updateStats();
    renderCopyList();
    closeModal("aiModal");
    showToast(`AI đã tạo ${words.length} mục mới!`);
  } catch (err) {
    status.textContent = `Lỗi: ${err.message}`;
  } finally {
    $("btnRunAi").disabled = false;
  }
}

function init() {
  loadStorage();
  refreshCollectionsUI();
  renderCopyList();

  // Populate AI selects
  GENERATION_MODES.forEach((m) => $("aiMode").add(new Option(m, m)));
  PRONUNCIATION_LEVELS.forEach((l) => $("aiLevel").add(new Option(l, l)));
  Object.keys(SOUND_GROUPS).forEach((g) => $("aiGroup").add(new Option(g, g)));
  const syncSoundOptions = () => {
    const opts = SOUND_GROUPS[$("aiGroup").value] || [];
    $("aiSound").innerHTML = "";
    opts.forEach((s) => $("aiSound").add(new Option(s, s)));
  };
  syncSoundOptions();
  $("aiGroup").onchange = syncSoundOptions;
  $("aiApiKey").value = prefs.apiKey || "";

  // Close buttons
  document.querySelectorAll("[data-close]").forEach((el) => {
    el.onclick = () => closeModal(el.getAttribute("data-close"));
  });

  $("collectionSelect").onchange = (e) => {
    prefs.currentCollection = e.target.value;
    saveStorage();
    updateStats();
  };

  $("wordsInput").oninput = () => {
    updateStats();
    renderCopyList();
  };

  $("btnOpenIpa").onclick = () => openIpaModal(null);
  $("btnCollIpa").onclick = () => openIpaModal((sym) => { $("collNameInput").value += `/${sym}/`; });

  $("btnCreateColl").onclick = () => {
    openCollNameModal("Tạo bộ sưu tập", "", (name) => {
      const clean = name.trim().replace(/\s+/g, " ");
      if (!clean || collections[clean]) return showToast("Tên không hợp lệ hoặc đã tồn tại!");
      collections[clean] = {};
      prefs.currentCollection = clean;
      saveStorage();
      refreshCollectionsUI();
    });
  };

  $("btnRenameColl").onclick = () => {
    const oldName = prefs.currentCollection;
    openCollNameModal(`Đổi tên [${oldName}]`, oldName, (newName) => {
      const clean = newName.trim().replace(/\s+/g, " ");
      if (!clean || clean === oldName || collections[clean]) return showToast("Tên mới không hợp lệ hoặc trùng!");
      const rebuilt = {};
      Object.entries(collections).forEach(([k, v]) => {
        rebuilt[k === oldName ? clean : k] = v;
      });
      collections = rebuilt;
      prefs.currentCollection = clean;
      saveStorage();
      refreshCollectionsUI();
    });
  };

  $("btnDeleteColl").onclick = () => {
    const names = Object.keys(collections);
    if (names.length <= 1) return showToast("Phải giữ lại ít nhất 1 bộ!");
    if (!confirm(`Xóa bộ [${prefs.currentCollection}] và toàn bộ từ bên trong?`)) return;
    delete collections[prefs.currentCollection];
    prefs.currentCollection = Object.keys(collections)[0];
    saveStorage();
    refreshCollectionsUI();
    renderCopyList();
  };

  $("btnSaveColl").onclick = () => {
    const words = getEditorWords();
    if (!words.length) return showToast("Ô nhập đang trống!");
    let added = 0;
    words.forEach((w) => { if (addWordToCurrent(w)) added++; });
    renderCopyList();
    if (added > 0) {
      showToast(`Đã lưu ${added} mục mới vào [${prefs.currentCollection}]`);
    } else {
      showToast(`Tất cả ${words.length} mục đã có sẵn trong bộ [${prefs.currentCollection}]!`);
    }
  };

  $("btnCollNameConfirm").onclick = () => {
    const val = $("collNameInput").value.trim();
    if (val && collNameCallback) collNameCallback(val);
    closeModal("collNameModal");
  };

  $("btnPaste").onclick = async () => {
    try {
      const txt = await navigator.clipboard.readText();
      if (!txt) return showToast("Clipboard trống!");
      $("wordsInput").value = txt;
      updateStats();
      renderCopyList();
    } catch {
      showToast("Trình duyệt chặn đọc Clipboard, hãy nhấn giữ ô nhập để Dán!");
    }
  };

  $("btnClearBox").onclick = () => {
    $("wordsInput").value = "";
    updateStats();
    renderCopyList();
  };

  $("btnDedup").onclick = () => {
    const allSaved = getAllNormalizedWords();
    const seen = new Set();
    const words = getEditorWords();
    const kept = words.filter((w) => {
      const n = normalize(w);
      if (allSaved.has(n) || seen.has(n)) return false;
      seen.add(n);
      return true;
    });
    $("wordsInput").value = kept.join("\n");
    updateStats();
    renderCopyList();
    showToast(`Giữ ${kept.length}/${words.length} mục mới`);
  };

  $("btnViewColl").onclick = () => {
    $("viewCollSearch").value = "";
    renderViewCollModal();
    openModal("viewCollModal");
  };
  $("viewCollSearch").oninput = renderViewCollModal;

  $("btnLoadCollToBox").onclick = () => {
    const bucket = collections[prefs.currentCollection] || {};
    const words = Object.values(bucket).map((m) => m.original).filter(Boolean);
    $("wordsInput").value = words.join("\n");
    updateStats();
    renderCopyList();
    closeModal("viewCollModal");
  };

  $("btnClearCollWords").onclick = () => {
    if (!confirm(`Xóa sạch từ trong bộ [${prefs.currentCollection}]?`)) return;
    collections[prefs.currentCollection] = {};
    saveStorage();
    updateStats();
    renderCopyList();
    renderViewCollModal();
  };

  $("btnOpenAi").onclick = () => {
    $("aiStatus").classList.add("hidden");
    const box = $("aiDedupColls");
    box.innerHTML = "";
    const allChecked = $("aiDedupAll").checked;
    Object.keys(collections).forEach((name) => {
      const lbl = document.createElement("label");
      const cb = document.createElement("input");
      cb.type = "checkbox";
      cb.className = "dedup-coll-cb";
      cb.value = name;
      cb.checked = allChecked || name === prefs.currentCollection;
      cb.onchange = () => {
        const total = document.querySelectorAll(".dedup-coll-cb").length;
        const checked = document.querySelectorAll(".dedup-coll-cb:checked").length;
        $("aiDedupAll").checked = total > 0 && checked === total;
      };
      lbl.appendChild(cb);
      lbl.appendChild(document.createTextNode(`${name} (${Object.keys(collections[name] || {}).length})`));
      box.appendChild(lbl);
    });
    $("aiDedupAll").onchange = () => {
      const state = $("aiDedupAll").checked;
      document.querySelectorAll(".dedup-coll-cb").forEach((cb) => { cb.checked = state; });
    };
    $("aiDedup").onchange = () => {
      $("aiDedupBox").classList.toggle("hidden", !$("aiDedup").checked);
    };
    $("aiDedupBox").classList.toggle("hidden", !$("aiDedup").checked);
    openModal("aiModal");
  };
  $("btnRunAi").onclick = runAiGenerate;

  $("btnOpenBackup").onclick = () => {
    $("backupPasteInput").value = "";
    openModal("backupModal");
  };

  const buildBackupPayload = () => {
    const includeKey = $("backupIncludeKey").checked;
    return {
      elsa_backup_version: 2,
      exported_at: nowVn(),
      collections,
      ipaMap,
      prefs: {
        currentCollection: prefs.currentCollection,
        apiKey: includeKey ? prefs.apiKey : "",
      },
    };
  };

  const applyImportedJson = (rawText) => {
    const data = JSON.parse(rawText);
    if (!data || typeof data !== "object") throw new Error("Invalid JSON");
    const overwrite = $("backupOverwrite").checked;

    // Support both full web backup (v2) and legacy PC collections.json
    const incomingColls = data.elsa_backup_version && data.collections ? data.collections : data;
    if (!incomingColls || typeof incomingColls !== "object") throw new Error("No collections");

    if (overwrite) {
      collections = {};
    }
    Object.entries(incomingColls).forEach(([cName, bucket]) => {
      if (bucket && typeof bucket === "object") {
        collections[cName] = Object.assign(collections[cName] || {}, bucket);
      }
    });

    if (data.ipaMap && typeof data.ipaMap === "object") {
      ipaMap = overwrite ? { ...data.ipaMap } : Object.assign(ipaMap, data.ipaMap);
    }
    if (data.prefs && typeof data.prefs === "object") {
      if (data.prefs.apiKey) prefs.apiKey = data.prefs.apiKey;
      if (data.prefs.currentCollection && collections[data.prefs.currentCollection]) {
        prefs.currentCollection = data.prefs.currentCollection;
      }
    }
    if (!Object.keys(collections).length) collections = { "Mặc định": {} };
    if (!collections[prefs.currentCollection]) {
      prefs.currentCollection = Object.keys(collections)[0];
    }
    $("aiApiKey").value = prefs.apiKey || "";
    saveStorage();
    refreshCollectionsUI();
    renderCopyList();
    closeModal("backupModal");
    showToast("Đã khôi phục dữ liệu thành công!");
  };

  $("btnExportJson").onclick = () => {
    const blob = new Blob([JSON.stringify(buildBackupPayload(), null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `elsa-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
  };

  $("btnCopyBackupText").onclick = async () => {
    const ok = await copyText(JSON.stringify(buildBackupPayload()));
    showToast(ok ? "Đã copy mã sao lưu JSON!" : "Không copy được mã!");
  };

  $("importJsonFile").onchange = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      applyImportedJson(await file.text());
    } catch {
      showToast("File JSON không hợp lệ!");
    } finally {
      e.target.value = "";
    }
  };

  $("btnImportBackupText").onclick = () => {
    const raw = $("backupPasteInput").value.trim();
    if (!raw) return showToast("Hãy dán mã JSON trước!");
    try {
      applyImportedJson(raw);
    } catch {
      showToast("Mã JSON không hợp lệ!");
    }
  };
}

init();
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}
