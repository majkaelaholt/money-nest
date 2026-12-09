const STORAGE_KEY = "moneyNest.v2.113";
const APP_VERSION = "2-351";
const CURRENT_SCHEMA_VERSION = 230;
const UI_PREFS_KEY = `${STORAGE_KEY}.uiPrefs`;

// v2-239: reliably detect iPad/tablet Safari and touch-capable layouts.
const MONEY_NEST_IS_IPAD = /iPad/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const MONEY_NEST_HAS_TOUCH = navigator.maxTouchPoints > 0 || "ontouchstart" in window;
document.documentElement.classList.toggle("money-nest-ipad", MONEY_NEST_IS_IPAD);
document.documentElement.classList.toggle("money-nest-touch", MONEY_NEST_HAS_TOUCH);
function moneyNestIsPhone(){
  return !MONEY_NEST_IS_IPAD && !!window.matchMedia?.("(max-width: 700px)").matches;
}
function moneyNestDefaultView(){
  return moneyNestIsPhone() ? "calendar" : "dashboard";
}
let mobileFutureAccountId = "";
let mobileFutureHorizonDays = 30;

// v2.167: Supabase cloud sync helpers. This stores the full Money Nest JSON as one
// per-user row in public.money_nest_data. RLS should restrict each row to auth.uid().
const CLOUD_CONFIG_KEY = `${STORAGE_KEY}.cloudSync`;
const DEFAULT_SUPABASE_URL = "https://phhfsoodpayvcblobmyn.supabase.co";
const DEFAULT_SUPABASE_KEY = "sb_publishable_A0TLai1FSSYQMCfAd6JNEw_W8TWCkfl";
let cloudClient = null;
let cloudUser = null;
let cloudAutoSaveTimer = null;
let cloudSavingNow = false;

function loadCloudConfig(){
  try{
    const saved = JSON.parse(localStorage.getItem(CLOUD_CONFIG_KEY) || "{}");
    return {
      url: saved.url || DEFAULT_SUPABASE_URL,
      key: saved.key || DEFAULT_SUPABASE_KEY,
      mode: saved.mode || "manual", // manual | auto | off
      lastCloudSave: saved.lastCloudSave || "",
      lastCloudLoad: saved.lastCloudLoad || ""
    };
  } catch(err){
    return {url: DEFAULT_SUPABASE_URL, key: DEFAULT_SUPABASE_KEY, mode:"manual", lastCloudSave:"", lastCloudLoad:""};
  }
}
function saveCloudConfig(patch={}){
  const next = {...loadCloudConfig(), ...patch};
  localStorage.setItem(CLOUD_CONFIG_KEY, JSON.stringify(next));
  return next;
}
function cloudConfigReady(config=loadCloudConfig()){
  return !!(config.url && config.key && String(config.url).startsWith("https://"));
}
function cloudLibReady(){ return !!(window.supabase && typeof window.supabase.createClient === "function"); }
function getCloudClient(){
  const config = loadCloudConfig();
  if(!cloudConfigReady(config)) throw new Error("Add your Supabase project URL and publishable key first.");
  if(!cloudLibReady()) throw new Error("Supabase library did not load. Check your internet connection, then refresh.");
  if(!cloudClient || cloudClient.__moneyNestUrl !== config.url || cloudClient.__moneyNestKey !== config.key){
    cloudClient = window.supabase.createClient(config.url, config.key);
    cloudClient.__moneyNestUrl = config.url;
    cloudClient.__moneyNestKey = config.key;
  }
  return cloudClient;
}
async function getCloudUser(refresh=false){
  if(cloudUser && !refresh) return cloudUser;
  const client = getCloudClient();
  const {data: userData, error} = await client.auth.getUser();
  if(error && !String(error.message || "").toLowerCase().includes("auth session missing")) console.warn("Cloud user check", error);
  cloudUser = userData?.user || null;
  return cloudUser;
}
function fmtCloudTime(iso){
  if(!iso) return "Never";
  try{ return new Date(iso).toLocaleString(); } catch(err){ return iso; }
}
function cloudSummaryLabel(config=loadCloudConfig()){
  if(!moneyNestIsPhone()) return cloudStatusText(config);
  if(config.mode === "off") return "Off";
  if(!cloudConfigReady(config)) return "Setup needed";
  return cloudUser?.email ? (config.mode === "auto" ? "Auto" : "Manual") : "Sign in";
}
function cloudStatusText(config=loadCloudConfig()){
  if(config.mode === "off") return "Off";
  if(!cloudConfigReady(config)) return "Setup needed";
  if(cloudUser?.email) return config.mode === "auto" ? `Auto • ${cloudUser.email}` : `Manual • ${cloudUser.email}`;
  return config.mode === "auto" ? "Auto • not logged in" : "Manual • not logged in";
}
async function renderCloudSyncSettings(){
  const wrap = document.getElementById("cloudSyncPanel");
  const pill = document.getElementById("cloudSyncSummary");
  if(!wrap) return;
  const config = loadCloudConfig();
  const renderLocalPanel = ()=>{
    if(pill) pill.textContent = cloudSummaryLabel(config);
    wrap.innerHTML = `
    <div class="cloud-status-card">
      <div>
        <p class="eyebrow">Status</p>
        <div class="value small-value" id="cloudAuthStatus">${cloudUser?.email ? "Signed in" : "Not signed in"}</div>
        <p class="sub" id="cloudAuthSub">${cloudUser?.email ? cloudUser.email : "Log in before saving/loading cloud data."}</p>
      </div>
      <div>
        <p class="eyebrow">Last cloud save</p>
        <div class="value small-value">${fmtCloudTime(config.lastCloudSave)}</div>
        <p class="sub">Last cloud load: ${fmtCloudTime(config.lastCloudLoad)}</p>
      </div>
    </div>
    <div class="inline-actions cloud-primary-actions">
      <button class="primary small" type="button" onclick="cloudSaveNow()">Save to cloud</button>
      <button class="ghost small" type="button" onclick="cloudLoadNow()">Load from cloud</button>
    </div>
    <details class="cloud-advanced">
      <summary>${cloudUser?.email ? "Connection details & sign-in" : "Log in & connection details"}</summary>
      <div class="cloud-advanced-body">
    <div class="two-col">
      <label>Supabase project URL
        <input id="cloudSupabaseUrl" type="url" value="${escapeAttr(config.url || "")}" placeholder="https://your-project.supabase.co">
      </label>
      <label>Supabase publishable/anon key
        <input id="cloudSupabaseKey" type="password" value="${escapeAttr(config.key || "")}" placeholder="sb_publishable... or anon key">
      </label>
    </div>
    <div class="two-col">
      <label>Cloud sync mode
        <select id="cloudSyncMode">
          <option value="manual" ${config.mode === "manual" ? "selected" : ""}>Manual only</option>
          <option value="auto" ${config.mode === "auto" ? "selected" : ""}>Auto-save after changes</option>
          <option value="off" ${config.mode === "off" ? "selected" : ""}>Off / paused</option>
        </select>
      </label>
      <label>Email
        <input id="cloudEmail" type="email" value="${escapeAttr(cloudUser?.email || "")}" placeholder="you@example.com">
      </label>
    </div>
    <div class="two-col">
      <label>Password
        <input id="cloudPassword" type="password" placeholder="Supabase login password">
      </label>
      <div class="cloud-button-column">
        <button class="ghost small" type="button" onclick="saveCloudSettingsFromForm()">Save cloud settings</button>
        <button class="ghost small" type="button" onclick="toggleCloudKeyVisibility()">Show/hide key</button>
      </div>
    </div>
    <div class="inline-actions cloud-actions">
      <button class="primary small" type="button" onclick="cloudSignUpFromForm()">Create login</button>
      <button class="primary small" type="button" onclick="cloudLoginFromForm()">Log in</button>
      <button class="ghost small" type="button" onclick="cloudLogout()">Log out</button>
    </div>
    <p class="hint"><b>Safety:</b> Manual only is safest while testing. Money Nest warns before saving over newer cloud data or loading an older cloud copy over newer local edits. Keep JSON backups as your emergency save file.</p>
      </div>
    </details>
  `;
  };

  // v2-279: render the usable controls immediately. A slow/blocked Supabase auth
  // check must never leave Cloud Sync looking blank or stuck on the HTML placeholder.
  renderLocalPanel();

  try{ await getCloudUser(true); } catch(err){ cloudUser = null; }
  if(!wrap.isConnected) return;
  if(pill) pill.textContent = cloudSummaryLabel(config);
  const status = document.getElementById("cloudAuthStatus");
  const sub = document.getElementById("cloudAuthSub");
  const email = document.getElementById("cloudEmail");
  if(status) status.textContent = cloudUser?.email ? "Signed in" : "Not signed in";
  if(sub) sub.textContent = cloudUser?.email ? cloudUser.email : "Log in before saving/loading cloud data.";
  // Do not overwrite something the user has already started typing while auth refreshes.
  if(email && cloudUser?.email && !email.value.trim()) email.value = cloudUser.email;
}

window.saveCloudSettingsFromForm = ()=>{
  const old = loadCloudConfig();
  const url = document.getElementById("cloudSupabaseUrl")?.value.trim() || "";
  const key = document.getElementById("cloudSupabaseKey")?.value.trim() || "";
  const mode = document.getElementById("cloudSyncMode")?.value || "manual";
  saveCloudConfig({url, key, mode});
  if(old.url !== url || old.key !== key){ cloudClient = null; cloudUser = null; }
  renderCloudSyncSettings();
  alert(mode === "off" ? "Cloud sync paused." : "Cloud settings saved.");
};
window.toggleCloudKeyVisibility = ()=>{
  const input = document.getElementById("cloudSupabaseKey");
  if(input) input.type = input.type === "password" ? "text" : "password";
};
async function cloudEmailPasswordFromForm(){
  const old = loadCloudConfig();
  const url = document.getElementById("cloudSupabaseUrl")?.value.trim() || "";
  const key = document.getElementById("cloudSupabaseKey")?.value.trim() || "";
  const mode = document.getElementById("cloudSyncMode")?.value || "manual";
  saveCloudConfig({url, key, mode});
  if(old.url !== url || old.key !== key){ cloudClient = null; cloudUser = null; }
  const email = document.getElementById("cloudEmail")?.value.trim();
  const password = document.getElementById("cloudPassword")?.value || "";
  if(!email || !password) throw new Error("Enter your email and password first.");
  return {email, password};
}
window.cloudSignUpFromForm = async()=>{
  try{
    const {email, password} = await cloudEmailPasswordFromForm();
    const client = getCloudClient();
    const {data: authData, error} = await client.auth.signUp({email, password});
    if(error) throw error;
    cloudUser = authData?.user || null;
    await renderCloudSyncSettings();
    alert("Cloud login created. If Supabase asks for email confirmation, check your email before logging in.");
  } catch(err){ alert(`Cloud signup failed: ${err.message || err}`); }
};
window.cloudLoginFromForm = async()=>{
  try{
    const {email, password} = await cloudEmailPasswordFromForm();
    const client = getCloudClient();
    const {data: authData, error} = await client.auth.signInWithPassword({email, password});
    if(error) throw error;
    cloudUser = authData?.user || null;
    await renderCloudSyncSettings();
    alert("Logged in to cloud sync.");
  } catch(err){ alert(`Cloud login failed: ${err.message || err}`); }
};
window.cloudLogout = async()=>{
  try{
    const client = getCloudClient();
    await client.auth.signOut();
    cloudUser = null;
    await renderCloudSyncSettings();
    alert("Logged out of cloud sync.");
  } catch(err){ alert(`Cloud logout failed: ${err.message || err}`); }
};
async function requireCloudUser(){
  const user = await getCloudUser(true);
  if(!user) throw new Error("Log in to cloud sync first.");
  return user;
}
const LOCAL_META_KEY = `${STORAGE_KEY}.localMeta`;
function loadLocalMeta(){
  try{ return JSON.parse(localStorage.getItem(LOCAL_META_KEY) || "{}"); }
  catch(err){ return {}; }
}
function saveLocalMeta(patch={}){
  const next = {...loadLocalMeta(), ...patch};
  try{ localStorage.setItem(LOCAL_META_KEY, JSON.stringify(next)); }
  catch(err){ console.warn("Could not save local Money Nest metadata", err); }
  return next;
}
function touchLocalMoneyNestData(){
  saveLocalMeta({lastLocalChange:new Date().toISOString()});
}
function markCloudSeen(iso){
  if(iso) saveLocalMeta({lastCloudSeen:iso});
}
function isoTimeValue(iso){
  const value = Date.parse(iso || "");
  return Number.isFinite(value) ? value : 0;
}
function newestISO(...values){
  return values.filter(Boolean).sort((a,b)=>isoTimeValue(b)-isoTimeValue(a))[0] || "";
}
function isoIsAfter(a,b){
  return !!a && isoTimeValue(a) > isoTimeValue(b);
}
function latestKnownCloudTimestamp(config=loadCloudConfig()){
  const meta = loadLocalMeta();
  return newestISO(config.lastCloudSave, config.lastCloudLoad, meta.lastCloudSeen);
}
function cloudPayload(){
  // Keep undo history and local-only metadata out of the Supabase data blob.
  // Planning scenarios live inside the real Money Nest root data so they stay
  // backed up/synced, even while Calendar is temporarily rendering a scenario.
  return JSON.parse(JSON.stringify(moneyNestRootData()));
}
async function fetchCloudDataRow(client, user){
  const {data: row, error} = await client.from("money_nest_data").select("data, updated_at").eq("user_id", user.id).maybeSingle();
  if(error) throw error;
  return row;
}
async function confirmCloudOverwriteIfNeeded(client, user, config, {silent=false}={}){
  const row = await fetchCloudDataRow(client, user);
  const knownCloud = latestKnownCloudTimestamp(config);
  if(row?.updated_at && isoIsAfter(row.updated_at, knownCloud)){
    const message = `Cloud data was updated at ${fmtCloudTime(row.updated_at)}, which is newer than this browser last saw (${fmtCloudTime(knownCloud)}). Saving now may overwrite changes from another device. Save to cloud anyway?`;
    if(silent) throw new Error(`Cloud save skipped: the cloud copy is newer (${fmtCloudTime(row.updated_at)}). Load from cloud or save manually after reviewing.`);
    if(!confirm(message)) return false;
  }
  return true;
}
function confirmCloudLoadIfNeeded(row, config){
  const meta = loadLocalMeta();
  const localChange = meta.lastLocalChange || "";
  const knownCloud = latestKnownCloudTimestamp(config);
  let message = `Load cloud data from ${fmtCloudTime(row.updated_at)}? This will replace the data currently in this browser. Export a JSON backup first if you are unsure.`;
  if(localChange && row?.updated_at && isoIsAfter(localChange, row.updated_at)){
    message = `This cloud save looks older than your local edits.

Local edits: ${fmtCloudTime(localChange)}
Cloud save: ${fmtCloudTime(row.updated_at)}

Loading may replace newer local work with older cloud data. Load anyway?`;
  } else if(row?.updated_at && knownCloud && isoIsAfter(knownCloud, row.updated_at)){
    message = `This cloud save looks older than the cloud version this browser last saw.

Last seen cloud: ${fmtCloudTime(knownCloud)}
Selected cloud save: ${fmtCloudTime(row.updated_at)}

Load anyway?`;
  }
  return confirm(message);
}
async function saveDataToCloud({silent=false}={}){
  // Never send the empty starter fallback to cloud after a failed local load.
  // Keep the existing cloud record untouched until the saved browser copy has
  // loaded successfully (or the user explicitly imports/loads a backup).
  if(startupLocalLoadIssue) throw new Error("Cloud save blocked: this session could not load its preserved browser data. Update Money Nest and reload before saving to cloud.");
  if(lastLocalSaveError) throw new Error("Cloud save blocked: a local browser-data save failed. Export a JSON backup and resolve the storage problem first.");
  const config = loadCloudConfig();
  if(config.mode === "off") throw new Error("Cloud sync is paused/off.");
  const user = await requireCloudUser();
  const client = getCloudClient();
  cloudSavingNow = true;
  try{
    const okToSave = await confirmCloudOverwriteIfNeeded(client, user, config, {silent});
    if(!okToSave){ cloudSavingNow = false; return false; }
    const now = new Date().toISOString();
    const {error} = await client.from("money_nest_data").upsert({user_id:user.id, data:cloudPayload(), updated_at:now}, {onConflict:"user_id"});
    if(error) throw error;
    saveCloudConfig({lastCloudSave: now});
    markCloudSeen(now);
    if(!silent){ await renderCloudSyncSettings(); alert("Saved Money Nest data to Supabase."); }
    return true;
  } finally {
    cloudSavingNow = false;
  }
}
window.cloudSaveNow = async()=>{
  try{ await saveDataToCloud(); }
  catch(err){ cloudSavingNow = false; alert(`Cloud save failed: ${err.message || err}`); }
};
window.cloudLoadNow = async()=>{
  const previous={data,rootData,calendarMode,planningScenarioId,startupLocalLoadIssue,currentView};
  let replacedLocal=false;
  try{
    const config = loadCloudConfig();
    if(config.mode === "off") throw new Error("Cloud sync is paused/off.");
    const user = await requireCloudUser();
    const client = getCloudClient();
    const row = await fetchCloudDataRow(client, user);
    if(!row?.data) throw new Error("No cloud backup found yet. Use Save to cloud first.");
    const ok = confirmCloudLoadIfNeeded(row, config);
    if(!ok) return;
    suppressChangeHistory = true;
    data = normalizeData(row.data);
    rootData = data;
    replacedLocal=true;
    invalidateExpandedTransactionsCache();
    calendarMode = "real";
    planningScenarioId = "";
    startupLocalLoadIssue = "";
    repairSplitRecurringSeriesData();
    saveImportedBackupData(data);
    suppressChangeHistory = false;
    saveCloudConfig({lastCloudLoad: new Date().toISOString()});
    markCloudSeen(row.updated_at);
    saveLocalMeta({lastLocalChange: row.updated_at || new Date().toISOString()});
    currentView = moneyNestDefaultView();
    setView(currentView);
    await renderCloudSyncSettings();
    alert("Loaded Money Nest data from Supabase.");
  } catch(err){
    suppressChangeHistory = false;
    if(replacedLocal){
      data=previous.data; rootData=previous.rootData; calendarMode=previous.calendarMode; planningScenarioId=previous.planningScenarioId; startupLocalLoadIssue=previous.startupLocalLoadIssue; currentView=previous.currentView;
      invalidateExpandedTransactionsCache();
    }
    alert(`Cloud load failed: ${err.message || err}`);
  }
};
function maybeQueueCloudAutoSave(){
  const config = loadCloudConfig();
  if(config.mode !== "auto" || cloudSavingNow) return;
  clearTimeout(cloudAutoSaveTimer);
  cloudAutoSaveTimer = setTimeout(async()=>{
    try{ await saveDataToCloud({silent:true}); }
    catch(err){ console.warn("Auto cloud save failed", err); }
  }, 1500);
}



// v2.80: compatibility shim for browsers that do not expose element IDs as global variables.
(function bindDomIdGlobals(){
  const ids = ['accountDetail', 'accountDetailContent', 'accountList', 'accounts', 'addAccountBtn', 'addBillBtn', 'addBudgetBtn', 'addCategoryBtn', 'addDayTransactionBtn', 'addDebtBtn', 'autoPaycheckHint', 'autoPaycheckLabel', 'backupBtn', 'financialPictureBtn', 'extendedFinancialPictureBtn', 'billAccountFilter', 'billCategoryFilter', 'billRecurrenceFilter', 'billSort', 'billTypeFilter', 'bills', 'billsList', 'budgetReview', 'bulkEditCategoriesBtn', 'budgets', 'calendar', 'calendarAccountFilter', 'calendarCategoryHighlight', 'calendarCategoryHighlightDropdown', 'calendarCategoryHighlightBtn', 'calendarCategoryHighlightMenu', 'calendarGrid', 'cancelDayModal', 'cancelSimple', 'cancelTxBtn', 'categoryList', 'clearRecentBtn', 'closeDayModal', 'closeModal', 'closeSimple', 'csvExportBtn', 'csvImportInput', 'ctxDelete', 'ctxDuplicate', 'ctxEdit', 'ctxEndRepeat', 'ctxCreateCardPayment', 'ctxMarkReimbursed', 'ctxToggleCleared', 'ctxUseCardInstead', 'dashboard', 'dayModal', 'dayModalSub', 'dayModalTitle', 'dayModalTransactions', 'debtDetail', 'debtDetailContent', 'debtGroups', 'debtSnapshot', 'debts', 'deleteSimpleBtn', 'deleteTxBtn', 'duplicateTxBtn', 'importInput', 'modalTitle', 'monthLabel', 'nextMonth', 'prevMonth', 'quickAddBtn', 'recentPlacesList', 'recentChangesList', 'undoLastChangeBtn', 'clearChangeHistoryBtn', 'recurrenceDetails', 'repeatIntervalUnitLabel', 'safeSpendList', 'saveTxBtn', 'settings', 'settingsClearAllBtn', 'simpleFields', 'simpleForm', 'simpleModal', 'simpleTitle', 'summaryCards', 'todayBtn', 'transactionForm', 'transactionModal', 'txAccount', 'txAmount', 'txAutoPaycheck', 'txCategory', 'txContextMenu', 'txDate', 'txDebt', 'txDebtAccount', 'txLoanBreakdownWrap', 'txLoanPrincipal', 'txLoanInterest', 'txLoanFees', 'txLoanBreakdownHint', 'txDeleteAll', 'txDeleteOne', 'txDeleteScopeWrap', 'txId', 'txNotes', 'txRepeatInterval', 'txRepeatIntervalUnit', 'txRepeatOrdinal', 'txRepeatRule', 'txRepeatWeekday', 'txSaveScopeHint', 'txSaveScopeWrap', 'txScopeFuture', 'txScopeOne', 'txStatus', 'txTitle', 'txSpendingBucket', 'txTransferTo', 'txType', 'txWeekendHandling', 'upcomingList', 'viewTitle', 'settingsPaycheckCount', 'paycheckProfileList', 'makHourlyRate', 'makHoursPerWorkday', 'makDeductionPercent', 'makFixedDeduction', 'tyHourlyRate', 'tyDefaultHours', 'tyDeductionPercent', 'tyFixedDeduction', 'paycheckHoursWrap', 'txPaycheckHoursOverride', 'billCategoryDropdown', 'billCategoryDropdownBtn', 'billCategoryDropdownMenu'];
  ids.forEach(id=>{
    if(!/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(id)) return;
    try{
      if(!(id in window)){
        Object.defineProperty(window, id, {
          configurable:true,
          get(){ return document.getElementById(id); }
        });
      }
    } catch(err){}
  });
})();


function escapeAttr(v){
  return String(v ?? "").replace(/[&<>"']/g, ch => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch] || ch));
}
function uid(){ return Math.random().toString(36).slice(2,10); }
function money(n){ return (n < 0 ? "-" : "") + "$" + Math.abs(n || 0).toLocaleString(undefined,{minimumFractionDigits:2, maximumFractionDigits:2}); }
function jsString(v){ return JSON.stringify(String(v ?? "")); }
function todayISO(){
  // Use the browser's local date, not UTC. toISOString() can roll the app into tomorrow
  // at night for Mountain/Pacific/etc. time zones.
  const d = new Date();
  return toISO(d);
}
function parseDate(s){ return new Date(s + "T12:00:00"); }
function toISO(d){
  const y = d.getFullYear();
  const m = String(d.getMonth()+1).padStart(2,"0");
  const day = String(d.getDate()).padStart(2,"0");
  return `${y}-${m}-${day}`;
}
function endOfMonth(d){ return new Date(d.getFullYear(), d.getMonth()+1, 0, 12); }
function startOfMonth(d){ return new Date(d.getFullYear(), d.getMonth(), 1, 12); }
function monthlyTargetDay(start, cursor){
  // If a monthly recurrence is set for the 29th/30th/31st and that day
  // does not exist in the current month, use the month's last day.
  return Math.min(start.getDate(), endOfMonth(cursor).getDate());
}
function addMonths(date, n){ const d = new Date(date); d.setMonth(d.getMonth()+n); return d; }
function groupBy(arr,key){ return arr.reduce((m,x)=>((m[x[key]] ||= []).push(x),m),{}); }
function sameDay(a,b){ return toISO(a) === toISO(b); }
function addDays(date,n){ const d = new Date(date); d.setDate(d.getDate()+n); return d; }
function daysBetween(a,b){
  // Count calendar days, not elapsed local-time milliseconds. Crossing a DST
  // boundary can make two local noons 23 or 25 hours apart, which previously
  // broke weekly/biweekly/every-X-days recurrence modulo checks. UTC date parts
  // keep recurrence cadence stable across spring-forward/fall-back changes.
  const start=parseDate(toISO(a));
  const end=parseDate(toISO(b));
  const startUTC=Date.UTC(start.getFullYear(), start.getMonth(), start.getDate());
  const endUTC=Date.UTC(end.getFullYear(), end.getMonth(), end.getDate());
  return Math.round((endUTC-startUTC)/86400000);
}
function monthDiff(a,b){ return (b.getFullYear()-a.getFullYear())*12 + (b.getMonth()-a.getMonth()); }
function nthWeekdayOfMonth(year, month, weekday, ordinal){
  if(Number(ordinal) === -1){
    const d = new Date(year, month + 1, 0, 12);
    while(d.getDay() !== Number(weekday)) d.setDate(d.getDate()-1);
    return d;
  }
  const d = new Date(year, month, 1, 12);
  while(d.getDay() !== Number(weekday)) d.setDate(d.getDate()+1);
  d.setDate(d.getDate() + (Number(ordinal)-1)*7);
  return d.getMonth() === month ? d : null;
}
function recurrenceDescription(tx){
  const r = tx.recurrence || (tx.repeat ? {type:"monthly", interval:1} : {type:"none"});
  if(!r || r.type === "none") return "One-time";
  if(r.type === "weekly") return `Every ${r.interval || 1} week(s) on ${weekdayName(r.weekday ?? parseDate(tx.date).getDay())}`;
  if(r.type === "biweekly") return "Every 2 weeks";
  if(r.type === "monthly-due-offset") return `Monthly, ${Math.max(1, Math.min(31, Number(r.daysBeforeDue || 5)))} calendar day(s) before due day ${parseDate(tx.date).getDate()} (or month-end)`;
  if(r.type === "monthly") return `Monthly on day ${parseDate(tx.date).getDate()} (or last day if shorter month)`;
  if(r.type === "last-day-month") return "Monthly on the last day of the month";
  if(r.type === "yearly") return `Yearly on ${parseDate(tx.date).toLocaleDateString(undefined,{month:"short", day:"numeric"})}`;
  if(r.type === "every-x-days") return `Every ${r.interval || 1} day(s)`;
  if(r.type === "nth-weekday") return `Every ${ordinalName(r.ordinal || 1)} ${weekdayName(r.weekday ?? parseDate(tx.date).getDay())} of the month`;
  return "Repeats";
}
function weekdayName(n){ return ["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"][Number(n)] || "day"; }
function ordinalName(n){ return String(n) === "-1" ? "last" : ({1:"1st",2:"2nd",3:"3rd",4:"4th"}[Number(n)] || `${n}th`); }
function isRecurring(tx){ return tx?.recurrence?.type && tx.recurrence.type !== "none" || tx.repeat; }

function createStarterData(){
  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    settings: {buffer:50},
    accounts: [],
    debts: [],
    budgets: [],
    categories: standardCategories(),
    transactions: []
  };
}

let data;
let rootData = null;
let startupLocalLoadIssue = "";
let calendarMode = "real";
let planningScenarioId = "";
const CHANGE_HISTORY_KEY = `${STORAGE_KEY}.changeHistory`;
// v2-317: Recent Changes is useful, but full-data undo snapshots can be almost as
// large as the finance blob itself. Keep a conservative byte budget so undo
// history can never quietly consume several browser-storage copies of Money Nest.
const CHANGE_HISTORY_MAX_BYTES = Math.floor(2.25 * 1024 * 1024);
const CHANGE_HISTORY_MAX_ITEMS = 5;
let suppressChangeHistory = false;
let lastLocalSaveError = "";

function storageErrorLooksLikeQuota(err){
  const name=String(err?.name||"");
  const message=String(err?.message||"").toLowerCase();
  return name === "QuotaExceededError" || name === "NS_ERROR_DOM_QUOTA_REACHED" || Number(err?.code) === 22 || Number(err?.code) === 1014 || message.includes("quota") || message.includes("storage");
}
function writeStorageVerified(storage,key,raw){
  storage.setItem(key,raw);
  const reread=storage.getItem(key);
  if(reread !== raw) throw new Error(`Browser storage verification failed for ${key}.`);
  return true;
}
function persistPrimaryDataRaw(raw,{storage=localStorage,dataKey=STORAGE_KEY,historyKey=CHANGE_HISTORY_KEY,allowHistoryTrim=true,trackSession=(storage===localStorage)}={}){
  let firstError=null;
  try{
    writeStorageVerified(storage,dataKey,raw);
    if(trackSession) lastLocalSaveError="";
    return {ok:true,recovered:false};
  }catch(err){
    firstError=err;
  }
  if(allowHistoryTrim && storageErrorLooksLikeQuota(firstError)){
    try{ storage.removeItem(historyKey); }catch(err){}
    try{
      writeStorageVerified(storage,dataKey,raw);
      if(trackSession) lastLocalSaveError="";
      return {ok:true,recovered:true};
    }catch(err){ firstError=err; }
  }
  if(trackSession) lastLocalSaveError=firstError?.message || String(firstError || "Local save failed");
  throw firstError || new Error("Local save failed.");
}
function storageTextBytes(value){
  const raw=String(value ?? "");
  const utf16Estimate=raw.length*2;
  try{ return typeof Blob === "function" ? Math.max(new Blob([raw]).size,utf16Estimate) : utf16Estimate; }
  catch(err){ return utf16Estimate; }
}
function moneyNestLocalStorageSnapshot(storage=localStorage){
  const entries=[];
  let totalBytes=0;
  let historyBytes=0;
  try{
    for(let i=0;i<storage.length;i++){
      const key=storage.key(i);
      if(!key || (key!==STORAGE_KEY && !key.startsWith(`${STORAGE_KEY}.`))) continue;
      const value=storage.getItem(key) || "";
      const bytes=storageTextBytes(key)+storageTextBytes(value);
      entries.push({key,bytes});
      totalBytes+=bytes;
      if(key===CHANGE_HISTORY_KEY) historyBytes=bytes;
    }
  }catch(err){
    return {entries,totalBytes,historyBytes,error:err?.message||String(err)};
  }
  return {entries,totalBytes,historyBytes,error:""};
}
let currentView = "dashboard";
let selectedAccountId = null;
let selectedDebtId = null;
let accountDetailSortInitialized = false;
let ledgerFiltersOpen = false;
let accountReorderMode = false;

const defaultUiPrefs = {
  calendarFilter: "all",
  calendarHighlightCategories: ["all"],
  calendarMode: "real",
  planningScenarioId: "",
  billFilters: { account:"all", categories:["all"], type:"all", recurrence:"all", sort:"date" },
  transactionFilters: { status:"all", category:"all", type:"all", sort:"date-asc", dateRange:"upcoming-90", customStart:"", customEnd:"", search:"" },
  transactionFilterDefaults: { status:"all", category:"all", type:"all", sort:"date-asc", dateRange:"upcoming-90" },
  accountDetailMode: "bank",
  accountForecastRange: "next-90",
  accountForecastCustomStart: "",
  accountForecastCustomEnd: ""
};
const allowedAccountForecastRanges = new Set(["this-month", "next-paycheck", "next-30", "next-60", "next-90", "custom"]);
function cleanAccountForecastRange(range){
  if(range === "today-forward") return "next-90";
  return allowedAccountForecastRanges.has(range) ? range : "next-90";
}
function cloneUiPrefs(obj){ return JSON.parse(JSON.stringify(obj)); }
function loadUiPrefs(){
  try{
    const saved = JSON.parse(localStorage.getItem(UI_PREFS_KEY) || "{}");
    const prefs = cloneUiPrefs(defaultUiPrefs);
    if(saved.calendarFilter) prefs.calendarFilter = saved.calendarFilter;
    if(Array.isArray(saved.calendarHighlightCategories) && saved.calendarHighlightCategories.length) prefs.calendarHighlightCategories = saved.calendarHighlightCategories;
    if(["real","planning"].includes(saved.calendarMode)) prefs.calendarMode = saved.calendarMode;
    if(saved.planningScenarioId) prefs.planningScenarioId = saved.planningScenarioId;
    if(saved.billFilters) prefs.billFilters = {...prefs.billFilters, ...saved.billFilters};
    if(Array.isArray(saved.billFilters?.categories)) prefs.billFilters.categories = saved.billFilters.categories;
    if(saved.transactionFilters) prefs.transactionFilters = {...prefs.transactionFilters, ...saved.transactionFilters};
    if(saved.transactionFilterDefaults) prefs.transactionFilterDefaults = {...prefs.transactionFilterDefaults, ...saved.transactionFilterDefaults};
    if(saved.accountDetailMode) prefs.accountDetailMode = saved.accountDetailMode;
    if(saved.accountForecastRange) prefs.accountForecastRange = cleanAccountForecastRange(saved.accountForecastRange);
    if(saved.accountForecastCustomStart) prefs.accountForecastCustomStart = saved.accountForecastCustomStart;
    if(saved.accountForecastCustomEnd) prefs.accountForecastCustomEnd = saved.accountForecastCustomEnd;
    return prefs;
  } catch(err){
    console.warn("Could not load Money Nest UI preferences", err);
    return cloneUiPrefs(defaultUiPrefs);
  }
}
function saveUiPrefs(){
  try{
    localStorage.setItem(UI_PREFS_KEY, JSON.stringify({
      calendarFilter,
      calendarHighlightCategories,
      calendarMode,
      planningScenarioId,
      billFilters,
      transactionFilters: {...transactionFilters, search:""},
      transactionFilterDefaults,
      accountDetailMode,
      accountForecastRange,
      accountForecastCustomStart,
      accountForecastCustomEnd
    }));
  } catch(err){
    console.warn("Could not save Money Nest UI preferences", err);
  }
}
const uiPrefs = loadUiPrefs();
let accountDetailMode = uiPrefs.accountDetailMode || "bank";
let accountForecastRange = cleanAccountForecastRange(uiPrefs.accountForecastRange || "next-90");
let accountForecastCustomStart = uiPrefs.accountForecastCustomStart || "";
let accountForecastCustomEnd = uiPrefs.accountForecastCustomEnd || "";
let accountBackTarget = "accounts";
let selectedDayISO = null;
let calendarDate = parseDate(todayISO());
let calendarFilter = uiPrefs.calendarFilter || "all";
let calendarHighlightCategories = Array.isArray(uiPrefs.calendarHighlightCategories) ? uiPrefs.calendarHighlightCategories : ["all"];
calendarMode = ["real","planning"].includes(uiPrefs.calendarMode) ? uiPrefs.calendarMode : "real";
planningScenarioId = uiPrefs.planningScenarioId || "";
let recentPlaces = [];
let suppressRecentTracking = false;
loadRecentPlaces();
let billFilters = {...defaultUiPrefs.billFilters, ...(uiPrefs.billFilters || {})};
if(!Array.isArray(billFilters.categories)) billFilters.categories = [billFilters.category || "all"];
let billHealthReviewOnly = false;
const POSSIBLE_RECURRING_DISMISSALS_KEY = `${STORAGE_KEY}.possibleRecurringDismissals`;
let transactionFilterDefaults = {...defaultUiPrefs.transactionFilterDefaults, ...(uiPrefs.transactionFilterDefaults || {})};
let transactionFilters = {...defaultUiPrefs.transactionFilters, ...(uiPrefs.transactionFilters || {})};
let budgetReviewMonth = todayISO().slice(0,7);
let budgetReviewAccountIds = [];
let budgetReviewIncludeRecurringBills = true;
let budgetReviewMode = "all";


function standardCategories(){
  return [
    {id:"income", name:"Income", emoji:"💰", color:"#31d136"},
    {id:"paycheck", name:"Paycheck", emoji:"💵", color:"#19b51f"},
    {id:"transfer", name:"Transfer", emoji:"↔️", color:"#b28d4a"},
    {id:"unassigned", name:"Unassigned", emoji:"▫️", color:"#111111"},
    {id:"banking", name:"Banking", emoji:"🏦", color:"#9b9b9b"},
    {id:"car", name:"Car", emoji:"🚗", color:"#5469b8"},
    {id:"credit-card-payment", name:"Credit Card Payment", emoji:"💳", color:"#ff1717"},
    {id:"entertainment", name:"Entertainment", emoji:"🎬", color:"#f0bc12"},
    {id:"food", name:"Food", emoji:"🍔", color:"#fff86a"},
    {id:"gas", name:"Gas", emoji:"⛽", color:"#6f99e8"},
    {id:"gifts", name:"Gifts", emoji:"🎁", color:"#b59b3b"},
    {id:"groceries", name:"Groceries", emoji:"🛒", color:"#e4f227"},
    {id:"household", name:"Household", emoji:"🏠", color:"#efe6a8"},
    {id:"insurance", name:"Insurance", emoji:"🛡️", color:"#12a9e6"},
    {id:"klarna", name:"Klarna", emoji:"💗", color:"#f6a7b8"},
    {id:"loan-payment", name:"Loan Payment", emoji:"📄", color:"#ee6d6d"},
    {id:"mak-spending", name:"Mak Spending", emoji:"🛍️", color:"#ffa94d"},
    {id:"medical", name:"Medical", emoji:"🩺", color:"#8936ff"},
    {id:"new-house", name:"New House", emoji:"🏡", color:"#ec14d4"},
    {id:"phone", name:"Phone", emoji:"📱", color:"#1246ff"},
    {id:"rent", name:"Rent", emoji:"🏘️", color:"#2d21ef"},
    {id:"savings", name:"Savings", emoji:"🌱", color:"#218f50"},
    {id:"shopping", name:"Shopping", emoji:"🛒", color:"#ffd1a1"},
    {id:"subscription", name:"Subscription", emoji:"🔁", color:"#f2de83"},
    {id:"ty-spending", name:"Ty Spending", emoji:"🧢", color:"#c59427"},
    {id:"utilities", name:"Utilities", emoji:"💡", color:"#4f77c8"}
  ];
}


// v2-216: app-wide color palettes with stable category roles and optional overrides.
const MONEY_NEST_PALETTES = {
  legacy:{name:"Original", app:{bg:"#f5efe6",panel:"#fffaf3",panelSecondary:"#f8efe2",panel2:"#f1e3d0",ink:"#2e2a24",muted:"#766b5d",line:"#dfd0bd",accent:"#8c6f4d",accent2:"#b7835a"},roles:{light1:"#f4d9b8",light2:"#d9e6b8",medium1:"#91b8b3",medium2:"#8fa7cf",dark1:"#c97755",dark2:"#805c8f",accent1:"#d5ad3f",accent2:"#6b8d59"}},
  rose:{name:"Pink & purple", app:{bg:"#fff1f7",panel:"#fff9fc",panelSecondary:"#faeaf4",panel2:"#f5dceb",ink:"#3b2534",muted:"#806174",line:"#edc7db",accent:"#a84f7e",accent2:"#8660ad"},roles:{light1:"#f9dce8",light2:"#ead9f7",medium1:"#efa7c5",medium2:"#c6a0e8",dark1:"#d45f91",dark2:"#8252a8",accent1:"#f08aae",accent2:"#68408f"}},
  red:{name:"Red, orange & gold", app:{bg:"#fff3ee",panel:"#fffaf7",panelSecondary:"#fcece5",panel2:"#f9dfd3",ink:"#412820",muted:"#82665b",line:"#eccbbd",accent:"#b84d3f",accent2:"#d47a2f"},roles:{light1:"#f8ddd2",light2:"#f7e7b8",medium1:"#f4a37f",medium2:"#e9b64f",dark1:"#d75b48",dark2:"#a83d32",accent1:"#ee7f38",accent2:"#bd7b20"}},
  blue:{name:"Blue, teal & indigo", app:{bg:"#eef6fb",panel:"#f8fcff",panelSecondary:"#eaf4f9",panel2:"#dcecf4",ink:"#223442",muted:"#607687",line:"#c5dce8",accent:"#397ca3",accent2:"#4474b8"},roles:{light1:"#d9edf8",light2:"#d4f0ed",medium1:"#83c5d8",medium2:"#7da9e6",dark1:"#347fa5",dark2:"#465aa8",accent1:"#45a7a2",accent2:"#2e4f86"}},
  green:{name:"Green, teal & yellow", app:{bg:"#f1f7ef",panel:"#fbfdf9",panelSecondary:"#eef5e9",panel2:"#e1edd8",ink:"#29382a",muted:"#667766",line:"#cadcc5",accent:"#5d8659",accent2:"#4f9a85"},roles:{light1:"#e3efd6",light2:"#f1edbd",medium1:"#a8cf8d",medium2:"#83c9b2",dark1:"#5d9458",dark2:"#397767",accent1:"#c5b843",accent2:"#2f6047"}},
  purple:{name:"Purple, blue & berry", app:{bg:"#f6f1fb",panel:"#fcf9ff",panelSecondary:"#f3ebf9",panel2:"#e9ddf3",ink:"#35283e",muted:"#78677f",line:"#ddcae9",accent:"#76558f",accent2:"#795ea8"},roles:{light1:"#eadcf3",light2:"#dce4fa",medium1:"#c49bd8",medium2:"#8fa9e3",dark1:"#82549a",dark2:"#554d9d",accent1:"#c3619b",accent2:"#49356d"}},
  neutral:{name:"Warm earth tones",app:{bg:"#f5efe6",panel:"#fffaf3",panelSecondary:"#f7ede1",panel2:"#eee0cf",ink:"#2e2a24",muted:"#766b5d",line:"#dfd0bd",accent:"#806548",accent2:"#a46f4c"},roles:{light1:"#eee1d2",light2:"#e3e1bd",medium1:"#c8aa89",medium2:"#a7ad82",dark1:"#a86848",dark2:"#624830",accent1:"#b58b45",accent2:"#6f7650"}}
};
// v2-349: Align built-in APP theme presets to the lightness and saturation
// of Mak's saved Custom theme (Nov 11 reference), preserving each preset's
// original hue per role. This does not change the Custom palette or any of
// the eight transaction-category role colors.
const MONEY_NEST_CUSTOM_SHADE_REFERENCE=Object.freeze({
  bg:"#f6e7da", panel:"#f9efe6", panelSecondary:"#f6e7da", panel2:"#fbf5ef",
  ink:"#2e2a24", muted:"#766b5d", line:"#cec1b1",
  accent:"#937c62", accent2:"#d7ae8e"
});
const MONEY_NEST_ORIGINAL_THEME_APP_DEFAULTS=Object.fromEntries(
  Object.entries(MONEY_NEST_PALETTES).filter(([id])=>id!=="legacy")
    .map(([id,palette])=>[id,{...palette.app}])
);
function matchMoneyNestCustomShading(presetApp){
  const matching={...presetApp};
  for(const [key,referenceColor] of Object.entries(MONEY_NEST_CUSTOM_SHADE_REFERENCE)){
    const color=presetApp[key];
    if(!color) continue;
    const originalHue=paletteHexToHsl(color)[0];
    const [,saturation,lightness]=paletteHexToHsl(referenceColor);
    matching[key]=paletteHslToHex(originalHue,saturation,lightness);
  }
  return matching;
}
for(const [id,preset] of Object.entries(MONEY_NEST_PALETTES)){
  if(id!=="legacy")preset.app=matchMoneyNestCustomShading(preset.app);
}
function blendPaletteHex(a,b,ratio=.5){
  const parse=value=>{
    const m=String(value||"").trim().match(/^#([0-9a-f]{6})$/i);
    if(!m) return null;
    const n=parseInt(m[1],16);
    return [(n>>16)&255,(n>>8)&255,n&255];
  };
  const left=parse(a),right=parse(b);
  if(!left||!right) return b||a||"#f8efe2";
  const t=Math.max(0,Math.min(1,Number(ratio)||0));
  const mixed=left.map((v,i)=>Math.round(v+(right[i]-v)*t));
  return `#${mixed.map(v=>v.toString(16).padStart(2,"0")).join("")}`;
}
function paletteSecondaryPanelColor(app={}){
  return app.panelSecondary || blendPaletteHex(app.panel||MONEY_NEST_PALETTES.legacy.app.panel,app.panel2||MONEY_NEST_PALETTES.legacy.app.panel2,.5);
}
const CATEGORY_PALETTE_ROLES=["light1","light2","medium1","medium2","dark1","dark2","accent1","accent2"];
// v2-343: A separately saved category palette can keep the eight existing
// semantic role colors independent of the app's background/panel/theme colors.
// Hue edits change only H in HSL, preserving each role's saturation/lightness.
function normalizedCategoryPalette(a={}){
  const saved=a.categoryPalette;
  return saved && saved.mode==="independent" && saved.roles && typeof saved.roles==="object" ? saved : null;
}
function categoryPaletteIsIndependent(a=data?.settings?.appearance||{}){
  return !!normalizedCategoryPalette(a);
}
function categoryPaletteRoleColors(){
  const a=data?.settings?.appearance||{};
  return categoryPaletteIsIndependent(a) ? a.categoryPalette.roles : (activePalette()?.roles||MONEY_NEST_PALETTES.legacy.roles);
}
function paletteHexToHsl(hex){
  const m=String(hex||"").match(/^#([0-9a-f]{6})$/i);
  if(!m) return [0,0,50];
  const n=parseInt(m[1],16), rgb=[(n>>16&255)/255,(n>>8&255)/255,(n&255)/255];
  const max=Math.max(...rgb),min=Math.min(...rgb),d=max-min;
  let h=0,s=0,l=(max+min)/2;
  if(d){
    s=d/(1-Math.abs(2*l-1));
    switch(max){
      case rgb[0]:h=((rgb[1]-rgb[2])/d)%6;break;
      case rgb[1]:h=(rgb[2]-rgb[0])/d+2;break;
      default:h=(rgb[0]-rgb[1])/d+4;
    }
    h=(h*60+360)%360;
  }
  return [h,s*100,l*100];
}
function paletteHslToHex(h,s,l){
  const hue=((Number(h)%360)+360)%360, sat=Math.max(0,Math.min(100,Number(s)))/100,
    light=Math.max(0,Math.min(100,Number(l)))/100;
  const chroma=(1-Math.abs(2*light-1))*sat, x=chroma*(1-Math.abs((hue/60)%2-1)), m=light-chroma/2;
  const [r,g,b]=hue<60?[chroma,x,0]:hue<120?[x,chroma,0]:hue<180?[0,chroma,x]:hue<240?[0,x,chroma]:hue<300?[x,0,chroma]:[chroma,0,x];
  return `#${[r,g,b].map(v=>Math.round((v+m)*255).toString(16).padStart(2,"0")).join("")}`;
}
function paletteHueRotate(hex,degrees){
  const [h,s,l]=paletteHexToHsl(hex);
  return paletteHslToHex(h+Number(degrees||0),s,l);
}
function paletteHueReplace(hex,hue){
  const [,s,l]=paletteHexToHsl(hex);
  return paletteHslToHex(Number(hue),s,l);
}
// v2-345: Rainbow hue names and hue-family previews use the same HSL math as
// the saved color pickers. No palette data is changed until its Save action.
function paletteHueName(hue){
  const h=((Number(hue)%360)+360)%360;
  if(h<12 || h>=349) return "Red";
  if(h<38) return "Orange";
  if(h<66) return "Yellow";
  if(h<95) return "Lime";
  if(h<154) return "Green";
  if(h<185) return "Teal";
  if(h<205) return "Cyan";
  if(h<249) return "Blue";
  if(h<274) return "Indigo";
  if(h<306) return "Purple";
  if(h<333) return "Pink";
  return "Rose";
}
function paletteHueRotateGroup(colors,change){
  return Object.fromEntries(Object.entries(colors||{}).map(([key,hex])=>[key,paletteHueRotate(hex,change)]));
}
function currentCategoryRoleLabels(){
  const a=data?.settings?.appearance||{};
  return categoryPaletteIsIndependent(a) ? (a.categoryPalette.labels||{}) : (a.paletteRoleLabels?.[a.paletteId]||{});
}
function defaultCategoryPaletteRole(category={}){
  const id=String(category.id||"").toLowerCase();
  const light1=["rent","utilities","phone","insurance","subscription","household","medical","loan-payment","credit-card-payment"];
  const light2=["groceries","gas","car","savings","klarna"];
  const dark1=["shopping","mak-spending","ty-spending","entertainment","food","gifts"];
  if(light1.includes(id)) return "light1";
  if(light2.includes(id)) return "light2";
  if(dark1.includes(id)) return "dark1";
  if(["income","paycheck"].includes(id)) return "accent1";
  if(["banking","transfer","unassigned"].includes(id)) return "medium1";
  const idx=Math.abs([...id].reduce((n,ch)=>n+ch.charCodeAt(0),0))%CATEGORY_PALETTE_ROLES.length;
  return CATEGORY_PALETTE_ROLES[idx];
}
function normalizePaletteSettings(d){
  d.settings ||= {}; d.settings.appearance ||= {}; d.settings.appearance.paletteRoleLabels ||= {};

  d.settings ||= {};
  d.settings.appearance ||= {};
  const a=d.settings.appearance;
  const originalCustomDefault = JSON.parse(JSON.stringify(MONEY_NEST_PALETTES.legacy));
  originalCustomDefault.name = "Custom";
  // v2-222: Original is now the editable Custom preset. Existing Original selections migrate safely.
  if(!a.paletteId || a.paletteId === "legacy"){
    a.paletteId = "custom";
    a.customPalette = originalCustomDefault;
  }else if(!MONEY_NEST_PALETTES[a.paletteId] && a.paletteId!=="custom"){
    a.paletteId="custom";
    a.customPalette ||= originalCustomDefault;
  }
  // Older builds pre-filled an unused Custom preset with Rose. Replace that hidden default,
  // while preserving a Custom palette the user is actively using or has edited.
  if(!a.customPalette || (a.paletteId!=="custom" && !a.customPaletteOriginalV222)){
    a.customPalette = originalCustomDefault;
  }
  a.customPaletteOriginalV222 = true;
  a.customPalette.name="Custom";
  a.paletteOverrides ||= {};
  a.themeWallpapers ||= {}; // v2-347: optional, per-theme image/blur/overlay/panel opacity
  // v2-258: optional per-palette user reset baselines. Missing values safely fall back to built-ins.
  a.paletteResetDefaults ||= {};
  (d.categories||[]).forEach(c=>{
    c.legacyColor ||= c.color || "#8c6f4d";
    c.paletteRole ||= defaultCategoryPaletteRole(c);
    c.customColorOverride = c.customColorOverride === true || String(c.customColorOverride).toLowerCase()==="true";
    c.customColor ||= c.customColorOverride ? (c.color||c.legacyColor) : "";
  });
}
function paletteForId(id){
  const a=data?.settings?.appearance||{};
  if(id==="custom") return a.customPalette || {...JSON.parse(JSON.stringify(MONEY_NEST_PALETTES.legacy)),name:"Custom"};
  const base=MONEY_NEST_PALETTES[id]||MONEY_NEST_PALETTES.legacy;
  const override=a.paletteOverrides?.[id];
  if(!override) return base;
  const overrideApp=override.app||{};
  const mergedApp={...base.app,...overrideApp};
  if(!Object.prototype.hasOwnProperty.call(overrideApp,"panelSecondary") && (overrideApp.panel || overrideApp.panel2)){
    mergedApp.panelSecondary=blendPaletteHex(mergedApp.panel,mergedApp.panel2,.5);
  }
  return {name:base.name, app:mergedApp, roles:{...base.roles,...(override.roles||{})}};
}
function activePalette(){
  const a=data?.settings?.appearance||{};
  return paletteForId(a.paletteId||"custom");
}
// Only app-theme edits should put an "Adjusted" badge on an app preset.
// An override may remain after Reset because its category role colors are intentionally
// preserved. Compare the nine actual app colors to this preset's reset baseline instead.
const APP_PALETTE_COLOR_KEYS=["bg","panel","panelSecondary","panel2","ink","muted","line","accent","accent2"];
function appPaletteIsAdjusted(id){
  if(id==="custom") return false;
  const current=paletteSnapshot(paletteForId(id)), baseline=paletteResetDefaultForId(id);
  return APP_PALETTE_COLOR_KEYS.some(key=>String(current.app[key]||"").toLowerCase()!==String(baseline.app[key]||"").toLowerCase());
}
function effectiveCategoryColor(c){
  if(!c) return "#8c6f4d";
  if(c.customColorOverride && c.customColor) return c.customColor;
  const a=data?.settings?.appearance||{};
  if(!categoryPaletteIsIndependent(a) && (a.paletteId||"legacy")==="legacy" && !a.paletteOverrides?.legacy) return c.legacyColor||c.color||"#8c6f4d";
  return categoryPaletteRoleColors()[c.paletteRole] || c.legacyColor || c.color || "#8c6f4d";
}
function syncPaletteCategoryColors(){(data.categories||[]).forEach(c=>{c.color=effectiveCategoryColor(c);});}
function applyMoneyNestPalette(){
  if(!data) return;
  normalizePaletteSettings(data); syncPaletteCategoryColors();
  const p=activePalette()||MONEY_NEST_PALETTES.legacy, app=p.app||MONEY_NEST_PALETTES.legacy.app, root=document.documentElement;
  const secondaryPanel=paletteSecondaryPanelColor(app);
  const vars={"--bg":app.bg,"--panel":app.panel,"--panel-secondary":secondaryPanel,"--panel-2":app.panel2,"--soft-panel":app.panel2,"--ink":app.ink,"--muted":app.muted,"--line":app.line,"--accent":app.accent,"--accent-2":app.accent2,"--accent-soft":app.panel2};
  Object.entries(vars).forEach(([k,v])=>v&&root.style.setProperty(k,v));
  const pageBgStart=blendPaletteHex(app.bg||MONEY_NEST_PALETTES.legacy.app.bg,"#ffffff",.10);
  document.body.style.background=`linear-gradient(135deg, ${pageBgStart}, ${app.bg||MONEY_NEST_PALETTES.legacy.app.bg})`;
  applyThemeBackground();
}
const DEFAULT_PALETTE_ROLE_LABELS={light1:"Bills",light2:"Essentials",medium1:"Everyday 1",medium2:"Everyday 2",dark1:"Flexible spending",dark2:"Flexible 2",accent1:"Accent 1",accent2:"Accent 2"};
function paletteRoleLabel(role,paletteId=data?.settings?.appearance?.paletteId){
  const labels=currentCategoryRoleLabels();
  const name=labels[role]||DEFAULT_PALETTE_ROLE_LABELS[role]||role;
  const slot=({light1:"Light 1",light2:"Light 2",medium1:"Medium 1",medium2:"Medium 2",dark1:"Dark 1",dark2:"Dark 2",accent1:"Accent 1",accent2:"Accent 2"})[role]||role;
  return `${slot} • ${name}`;
}
function paletteSnapshot(p,name){
  const fallback=MONEY_NEST_PALETTES.legacy;
  const suppliedApp=p?.app||{};
  const app={...fallback.app,...suppliedApp};
  if(!Object.prototype.hasOwnProperty.call(suppliedApp,"panelSecondary")){
    app.panelSecondary=blendPaletteHex(app.panel,app.panel2,.5);
  }
  return {
    name:name||p?.name||"Palette",
    roles:{...fallback.roles,...(p?.roles||{})},
    app
  };
}
function builtInPaletteResetDefault(id){
  if(id==="custom") return paletteSnapshot(MONEY_NEST_PALETTES.legacy,"Custom");
  const base=MONEY_NEST_PALETTES[id]||MONEY_NEST_PALETTES.legacy;
  return paletteSnapshot(base,base.name||"Palette");
}
function paletteResetDefaultForId(id){
  const a=data?.settings?.appearance||{};
  const saved=a.paletteResetDefaults?.[id];
  return saved ? paletteSnapshot(saved,id==="custom"?"Custom":(MONEY_NEST_PALETTES[id]?.name||saved.name||"Palette")) : builtInPaletteResetDefault(id);
}
// v2-347: Photo backgrounds are opt-in and per app preset. Bundled collage stays
// a static site asset (not duplicated inside cloud/JSON). Personal uploads are
// downsampled and encoded in the backup so they can follow the user to another device.
const MONEY_NEST_COLLAGE_PATH="backgrounds/mak-collage.webp";
const THEME_BACKGROUND_DEFAULTS=Object.freeze({source:"none",imageData:"",blur:7,overlay:38,panelOpacity:94,calendarOpacity:88});
function clampThemeBackgroundNumber(value,low,high,fallback){
  const num=Number(value);
  return Number.isFinite(num)?Math.min(high,Math.max(low,num)):fallback;
}
function validThemeBackgroundImage(src){
  return typeof src==="string" && src.length<=370000 && /^data:image\/(?:webp|jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(src);
}
function normalizedThemeBackground(settings){
  const saved=settings && typeof settings==="object"?settings:{};
  const source=["none","collage","upload"].includes(saved.source)?saved.source:"none";
  const imageData=validThemeBackgroundImage(saved.imageData)?saved.imageData:"";
  return {
    source:source==="upload" && !imageData?"none":source,
    imageData:source==="upload"?imageData:"",
    blur:clampThemeBackgroundNumber(saved.blur,0,25,THEME_BACKGROUND_DEFAULTS.blur),
    overlay:clampThemeBackgroundNumber(saved.overlay,0,85,THEME_BACKGROUND_DEFAULTS.overlay),
    panelOpacity:clampThemeBackgroundNumber(saved.panelOpacity,60,100,THEME_BACKGROUND_DEFAULTS.panelOpacity),
    calendarOpacity:clampThemeBackgroundNumber(saved.calendarOpacity,55,100,THEME_BACKGROUND_DEFAULTS.calendarOpacity)
  };
}
function themeBackgroundForId(id=data?.settings?.appearance?.paletteId){
  return normalizedThemeBackground(data?.settings?.appearance?.themeWallpapers?.[id]);
}
function themeBackgroundImageUrl(settings){
  if(settings.source==="collage")return MONEY_NEST_COLLAGE_PATH;
  if(settings.source==="upload" && validThemeBackgroundImage(settings.imageData))return settings.imageData;
  return "";
}
function ensureThemeBackgroundLayer(){
  if(!document.body)return null;
  let layer=document.getElementById("moneyNestThemeWallpaper");
  if(!layer){
    layer=document.createElement("div");layer.id="moneyNestThemeWallpaper";
    layer.className="money-nest-theme-wallpaper";
    layer.setAttribute("aria-hidden","true");
    layer.innerHTML='<div class="money-nest-wallpaper-photo"></div><div class="money-nest-wallpaper-overlay"></div>';
    document.body.insertBefore(layer,document.body.firstChild);
  }
  return layer;
}
function applyThemeBackground(settings=themeBackgroundForId()){
  if(!document.body)return;
  const layer=ensureThemeBackgroundLayer(), imageUrl=themeBackgroundImageUrl(settings);
  document.body.classList.toggle("money-nest-image-bg",!!imageUrl);
  layer.hidden=!imageUrl;
  const photo=layer.querySelector(".money-nest-wallpaper-photo");
  photo.style.backgroundImage=imageUrl?`url("${imageUrl}")`:"none";
  document.documentElement.style.setProperty("--mn-wallpaper-blur",`${settings.blur}px`);
  document.documentElement.style.setProperty("--mn-wallpaper-overlay",`${settings.overlay}%`);
  document.documentElement.style.setProperty("--mn-panel-opacity",`${settings.panelOpacity}%`);
  document.documentElement.style.setProperty("--mn-calendar-opacity",`${settings.calendarOpacity}%`);
  document.documentElement.style.setProperty("--mn-calendar-header-opacity",`${Math.min(100,settings.calendarOpacity+6)}%`);
}
let themeBackgroundDraft=null;
let themeBackgroundDraftTheme="";
function readThemeBackgroundEditor(){
  const id=data?.settings?.appearance?.paletteId;
  const old=themeBackgroundDraft && themeBackgroundDraftTheme===id ? themeBackgroundDraft : themeBackgroundForId(id);
  const source=document.getElementById("themeBackgroundSource")?.value || old.source;
  return normalizedThemeBackground({
    ...old,source,
    blur:document.getElementById("themeBackgroundBlur")?.value??old.blur,
    overlay:document.getElementById("themeBackgroundOverlay")?.value??old.overlay,
    panelOpacity:document.getElementById("themeBackgroundPanelOpacity")?.value??old.panelOpacity,
    calendarOpacity:document.getElementById("themeBackgroundCalendarOpacity")?.value??old.calendarOpacity
  });
}
function renderThemeBackgroundEditorPreview(settings){
  const box=document.getElementById("themeBackgroundSample");
  if(box){
    const img=box.querySelector(".theme-background-sample-image");
    const veil=box.querySelector(".theme-background-sample-overlay");
    const mock=box.querySelector(".theme-background-sample-panel");
    const url=themeBackgroundImageUrl(settings);
    box.classList.toggle("has-image",!!url);
    img.style.backgroundImage=url?`url("${url}")`:"none";
    img.style.filter=`blur(${Math.min(8,settings.blur/3)}px)`;
    veil.style.background=`color-mix(in srgb,var(--bg) ${settings.overlay}%,transparent)`;
    mock.style.background=`color-mix(in srgb,var(--panel) ${settings.panelOpacity}%,transparent)`;
  }
  for(const [id,val,suffix] of [["themeBackgroundBlurValue",settings.blur,"px"],["themeBackgroundOverlayValue",settings.overlay,"%"],["themeBackgroundPanelOpacityValue",settings.panelOpacity,"%"],["themeBackgroundCalendarOpacityValue",settings.calendarOpacity,"%"]]){
    const el=document.getElementById(id);if(el)el.textContent=`${val}${suffix}`;
  }
  const uploadNotice=document.getElementById("themeBackgroundUploadNotice");
  if(uploadNotice)uploadNotice.textContent=settings.source==="upload"?"Custom image ready to save with this theme.":settings.source==="collage"?"Included collage (no extra backup storage).":"Solid color background; no image used.";
}
window.previewThemeBackgroundEditor=()=>{
  const id=data?.settings?.appearance?.paletteId;
  themeBackgroundDraft=readThemeBackgroundEditor();themeBackgroundDraftTheme=id;
  renderThemeBackgroundEditorPreview(themeBackgroundDraft);
  applyThemeBackground(themeBackgroundDraft);
};
window.uploadThemeBackgroundImage=async(input)=>{
  const file=input?.files?.[0];if(!file)return;
  const id=data?.settings?.appearance?.paletteId;
  if(!file.type.startsWith("image/") || file.size>15*1024*1024){
    alert("Choose an image smaller than 15 MB (JPEG, PNG or WebP work best).");input.value="";return;
  }
  const image=new Image(), objectUrl=URL.createObjectURL(file);
  try{
    await new Promise((resolve,reject)=>{image.onload=resolve;image.onerror=()=>reject(new Error("This image format could not be opened by your browser."));image.src=objectUrl;});
    if(data?.settings?.appearance?.paletteId!==id)return; // Theme changed during upload.
    const canvas=document.createElement("canvas"), ctx=canvas.getContext("2d");
    if(!ctx)throw new Error("Image conversion is unavailable in this browser.");
    let result="";
    // Keep JSON/cloud/localStorage backups practical even with multiple themes.
    for(const maxEdge of [1600,1350,1100,850,650]){
      const scale=Math.min(1,maxEdge/Math.max(image.naturalWidth,image.naturalHeight));
      canvas.width=Math.max(1,Math.round(image.naturalWidth*scale));
      canvas.height=Math.max(1,Math.round(image.naturalHeight*scale));
      ctx.clearRect(0,0,canvas.width,canvas.height);ctx.drawImage(image,0,0,canvas.width,canvas.height);
      for(const quality of [.76,.64,.52]){
        let dataUrl=canvas.toDataURL("image/webp",quality);
        if(!dataUrl.startsWith("data:image/webp;"))dataUrl=canvas.toDataURL("image/jpeg",quality);
        if(validThemeBackgroundImage(dataUrl) && dataUrl.length<=305000){result=dataUrl;break;}
      }
      if(result)break;
    }
    if(!result)throw new Error("This image couldn't be reduced enough for a safe Money Nest backup. Try a smaller image.");
    themeBackgroundDraft={...readThemeBackgroundEditor(),source:"upload",imageData:result};
    themeBackgroundDraftTheme=id;
    const sourceSelect=document.getElementById("themeBackgroundSource");
    if(sourceSelect){
      if(!Array.from(sourceSelect.options).some(option=>option.value==="upload")){
        const option=document.createElement("option");option.value="upload";option.textContent="My uploaded image";
        sourceSelect.add(option);
      }
      sourceSelect.value="upload";
    }
    renderThemeBackgroundEditorPreview(themeBackgroundDraft);
    applyThemeBackground(themeBackgroundDraft);
  }catch(err){alert(`Couldn't use that picture: ${err.message||err}`);}
  finally{URL.revokeObjectURL(objectUrl);input.value="";}
};
window.saveThemeBackgroundEditor=()=>{
  const a=data.settings.appearance;normalizePaletteSettings(data);
  const id=a.paletteId, next=readThemeBackgroundEditor();
  if(next.source==="upload" && !next.imageData){alert("Choose a custom image first.");return;}
  const old=a.themeWallpapers[id];
  a.themeWallpapers[id]=next;
  const ok=saveData();
  if(ok===false){if(old===undefined)delete a.themeWallpapers[id];else a.themeWallpapers[id]=old;return;}
  themeBackgroundDraft=null;themeBackgroundDraftTheme="";
  applyThemeBackground();renderAppearanceSettings();
};

function readActivePaletteEditor(){
  const a=data.settings.appearance;
  const edited={name:a.paletteId==="custom"?"Custom":(MONEY_NEST_PALETTES[a.paletteId]?.name||"Adjusted"),roles:{...activePalette().roles},app:{}};
  document.querySelectorAll('[data-palette-app]').forEach(i=>edited.app[i.dataset.paletteApp]=i.value);
  return {edited:paletteSnapshot(edited,edited.name)};
}
function saveActivePaletteEditorState(){
  const a=data.settings.appearance; normalizePaletteSettings(data);
  const {edited}=readActivePaletteEditor();
  if(a.paletteId==="custom") a.customPalette=edited;
  else a.paletteOverrides[a.paletteId]=edited;
  return edited;
}

function renderAppearanceSettings(){
  const el=document.getElementById("appearancePalettePanel"); if(!el)return;
  normalizePaletteSettings(data);
  const a=data.settings.appearance, p=activePalette(), roles=categoryPaletteRoleColors();
  const independent=categoryPaletteIsIndependent(a);
  const labels=currentCategoryRoleLabels();
  const choices=[{id:"custom",name:"Custom"},...Object.entries(MONEY_NEST_PALETTES).filter(([id])=>id!=="legacy").map(([id,x])=>({id,name:x.name}))];
  const selectedName=a.paletteId==="custom"?"Custom":(MONEY_NEST_PALETTES[a.paletteId]?.name||"Custom");
  const appEditorOpen=el.querySelector('.app-palette-section')?.open ?? true;
  const categoryEditorOpen=el.querySelector('.category-palette-section')?.open ?? independent;
  const wallpaperSettings=themeBackgroundForId(a.paletteId);
  const appInputs=[
    ["accent","App accent","#8c6f4d"],["accent2","Secondary accent","#b7835a"],
    ["bg","App background","#f5efe6"],["panel","Main panels","#fffaf3"],
    ["panelSecondary","Secondary panels","#f8efe2"],["panel2","Soft panels","#f1e3d0"],
    ["line","Borders","#dfd0bd"],["ink","Main text","#2e2a24"],["muted","Muted text","#766b5d"]
  ];
  const appAccentHue=Math.round(paletteHexToHsl(p.app?.accent||"#8c6f4d")[0]);
  const categoryAnchorHue=Math.round(paletteHexToHsl(roles.light1||"#8c6f4d")[0]);
  paletteHuePreviewBases.app=null;
  paletteHuePreviewBases.category=null;
  el.innerHTML=`<details class="appearance-editor-section app-palette-section" ${appEditorOpen?'open':''}>
    <summary><b>App theme</b><small>Backgrounds, panels, text and accents</small></summary>
    <p class="hint">Built-in themes now share Custom's shading and brightness while keeping their own hues. Your saved theme colors and personal reset defaults are preserved. Independent transaction colors stay separate.</p>
    <div class="palette-choice-grid">${choices.map(x=>{const preview=paletteForId(x.id);const app=preview?.app||{};return `<button type="button" class="palette-choice ${a.paletteId===x.id?'active':''}" onclick="selectMoneyNestPalette('${x.id}')"><span class="palette-swatches">${["bg","panel","panel2","accent","accent2","ink","muted","line"].map(r=>`<i style="background:${app[r]||'#ddd'}"></i>`).join('')}</span><b>${x.name}</b>${appPaletteIsAdjusted(x.id)?'<small>Adjusted</small>':''}</button>`}).join('')}</div>
    <div class="palette-editor-head"><div><b>Adjust ${selectedName} app colors</b><small>Saved with this app preset and included in JSON/cloud backups.</small></div></div>
    <details class="theme-background-editor" open>
      <summary><b>Background image & panel transparency</b><small>Saved separately for each app theme</small></summary>
      <div class="theme-background-form">
        <div class="theme-background-fields">
          <label>Background for ${escapeAttr(selectedName)}
            <select id="themeBackgroundSource" onchange="previewThemeBackgroundEditor()">
              <option value="none" ${wallpaperSettings.source==="none"?'selected':''}>Solid theme color</option>
              <option value="collage" ${wallpaperSettings.source==="collage"?'selected':''}>Mak's collage (included)</option>
              ${wallpaperSettings.source==="upload"?'<option value="upload" selected>My uploaded image</option>':''}
            </select>
          </label>
          <label class="theme-background-upload">Upload / replace image
            <input id="themeBackgroundFile" type="file" accept="image/*" onchange="uploadThemeBackgroundImage(this)">
          </label>
        </div>
        <div class="theme-background-preview" id="themeBackgroundSample" aria-label="Background and panel opacity preview"><div class="theme-background-sample-image"></div><div class="theme-background-sample-overlay"></div><div class="theme-background-sample-panel"><b>Money Nest preview</b><small>Cards stay readable over your image.</small></div></div>
        <p id="themeBackgroundUploadNotice" class="hint"></p>
        <div class="theme-background-sliders">
          <label>Blur <output id="themeBackgroundBlurValue">${wallpaperSettings.blur}px</output><input id="themeBackgroundBlur" type="range" min="0" max="25" step="1" value="${wallpaperSettings.blur}" oninput="previewThemeBackgroundEditor()"></label>
          <label>Image overlay / fade <output id="themeBackgroundOverlayValue">${wallpaperSettings.overlay}%</output><input id="themeBackgroundOverlay" type="range" min="0" max="85" step="1" value="${wallpaperSettings.overlay}" oninput="previewThemeBackgroundEditor()"></label>
          <label>Panel opacity <output id="themeBackgroundPanelOpacityValue">${wallpaperSettings.panelOpacity}%</output><input id="themeBackgroundPanelOpacity" type="range" min="60" max="100" step="1" value="${wallpaperSettings.panelOpacity}" oninput="previewThemeBackgroundEditor()"></label>
          <label>Calendar opacity <output id="themeBackgroundCalendarOpacityValue">${wallpaperSettings.calendarOpacity}%</output><input id="themeBackgroundCalendarOpacity" type="range" min="55" max="100" step="1" value="${wallpaperSettings.calendarOpacity}" oninput="previewThemeBackgroundEditor()"></label>
        </div>
        <p class="hint">Drag to preview instantly across the app; Save background settings to keep the changes. Overlay fades the image toward your app background color. Calendar opacity adjusts its header and day cells without changing other cards; important balance highlights remain visible. Uploaded pictures are compressed and included in JSON/cloud backups; the bundled collage doesn't add data to backups.</p>
        <div class="inline-actions palette-actions"><button type="button" class="primary small" onclick="saveThemeBackgroundEditor()">Save background settings</button></div>
      </div>
    </details>
    <div class="palette-global-hue"><label for="appHueFamily">Choose an app hue family <small>App accent is the rainbow reference; the other colors rotate together.</small></label>
      <div class="palette-global-hue-track"><input id="appHueFamily" type="range" class="rainbow-hue-range" min="0" max="359" step="1" value="${appAccentHue}" aria-label="App color family, from red through the rainbow" oninput="previewPaletteHueFamily('app',this.value)"><output id="appHueFamilyLabel" for="appHueFamily">${paletteHueName(appAccentHue)}</output></div>
      <div class="palette-live-swatches" id="appPalettePreview">${appInputs.map(([key,name,defaultColor])=>`<span data-app-preview="${key}" style="background:${key==='panelSecondary'?paletteSecondaryPanelColor(p.app||{}):(p.app?.[key]||defaultColor)}" title="${name}"></span>`).join('')}</div>
      <p class="hint">Move the rainbow to preview all app colors at once. Relative brightness and saturation stay the same. Save app colors to keep the changes.</p>
    </div>
    <div class="custom-palette-grid app-palette-grid">${appInputs.map(([key,name,defaultColor])=>{const color=key==='panelSecondary'?paletteSecondaryPanelColor(p.app||{}):(p.app?.[key]||defaultColor),hue=Math.round(paletteHexToHsl(color)[0]);return `<label class="palette-app-editor"><span>${name}</span><input type="color" data-palette-app="${key}" value="${color}" aria-label="${name}" oninput="syncPaletteHuePicker('app','${key}')"><span class="palette-editor-hue"><span>Hue only</span><input type="range" class="rainbow-hue-range" min="0" max="359" step="1" value="${hue}" data-app-hue="${key}" aria-label="Hue for ${name}" oninput="changePaletteSingleHue('app','${key}',this.value)"><output data-app-hue-name="${key}">${paletteHueName(hue)}</output></span></label>`}).join('')}</div>
    <div class="inline-actions palette-actions"><button type="button" class="primary small" onclick="saveActiveMoneyNestPalette()">Save app colors</button><button type="button" class="ghost small" onclick="setActiveMoneyNestPaletteResetDefault()">Set current as reset default</button><button type="button" class="ghost small" onclick="resetActiveMoneyNestPalette()">Reset app preset</button>${a.paletteId!=="custom"?`<button type="button" class="ghost small" onclick="applyMatchedBuiltInMoneyNestPalette()">Use Custom-matched defaults</button>`:""}${a.paletteResetDefaults?.[a.paletteId]?`<button type="button" class="ghost small" onclick="useBuiltInMoneyNestPaletteResetDefault()">Use built-in reset default</button>`:""}</div>
  </details>
  <details class="appearance-editor-section category-palette-section" ${categoryEditorOpen?'open':''}>
    <summary><b>Transaction category palette</b><small>Independent hues with consistent light and dark roles</small></summary>
    <p class="hint">Keep the categories grouped by importance and purpose. Each color role is shared by its assigned categories, so their relative shades stay consistent.</p>
    <fieldset class="category-palette-mode"><legend>Category colors</legend>
      <label><input type="radio" name="categoryPaletteMode" value="follow" ${!independent?'checked':''} onchange="changeCategoryPaletteMode('follow')"> Follow app theme — use saved category colors for each theme</label>
      <label><input type="radio" name="categoryPaletteMode" value="independent" ${independent?'checked':''} onchange="changeCategoryPaletteMode('independent')"> Independent — keep the same category colors across all themes</label>
    </fieldset>
    <div class="category-palette-tools"><div class="palette-global-hue"><label for="categoryHueFamily">Choose a category hue family <small>Light 1 (${escapeAttr(labels.light1||DEFAULT_PALETTE_ROLE_LABELS.light1)}) is the rainbow reference; every role shifts together.</small></label>
      <div class="palette-global-hue-track"><input id="categoryHueFamily" type="range" class="rainbow-hue-range" min="0" max="359" step="1" value="${categoryAnchorHue}" aria-label="Category color family, from red through the rainbow" oninput="previewPaletteHueFamily('category',this.value)"><output id="categoryHueFamilyLabel" for="categoryHueFamily">${paletteHueName(categoryAnchorHue)}</output></div>
      <div class="palette-live-swatches" id="categoryPalettePreview">${CATEGORY_PALETTE_ROLES.map(r=>`<span data-category-preview="${r}" style="background:${roles[r]||'#8c6f4d'}" title="${paletteRoleLabel(r)}"></span>`).join('')}</div>
      <p class="hint">As you drag, all eight role colors update below. Their existing light-to-dark shades and relative hues remain unchanged. Save category colors when you're happy.</p>
    </div></div>
    <div class="custom-palette-grid category-role-grid">${CATEGORY_PALETTE_ROLES.map(r=>{const color=roles[r]||'#8c6f4d';const hue=Math.round(paletteHexToHsl(color)[0]);return `<div class="category-palette-role"><div class="category-role-heading"><span class="palette-slot-title">${paletteRoleLabel(r)}</span><input type="color" data-category-role="${r}" value="${color}" aria-label="Full color for ${r}" oninput="syncCategoryRolePicker('${r}')"></div><input type="text" class="palette-role-name" data-category-label="${r}" value="${escapeAttr(labels[r]||DEFAULT_PALETTE_ROLE_LABELS[r]||r)}" aria-label="Category role label for ${r}"><label class="category-hue-control"><span>Hue only</span><input type="range" class="rainbow-hue-range" min="0" max="359" step="1" value="${hue}" data-category-hue="${r}" aria-label="Hue for ${r}" oninput="changePaletteSingleHue('category','${r}',this.value)"><output data-category-hue-name="${r}">${paletteHueName(hue)}</output></label></div>`}).join('')}</div>
    <div class="inline-actions palette-actions"><button type="button" class="primary small" onclick="saveTransactionCategoryPalette()">Save category colors</button>${independent?`<button type="button" class="ghost small" onclick="saveIndependentCategoryPaletteToTheme()">Save palette to ${escapeAttr(selectedName)} theme</button>`:''}<button type="button" class="ghost small" onclick="resetTransactionCategoryPalette()">Reset category colors${independent?' to snapshot':''}</button></div>
    <p class="hint">${independent?`Save palette to ${escapeAttr(selectedName)} theme copies the colors and role labels currently shown (even unsaved slider changes) to that theme, while keeping your Independent palette. Switch to Follow app theme to use each theme's saved category colors automatically.`:`Category colors and role names you save here belong to ${escapeAttr(selectedName)}. Switching themes loads that theme's own saved category colors.`} Individual category color overrides always stay intact.</p>
  </details>`;
  renderThemeBackgroundEditorPreview(wallpaperSettings);
}
window.changeCategoryPaletteMode=mode=>{
  const a=data.settings.appearance; normalizePaletteSettings(data);
  if(mode==="independent"){
    if(!a.categoryPalette?.roles){
      const roles={...activePalette().roles},labels={...(a.paletteRoleLabels?.[a.paletteId]||{})};
      a.categoryPalette={mode:"independent",roles,labels,resetRoles:{...roles}};
    } else a.categoryPalette.mode="independent";
  }else if(a.categoryPalette) a.categoryPalette.mode="follow";
  applyMoneyNestPalette();saveData();renderAppearanceSettings();
};
// Hue family sliders rotate all input colors from one *fixed* snapshot while
// dragging, avoiding cumulative drift and making back-and-forth reversible.
const paletteHuePreviewBases={app:null,category:null};
function paletteInputInfo(scope){
  return scope==="app"
    ? {selector:"[data-palette-app]",key:"paletteApp",hueSelector:"data-app-hue",nameSelector:"data-app-hue-name",anchor:"accent",slider:"appHueFamily",label:"appHueFamilyLabel",preview:"app"}
    : {selector:"[data-category-role]",key:"categoryRole",hueSelector:"data-category-hue",nameSelector:"data-category-hue-name",anchor:"light1",slider:"categoryHueFamily",label:"categoryHueFamilyLabel",preview:"category"};
}
function paletteEditableColors(scope){
  const info=paletteInputInfo(scope);
  return Object.fromEntries(Array.from(document.querySelectorAll(info.selector)).map(input=>[input.dataset[info.key],input.value]));
}
function updatePaletteLiveSwatches(scope){
  const info=paletteInputInfo(scope), colors=paletteEditableColors(scope);
  Object.entries(colors).forEach(([key,color])=>{
    const swatch=document.querySelector(`[data-${info.preview}-preview="${key}"]`);
    if(swatch)swatch.style.backgroundColor=color;
    const slider=document.querySelector(`[${info.hueSelector}="${key}"]`);
    const h=Math.round(paletteHexToHsl(color)[0]);
    if(slider)slider.value=h;
    const name=document.querySelector(`[${info.nameSelector}="${key}"]`);
    if(name)name.textContent=paletteHueName(h);
  });
}
function updatePaletteFamilyPosition(scope){
  const info=paletteInputInfo(scope);
  const anchor=document.querySelector(`${info.selector}[data-${scope==="app"?"palette-app":"category-role"}="${info.anchor}"]`);
  if(!anchor)return;
  const h=Math.round(paletteHexToHsl(anchor.value)[0]);
  const slider=document.getElementById(info.slider),label=document.getElementById(info.label);
  if(slider)slider.value=h;
  if(label)label.textContent=paletteHueName(h);
}
window.previewPaletteHueFamily=(scope,hue)=>{
  const info=paletteInputInfo(scope);
  if(!paletteHuePreviewBases[scope]){
    const colors=paletteEditableColors(scope);
    paletteHuePreviewBases[scope]={colors,anchorHue:paletteHexToHsl(colors[info.anchor]||"#8c6f4d")[0]};
  }
  const base=paletteHuePreviewBases[scope];
  const rotated=paletteHueRotateGroup(base.colors,Number(hue)-base.anchorHue);
  document.querySelectorAll(info.selector).forEach(input=>{
    const color=rotated[input.dataset[info.key]];
    if(color)input.value=color;
  });
  updatePaletteLiveSwatches(scope);
  const label=document.getElementById(info.label);
  if(label)label.textContent=paletteHueName(hue);
};
window.changePaletteSingleHue=(scope,key,hue)=>{
  const info=paletteInputInfo(scope),input=document.querySelector(`${info.selector}[data-${scope==="app"?"palette-app":"category-role"}="${key}"]`);
  if(!input)return;
  input.value=paletteHueReplace(input.value,hue);
  paletteHuePreviewBases[scope]=null;
  updatePaletteLiveSwatches(scope);
  updatePaletteFamilyPosition(scope);
};
window.syncPaletteHuePicker=(scope,key)=>{
  paletteHuePreviewBases[scope]=null;
  updatePaletteLiveSwatches(scope);
  updatePaletteFamilyPosition(scope);
};
window.syncCategoryRolePicker=role=>window.syncPaletteHuePicker("category",role);
window.changeCategoryRoleHue=(role,hue)=>window.changePaletteSingleHue("category",role,hue);
function readCategoryPaletteEditorState(){
  const roles={},labels={};
  document.querySelectorAll('[data-category-role]').forEach(i=>{if(CATEGORY_PALETTE_ROLES.includes(i.dataset.categoryRole)) roles[i.dataset.categoryRole]=i.value;});
  document.querySelectorAll('[data-category-label]').forEach(i=>{if(CATEGORY_PALETTE_ROLES.includes(i.dataset.categoryLabel)) labels[i.dataset.categoryLabel]=i.value.trim()||DEFAULT_PALETTE_ROLE_LABELS[i.dataset.categoryLabel];});
  return {roles,labels};
}
// Follow mode already saves role colors under each app preset. This helper also
// lets someone copy their separate Independent working palette to one preset,
// without modifying that preset's app/background/text colors.
function storeCategoryPaletteOnSelectedTheme(roles,labels){
  const a=data.settings.appearance, id=a.paletteId;
  const p=paletteSnapshot(activePalette(),activePalette().name);
  p.roles={...p.roles,...roles};
  if(id==="custom")a.customPalette=p;
  else {a.paletteOverrides ||= {}; a.paletteOverrides[id]=p;}
  a.paletteRoleLabels ||= {};
  a.paletteRoleLabels[id]={...(a.paletteRoleLabels[id]||{}),...labels};
}
window.saveTransactionCategoryPalette=()=>{
  const a=data.settings.appearance;normalizePaletteSettings(data);
  const {roles,labels}=readCategoryPaletteEditorState();
  if(categoryPaletteIsIndependent(a)){
    a.categoryPalette.roles={...a.categoryPalette.roles,...roles};
    a.categoryPalette.labels={...(a.categoryPalette.labels||{}),...labels};
  }else storeCategoryPaletteOnSelectedTheme(roles,labels);
  applyMoneyNestPalette();saveData();renderAppearanceSettings();
};
window.saveIndependentCategoryPaletteToTheme=()=>{
  const a=data.settings.appearance;normalizePaletteSettings(data);
  if(!categoryPaletteIsIndependent(a))return;
  const {roles,labels}=readCategoryPaletteEditorState();
  const id=a.paletteId, previous=activePalette().roles;
  const themeHasSavedRoles=id==="custom"
    ? CATEGORY_PALETTE_ROLES.some(role=>previous[role]!==MONEY_NEST_PALETTES.legacy.roles[role])
    : CATEGORY_PALETTE_ROLES.some(role=>previous[role]!==MONEY_NEST_PALETTES[id]?.roles?.[role]);
  const wouldReplace=CATEGORY_PALETTE_ROLES.some(role=>roles[role] && roles[role]!==previous[role]);
  if(themeHasSavedRoles && wouldReplace && !confirm(`Replace the category colors saved for ${id==="custom"?"Custom":MONEY_NEST_PALETTES[id]?.name||id}? Its app/background/text colors and your independent category palette will be preserved.`))return;
  // Capture current preview colors as the Independent working palette too,
  // so the hue slider edits stay available on return from Follow mode.
  a.categoryPalette.roles={...a.categoryPalette.roles,...roles};
  a.categoryPalette.labels={...(a.categoryPalette.labels||{}),...labels};
  storeCategoryPaletteOnSelectedTheme(roles,labels);
  applyMoneyNestPalette();saveData();renderAppearanceSettings();
};
window.resetTransactionCategoryPalette=()=>{
  const a=data.settings.appearance;
  if(categoryPaletteIsIndependent(a)){
    a.categoryPalette.roles={...(a.categoryPalette.resetRoles||a.categoryPalette.roles)};
  }else{
    const p=paletteSnapshot(activePalette(),activePalette().name);
    p.roles={...(paletteResetDefaultForId(a.paletteId).roles)};
    if(a.paletteId==="custom")a.customPalette=p;
    else a.paletteOverrides[a.paletteId]=p;
  }
  applyMoneyNestPalette();saveData();renderAppearanceSettings();
};
window.selectMoneyNestPalette=id=>{themeBackgroundDraft=null;themeBackgroundDraftTheme="";data.settings.appearance.paletteId=id;applyMoneyNestPalette();saveData();renderAppearanceSettings();};
window.saveActiveMoneyNestPalette=()=>{
  saveActivePaletteEditorState();
  applyMoneyNestPalette();saveData();renderAppearanceSettings();
};
window.setActiveMoneyNestPaletteResetDefault=()=>{
  const a=data.settings.appearance; normalizePaletteSettings(data);
  const edited=saveActivePaletteEditorState();
  a.paletteResetDefaults ||= {};
  a.paletteResetDefaults[a.paletteId]=paletteSnapshot(edited,edited.name);
  applyMoneyNestPalette();saveData();renderAppearanceSettings();
};
window.resetActiveMoneyNestPalette=()=>{
  const a=data.settings.appearance; normalizePaletteSettings(data);
  const reset=paletteResetDefaultForId(a.paletteId);
  // The app-theme reset must not erase deliberately edited transaction role colors.
  reset.roles={...activePalette().roles};
  if(a.paletteId==="custom") a.customPalette=paletteSnapshot(reset,"Custom");
  else a.paletteOverrides[a.paletteId]=paletteSnapshot(reset,MONEY_NEST_PALETTES[a.paletteId]?.name||reset.name||"Adjusted");
  applyMoneyNestPalette();saveData();renderAppearanceSettings();
};
// An explicit opt-in for themes that still contain saved app overrides or a
// user-saved reset baseline. This only changes app colors and the selected
// reset baseline; the category palette, theme wallpaper and other presets survive.
window.applyMatchedBuiltInMoneyNestPalette=()=>{
  const a=data.settings.appearance; normalizePaletteSettings(data);
  const id=a.paletteId;
  if(id==="custom" || !MONEY_NEST_PALETTES[id])return;
  const hasCustomReset=!!a.paletteResetDefaults?.[id];
  if(hasCustomReset && !confirm(`Use the new Custom-matched built-in app colors for ${MONEY_NEST_PALETTES[id].name}? This replaces this theme's custom reset baseline, but leaves its transaction category palette, wallpaper and other themes alone.`))return;
  const existing=paletteSnapshot(activePalette());
  existing.app={...MONEY_NEST_PALETTES[id].app};
  a.paletteOverrides ||= {};
  a.paletteOverrides[id]=existing;
  if(hasCustomReset)delete a.paletteResetDefaults[id];
  applyMoneyNestPalette();saveData();renderAppearanceSettings();
};
window.useBuiltInMoneyNestPaletteResetDefault=()=>{
  const a=data.settings.appearance; normalizePaletteSettings(data);
  if(a.paletteResetDefaults) delete a.paletteResetDefaults[a.paletteId];
  saveData();renderAppearanceSettings();
};
window.saveCustomMoneyNestPalette=window.saveActiveMoneyNestPalette;

// v2-285: personal spending is a separate dimension from purchase purpose.
// This constant must exist before loadData()/normalizeData() runs because startup
// normalization validates saved transaction and budget bucket ids.
const SPENDING_BUCKET_IDS = ["mak-spending", "ty-spending"];
// Must be initialized before loadData(): normalizePlanningScenarios validates saved moving rules/defaults at startup.
const PLANNING_COST_ANCHORS=["application","move","month-after-application","month-after-move"];

// v2-219/v2-289: load saved data only after every startup normalization constant exists.
data = loadData();
rootData = data;
// v2-317 one-time/ongoing hygiene: older builds could keep up to five full
// finance snapshots in Recent Changes. Compact that browser-only history on
// startup before it can keep a healthy primary dataset above a localStorage cap.
compactExistingChangeHistoryStorage();

function normalizeCategoryId(id){
  return id || "unassigned";
}

// Keep the stable legacy category ids as bucket ids so older Mak/Ty Spending
// transactions remain understandable without rewriting historical categories.
function normalizedSpendingBucketId(value){
  return SPENDING_BUCKET_IDS.includes(String(value || "")) ? String(value) : "";
}
function spendingBucketCategory(id){
  const normalized = normalizedSpendingBucketId(id);
  return normalized ? categoryById(normalized) : null;
}
function spendingBucketLabel(id, fallback="None / shared"){
  const bucket = spendingBucketCategory(id);
  return bucket ? `${bucket.emoji || "🎯"} ${bucket.name}`.trim() : fallback;
}
function spendingBucketEmoji(id, fallback=""){
  const bucket = spendingBucketCategory(id);
  return bucket ? (bucket.emoji || "🎯") : fallback;
}
function spendingBucketMarkerForTransaction(tx, extraClass=""){
  const id = effectiveTransactionSpendingBucketId(tx);
  if(!id) return "";
  // Legacy rows that literally use Mak/Ty Spending as their category already
  // show the same emoji as the category itself; avoid rendering it twice.
  if(!normalizedSpendingBucketId(tx?.spendingBucketId) && normalizedSpendingBucketId(tx?.categoryId) === id) return "";
  const bucket = spendingBucketCategory(id);
  const emoji = bucket?.emoji || "🎯";
  const label = bucket?.name || "Spending bucket";
  const cls = ["spending-bucket-marker", extraClass].filter(Boolean).join(" ");
  return `<span class="${cls}" title="${escapeAttr(label)}" aria-label="${escapeAttr(label)}">${escapeAttr(emoji)}</span>`;
}
function effectiveTransactionSpendingBucketId(tx){
  const explicit = normalizedSpendingBucketId(tx?.spendingBucketId);
  if(explicit) return explicit;
  // Backward compatibility: old transactions that literally used Mak Spending
  // or Ty Spending as their category count as that personal bucket too.
  return normalizedSpendingBucketId(tx?.categoryId);
}
// v2-294: UI category filters keep the familiar Mak/Ty Spending options, but
// those two protected ids now act as aliases for the spending-bucket dimension.
// Normal category selections still match the transaction's real category.
function transactionMatchesCategorySelection(tx, selected){
  const ids = Array.isArray(selected) ? selected.filter(Boolean) : [selected].filter(Boolean);
  if(!ids.length || ids.includes("all")) return true;
  const bucketId = effectiveTransactionSpendingBucketId(tx);
  return ids.some(id => normalizedSpendingBucketId(id)
    ? bucketId === normalizedSpendingBucketId(id)
    : String(tx?.categoryId || "") === String(id));
}

function moneyNestRootData(){
  return rootData || data;
}
function planningScenarios(){
  const root=moneyNestRootData();
  root.settings ||= {};
  if(!Array.isArray(root.settings.planningScenarios)) root.settings.planningScenarios=[];
  return root.settings.planningScenarios;
}
function planningScenarioById(id){
  return planningScenarios().find(s=>s.id===id) || null;
}
function activePlanningScenario(){
  let scenario=planningScenarioById(planningScenarioId);
  if(!scenario && planningScenarios().length){
    scenario=planningScenarios()[0];
    planningScenarioId=scenario.id;
  }
  return scenario;
}
function isPlanningDataContext(){
  return !!rootData && data !== rootData && !!data?.settings?.planningScenarioMeta;
}
function syncCalendarDataContext(){
  const root=moneyNestRootData();
  if(calendarMode==="planning"){
    const scenario=activePlanningScenario();
    if(scenario?.dataset){
      // v2-298: Planning sandboxes own their financial data, not the app theme.
      // Always mirror the real/root appearance settings before Calendar renders so
      // entering a scenario cannot temporarily replace the user's palette.
      scenario.dataset.settings ||= {};
      scenario.dataset.settings.appearance = JSON.parse(JSON.stringify(root.settings?.appearance || {}));
      if(scenario.syncMode === "live") refreshLivePlanningScenario(scenario,root);
      data=scenario.dataset;
      if(!["all","combined"].includes(calendarFilter) && !data.accounts.some(a=>a.id===calendarFilter)) calendarFilter="all";
      return scenario;
    }
    calendarMode="real";
    planningScenarioId="";
  }
  data=root;
  if(!["all","combined"].includes(calendarFilter) && !data.accounts.some(a=>a.id===calendarFilter)) calendarFilter="all";
  return null;
}
function realDataContext(){
  data=moneyNestRootData();
  return data;
}
function planningScenarioSnapshotStartDate(){
  return data?.settings?.planningScenarioMeta?.snapshotDate || "";
}
function transactionTouchesPlanningAccounts(tx, selected){
  return selected.has(tx?.accountId || "") || selected.has(tx?.transferToAccountId || "");
}
function planningSeriesStillActive(tx, snapshotDate){
  if(!isRecurring(tx) || tx?.billArchived) return false;
  if(tx?.recurrenceUntil && tx.recurrenceUntil < snapshotDate) return false;
  return true;
}
function clonePlanningTransaction(tx, selected){
  const copy=JSON.parse(JSON.stringify(tx));
  // Keep transfers fully linked only when both sides are part of the scenario.
  // External sides become one-sided cash movement so the plan never needs fake
  // copies of accounts the user chose not to simulate.
  if(copy.type==="transfer"){
    if(copy.accountId && !selected.has(copy.accountId)) copy.accountId="";
    if(copy.transferToAccountId && !selected.has(copy.transferToAccountId)) copy.transferToAccountId="";
  }
  copy.linkedTransactionIds=[];
  return copy;
}
// v2-332: Live-linked planning uses a baseline fingerprint for each real source
// transaction. An edit/deletion inside the plan becomes a durable exception; only
// untouched source transactions are refreshed from the real calendar.
function planningTransactionFingerprint(tx){
  // FNV-1a with length and two rounds: compact metadata rather than storing a
  // second full copy of all the real transactions in the browser/cloud JSON.
  const raw=JSON.stringify(tx);
  let h1=2166136261, h2=2166136261;
  for(let i=0;i<raw.length;i++){
    const c=raw.charCodeAt(i);
    h1=Math.imul(h1 ^ c,16777619);
    h2=Math.imul(h2 ^ (c + (i&255)),16777619);
  }
  return `${raw.length}:${(h1>>>0).toString(36)}:${(h2>>>0).toString(36)}`;
}
function mirroredPlanningTransactions(root,scenario){
  const selected=new Set(scenario.sourceAccountIds || []);
  const date=scenario.snapshotDate;
  return (root.transactions || [])
    .filter(tx=>transactionTouchesPlanningAccounts(tx,selected)
      && (planningSeriesStillActive(tx,date) || (!isRecurring(tx) && String(tx.date || "") >= date)))
    .map(tx=>normalizePlanningTransaction(clonePlanningTransaction(tx,selected)));
}
function captureLivePlanningChanges(scenario){
  if(scenario?.syncMode !== "live") return;
  const baseline=scenario.mirrorBaseline || {};
  const edited=new Set(scenario.overriddenSourceIds || []);
  const excluded=new Set(scenario.excludedSourceIds || []);
  const planTx=new Map((scenario.dataset?.transactions || []).map(tx=>[tx.id,tx]));
  for(const [id,fingerprint] of Object.entries(baseline)){
    if(edited.has(id) || excluded.has(id)) continue;
    const current=planTx.get(id);
    if(!current){ excluded.add(id); continue; }
    if(planningTransactionFingerprint(current) !== fingerprint) edited.add(id);
  }
  scenario.overriddenSourceIds=[...edited];
  scenario.excludedSourceIds=[...excluded];
}
function refreshLivePlanningScenario(scenario,root){
  if(scenario?.syncMode !== "live") return;
  // Capture unsaved plan-side edits as well, e.g. a direct UI action just before
  // switching views. Never let a root refresh resurrect an excluded transaction.
  captureLivePlanningChanges(scenario);
  const previousBaseline=scenario.mirrorBaseline || {};
  const edited=new Set(scenario.overriddenSourceIds || []);
  const excluded=new Set(scenario.excludedSourceIds || []);
  const inherited=new Map(mirroredPlanningTransactions(root,scenario).map(tx=>[tx.id,tx]));
  const sourceIds=new Set(Object.keys(previousBaseline));
  const merged=[];
  const seen=new Set();
  const nextBaseline={};
  for(const tx of scenario.dataset.transactions || []){
    const id=tx.id;
    if(excluded.has(id)) continue;
    if(!sourceIds.has(id)){
      // A transaction created specifically inside Planning stays independent.
      // The next uid() is unique within this dataset, so it won't overwrite a
      // newly mirrored real transaction with a different identifier.
      merged.push(tx);
      seen.add(id);
      continue;
    }
    if(!inherited.has(id)){
      // Deleted/moved real transaction: remove the untouched mirror, retain a
      // plan-specific edit if the user explicitly customized that occurrence.
      if(edited.has(id)){ merged.push(tx); seen.add(id); }
      continue;
    }
    if(edited.has(id)){
      merged.push(tx);
      seen.add(id);
    }else{
      const latest=inherited.get(id);
      merged.push(latest);
      seen.add(id);
    }
  }
  for(const [id,tx] of inherited){
    nextBaseline[id]=planningTransactionFingerprint(tx);
    if(excluded.has(id) || seen.has(id)) continue;
    merged.push(tx);
    seen.add(id);
  }
  // Removed real transactions are no longer baselined unless their local edit
  // is still retained. Keep tombstones independently so a deleted rule doesn't
  // reappear if the real transaction gets edited later.
  scenario.mirrorBaseline=nextBaseline;
  scenario.dataset.transactions=merged;
  const selected=new Set(scenario.sourceAccountIds || []);
  const projectToStart=scenario.snapshotDate>todayISO();
  const dayBefore=toISO(addDays(parseDate(scenario.snapshotDate),-1));
  const previousData=data;
  try{
    data=root;
    const byId=new Map((scenario.dataset.accounts || []).map(a=>[a.id,a]));
    scenario.dataset.accounts=(root.accounts || []).filter(a=>selected.has(a.id)).map(a=>{
      const existing=byId.get(a.id);
      return {
        ...JSON.parse(JSON.stringify(a)),
        // Keep the opening snapshot in step with changes to real transactions
        // that occur before the scenario's first day.
        startingBalance:Number(accountBalance(a.id,projectToStart,dayBefore)),
        ...(existing && existing._planningAccountOverrides ? existing._planningAccountOverrides : {})
      };
    });
    scenario.dataset.debts=JSON.parse(JSON.stringify(root.debts || []));
    scenario.dataset.categories=JSON.parse(JSON.stringify(root.categories || []));
  }finally{ data=previousData; }
  invalidateExpandedTransactionsCache();
}
function createPlanningScenario(name, accountIds, requestedStartDate=todayISO()){
  const root=moneyNestRootData();
  const selected=new Set((accountIds || []).filter(id=>root.accounts.some(a=>a.id===id)));
  if(!selected.size) throw new Error("Choose at least one account for this plan.");
  const snapshotDate=String(requestedStartDate || todayISO()).trim();
  if(!/^\d{4}-\d{2}-\d{2}$/.test(snapshotDate) || toISO(parseDate(snapshotDate))!==snapshotDate){
    throw new Error("Choose a valid plan start date.");
  }
  const dayBefore=toISO(addDays(parseDate(snapshotDate),-1));
  const priorData=data;
  data=root;
  const projectToStart=snapshotDate>todayISO();
  const accounts=root.accounts
    .filter(a=>selected.has(a.id))
    .map(a=>({
      ...JSON.parse(JSON.stringify(a)),
      // A plan starting today/past keeps the existing cleared-balance snapshot.
      // A future start date uses the real projected balance entering that date
      // so planned/recurring activity before the plan start is not silently lost.
      startingBalance:Number(accountBalance(a.id,projectToStart,dayBefore))
    }));
  const transactions=root.transactions
    .filter(tx=>{
      if(!transactionTouchesPlanningAccounts(tx,selected)) return false;
      if(planningSeriesStillActive(tx,snapshotDate)) return true;
      return !isRecurring(tx) && String(tx.date || "") >= snapshotDate;
    })
    .map(tx=>clonePlanningTransaction(tx,selected));
  data=priorData;

  const scenarioId=uid();
  const scenarioName=String(name || "Planning").trim() || "Planning";
  const dataset={
    schemaVersion:CURRENT_SCHEMA_VERSION,
    accounts,
    debts:JSON.parse(JSON.stringify(root.debts || [])),
    budgets:[],
    categories:JSON.parse(JSON.stringify(root.categories || [])),
    transactions,
    settings:{
      buffer:Number(root.settings?.buffer || 50),
      paycheckProfiles:JSON.parse(JSON.stringify(root.settings?.paycheckProfiles || {})),
      transactionTemplates:[],
      planningScenarioMeta:{id:scenarioId,name:scenarioName,snapshotDate}
    }
  };
  const scenario={
    id:scenarioId,
    name:scenarioName,
    createdAt:new Date().toISOString(),
    snapshotDate,
    sourceAccountIds:[...selected],
    syncMode:"live",
    mirrorBaseline:{},
    overriddenSourceIds:[],
    excludedSourceIds:[],
    hypotheticalMoveDate:"",
    hypotheticalApplicationDate:"",
    moveDateMode:"next-month",
    endOnMoveSeriesIds:[],
    movingCostRules:{},
    movingCostSetupDone:false,
    dataset:normalizePlanningScenarioDataset(dataset,{id:scenarioId,name:scenarioName,snapshotDate},root)
  };
  scenario.mirrorBaseline=Object.fromEntries(scenario.dataset.transactions.map(tx=>[tx.id,planningTransactionFingerprint(tx)]));
  planningScenarios().push(scenario);
  planningScenarioId=scenario.id;
  calendarMode="planning";
  focusPlanningStartMonth(scenario);
  syncCalendarDataContext();
  saveUiPrefs();
  saveData();
  return scenario;
}
function planningScenarioAccountChoices(){
  return moneyNestRootData().accounts.filter(a=>a?.type==="cash" || !a?.type || isSavingsAccount(a));
}
function openCreatePlanningScenario(){
  const root=moneyNestRootData();
  const choices=root.accounts || [];
  if(!choices.length){ alert("Add at least one cash account before creating a planning scenario."); return; }
  simpleTitle.textContent="Create planning scenario";
  simpleFields.innerHTML=`
    <p class="hint">New plans stay linked to real transactions. New/updated real activity automatically appears for the accounts you choose, while planning-only additions, edits, and deletions stay separate.</p>
    <label>Scenario name<input id="planningName" value="After Move" required></label>
    <label>Plan starts<input id="planningStartDate" type="date" value="${todayISO()}" required><small>Choose the first date you want included in this planning sandbox.</small></label>
    <div class="planning-account-picker">
      <b>Accounts to simulate</b>
      <p class="hint">Mak/Ty/Joint checking are selected by default. Savings is optional.</p>
      ${choices.map(a=>{
        const checked=!isSavingsAccount(a);
        return `<label class="checkbox"><input type="checkbox" class="planning-account-choice" value="${escapeAttr(a.id)}" ${checked?"checked":""}> ${a.emoji||"💵"} ${escapeAttr(a.name)}</label>`;
      }).join("")}
    </div>
    <div class="planning-copy-note">
      <b>Live-linked from the real calendar:</b> opening balances, active recurring schedules, and transactions from the start date forward. Planning-only changes override the matching real transaction; deleting a future recurring charge keeps it removed from that date onward. Real Bills/Budgets stay untouched.
    </div>`;
  simpleSubmit=()=>{
    const name=document.getElementById("planningName")?.value || "Planning";
    const startDate=document.getElementById("planningStartDate")?.value || todayISO();
    const ids=[...document.querySelectorAll(".planning-account-choice:checked")].map(el=>el.value);
    try{ createPlanningScenario(name,ids,startDate); }
    catch(err){ alert(err.message || String(err)); return false; }
  };
  simpleDelete=null;
  deleteSimpleBtn.style.display="none";
  simpleModal.showModal();
}
// v2-335: Date rules for existing PLAN-ONLY moving costs. The rule stores the
// original plan date and changes only that scenario's transaction date; actual
// transaction amounts, notes, recurrence and real-world records are untouched.

function planningMovingCosts(scenario){
  if(!scenario?.dataset) return [];
  const inherited=new Set(Object.keys(scenario.mirrorBaseline || {}));
  return (scenario.dataset.transactions || [])
    .filter(tx=>!inherited.has(tx.id) && tx.type==="expense" && (tx.status!=="cleared" || !!scenario.movingCostRules?.[tx.id]) && !tx.billArchived && !!tx.accountId)
    .sort((a,b)=>{
      const sa=planningSuggestedCostRule(a), sb=planningSuggestedCostRule(b);
      return Number(!!sb)-Number(!!sa) || String(a.date || "").localeCompare(String(b.date || "")) || String(a.title).localeCompare(String(b.title));
    });
}
function planningSuggestedCostRule(tx){
  const title=String(tx?.title || "").toLowerCase().trim().replace(/[’]/g,"'");
  const recurring=isRecurring(tx);
  if(title==="application fees" || title==="application fee") return {anchor:"application",offsetDays:0};
  if(/^(first months? rent|first month's rent|security deposit|pet\(?s?\)? deposit|pet deposit)$/.test(title)) return {anchor:"move",offsetDays:0};
  if(/^(utility deposits?\b|internet install|renter's insurance|moving truck)/.test(title)){
    return {anchor:recurring?"month-after-move":"move",offsetDays:0};
  }
  if(/^(essential supplies stock|food stock)$/.test(title)) return {anchor:"move",offsetDays:7};
  if(recurring && /^(rent|utilities|renter's insurance)$/.test(title)) return {anchor:"month-after-move",offsetDays:0};
  return null;
}
function planningFirstOfFollowingMonth(dateISO){
  const d=parseDate(dateISO);
  return toISO(new Date(d.getFullYear(),d.getMonth()+1,1,12));
}
function planningCostDate(rule,applicationDate,moveDate){
  if(!rule || !PLANNING_COST_ANCHORS.includes(rule.anchor)) return "";
  let date="";
  if(rule.anchor==="application" || rule.anchor==="month-after-application") date=applicationDate;
  else date=moveDate;
  if(!date) return "";
  if(rule.anchor.startsWith("month-after-")) date=planningFirstOfFollowingMonth(date);
  return toISO(addDays(parseDate(date),Number(rule.offsetDays || 0)));
}
function updatePlanningMoveDatePreview(){
  const app=document.getElementById("planningApplicationDate");
  const move=document.getElementById("planningMoveDate");
  const mode=document.getElementById("planningMoveDateMode");
  if(!app || !move || !mode) return;
  if(mode.value==="next-month") move.value=app.value ? planningFirstOfFollowingMonth(app.value) : "";
  move.disabled=mode.value==="next-month";
  const hint=document.getElementById("planningMoveDateHint");
  if(hint) hint.textContent=mode.value==="next-month"
    ? (move.value ? `Automatically set to ${move.value} (first of the month after applying).` : "Choose an application date to calculate move-in.")
    : "Choose a move-in date to test; you can change it any time.";
  updatePlanningMovingCostPreview();
}
function updatePlanningMovingCostPreview(){
  const application=document.getElementById("planningApplicationDate")?.value || "";
  const move=document.getElementById("planningMoveDate")?.value || "";
  let linked=0;
  let scheduled=0;
  let oneTime=0;
  let recurring=0;
  const examples=[];
  document.querySelectorAll(".planning-cost-row").forEach(row=>{
    const enabled=!!row.querySelector(".planning-cost-enabled")?.checked;
    const isRecurring=row.dataset.repeat==="true";
    const amount=Number(row.querySelector(".planning-cost-amount")?.value || 0);
    const anchor=row.querySelector(".planning-cost-anchor")?.value || "move";
    const offsetDays=Number(row.querySelector(".planning-cost-offset")?.value || 0);
    const date=enabled ? planningCostDate({anchor,offsetDays},application,move) : "";
    const preview=row.querySelector(".planning-cost-date-preview");
    if(preview) preview.textContent=!enabled ? "Date not linked (amount still editable)" : date ? `Will move to ${date}` : "Choose the application/move date to schedule";
    if(enabled){
      linked++;
      if(date){
        scheduled++;
        if(isRecurring) recurring+=Number.isFinite(amount)?amount:0;
        else oneTime+=Number.isFinite(amount)?amount:0;
        if(examples.length<3) examples.push(`${row.dataset.title}: ${date}`);
      }
    }
  });
  const summary=document.getElementById("planningCostsSummary");
  if(summary){
    if(!linked) summary.textContent="No moving costs linked. Open Manage moving expenses to choose what follows these dates; amounts can still be edited.";
    else if(!scheduled) summary.textContent=`${linked} expenses selected. Set the application/move date, then save to update the calendar.`;
    else summary.textContent=`${scheduled} moving costs scheduled • one-time ${money(oneTime)} • monthly ${money(recurring)}. ${examples.join(" · ")}. Save to update the calendar.`;
  }
  const count=document.getElementById("planningMovingCostCount");
  if(count) count.textContent=`${linked} selected • ${document.querySelectorAll(".planning-cost-row").length} available`;
}
window.updatePlanningMovingCostPreview=updatePlanningMovingCostPreview;
window.updatePlanningMoveDatePreview=updatePlanningMoveDatePreview;
window.suggestPlanningMovingCosts=()=>{
  document.querySelectorAll(".planning-cost-row").forEach(row=>{
    const suggestion=planningSuggestedCostRule({title:row.dataset.title,recurrence:{type:row.dataset.repeat === "true"?"monthly":"none"}});
    if(!suggestion) return;
    row.querySelector(".planning-cost-enabled").checked=true;
    row.querySelector(".planning-cost-anchor").value=suggestion.anchor;
    row.querySelector(".planning-cost-offset").value=String(suggestion.offsetDays);
  });
  updatePlanningMovingCostPreview();
};
function applyPlanningMovingCostRules(scenario,oldRules,newRules,applicationDate,moveDate){
  const txById=new Map((scenario.dataset.transactions || []).map(tx=>[tx.id,tx]));
  // Unlinking restores the date the transaction had before it was ever linked.
  for(const [id,rule] of Object.entries(oldRules || {})){
    if(newRules[id]) continue;
    const tx=txById.get(id);
    if(tx && tx.status!=="cleared" && rule.originalDate) tx.date=rule.originalDate;
  }
  for(const [id,rule] of Object.entries(newRules || {})){
    const tx=txById.get(id);
    if(!tx || tx.status==="cleared") continue;
    tx.date=planningCostDate(rule,applicationDate,moveDate) || rule.originalDate;
  }
  scenario.movingCostRules=newRules;
  invalidateExpandedTransactionsCache();
}
function planningMoveCostHasOverrides(tx){
  return !!(Object.keys(tx?.occurrenceOverrides || {}).length || Object.keys(tx?.dateOverrides || {}).length);
}
// v2-337: A saved what-if baseline belongs to one planning scenario. Keep it
// narrowly scoped to plan settings and plan-only moving costs, not to the full
// dataset: live-linked real transactions must still be able to refresh.
function normalizePlanningDefault(raw){
  if(!raw || typeof raw!=="object" || Array.isArray(raw)) return null;
  const validDate=value=>/^\d{4}-\d{2}-\d{2}$/.test(String(value||""));
  const sourceRules=raw.movingCostRules && typeof raw.movingCostRules==="object" && !Array.isArray(raw.movingCostRules) ? raw.movingCostRules : {};
  const rules=Object.fromEntries(Object.entries(sourceRules).filter(([id,rule])=>id && rule && PLANNING_COST_ANCHORS.includes(rule.anchor) && validDate(rule.originalDate))
    .map(([id,rule])=>[String(id),{anchor:rule.anchor,offsetDays:Math.max(-365,Math.min(365,Math.trunc(Number(rule.offsetDays)||0))),originalDate:String(rule.originalDate)}]));
  const sourceCosts=raw.movingCosts && typeof raw.movingCosts==="object" && !Array.isArray(raw.movingCosts) ? raw.movingCosts : {};
  const costs=Object.fromEntries(Object.entries(sourceCosts).filter(([id,cost])=>id && cost && validDate(cost.date) && Number.isFinite(Number(cost.amount)) && Number(cost.amount)>=0 && Number(cost.amount)<=999999999)
    .map(([id,cost])=>[String(id),{date:String(cost.date),amount:Math.round(Number(cost.amount)*100)/100}]));
  const profiles=raw.paycheckProfiles && typeof raw.paycheckProfiles==="object" && !Array.isArray(raw.paycheckProfiles) ? raw.paycheckProfiles : {};
  return {
    savedAt:String(raw.savedAt||""),
    name:String(raw.name||"Planning"),
    hypotheticalApplicationDate:validDate(raw.hypotheticalApplicationDate)?String(raw.hypotheticalApplicationDate):"",
    hypotheticalMoveDate:validDate(raw.hypotheticalMoveDate)?String(raw.hypotheticalMoveDate):"",
    moveDateMode:raw.moveDateMode==="manual"?"manual":"next-month",
    movingCostSetupDone:raw.movingCostSetupDone===true,
    endOnMoveSeriesIds:Array.isArray(raw.endOnMoveSeriesIds)?[...new Set(raw.endOnMoveSeriesIds.filter(Boolean).map(String))]:[],
    movingCostRules:rules,
    movingCosts:costs,
    paycheckProfiles:Object.fromEntries(["Mak","Ty"].filter(owner=>profiles[owner] && typeof profiles[owner]==="object" && !Array.isArray(profiles[owner]))
      .map(owner=>[owner,JSON.parse(JSON.stringify(profiles[owner]))]))
  };
}
function capturePlanningDefault(scenario){
  const costs=Object.fromEntries(planningMovingCosts(scenario)
    .filter(tx=>tx.status!=="cleared")
    .map(tx=>[tx.id,{date:tx.date,amount:Number(tx.amount || 0)}]));
  return normalizePlanningDefault({
    savedAt:new Date().toISOString(),
    name:scenario.name,
    hypotheticalApplicationDate:scenario.hypotheticalApplicationDate || "",
    hypotheticalMoveDate:scenario.hypotheticalMoveDate || "",
    moveDateMode:scenario.moveDateMode || "next-month",
    movingCostSetupDone:scenario.movingCostSetupDone===true,
    endOnMoveSeriesIds:[...(scenario.endOnMoveSeriesIds || [])],
    movingCostRules:JSON.parse(JSON.stringify(scenario.movingCostRules || {})),
    movingCosts:costs,
    paycheckProfiles:JSON.parse(JSON.stringify({
      Mak:scenario.dataset?.settings?.paycheckProfiles?.Mak || {},
      Ty:scenario.dataset?.settings?.paycheckProfiles?.Ty || {}
    }))
  });
}
function restorePlanningDefault(scenario){
  const saved=normalizePlanningDefault(scenario?.planningDefault);
  if(!scenario?.dataset || !saved) return false;
  // Restore date links first. An item added since the default was saved is
  // unlinked rather than deleted; its original (non-simulated) date returns.
  applyPlanningMovingCostRules(scenario,scenario.movingCostRules || {},JSON.parse(JSON.stringify(saved.movingCostRules)),
    saved.hypotheticalApplicationDate,saved.hypotheticalMoveDate);
  const byId=new Map((scenario.dataset.transactions || []).map(tx=>[tx.id,tx]));
  for(const [id,fields] of Object.entries(saved.movingCosts)){
    const tx=byId.get(id);
    // Protect transactions that actually cleared after this baseline was set.
    if(!tx || tx.status==="cleared") continue;
    tx.date=fields.date;
    tx.amount=fields.amount;
  }
  scenario.name=saved.name;
  scenario.hypotheticalApplicationDate=saved.hypotheticalApplicationDate;
  scenario.hypotheticalMoveDate=saved.hypotheticalMoveDate;
  scenario.moveDateMode=saved.moveDateMode;
  scenario.movingCostSetupDone=saved.movingCostSetupDone;
  scenario.endOnMoveSeriesIds=[...saved.endOnMoveSeriesIds];
  scenario.dataset.settings ||= {};
  scenario.dataset.settings.planningScenarioMeta ||= {};
  scenario.dataset.settings.planningScenarioMeta.name=saved.name;
  scenario.dataset.settings.paycheckProfiles ||= {};
  for(const owner of ["Mak","Ty"]){
    if(saved.paycheckProfiles[owner]) scenario.dataset.settings.paycheckProfiles[owner]=JSON.parse(JSON.stringify(saved.paycheckProfiles[owner]));
  }
  invalidateExpandedTransactionsCache();
  return true;
}
function planningDefaultStatusText(scenario){
  const saved=scenario?.planningDefault;
  if(!saved) return "No default saved yet. Set everything up, then save it as your starting point.";
  const date=new Date(saved.savedAt);
  return `Default saved ${Number.isFinite(date.getTime())?date.toLocaleString():"for this plan"}. It stays unchanged until you replace it.`;
}
function openPlanningScenarioSettings(){
  const scenario=activePlanningScenario();
  if(!scenario){ openCreatePlanningScenario(); return; }
  scenario.dataset.settings ||= {};
  scenario.dataset.settings.paycheckProfiles ||= {};
  const makProfile=scenario.dataset.settings.paycheckProfiles.Mak || {};
  const tyProfile=scenario.dataset.settings.paycheckProfiles.Ty || {};
  const moveCandidates=planningMoveSeriesCandidates(scenario);
  const selectedMoveIds=new Set(scenario.endOnMoveSeriesIds || []);
  const stopCount=moveCandidates.filter(tx=>selectedMoveIds.has(tx.id)).length;
  const movingCosts=planningMovingCosts(scenario);
  const savedCostRules=scenario.movingCostRules || {};
  // v2-336: v2-335 required a separate, easily missed Link action. On the
  // FIRST setup, preselect recognized moving costs. A saved explicit unlink
  // is respected forever (movingCostSetupDone), even when dates change.
  const firstSetup=!scenario.movingCostSetupDone && Object.keys(savedCostRules).length===0;
  const defaultLinkedCount=firstSetup ? movingCosts.filter(tx=>!!planningSuggestedCostRule(tx) && tx.status!=="cleared" && !planningMoveCostHasOverrides(tx)).length : 0;
  const applicationDate=scenario.hypotheticalApplicationDate || "";
  const moveDateMode=scenario.moveDateMode || (!scenario.hypotheticalMoveDate ? "next-month" : "manual");
  const shownMoveDate=moveDateMode==="next-month" && applicationDate ? planningFirstOfFollowingMonth(applicationDate) : (scenario.hypotheticalMoveDate || "");
  const costLinkCount=movingCosts.filter(tx=>!!savedCostRules[tx.id]).length;
  simpleTitle.textContent="Planning scenario";
  simpleFields.innerHTML=`
    <div class="planning-scenario-card">
      <p class="eyebrow">🧪 Calendar sandbox</p>
      <label>Name<input id="planningEditName" value="${escapeAttr(scenario.name)}" required></label>
      <p class="hint">Plan starts ${escapeAttr(scenario.snapshotDate)}. ${scenario.syncMode === "live" ? "Live-linked to real transactions; plan-only edits/deletions take priority. Changes here never modify real finances." : "Legacy one-time snapshot. Recreate it to enable automatic real-calendar updates and persistent exclusions."}</p>
      <div class="planning-scenario-accounts">${scenario.dataset.accounts.map(a=>`<span>${a.emoji||"💵"} ${escapeAttr(a.name)}</span>`).join("")}</div>
    </div>
    <div class="planning-scenario-card planning-default-settings">
      <div>
        <p class="eyebrow">📌 My planning default</p>
        <p class="hint">Save the current dates, moving-cost amounts and timing, bills to stop, and paycheck assumptions as your baseline. Experiment freely, then restore it in one tap. The default is <b>only for this scenario</b>, not your live transactions.</p>
      </div>
      <div class="planning-default-actions">
        <button type="button" id="planningSetDefaultBtn" class="primary small">📌 Set as default</button>
        <button type="button" id="planningRestoreDefaultBtn" class="ghost small" ${scenario.planningDefault?"":"disabled"}>↶ Revert to default</button>
      </div>
      <small id="planningDefaultStatus" class="planning-default-status" role="status">${escapeAttr(planningDefaultStatusText(scenario))}</small>
      <small class="hint">Setting a default also saves any edits currently shown in this form. Reverting does not delete other plan-only transactions, undo completed payments, or roll back new real activity.</small>
    </div>
    <div class="planning-scenario-card planning-move-settings">
      <div>
        <p class="eyebrow">🏠 What-if moving date</p>
        <p class="hint">Choose a hypothetical move-in date. Checked recurring bills disappear <b>starting on that date</b>, but remain in Real. Change the date to December or February and they automatically return or stop on the new schedule. Cleared history stays visible.</p>
      </div>
      <div class="planning-dates-grid">
        <label>Application date (optional)
          <input id="planningApplicationDate" type="date" min="${escapeAttr(scenario.snapshotDate)}" value="${escapeAttr(applicationDate)}" onchange="updatePlanningMoveDatePreview()">
        </label>
        <label>Move-in date rule
          <select id="planningMoveDateMode" onchange="updatePlanningMoveDatePreview()">
            <option value="next-month" ${moveDateMode==="next-month"?"selected":""}>1st of month after application</option>
            <option value="manual" ${moveDateMode==="manual"?"selected":""}>Set move-in date myself</option>
          </select>
        </label>
        <label>Hypothetical move-in date
          <input id="planningMoveDate" type="date" min="${escapeAttr(scenario.snapshotDate)}" value="${escapeAttr(shownMoveDate)}">
          <small id="planningMoveDateHint">Used for bills ending and moving expense dates.</small>
        </label>
      </div>
      <details class="planning-move-list">
        <summary><b>Recurring bills to stop when we move</b><small>${stopCount} selected • tap to choose</small></summary>
        <div class="planning-move-list-body">
          <input id="planningMoveBillSearch" type="search" placeholder="Find Storage, Leesa…" aria-label="Search recurring bills" oninput="filterPlanningMoveSeries(this.value)">
          <div class="planning-move-choices">
            ${moveCandidates.length ? moveCandidates.map(tx=>{
              const acct= (scenario.dataset.accounts || []).find(a=>a.id===tx.accountId)?.name || "Other account";
              const search=String(tx.title+" "+acct+" "+tx.date).toLowerCase();
              return `<label class="planning-move-series-option" data-search="${escapeAttr(search)}"><input type="checkbox" class="planning-move-series-choice" value="${escapeAttr(tx.id)}" ${selectedMoveIds.has(tx.id)?"checked":""}><span><b>${escapeAttr(tx.title)}</b><small>${escapeAttr(acct)} • ${money(Number(tx.amount || 0))} • started ${escapeAttr(tx.date)}</small></span></label>`;
            }).join("") : `<p class="hint">No recurring bills in this plan.</p>`}
          </div>
        </div>
      </details>
      <p class="hint">This is reversible: uncheck a bill or clear the move date to restore its planned occurrences. It doesn't alter or end the real bill. Bills you already deleted manually in this plan remain deleted.</p>
    </div>
    <div class="planning-scenario-card planning-cost-settings">
      <div>
        <p class="eyebrow">📦 Moving cost schedule</p>
        <p class="hint">Change the test dates above, then adjust <b>timing and amounts</b> for all the moving costs below. Recognized costs are preselected on your first setup; you can uncheck anything you don't want linked. Saved plan-only changes won't affect Real.</p>
        <p class="planning-cost-preview" id="planningCostsSummary" aria-live="polite"></p>
      </div>
      <details class="planning-cost-list">
        <summary><b>Manage moving expenses</b><small id="planningMovingCostCount">${costLinkCount || defaultLinkedCount} selected • ${movingCosts.length} available</small></summary>
        <div class="planning-cost-list-body" oninput="updatePlanningMovingCostPreview()" onchange="updatePlanningMovingCostPreview()">
          <div class="planning-cost-list-tools"><button type="button" class="ghost small" onclick="suggestPlanningMovingCosts()">Select suggested dates</button><small>Amounts are editable even if a cost's date is unlinked. Verify deposit timing with the landlord.</small></div>
          ${movingCosts.length ? movingCosts.map(tx=>{
            const saved=savedCostRules[tx.id];
            const suggested=planningSuggestedCostRule(tx) || {anchor:"move",offsetDays:0};
            const rule=saved || suggested;
            const recurring=isRecurring(tx);
            const warning=planningMoveCostHasOverrides(tx);
            const selected=!!saved || (firstSetup && !!planningSuggestedCostRule(tx) && tx.status!=="cleared" && !warning);
            return `<div class="planning-cost-row" data-id="${escapeAttr(tx.id)}" data-title="${escapeAttr(tx.title)}" data-repeat="${recurring?"true":"false"}">
              <label class="planning-cost-name"><input class="planning-cost-enabled" type="checkbox" ${selected?"checked":""}><span><b>${escapeAttr(tx.title)}</b><small>${recurring?"Monthly recurring":"One-time expense"} • original ${escapeAttr(saved?.originalDate || tx.date)}</small></span></label>
              <div class="planning-cost-edit">
                <label>Amount ($)${recurring?" per month":""}
                  <input class="planning-cost-amount" type="number" min="0" max="999999999" step="0.01" value="${escapeAttr(Number(tx.amount||0).toFixed(2))}" ${tx.status==="cleared"?"disabled":""}>
                </label>
                <label>When
                  <select class="planning-cost-anchor">
                    <option value="application" ${rule.anchor==="application"?"selected":""}>Application date</option>
                    <option value="move" ${rule.anchor==="move"?"selected":""}>Move-in date</option>
                    <option value="month-after-application" ${rule.anchor==="month-after-application"?"selected":""}>1st of month after applying</option>
                    <option value="month-after-move" ${rule.anchor==="month-after-move"?"selected":""}>1st of month after moving</option>
                  </select>
                </label>
                <label>Days before (−) / after (+)
                  <input class="planning-cost-offset" type="number" min="-365" max="365" step="1" value="${escapeAttr(rule.offsetDays ?? 0)}">
                </label>
              </div>
              <small class="planning-cost-date-preview"></small>
              ${tx.status==="cleared"?`<small class="planning-cost-warning">Cleared: its date and amount are locked to preserve history.</small>`:""}
              ${warning?`<small class="planning-cost-warning">This recurring item has individual date edits; remove those overrides before linking.</small>`:""}
            </div>`;
          }).join("") : `<p class="hint">No planning-only expenses yet. Add moving costs directly in Planning, then reopen these settings to link them.</p>`}
        </div>
      </details>
      <p class="hint">Linked costs follow the application/move date. Amount edits save to <b>this plan only</b>, whether or not a date is linked. Unlinking restores the original date but keeps your amount. Landlords may require deposits before move-in.</p>
    </div>
    <div class="planning-scenario-card planning-paycheck-settings">
      <div>
        <p class="eyebrow">💵 Paycheck assumptions</p>
        <p class="hint">These values apply only to this planning scenario. Future auto-paychecks recalculate from them; cleared paycheck history stays fixed.</p>
      </div>
      <div class="planning-paycheck-grid">
        <div class="planning-paycheck-profile">
          <b>Mak</b>
          <div class="two-col">
            <label>Hourly rate<input id="planningMakHourlyRate" type="number" min="0" step="0.01" value="${escapeAttr(makProfile.hourlyRate ?? 24)}"></label>
            <label>Hours / workday<input id="planningMakHoursPerWorkday" type="number" min="0" step="0.25" value="${escapeAttr(makProfile.hoursPerWorkday ?? 8)}"></label>
          </div>
          <div class="two-col">
            <label>Deduction %<input id="planningMakDeductionPercent" type="number" min="0" step="0.01" value="${escapeAttr(makProfile.deductionPercent ?? 18.51)}"></label>
            <label>Fixed deduction<input id="planningMakFixedDeduction" type="number" min="0" step="0.01" value="${escapeAttr(makProfile.fixedDeduction ?? 0)}"></label>
          </div>
          <small>Uses pay-period weekdays unless that paycheck has an hours override.</small>
        </div>
        <div class="planning-paycheck-profile">
          <b>Ty</b>
          <div class="two-col">
            <label>Hourly rate<input id="planningTyHourlyRate" type="number" min="0" step="0.01" value="${escapeAttr(tyProfile.hourlyRate ?? 22)}"></label>
            <label>Default hours<input id="planningTyDefaultHours" type="number" min="0" step="0.25" value="${escapeAttr(tyProfile.defaultHours ?? 38)}"></label>
          </div>
          <div class="two-col">
            <label>Deduction %<input id="planningTyDeductionPercent" type="number" min="0" step="0.01" value="${escapeAttr(tyProfile.deductionPercent ?? 18.51)}"></label>
            <label>Fixed deduction<input id="planningTyFixedDeduction" type="number" min="0" step="0.01" value="${escapeAttr(tyProfile.fixedDeduction ?? 0)}"></label>
          </div>
          <small>Uses default hours unless that paycheck has an hours override.</small>
        </div>
      </div>
    </div>
    <button type="button" class="ghost" onclick="simpleModal.close(); openCreatePlanningScenario();">＋ Create another scenario</button>`;
  updatePlanningMoveDatePreview();
  simpleSubmit=()=>{
    const name=String(document.getElementById("planningEditName")?.value || "").trim();
    if(!name){ alert("Give the scenario a name."); return false; }
    updatePlanningMoveDatePreview();
    const applicationDate=String(document.getElementById("planningApplicationDate")?.value || "");
    const moveDateMode=String(document.getElementById("planningMoveDateMode")?.value || "manual");
    const moveDate=String(document.getElementById("planningMoveDate")?.value || "");
    if(applicationDate && (!/^\d{4}-\d{2}-\d{2}$/.test(applicationDate) || toISO(parseDate(applicationDate))!==applicationDate || applicationDate<scenario.snapshotDate)){
      alert(`Choose an application date on or after ${scenario.snapshotDate}, or leave it blank.`);
      return false;
    }
    if(moveDate && (!/^\d{4}-\d{2}-\d{2}$/.test(moveDate) || toISO(parseDate(moveDate))!==moveDate || moveDate<scenario.snapshotDate)){
      alert(`Choose a move date on or after ${scenario.snapshotDate}, or leave it blank.`);
      return false;
    }
    const oldRules=scenario.movingCostRules || {};
    const newRules={};
    const amountEdits=new Map();
    const costById=new Map(planningMovingCosts(scenario).map(tx=>[tx.id,tx]));
    for(const row of document.querySelectorAll(".planning-cost-row")){
      const id=row.dataset.id;
      const tx=costById.get(id);
      if(!tx) continue;
      const amountInput=row.querySelector(".planning-cost-amount");
      const amountRaw=String(amountInput?.value || "").trim();
      // Validate BEFORE modifying any data. Keep cents precise and do not
      // silently turn an accidentally blank amount into a $0 moving cost.
      if(tx.status!=="cleared"){
        const amount=Number(amountRaw);
        if(!/^\d+(?:\.\d{1,2})?$/.test(amountRaw) || !Number.isFinite(amount) || amount<0 || amount>999999999){
          alert(`Enter a valid amount (up to 2 decimal places) for “${tx.title}”.`);
          amountInput?.focus();
          return false;
        }
        amountEdits.set(id,Math.round(amount*100)/100);
      }
      if(!row.querySelector(".planning-cost-enabled")?.checked) continue;
      if(planningMoveCostHasOverrides(tx)){
        alert(`“${tx.title}” has individual recurrence edits. Remove those before linking this cost to moving dates.`);
        return false;
      }
      const anchor=String(row.querySelector(".planning-cost-anchor")?.value || "");
      const offsetRaw=String(row.querySelector(".planning-cost-offset")?.value || "0");
      const offsetDays=Number(offsetRaw);
      if(!PLANNING_COST_ANCHORS.includes(anchor) || !Number.isInteger(offsetDays) || Math.abs(offsetDays)>365){
        alert(`Choose a valid timing rule and whole-day offset (−365 to +365) for ${tx.title}.`);
        return false;
      }
      const rule={anchor,offsetDays,originalDate:oldRules[id]?.originalDate || tx.date};
      const nextDate=planningCostDate(rule,applicationDate,moveDate);
      if(nextDate && nextDate<scenario.snapshotDate){
        alert(`“${tx.title}” would fall before the plan starts (${scenario.snapshotDate}). Adjust its timing or the plan start date.`);
        return false;
      }
      newRules[id]=rule;
    }
    scenario.hypotheticalApplicationDate=applicationDate;
    scenario.moveDateMode=moveDateMode;
    scenario.hypotheticalMoveDate=moveDate;
    scenario.endOnMoveSeriesIds=[...document.querySelectorAll(".planning-move-series-choice:checked")].map(el=>el.value);
    applyPlanningMovingCostRules(scenario,oldRules,newRules,applicationDate,moveDate);
    for(const [id,amount] of amountEdits){
      const tx=costById.get(id);
      if(tx && tx.status!=="cleared") tx.amount=amount;
    }
    // An explicitly unchecked item must remain unchecked on later reopens.
    scenario.movingCostSetupDone=true;
    const rescheduled=Object.values(newRules).map(rule=>planningCostDate(rule,applicationDate,moveDate) || rule.originalDate).filter(Boolean).sort();
    if(rescheduled.length && calendarMode==="planning"){
      const earliest=rescheduled[0];
      const hasMonth=rescheduled.some(day=>day.slice(0,7)===toISO(startOfMonth(calendarDate)).slice(0,7));
      if(!hasMonth) calendarDate=parseDate(earliest);
    }
    scenario.name=name;
    scenario.dataset.settings ||= {};
    scenario.dataset.settings.planningScenarioMeta ||= {};
    scenario.dataset.settings.planningScenarioMeta.name=name;
    scenario.dataset.settings.paycheckProfiles ||= {};
    scenario.dataset.settings.paycheckProfiles.Mak={
      ...(scenario.dataset.settings.paycheckProfiles.Mak || {}),
      enabled:true,
      mode:"pay-period-weekdays",
      hourlyRate:Number(document.getElementById("planningMakHourlyRate")?.value || 0),
      hoursPerWorkday:Number(document.getElementById("planningMakHoursPerWorkday")?.value || 0),
      deductionPercent:Number(document.getElementById("planningMakDeductionPercent")?.value || 0),
      fixedDeduction:Number(document.getElementById("planningMakFixedDeduction")?.value || 0)
    };
    scenario.dataset.settings.paycheckProfiles.Ty={
      ...(scenario.dataset.settings.paycheckProfiles.Ty || {}),
      enabled:true,
      mode:"fixed-hours",
      hourlyRate:Number(document.getElementById("planningTyHourlyRate")?.value || 0),
      defaultHours:Number(document.getElementById("planningTyDefaultHours")?.value || 0),
      deductionPercent:Number(document.getElementById("planningTyDeductionPercent")?.value || 0),
      fixedDeduction:Number(document.getElementById("planningTyFixedDeduction")?.value || 0)
    };
  };
  document.getElementById("planningSetDefaultBtn")?.addEventListener("click",()=>{
    if(scenario.planningDefault && !confirm("Replace this plan's saved default with the current settings and moving costs?")) return;
    // Same validation and save as the regular Save button, including changes
    // in collapsed cost rows. Users do not have to Save before setting default.
    if(simpleSubmit && simpleSubmit()===false) return;
    scenario.planningDefault=capturePlanningDefault(scenario);
    if(saveData()===false) return;
    document.getElementById("planningRestoreDefaultBtn").disabled=false;
    document.getElementById("planningDefaultStatus").textContent=planningDefaultStatusText(scenario);
  });
  document.getElementById("planningRestoreDefaultBtn")?.addEventListener("click",()=>{
    if(!scenario.planningDefault) return;
    if(!confirm("Revert this plan to your saved default? Current what-if dates, cost amounts, timing and paycheck settings will be replaced. Real transactions and unrelated plan-only transactions stay unchanged.")) return;
    if(!restorePlanningDefault(scenario)) return;
    if(saveData()===false) return;
    // Close to show the restored calendar immediately; reopening Settings
    // displays restored values rather than an obsolete unsaved form.
    simpleModal.close();
  });
  simpleDelete=()=>{
    if(!confirm(`Delete the “${scenario.name}” planning scenario? Your real finances will not be affected.`)) return false;
    const root=moneyNestRootData();
    root.settings.planningScenarios=root.settings.planningScenarios.filter(s=>s.id!==scenario.id);
    const remaining=root.settings.planningScenarios[0] || null;
    planningScenarioId=remaining?.id || "";
    calendarMode=remaining ? "planning" : "real";
    syncCalendarDataContext();
    saveUiPrefs();
  };
  deleteSimpleBtn.style.display="inline-block";
  deleteSimpleBtn.textContent="Delete";
  simpleModal.showModal();
}
function focusPlanningStartMonth(scenario){
  const start=String(scenario?.snapshotDate || "");
  if(!/^\d{4}-\d{2}-\d{2}$/.test(start)) return;
  const month=toISO(startOfMonth(calendarDate));
  if(month < `${start.slice(0,7)}-01`) calendarDate=parseDate(start);
}
function setCalendarMode(mode){
  const next=mode==="planning" ? "planning" : "real";
  if(next==="planning" && !planningScenarios().length){
    realDataContext();
    openCreatePlanningScenario();
    return;
  }
  calendarMode=next;
  if(next==="planning") focusPlanningStartMonth(activePlanningScenario());
  syncCalendarDataContext();
  saveUiPrefs();
  applyMoneyNestPalette();
  renderSelectors();
  renderCalendar();
}
function setPlanningScenario(id){
  const scenario=planningScenarioById(id);
  if(!scenario) return;
  planningScenarioId=scenario.id;
  calendarMode="planning";
  focusPlanningStartMonth(scenario);
  syncCalendarDataContext();
  saveUiPrefs();
  applyMoneyNestPalette();
  renderSelectors();
  renderCalendar();
}
window.setCalendarMode=setCalendarMode;
window.setPlanningScenario=setPlanningScenario;
window.openCreatePlanningScenario=openCreatePlanningScenario;
window.openPlanningScenarioSettings=openPlanningScenarioSettings;


function budgetSpendingBucketId(budget){
  return normalizedSpendingBucketId(budget?.spendingBucketId);
}
function normalizedBudgetMeasurement(budget){
  return budget?.measurement === "net-saved" ? "net-saved" : "activity";
}
function budgetSavingsAccountId(budget){
  return typeof budget?.savingsAccountId === "string" ? budget.savingsAccountId : "";
}
function isNetSavedBudget(budget){
  return normalizedBudgetMeasurement(budget) === "net-saved";
}
function budgetHasSelector(budget){
  if(isNetSavedBudget(budget)) return !!budgetSavingsAccountId(budget);
  return budgetCategoryIds(budget).length > 0 || !!budgetSpendingBucketId(budget);
}


function isMedicalDebtLike(debt){
  const text = `${debt?.type || ""} ${debt?.company || ""} ${debt?.name || ""}`.toLowerCase();
  return text.includes("medical") || text.includes("accessone") || text.includes("access one") || text.includes("middleton") || text.includes("smiles");
}
function isMedicalDebt(debt){
  const label = typeof debtTypeLabel === "function" ? debtTypeLabel(debt?.type) : debt?.type;
  return debt?.type === "Medical" || label === "Medical" || isMedicalDebtLike(debt);
}
function debtPaymentCategoryId(debt){
  if(!debt) return "unassigned";
  if(debt.type === "Credit Card") return "credit-card-payment";
  if(debt.type === "Buy Now, Pay Later") return "klarna";
  if(debt.type === "Medical") return "medical";
  if(debt.type === "Loan") return "loan-payment";
  return "unassigned";
}


function normalizeLoanForecastHistory(history){
  if(!Array.isArray(history)) return [];
  return history.map(item=>({
    date:item.date || "",
    balanceBefore:item.balanceBefore === "" || item.balanceBefore === undefined ? "" : Number(item.balanceBefore),
    amount:item.amount === "" || item.amount === undefined ? 0 : Number(item.amount || 0),
    fees:item.fees === "" || item.fees === undefined ? 0 : Number(item.fees || item.feeAmount || 0),
    interest:item.interest === "" || item.interest === undefined ? 0 : Number(item.interest || item.interestAmount || 0),
    principal:item.principal === "" || item.principal === undefined ? "" : Number(item.principal || item.principalAmount || 0),
    source:item.source || "history"
  })).filter(item=>item.amount > 0);
}
function defaultLoanForecastHistoryForDebt(debt){
  const type = debt?.type === "Klarna" ? "Buy Now, Pay Later" : debt?.type;
  const label = `${debt?.owner || ""} ${debt?.company || ""} ${debt?.name || ""}`.toLowerCase();
  if(type !== "Loan" || !(label.includes("auto") || label.includes("car"))) return [];
  if(label.includes("ty")){
    return normalizeLoanForecastHistory([
      {date:"2026-06-03", balanceBefore:11780.00, amount:70.00, fees:39.46, interest:15.23, principal:15.31, source:"Book1"},
      {date:"2026-05-27", balanceBefore:11834.70, amount:70.00, fees:0.00, interest:15.30, principal:54.70, source:"Book1"},
      {date:"2026-05-20", balanceBefore:11889.33, amount:70.00, fees:0.00, interest:15.37, principal:54.63, source:"Book1"},
      {date:"2026-05-13", balanceBefore:11943.89, amount:70.00, fees:0.00, interest:15.44, principal:54.56, source:"Book1"},
      {date:"2026-05-06", balanceBefore:11943.89, amount:70.00, fees:40.07, interest:13.25, principal:16.68, source:"Book1"},
      {date:"2026-04-30", balanceBefore:12012.82, amount:70.00, fees:0.00, interest:17.75, principal:52.25, source:"Book1"}
    ]);
  }
  if(label.includes("mak")){
    return normalizeLoanForecastHistory([
      {date:"2026-05-08", balanceBefore:6807.29, amount:222.00, fees:22.80, interest:47.27, principal:151.93, source:"Book1"},
      {date:"2026-04-09", balanceBefore:6952.73, amount:222.00, fees:23.29, interest:53.27, principal:145.44, source:"Book1"},
      {date:"2026-03-08", balanceBefore:7101.63, amount:222.00, fees:23.79, interest:49.31, principal:148.90, source:"Book1"}
    ]);
  }
  return [];
}


function normalizeLegacyDebtRefs(value){
  if(!Array.isArray(value)) return [];
  const seen=new Set();
  return value.map(ref=>({
    field:ref?.field === "debtAccountId" ? "debtAccountId" : "linkedDebtId",
    debtId:String(ref?.debtId || ""),
    resolvedAt:String(ref?.resolvedAt || "")
  })).filter(ref=>{
    if(!ref.debtId) return false;
    const key=`${ref.field}:${ref.debtId}`;
    if(seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function normalizePlanningTransaction(tx){
  return {
    ...tx,
    accountId:tx?.accountId || "",
    debtAccountId:tx?.debtAccountId || "",
    transferToAccountId:tx?.transferToAccountId || "",
    linkedDebtId:tx?.linkedDebtId || "",
    ...(normalizeLegacyDebtRefs(tx?.legacyDebtRefs).length ? {legacyDebtRefs:normalizeLegacyDebtRefs(tx?.legacyDebtRefs)} : {}),
    categoryId:tx?.categoryId || "unassigned",
    spendingBucketId:normalizedSpendingBucketId(tx?.spendingBucketId),
    recurrence:{
      ...(tx?.recurrence || {type:"none", interval:1}),
      weekendHandling:tx?.recurrence?.weekendHandling || "none"
    },
    dateOverrides:tx?.dateOverrides || {},
    occurrenceOverrides:tx?.occurrenceOverrides || {},
    linkedTransactionIds:Array.isArray(tx?.linkedTransactionIds) ? [...new Set(tx.linkedTransactionIds.filter(Boolean).map(String))] : [],
    pendingReimbursement:!!tx?.pendingReimbursement,
    recurringSourceId:tx?.recurringSourceId || "",
    recurrenceSourceId:tx?.recurrenceSourceId || "",
    originalDate:tx?.originalDate || "",
    wasRecurringOccurrence:!!tx?.wasRecurringOccurrence
  };
}
function normalizePlanningScenarioDataset(rawDataset, scenarioMeta={}, root=null){
  const source = rawDataset && typeof rawDataset === "object" ? rawDataset : {};
  const fallbackRoot = root && typeof root === "object" ? root : {};
  const dataset = source;
  dataset.schemaVersion = CURRENT_SCHEMA_VERSION;
  dataset.accounts = Array.isArray(dataset.accounts) ? dataset.accounts.map((a,index)=>({
    ...a,
    id:String(a?.id || uid()),
    name:String(a?.name || `Account ${index+1}`),
    type:a?.type || "cash",
    startingBalance:Number(a?.startingBalance || 0),
    paycheckAccount:!!a?.paycheckAccount,
    order:Number.isFinite(Number(a?.order)) ? Number(a.order) : index
  })) : [];
  dataset.debts = Array.isArray(dataset.debts) ? dataset.debts : JSON.parse(JSON.stringify(fallbackRoot.debts || []));
  dataset.budgets = [];
  dataset.categories = Array.isArray(dataset.categories) && dataset.categories.length
    ? dataset.categories
    : JSON.parse(JSON.stringify(fallbackRoot.categories || standardCategories()));
  dataset.transactions = Array.isArray(dataset.transactions) ? dataset.transactions.map(normalizePlanningTransaction) : [];
  dataset.settings = dataset.settings && typeof dataset.settings === "object" ? dataset.settings : {};
  dataset.settings.buffer = Number.isFinite(Number(dataset.settings.buffer)) ? Number(dataset.settings.buffer) : Number(fallbackRoot.settings?.buffer || 50);
  dataset.settings.transactionTemplates = Array.isArray(dataset.settings.transactionTemplates) ? dataset.settings.transactionTemplates : [];
  dataset.settings.paycheckProfiles = dataset.settings.paycheckProfiles && typeof dataset.settings.paycheckProfiles === "object"
    ? dataset.settings.paycheckProfiles
    : JSON.parse(JSON.stringify(fallbackRoot.settings?.paycheckProfiles || {}));
  // Appearance is an app-wide preference, not scenario state. Refresh it from the
  // root dataset during normalization so older planning scenarios that accidentally
  // saved a default/temporary palette repair themselves on load.
  dataset.settings.appearance = JSON.parse(JSON.stringify(fallbackRoot.settings?.appearance || {}));
  dataset.settings.planningScenarioMeta = {
    id:String(scenarioMeta.id || dataset.settings.planningScenarioMeta?.id || ""),
    name:String(scenarioMeta.name || dataset.settings.planningScenarioMeta?.name || "Planning"),
    snapshotDate:String(scenarioMeta.snapshotDate || dataset.settings.planningScenarioMeta?.snapshotDate || todayISO())
  };
  delete dataset.settings.planningScenarios;
  return dataset;
}

function normalizePlanningScenarios(root){
  root.settings ||= {};
  const raw = Array.isArray(root.settings.planningScenarios) ? root.settings.planningScenarios : [];
  root.settings.planningScenarios = raw.map((scenario,index)=>{
    const id=String(scenario?.id || uid());
    const name=String(scenario?.name || `Scenario ${index+1}`).trim() || `Scenario ${index+1}`;
    const snapshotDate=/^\d{4}-\d{2}-\d{2}$/.test(String(scenario?.snapshotDate || "")) ? String(scenario.snapshotDate) : todayISO();
    const sourceAccountIds=Array.isArray(scenario?.sourceAccountIds) ? [...new Set(scenario.sourceAccountIds.filter(Boolean).map(String))] : [];
    return {
      id,
      name,
      createdAt:scenario?.createdAt || new Date().toISOString(),
      snapshotDate,
      sourceAccountIds,
      syncMode:scenario?.syncMode === "live" ? "live" : "snapshot",
      mirrorBaseline:scenario?.syncMode === "live" && scenario?.mirrorBaseline && typeof scenario.mirrorBaseline === "object" ? {...scenario.mirrorBaseline} : {},
      overriddenSourceIds:scenario?.syncMode === "live" && Array.isArray(scenario?.overriddenSourceIds) ? [...new Set(scenario.overriddenSourceIds.map(String))] : [],
      excludedSourceIds:scenario?.syncMode === "live" && Array.isArray(scenario?.excludedSourceIds) ? [...new Set(scenario.excludedSourceIds.map(String))] : [],
      hypotheticalMoveDate:/^\d{4}-\d{2}-\d{2}$/.test(String(scenario?.hypotheticalMoveDate || "")) ? String(scenario.hypotheticalMoveDate) : "",
      hypotheticalApplicationDate:/^\d{4}-\d{2}-\d{2}$/.test(String(scenario?.hypotheticalApplicationDate || "")) ? String(scenario.hypotheticalApplicationDate) : "",
      moveDateMode:scenario?.moveDateMode==="next-month" || (!scenario?.moveDateMode && !scenario?.hypotheticalMoveDate) ? "next-month" : "manual",
      movingCostSetupDone:scenario?.movingCostSetupDone === true,
      planningDefault:normalizePlanningDefault(scenario?.planningDefault),
      movingCostRules:Object.fromEntries(Object.entries(scenario?.movingCostRules && typeof scenario.movingCostRules==="object" && !Array.isArray(scenario.movingCostRules) ? scenario.movingCostRules : {})
        .filter(([id,rule])=>id && rule && PLANNING_COST_ANCHORS.includes(rule.anchor) && /^\d{4}-\d{2}-\d{2}$/.test(String(rule.originalDate || "")))
        .map(([id,rule])=>[String(id),{anchor:rule.anchor,offsetDays:Math.max(-365,Math.min(365,Math.trunc(Number(rule.offsetDays)||0))),originalDate:String(rule.originalDate)}])),
      endOnMoveSeriesIds:Array.isArray(scenario?.endOnMoveSeriesIds) ? [...new Set(scenario.endOnMoveSeriesIds.filter(Boolean).map(String))] : [],
      dataset:normalizePlanningScenarioDataset(scenario?.dataset || {}, {id,name,snapshotDate}, root)
    };
  });
}

function normalizeData(raw){
  const incoming = raw || createStarterData();
  const fallbackCategories = standardCategories();
  const inferredSchema = Number(incoming.schemaVersion || (incoming.settings?.appearance ? 215 : incoming.settings ? 175 : 100));
  if(inferredSchema < 200) saveLocalMeta({olderSchemaWarning:{from:inferredSchema,to:CURRENT_SCHEMA_VERSION,at:new Date().toISOString()}});
  const d = incoming;
  d.schemaVersion = CURRENT_SCHEMA_VERSION;
  if(!Array.isArray(d.categories)) d.categories = JSON.parse(JSON.stringify(fallbackCategories));

  // v1 stored categories as plain strings. v2 stores full category objects.
  if(typeof d.categories[0] === "string"){
    d.categories = d.categories.map((name,i)=>({
      id: slug(name),
      name,
      emoji: fallbackCategories[i % fallbackCategories.length]?.emoji || "",
      color: fallbackCategories[i % fallbackCategories.length]?.color || "#8c6f4d"
    }));
  }

  // Local helper that uses the in-progress normalized data object,
  // not the global `data` variable, which does not exist yet during startup.
  const localFindCategoryId = (name) => {
    return d.categories.find(c => c.name === name)?.id || d.categories[0]?.id || "income";
  };

  d.transactions = (d.transactions || []).map(tx => {
    if(!tx.categoryId && tx.category) tx.categoryId = localFindCategoryId(tx.category);
    if(tx.accountId === undefined) tx.accountId = "";
    if(tx.debtAccountId === undefined) tx.debtAccountId = "";
    tx.spendingBucketId = normalizedSpendingBucketId(tx.spendingBucketId);
    if(tx.linkedDebtId === undefined) tx.linkedDebtId = "";
    const legacyDebtRefs=normalizeLegacyDebtRefs(tx.legacyDebtRefs);
    if(legacyDebtRefs.length) tx.legacyDebtRefs=legacyDebtRefs;
    else delete tx.legacyDebtRefs;
    if(tx.transferToAccountId === undefined) tx.transferToAccountId = "";
    tx.pendingReimbursement = tx.pendingReimbursement === true || String(tx.pendingReimbursement).toLowerCase() === "true";
    if(tx.reimbursementToAccountId === undefined) tx.reimbursementToAccountId = tx.pendingReimbursement ? (tx.transferToAccountId || "") : "";
    if(!tx.recurrence){
      tx.recurrence = tx.repeat ? { type:"monthly", interval:1 } : { type:"none", interval:1 };
    }
    if(tx.type === "income" && /paycheck/i.test(tx.title || "")){
      tx.type = "paycheck";
    }
    if(tx.type === "paycheck" && (!tx.categoryId || tx.categoryId === "unassigned")){
      tx.categoryId = "income";
    }
    if(tx.type === "paycheck" && tx.accountId === "mak-checking" && tx.autoMakPaycheck){
      if(!tx.categoryId || tx.categoryId === "unassigned") tx.categoryId = "income";
      tx.recurrence = {type:"monthly", interval:1, weekendHandling:"previous-friday"};
      const day = parseDate(tx.date || todayISO()).getDate();
      if(day <= 12){
        tx.date = (tx.date || todayISO()).slice(0,8) + "07";
        tx.notes = tx.notes || "monthly on the 7th, move weekend to Friday";
      } else {
        tx.date = (tx.date || todayISO()).slice(0,8) + "22";
        tx.notes = tx.notes || "monthly on the 22nd, move weekend to Friday";
      }
    }
    return tx;
  });

  d.budgets = (d.budgets || []).map(b => {
    if(!b.categoryId && b.category) b.categoryId = localFindCategoryId(b.category);
    b.emoji = typeof b.emoji === "string" ? b.emoji.trim() : "";
    b.categoryIds = Array.isArray(b.categoryIds) ? [...new Set(b.categoryIds.filter(Boolean))] : [];
    if(!b.categoryIds.length && b.categoryId) b.categoryIds = [b.categoryId];
    b.categoryIds = b.categoryIds.filter(id => id && !isBudgetExcludedCategory(id));
    b.excludedCategoryIds = Array.isArray(b.excludedCategoryIds) ? [...new Set(b.excludedCategoryIds.filter(Boolean))] : [];
    b.excludedCategoryIds = b.excludedCategoryIds.filter(id => id && !isBudgetExcludedCategory(id));
    const excludedBudgetCategoryIds = new Set(b.excludedCategoryIds);
    b.categoryIds = b.categoryIds.filter(id => !excludedBudgetCategoryIds.has(id));
    b.categoryId = b.categoryIds[0] || ""; // legacy fallback for older versions
    b.spendingBucketId = normalizedSpendingBucketId(b.spendingBucketId);
    b.spendingType = ["auto","bills","extra"].includes(b.spendingType) ? b.spendingType : "auto";
    b.measurement = b.measurement === "net-saved" ? "net-saved" : "activity";
    b.savingsAccountId = typeof b.savingsAccountId === "string" ? b.savingsAccountId : "";
    b.targetDirection = b.targetDirection === "min" ? "min" : "max";
    if(b.measurement === "net-saved") b.targetDirection = "min";
    b.amountMethod = ["fixed","occurrence","paycheck"].includes(b.amountMethod) ? b.amountMethod : "fixed";
    b.occurrenceWeekday = Math.min(6, Math.max(0, Number.isFinite(Number(b.occurrenceWeekday)) ? Number(b.occurrenceWeekday) : 3));
    b.paycheckOwner = ["Mak","Ty"].includes(b.paycheckOwner) ? b.paycheckOwner : "Ty";
    b.monthlyAmountOverrides = b.monthlyAmountOverrides && typeof b.monthlyAmountOverrides === "object" && !Array.isArray(b.monthlyAmountOverrides)
      ? Object.fromEntries(Object.entries(b.monthlyAmountOverrides).filter(([month,value])=>/^\d{4}-\d{2}$/.test(month) && Number.isFinite(Number(value)) && Number(value) >= 0).map(([month,value])=>[month,Number(value)]))
      : {};
    const legacyAccountId = b.accountId || "";
    const requestedScope = ["single","all","selected"].includes(b.accountScope) ? b.accountScope : (legacyAccountId ? "single" : "all");
    b.accountScope = requestedScope;
    b.accountIds = Array.isArray(b.accountIds) ? [...new Set(b.accountIds.filter(Boolean))] : [];
    if(requestedScope === "single"){
      b.accountId = legacyAccountId || b.accountIds[0] || "";
      b.accountIds = b.accountId ? [b.accountId] : [];
      if(!b.accountId) b.accountScope = "all";
    } else if(requestedScope === "selected"){
      if(!b.accountIds.length && legacyAccountId) b.accountIds = [legacyAccountId];
      b.accountId = b.accountIds[0] || ""; // legacy fallback for older app versions
      if(!b.accountIds.length) b.accountScope = "all";
    } else {
      b.accountId = "";
      b.accountIds = [];
    }
    return b;
  });

  // Keep category IDs stable and remove accidental duplicate IDs.
  const byCategoryId = new Map();
  (d.categories || []).forEach(c=>{
    if(!c || !c.id) return;
    byCategoryId.set(c.id, {...(byCategoryId.get(c.id) || {}), ...c});
  });
  d.categories = [...byCategoryId.values()].map(c=>({
    ...c,
    spendingType:["bills","extra"].includes(c?.spendingType) ? c.spendingType : "auto"
  })).sort((a,b)=>String(a.name || "").localeCompare(String(b.name || "")));

  d.settings ||= {buffer:50};
  // v2-284: reviewed recurring-health findings are synced/backed up with settings.
  // The review state never changes transactions or recurrence rules; it only
  // remembers an acknowledged health signal until that signal materially changes.
  if(!d.settings.recurringHealthReviews || typeof d.settings.recurringHealthReviews !== "object" || Array.isArray(d.settings.recurringHealthReviews)){
    d.settings.recurringHealthReviews = {};
  }
  normalizePaletteSettings(d);
  d.settings.transactionTemplates ||= [];
  d.settings.paycheckProfiles ||= {};
  d.settings.paycheckProfiles.Mak ||= {
    enabled:true,
    hourlyRate:24,
    hoursPerWorkday:8,
    deductionPercent:18.51,
    fixedDeduction:0,
    mode:"pay-period-weekdays"
  };
  d.settings.paycheckProfiles.Ty ||= {
    enabled:true,
    hourlyRate:22,
    defaultHours:38,
    deductionPercent:18.51,
    fixedDeduction:0,
    mode:"fixed-hours"
  };
  d.settings.openDebtTypes ||= [];
  d.settings.openDebtCompanies ||= [];
  d.settings.debtTypeLabels ||= {
    "Credit Card": "Credit Cards",
    "Loan": "Loans",
    "Medical": "Medical",
    "Klarna": "Buy Now, Pay Later",
    "Buy Now, Pay Later": "Buy Now, Pay Later"
  };
  d.accounts ||= [];
  d.debts ||= [];

  d.accounts = d.accounts.map((account, index) => ({
    ...account,
    emoji: account.emoji || (account.name?.toLowerCase().includes("savings") ? "🏦" : "💵"),
    color: account.color || "#8c6f4d",
    order: account.order ?? index,
    goalAmount: account.goalAmount ?? 0,
    goalName: account.goalName || ""
  }));

  d.debts = d.debts.map((debt, index) => {
    const normalizedType = debt.type === "Klarna"
      ? "Buy Now, Pay Later"
      : (isMedicalDebtLike(debt) ? "Medical" : debt.type);
    return {
    ...debt,
    type: normalizedType,
    emoji: debt.emoji || (normalizedType === "Medical" ? "🩺" : normalizedType === "Loan" ? "📄" : normalizedType === "Buy Now, Pay Later" ? "🩷" : "💳"),
    color: debt.color || (normalizedType === "Medical" ? "#8936ff" : "#8c6f4d"),
    startingBalance: debt.startingBalance ?? debt.originalBalance ?? debt.statementBalance ?? debt.balance ?? 0,
    // Legacy/currentBalance imports are preserved, but live Current Balance is now calculated from Starting Balance + cleared debt transactions.
    balance: debt.balance ?? debt.currentBalance ?? debt.statementBalance ?? debt.startingBalance ?? debt.originalBalance ?? 0,
    trackingStartDate: debt.trackingStartDate || debt.balanceStartDate || debt.currentBalanceStartDate || "",
    statementDate: debt.statementDate || "",
    dueDate: debt.dueDate || "",
    statementBalance: debt.statementBalance ?? debt.startingBalance ?? debt.balance ?? 0,
    minDue: debt.minDue ?? 0,
    manualExtra: debt.manualExtra ?? 0,
    paymentStatus: debt.paymentStatus || "not-set",
    loanForecastBreakdownMode: debt.loanForecastBreakdownMode || debt.loanEstimateMode || "auto",
    loanFeeTiming: debt.loanFeeTiming || "auto",
    loanEstPrincipalPct: debt.loanEstPrincipalPct ?? debt.loanPrincipalPct ?? "",
    loanEstInterestPct: debt.loanEstInterestPct ?? debt.loanInterestPct ?? "",
    loanEstFeePct: debt.loanEstFeePct ?? debt.loanFeePct ?? "",
    loanForecastHistory: normalizeLoanForecastHistory((debt.loanForecastHistory && debt.loanForecastHistory.length) ? debt.loanForecastHistory : defaultLoanForecastHistoryForDebt({...debt, type: normalizedType})),
    frozenLocked: debt.frozenLocked || false,
    archived: !!debt.archived,
    archivedAt: debt.archivedAt || "",
    notes: debt.notes || "",
    order: debt.order ?? index
  };
  });

  d.transactions = d.transactions.map(tx => ({
    ...tx,
    categoryId: normalizeCategoryId(tx.categoryId || "unassigned"),
    spendingBucketId: normalizedSpendingBucketId(tx.spendingBucketId),
    autoMakPaycheck: !!tx.autoMakPaycheck,
    recurrence: {
      ...(tx.recurrence || {type:"none", interval:1}),
      weekendHandling: tx.recurrence?.weekendHandling || "none"
    },
    loanPrincipalAmount: tx.loanPrincipalAmount === undefined || tx.loanPrincipalAmount === "" ? "" : Number(tx.loanPrincipalAmount),
    loanInterestAmount: tx.loanInterestAmount === undefined || tx.loanInterestAmount === "" ? "" : Number(tx.loanInterestAmount),
    loanFeeAmount: tx.loanFeeAmount === undefined || tx.loanFeeAmount === "" ? "" : Number(tx.loanFeeAmount),
    loanBalanceAdjustment: tx.loanBalanceAdjustment === undefined || tx.loanBalanceAdjustment === "" ? "" : Number(tx.loanBalanceAdjustment),
    dateOverrides: tx.dateOverrides || {},
    occurrenceOverrides: tx.occurrenceOverrides || {},
    linkedTransactionIds: Array.isArray(tx.linkedTransactionIds) ? [...new Set(tx.linkedTransactionIds.filter(Boolean).map(String))] : [],
    recurringSourceId: tx.recurringSourceId || "",
    recurrenceSourceId: tx.recurrenceSourceId || "",
    originalDate: tx.originalDate || "",
    wasRecurringOccurrence: !!tx.wasRecurringOccurrence
  }));

  normalizePlanningScenarios(d);
  return d;
}
function slug(s){ return String(s).toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/(^-|-$)/g,"") || uid(); }
function loadData(){
  const saved = localStorage.getItem(STORAGE_KEY);
  if(saved){
    try{
      const loaded = normalizeData(JSON.parse(saved));
      startupLocalLoadIssue = "";
      return loaded;
    } catch(err){
      startupLocalLoadIssue = err?.message || String(err);
      // Never replace an existing browser copy with starter data just because a
      // newer app version hit a startup-normalization bug. Preserve the raw local
      // copy so a reload after an app fix (or an explicit cloud/JSON restore) can
      // recover it intact.
      console.error("Money Nest could not load the saved local copy. The saved browser data was preserved.", err);
      return normalizeData(createStarterData());
    }
  }
  try{
    const old = localStorage.getItem("moneyNest.v1");
    if(old){
      const loaded = normalizeData(JSON.parse(old));
      startupLocalLoadIssue = "";
      return loaded;
    }
  } catch(err){
    startupLocalLoadIssue = err?.message || String(err);
    console.error("Money Nest could not load the legacy local copy. The saved browser data was preserved.", err);
    return normalizeData(createStarterData());
  }
  const starter = createStarterData();
  try{ persistPrimaryDataRaw(JSON.stringify(starter)); startupLocalLoadIssue = ""; }
  catch(err){ lastLocalSaveError=err?.message||String(err); console.warn("Money Nest could not persist starter data",err); }
  return normalizeData(starter);
}
function loadChangeHistory(){
  try{ return JSON.parse(localStorage.getItem(CHANGE_HISTORY_KEY) || "[]"); }
  catch(err){ return []; }
}
function changeHistoryBreadcrumb(item){
  return {
    id:item?.id || uid(),
    at:item?.at || new Date().toISOString(),
    label:item?.label || "Changed Money Nest data",
    storageLimited:true
  };
}
function compactChangeHistoryForStorage(history,maxBytes=CHANGE_HISTORY_MAX_BYTES){
  const normalized=(history || []).filter(Boolean).slice(0,CHANGE_HISTORY_MAX_ITEMS);
  const compacted=[];
  normalized.forEach(item=>{
    const fullCandidate=[...compacted,item];
    if(storageTextBytes(JSON.stringify(fullCandidate))<=maxBytes){
      compacted.push(item);
      return;
    }
    // Preserve the visible audit breadcrumb even when another full undo snapshot
    // would exceed the byte budget. The newest snapshot therefore gets first
    // claim on undo capacity and older entries gracefully become read-only.
    const breadcrumb=changeHistoryBreadcrumb(item);
    const breadcrumbCandidate=[...compacted,breadcrumb];
    if(storageTextBytes(JSON.stringify(breadcrumbCandidate))<=maxBytes) compacted.push(breadcrumb);
  });
  return compacted;
}
function saveChangeHistory(history){
  const compacted=compactChangeHistoryForStorage(history);
  try{
    writeStorageVerified(localStorage,CHANGE_HISTORY_KEY,JSON.stringify(compacted));
    return compacted;
  } catch(err){
    console.warn("Could not save byte-capped undoable change history",err);
  }
  // Last-resort: keep only tiny non-undoable breadcrumbs. Primary finance data
  // always has priority over browser-local undo convenience.
  try{
    const tiny=(history || []).filter(Boolean).slice(0,CHANGE_HISTORY_MAX_ITEMS).map(changeHistoryBreadcrumb);
    writeStorageVerified(localStorage,CHANGE_HISTORY_KEY,JSON.stringify(tiny));
    return tiny;
  } catch(err){
    try{ localStorage.removeItem(CHANGE_HISTORY_KEY); }catch(removeErr){}
    return [];
  }
}
function compactExistingChangeHistoryStorage(){
  try{
    const raw=localStorage.getItem(CHANGE_HISTORY_KEY) || "";
    if(!raw) return {beforeBytes:0,afterBytes:0,changed:false};
    const history=loadChangeHistory();
    const beforeBytes=storageTextBytes(raw);
    const compacted=compactChangeHistoryForStorage(history);
    const nextRaw=JSON.stringify(compacted);
    if(raw!==nextRaw) writeStorageVerified(localStorage,CHANGE_HISTORY_KEY,nextRaw);
    return {beforeBytes,afterBytes:storageTextBytes(nextRaw),changed:raw!==nextRaw};
  }catch(err){
    console.warn("Could not compact existing Recent Changes storage",err);
    return {beforeBytes:0,afterBytes:0,changed:false,error:err?.message||String(err)};
  }
}

function snapshotCategoryLabel(snapshot, categoryId){
  const cat = (snapshot?.categories || []).find(c=>c.id === categoryId);
  return cat ? `${cat.emoji || ""} ${cat.name || "Unassigned"}`.trim() : (categoryId || "Unassigned");
}
function snapshotAccountLabel(snapshot, accountId){
  const acc = (snapshot?.accounts || []).find(a=>a.id === accountId);
  return acc ? `${acc.emoji || ""} ${acc.name || "Account"}`.trim() : (accountId || "None");
}
function snapshotDebtLabel(snapshot, debtId){
  const debt = (snapshot?.debts || []).find(d=>d.id === debtId);
  if(!debt) return debtId || "None";
  return `${debt.emoji || ""} ${debt.company ? debt.company + " • " : ""}${debt.name || "Debt"}`.trim();
}
function moneyBrief(value){
  const n = Number(value || 0);
  try{ return n.toLocaleString(undefined, {style:"currency", currency:"USD"}); }
  catch(err){ return `$${n.toFixed(2)}`; }
}
function txRouteLabel(tx, snapshot){
  if(!tx) return "";
  const parts = [];
  if(tx.accountId) parts.push(`From ${snapshotAccountLabel(snapshot, tx.accountId)}`);
  if(tx.transferToAccountId) parts.push(`To ${snapshotAccountLabel(snapshot, tx.transferToAccountId)}`);
  if(tx.debtAccountId) parts.push(`Card/debt ${snapshotDebtLabel(snapshot, tx.debtAccountId)}`);
  if(tx.linkedDebtId && tx.linkedDebtId !== tx.debtAccountId) parts.push(`Linked ${snapshotDebtLabel(snapshot, tx.linkedDebtId)}`);
  return parts.join(" • ");
}
function txOneLine(tx, snapshot){
  if(!tx) return "Unknown transaction";
  const cat = snapshotCategoryLabel(snapshot, tx.categoryId || "unassigned");
  const route = txRouteLabel(tx, snapshot);
  const bits = [
    `${tx.date || "no date"}`,
    `${tx.type || "transaction"}`,
    `${tx.status || "status unknown"}`,
    cat,
    route
  ].filter(Boolean);
  return `${tx.title || "Untitled"} • ${moneyBrief(tx.amount)} • ${bits.join(" • ")}`;
}
function txFieldValue(field, tx, snapshot){
  if(!tx) return "";
  switch(field){
    case "amount": return moneyBrief(tx.amount);
    case "categoryId": return snapshotCategoryLabel(snapshot, tx.categoryId || "unassigned");
    case "accountId": return snapshotAccountLabel(snapshot, tx.accountId);
    case "transferToAccountId": return snapshotAccountLabel(snapshot, tx.transferToAccountId);
    case "debtAccountId": return snapshotDebtLabel(snapshot, tx.debtAccountId);
    case "linkedDebtId": return snapshotDebtLabel(snapshot, tx.linkedDebtId);
    case "loanPrincipalAmount": return tx.loanPrincipalAmount === "" || tx.loanPrincipalAmount === undefined ? "blank" : moneyBrief(tx.loanPrincipalAmount);
    case "loanInterestAmount": return tx.loanInterestAmount === "" || tx.loanInterestAmount === undefined ? "blank" : moneyBrief(tx.loanInterestAmount);
    case "loanFeeAmount": return tx.loanFeeAmount === "" || tx.loanFeeAmount === undefined ? "blank" : moneyBrief(tx.loanFeeAmount);
    default: return tx[field] === undefined || tx[field] === "" ? "blank" : String(tx[field]);
  }
}
function txDiffLine(beforeTx, afterTx, beforeSnapshot, afterSnapshot){
  const fields = [
    ["title","Title"], ["date","Date"], ["amount","Amount"], ["type","Type"], ["status","Status"], ["categoryId","Category"],
    ["accountId","Cash account"], ["transferToAccountId","Transfer to"], ["debtAccountId","Debt/card account"], ["linkedDebtId","Linked debt"],
    ["loanPrincipalAmount","Principal"], ["loanInterestAmount","Interest"], ["loanFeeAmount","Fees"]
  ];
  const changed = [];
  fields.forEach(([field,label])=>{
    const a = JSON.stringify(beforeTx?.[field] ?? "");
    const b = JSON.stringify(afterTx?.[field] ?? "");
    if(a !== b){
      changed.push(`${label}: ${txFieldValue(field, beforeTx, beforeSnapshot)} → ${txFieldValue(field, afterTx, afterSnapshot)}`);
    }
  });
  return changed.length ? changed.join("; ") : "Transaction details changed";
}
function changeActionLabel(kind){
  if(kind === "added") return "Remove this";
  if(kind === "edited") return "Undo this edit";
  if(kind === "deleted") return "Restore this";
  return "Undo this";
}
function changeTxItemHTML(t, snapshot, className, historyIndex, kind, extraHTML=""){
  const id = String(t?.id || "").replace(/'/g, "\\'");
  return `<li class="${className || ""}"><div class="change-tx-line"><span>${txOneLine(t, snapshot)}${extraHTML}</span><button type="button" class="ghost tiny" onclick="event.preventDefault(); event.stopPropagation(); undoSingleTransactionChange(${historyIndex}, '${kind}', '${id}')">${changeActionLabel(kind)}</button></div></li>`;
}
function buildCompactChangeDetails(before, after){
  const beforeTx = before.transactions || [];
  const afterTx = after.transactions || [];
  const beforeMap = new Map(beforeTx.map(t=>[t.id,t]));
  const afterMap = new Map(afterTx.map(t=>[t.id,t]));
  const added = afterTx.filter(t=>!beforeMap.has(t.id));
  const removed = beforeTx.filter(t=>!afterMap.has(t.id));
  const edited = afterTx
    .filter(t=>beforeMap.has(t.id) && JSON.stringify(beforeMap.get(t.id)) !== JSON.stringify(t))
    .map(t=>({before:beforeMap.get(t.id), after:t, diff:txDiffLine(beforeMap.get(t.id), t, before, after)}));
  return {
    added: added.slice(0, 12),
    edited: edited.slice(0, 12),
    removed: removed.slice(0, 12),
    addedCount: added.length,
    editedCount: edited.length,
    removedCount: removed.length,
    debtChanged: JSON.stringify(before.debts || []) !== JSON.stringify(after.debts || []),
    accountChanged: JSON.stringify(before.accounts || []) !== JSON.stringify(after.accounts || []),
    settingsChanged: JSON.stringify(before.settings || {}) !== JSON.stringify(after.settings || {}),
    afterSnapshotLite: {
      accounts: after.accounts || [],
      debts: after.debts || [],
      categories: after.categories || []
    },
    beforeSnapshotLite: {
      accounts: before.accounts || [],
      debts: before.debts || [],
      categories: before.categories || []
    }
  };
}
function compactChangeDetailsHTML(details, historyIndex=0){
  if(!details) return "";
  const chunks = [];
  const afterSnap = details.afterSnapshotLite || {};
  const beforeSnap = details.beforeSnapshotLite || {};
  const added = details.added || [];
  const edited = details.edited || [];
  const removed = details.removed || [];
  if(added.length){
    chunks.push(`<div><b>Added</b><ul>${added.map(t=>changeTxItemHTML(t, afterSnap, "added-change", historyIndex, "added")).join("")}${(details.addedCount || added.length) > added.length ? `<li>+${(details.addedCount || 0) - added.length} more</li>` : ""}</ul></div>`);
  }
  if(edited.length){
    chunks.push(`<div><b>Edited</b><ul>${edited.map(pair=>changeTxItemHTML(pair.after, afterSnap, "", historyIndex, "edited", `<br><small>${pair.diff || "Transaction details changed"}</small>`)).join("")}${(details.editedCount || edited.length) > edited.length ? `<li>+${(details.editedCount || 0) - edited.length} more</li>` : ""}</ul></div>`);
  }
  if(removed.length){
    chunks.push(`<div><b>Deleted</b><ul>${removed.map(t=>changeTxItemHTML(t, beforeSnap, "deleted-change", historyIndex, "deleted")).join("")}${(details.removedCount || removed.length) > removed.length ? `<li>+${(details.removedCount || 0) - removed.length} more</li>` : ""}</ul></div>`);
  }
  if(!chunks.length && details.debtChanged) chunks.push(`<div><b>Debt/account settings changed</b><small> Open a JSON backup if you need the exact audit trail.</small></div>`);
  if(!chunks.length && details.accountChanged) chunks.push(`<div><b>Cash account settings changed</b><small> Open a JSON backup if you need the exact audit trail.</small></div>`);
  if(!chunks.length && details.settingsChanged) chunks.push(`<div><b>Settings/templates changed</b><small> This may include filters, templates, paycheck settings, or app preferences.</small></div>`);
  return chunks.join("");
}
function changeDetailsHTML(item, historyIndex=0){
  if(item?.storageLimited){
    return `<small>Recorded, but undo details were not saved because browser storage was tight. Export a JSON backup before big edits.</small>`;
  }
  if(item?.details){
    return compactChangeDetailsHTML(item.details, historyIndex) || `<small>No detail summary available for this change.</small>`;
  }
  try{
    const before = JSON.parse(item.before || "{}");
    const after = JSON.parse(item.after || "{}");
    const beforeTx = before.transactions || [];
    const afterTx = after.transactions || [];
    const beforeMap = new Map(beforeTx.map(t=>[t.id,t]));
    const afterMap = new Map(afterTx.map(t=>[t.id,t]));
    const added = afterTx.filter(t=>!beforeMap.has(t.id));
    const removed = beforeTx.filter(t=>!afterMap.has(t.id));
    const edited = afterTx.filter(t=>beforeMap.has(t.id) && JSON.stringify(beforeMap.get(t.id)) !== JSON.stringify(t));
    const chunks = [];
    const listItems = (items, snapshot, className="", kind="edited") => items.slice(0,8).map(t=>changeTxItemHTML(t, snapshot, className, historyIndex, kind)).join("") + (items.length > 8 ? `<li>+${items.length - 8} more</li>` : "");
    if(added.length) chunks.push(`<div><b>Added</b><ul>${listItems(added, after, "added-change", "added")}</ul></div>`);
    if(edited.length) chunks.push(`<div><b>Edited</b><ul>${edited.slice(0,8).map(t=>changeTxItemHTML(t, after, "", historyIndex, "edited", `<br><small>${txDiffLine(beforeMap.get(t.id), t, before, after)}</small>`)).join("")}${edited.length > 8 ? `<li>+${edited.length - 8} more</li>` : ""}</ul></div>`);
    if(removed.length) chunks.push(`<div><b>Deleted</b><ul>${listItems(removed, before, "deleted-change", "deleted")}</ul></div>`);

    const debtChanged = JSON.stringify(before.debts || []) !== JSON.stringify(after.debts || []);
    const accountChanged = JSON.stringify(before.accounts || []) !== JSON.stringify(after.accounts || []);
    const settingsChanged = JSON.stringify(before.settings || {}) !== JSON.stringify(after.settings || {});
    if(!chunks.length && debtChanged) chunks.push(`<div><b>Debt/account settings changed</b><small> Open the before/after JSON backup if you need an exact audit trail.</small></div>`);
    if(!chunks.length && accountChanged) chunks.push(`<div><b>Cash account settings changed</b><small> Open the before/after JSON backup if you need an exact audit trail.</small></div>`);
    if(!chunks.length && settingsChanged) chunks.push(`<div><b>Settings/templates changed</b><small> This may include filters, templates, paycheck settings, or app preferences.</small></div>`);
    return chunks.join("") || `<small>No detail summary available for this change.</small>`;
  } catch(err){
    return `<small>Could not read detail summary for this change.</small>`;
  }
}
function undoSingleTransactionChange(historyIndex, kind, txId){
  const history = loadChangeHistory();
  const item = history[historyIndex];
  if(!item){ alert("That recent change is no longer available."); return; }
  if(item.storageLimited){
    alert("That entry was saved without undo details because browser storage was tight.");
    return;
  }
  let before, after, beforeTx, afterTx;
  try{
    before = item.before ? JSON.parse(item.before || "{}") : {};
    after = item.after ? JSON.parse(item.after || "{}") : {};
    if(item.details){
      const editedPair = (item.details.edited || []).find(pair=>pair?.before?.id === txId || pair?.after?.id === txId);
      beforeTx = (item.details.removed || []).find(t=>t.id === txId) || editedPair?.before || (before.transactions || []).find(t=>t.id === txId);
      afterTx = (item.details.added || []).find(t=>t.id === txId) || editedPair?.after || (after.transactions || []).find(t=>t.id === txId);
    } else {
      beforeTx = (before.transactions || []).find(t=>t.id === txId);
      afterTx = (after.transactions || []).find(t=>t.id === txId);
    }
  } catch(err){
    alert("Could not read that change snapshot.");
    return;
  }
  let label = "Undo this transaction change";
  if(kind === "added") label = `Remove added transaction: ${(afterTx?.title || "Untitled")}?`;
  if(kind === "edited") label = `Undo edit to transaction: ${(afterTx?.title || beforeTx?.title || "Untitled")}?`;
  if(kind === "deleted") label = `Restore deleted transaction: ${(beforeTx?.title || "Untitled")}?`;
  if(!confirm(label)) return;

  data.transactions ||= [];
  const currentIndex = data.transactions.findIndex(t=>t.id === txId);
  if(kind === "added"){
    if(currentIndex === -1){ alert("That added transaction is already gone."); return; }
    data.transactions.splice(currentIndex, 1);
  } else if(kind === "edited"){
    if(!beforeTx){ alert("Could not find the previous version for that transaction."); return; }
    if(currentIndex === -1){ alert("That transaction is currently missing, so I cannot undo only its edit. Try restoring it from the deleted section if available."); return; }
    data.transactions[currentIndex] = JSON.parse(JSON.stringify(beforeTx));
  } else if(kind === "deleted"){
    if(!beforeTx){ alert("Could not find the deleted transaction snapshot."); return; }
    if(currentIndex !== -1){ alert("That transaction already exists again."); return; }
    data.transactions.push(JSON.parse(JSON.stringify(beforeTx)));
  } else {
    alert("Unknown undo action.");
    return;
  }

  saveData();
  alert("That one transaction change was undone.");
}
window.undoSingleTransactionChange = undoSingleTransactionChange;
function summarizeDataChange(beforeRaw, afterRaw){
  try{
    const before = JSON.parse(beforeRaw || "{}");
    const after = JSON.parse(afterRaw || "{}");
    const beforeTx = before.transactions || [];
    const afterTx = after.transactions || [];
    const beforeMap = new Map(beforeTx.map(t=>[t.id,t]));
    const afterMap = new Map(afterTx.map(t=>[t.id,t]));

    const added = afterTx.filter(t=>!beforeMap.has(t.id));
    const removed = beforeTx.filter(t=>!afterMap.has(t.id));
    const edited = afterTx.filter(t=>beforeMap.has(t.id) && JSON.stringify(beforeMap.get(t.id)) !== JSON.stringify(t));

    if(added.length === 1) return `Added transaction: ${added[0].title || "Untitled"}`;
    if(removed.length === 1) return `Deleted transaction: ${removed[0].title || "Untitled"}`;
    if(edited.length === 1) return `Edited transaction: ${edited[0].title || "Untitled"}`;
    if(added.length || removed.length || edited.length) return `Changed transactions (${added.length} added, ${edited.length} edited, ${removed.length} deleted)`;

    const beforeDebts = before.debts || [];
    const afterDebts = after.debts || [];
    if(JSON.stringify(beforeDebts) !== JSON.stringify(afterDebts)) return "Changed debt accounts";

    const beforeAccounts = before.accounts || [];
    const afterAccounts = after.accounts || [];
    if(JSON.stringify(beforeAccounts) !== JSON.stringify(afterAccounts)) return "Changed cash accounts";

    const beforeSettings = before.settings || {};
    const afterSettings = after.settings || {};
    if(JSON.stringify(beforeSettings) !== JSON.stringify(afterSettings)) return "Changed settings/templates";

    return "Changed Money Nest data";
  } catch(err){
    return "Changed Money Nest data";
  }
}
function recordChangeSnapshot(beforeRaw, afterRaw){
  if(suppressChangeHistory || !beforeRaw || !afterRaw || beforeRaw === afterRaw) return;
  const history = loadChangeHistory();
  let details = null;
  try{ details = buildCompactChangeDetails(JSON.parse(beforeRaw || "{}"), JSON.parse(afterRaw || "{}")); }
  catch(err){ details = null; }
  history.unshift({
    id: uid(),
    at: new Date().toISOString(),
    label: summarizeDataChange(beforeRaw, afterRaw),
    before: beforeRaw,
    // v2-175: keep compact details instead of a second full after-snapshot so
    // Recent Changes keeps saving reliably on iPhone/localStorage-limited browsers.
    details
  });
  saveChangeHistory(history);
}
function saveData(){
  if(startupLocalLoadIssue){
    console.error("Blocked local save because the browser copy failed to load at startup:", startupLocalLoadIssue);
    alert("Money Nest did not load the saved browser copy correctly, so it blocked this save to protect your local data. Reload after updating Money Nest, or explicitly load cloud/JSON data first.");
    return false;
  }
  // Plan-only edits are recognized against the last mirrored baseline before
  // persisting. This also records a recurring deletion (one / future / whole)
  // so subsequent live refreshes cannot reintroduce it.
  if(isPlanningDataContext()) captureLivePlanningChanges(activePlanningScenario());
  // Data is usually mutated in-place before saveData() is called. Clear any
  // expanded-occurrence snapshots before the following render can reuse them.
  invalidateExpandedTransactionsCache();
  const storageData = moneyNestRootData();
  storageData.schemaVersion = CURRENT_SCHEMA_VERSION;
  const beforeRaw = localStorage.getItem(STORAGE_KEY);
  const afterRaw = JSON.stringify(storageData);
  try{
    // v2-316: the finance blob always wins over undo history when browser storage
    // is tight. Verify the write before updating timestamps or claiming success.
    const persisted=persistPrimaryDataRaw(afterRaw);
    if(persisted.recovered) console.warn("Money Nest cleared Recent Changes history to make room for the primary data save.");
  }catch(err){
    console.error("Money Nest local save failed; existing saved browser data was preserved when possible.",err);
    try{ renderBackupHealthIndicator(); renderVersionSaveIndicator(); }catch(renderErr){}
    alert(`Money Nest could not save this change to browser storage. The app will not mark it backed up or auto-save it to cloud. Export a JSON backup now if this tab contains changes you need to keep.\n\n${err.message || err}`);
    return false;
  }
  // Scenario edits are intentionally isolated from real-finance undo history.
  // Save undo history only after the primary finance blob is safely persisted so
  // history can never crowd out the data it is meant to protect.
  if(!isPlanningDataContext()) recordChangeSnapshot(beforeRaw, afterRaw);
  touchLocalMoneyNestData();
  try {
    render();
    maybeQueueCloudAutoSave();
  } catch (err) {
    console.error(err);
    document.body.insertAdjacentHTML("afterbegin", `<div style="margin:12px;padding:12px;border-radius:14px;background:#fff3f0;border:1px solid #d66;color:#5b2620;font-family:system-ui">
      <b>Money Nest hit a render issue.</b><br>
      Send Mak's debugging goblin this error: ${err.message}
    </div>`);
  }
  return true;
}

window.addEventListener("error", event => {
  console.error(event.error || event.message);
  if(document.querySelector(".money-nest-error-toast")) return;
  document.body.insertAdjacentHTML("afterbegin", `<div class="money-nest-error-toast" style="position:fixed;left:12px;right:12px;top:12px;z-index:99999;padding:12px;border-radius:14px;background:#fff3f0;border:1px solid #d66;color:#5b2620;font-family:system-ui">
    <b>Money Nest hit an error:</b> ${event.message}
  </div>`);
});
function categoryById(id){
  const matches = (data.categories || []).filter(c=>c.id===id);
  return matches[matches.length - 1] || {id:"uncat", name:"Unassigned", emoji:"", color:"#ddd"};
}
function sortedCategories(){
  return [...(data.categories || [])].sort((a,b)=>String(a.name || "").localeCompare(String(b.name || "")));
}
function normalizeCategories(){
  const byId = new Map();
  (data.categories || []).forEach(c=>{
    if(!c || !c.id) return;
    byId.set(c.id, {...(byId.get(c.id) || {}), ...c});
  });
  data.categories = [...byId.values()].map(c=>({
    ...c,
    spendingType:["bills","extra"].includes(c?.spendingType) ? c.spendingType : "auto"
  })).sort((a,b)=>String(a.name || "").localeCompare(String(b.name || "")));
}
function accountById(id){ return data.accounts.find(a=>a.id===id); }
function debtById(id){ return data.debts.find(d=>d.id===id); }
function isDebtArchived(debt){ return !!debt?.archived; }
function activeDebts(list=data.debts){ return (list || []).filter(debt=>!isDebtArchived(debt)); }
function archivedDebts(list=data.debts){ return (list || []).filter(debt=>isDebtArchived(debt)); }
function debtLinkedTransactionCount(debtId){
  return (data.transactions || []).filter(tx=>tx.linkedDebtId===debtId || tx.debtAccountId===debtId).length;
}
function setDebtArchivedState(debtId, archived, options={}){
  const debt=debtById(debtId);
  if(!debt) return false;
  debt.archived=!!archived;
  debt.archivedAt=archived ? (debt.archivedAt || new Date().toISOString()) : "";
  // Make the archive action visibly reversible. A newly archived debt should
  // immediately appear with its Restore button instead of being hidden inside
  // a collapsed details row. The user can collapse the section afterward.
  if(archived) debtOpenState.archivedDebtsOpen=true;
  else if(!archivedDebts().length) debtOpenState.archivedDebtsOpen=false;
  if(options.persist){
    saveData();
    renderSelectors();
    if(currentView === "debtDetail" && selectedDebtId === debtId) renderDebtDetail();
    else render();
  }
  return true;
}
window.archiveDebt=(debtId)=>{
  const debt=debtById(debtId);
  if(!debt || isDebtArchived(debt)) return;
  const linked=debtLinkedTransactionCount(debtId);
  const message=`Archive ${debt.name || "this debt"}?\n\nIt will be hidden from active debt totals, reminders, utilization, and new debt/payment pickers. ${linked ? `${linked} linked saved transaction${linked===1?"":"s"} will stay connected to this debt.` : "Its saved history will be preserved."} Existing transactions and recurring bills are not deleted or changed.`;
  if(!confirm(message)) return;
  setDebtArchivedState(debtId,true,{persist:true});
};
window.restoreDebt=(debtId)=>{ setDebtArchivedState(debtId,false,{persist:true}); };
window.permanentlyDeleteDebt=(debtId)=>{
  const debt=debtById(debtId);
  if(!debt) return;
  const linked=debtLinkedTransactionCount(debtId);
  const warning=`Permanently delete ${debt.name || "this debt"}?\n\nThis removes the debt record itself and cannot be undone from the debt screen.${linked ? ` ${linked} saved transaction${linked===1?"":"s"} will keep their debt ID as historical removed-debt links.` : ""}\n\nArchive is safer if you only want it out of the active list.`;
  if(!confirm(warning)) return;
  if(!confirm("Last check: permanently delete this debt record?")) return;
  data.debts=data.debts.filter(item=>item.id!==debtId);
  selectedDebtId = selectedDebtId===debtId ? "" : selectedDebtId;
  if(simpleModal?.open) simpleModal.close();
  saveData();
  renderSelectors();
  if(currentView === "debtDetail") setView("accounts");
  else render();
};


function moveWeekendDate(date, handling){
  const d = new Date(date);
  if(!handling || handling === "none") return d;
  const day = d.getDay();
  if(handling === "next-monday"){
    if(day === 6) d.setDate(d.getDate()+2);
    if(day === 0) d.setDate(d.getDate()+1);
  }
  if(handling === "previous-friday"){
    if(day === 6) d.setDate(d.getDate()-1);
    if(day === 0) d.setDate(d.getDate()-2);
  }
  return d;
}
const RECURRENCE_SKIP_DATE = "9999-12-31";
function isSkippedOccurrenceDate(value){
  return value === RECURRENCE_SKIP_DATE || value === "__deleted__";
}
function occurrenceDateFor(tx, dateObj){
  const originalISO = toISO(dateObj);
  const overrideDate = tx.dateOverrides?.[originalISO];
  if(isSkippedOccurrenceDate(overrideDate)) return RECURRENCE_SKIP_DATE;
  if(overrideDate) return overrideDate;
  // A relative monthly bill is stored by its *due date*, while cash flow
  // follows the earlier withdrawal date. Shift before applying weekend rules.
  const relativeDays = tx.recurrence?.type === "monthly-due-offset"
    ? Math.max(1, Math.min(31, Number(tx.recurrence.daysBeforeDue || 5))) : 0;
  const scheduled = relativeDays ? addDays(dateObj, -relativeDays) : dateObj;
  const moved = moveWeekendDate(scheduled, tx.recurrence?.weekendHandling || "none");
  return toISO(moved);
}
function displayDateWithOverride(tx){
  return tx.overrideFrom ? `${tx.date} (moved from ${tx.overrideFrom})` : tx.date;
}


function isMakAccountId(accountId){
  const a = accountById(accountId);
  return !!a && a.name.toLowerCase().includes("mak");
}
function adjustedFridayBeforeWeekend(year, month, day){
  const d = new Date(year, month, day, 12);
  if(d.getDay() === 6) d.setDate(d.getDate() - 1); // Saturday -> Friday
  if(d.getDay() === 0) d.setDate(d.getDate() - 2); // Sunday -> Friday
  return d;
}
function weekdaysBetweenInclusive(start, end){
  let count = 0;
  let d = parseDate(toISO(start));
  const final = parseDate(toISO(end));

  while(d <= final){
    const day = d.getDay();
    if(day >= 1 && day <= 5) count++;
    d = addDays(d, 1);
  }

  return count;
}
function makPayPeriodForPayDate(dateISO){
  const d = parseDate(dateISO);
  const y = d.getFullYear();
  const m = d.getMonth();

  // Actual paydays are scheduled on the 7th and 22nd.
  // If they land on a weekend, the actual deposit moves back to Friday.
  // We compare the entered/occurrence date against the adjusted paydays first.
  const pay7 = adjustedFridayBeforeWeekend(y, m, 7);
  const pay22 = adjustedFridayBeforeWeekend(y, m, 22);

  const isSeventhPay = sameDay(d, pay7) || d.getDate() === 7;
  const isTwentySecondPay = sameDay(d, pay22) || d.getDate() === 22;

  if(isTwentySecondPay){
    return {
      label: `1st–15th`,
      start: new Date(y, m, 1, 12),
      end: new Date(y, m, 15, 12)
    };
  }

  if(isSeventhPay){
    const prev = new Date(y, m - 1, 1, 12);
    return {
      label: `16th–last day`,
      start: new Date(prev.getFullYear(), prev.getMonth(), 16, 12),
      end: endOfMonth(prev)
    };
  }

  // Fallback for manually-entered dates near the early-month payday.
  if(d.getDate() <= 12){
    const prev = new Date(y, m - 1, 1, 12);
    return {
      label: `16th–last day`,
      start: new Date(prev.getFullYear(), prev.getMonth(), 16, 12),
      end: endOfMonth(prev)
    };
  }

  return {
    label: `1st–15th`,
    start: new Date(y, m, 1, 12),
    end: new Date(y, m, 15, 12)
  };
}
function accountOwnerName(accountId){
  return accountById(accountId)?.owner || "";
}
function paycheckProfileForAccount(accountId){
  const owner = accountOwnerName(accountId);
  return data.settings?.paycheckProfiles?.[owner] ? {owner, profile:data.settings.paycheckProfiles[owner]} : null;
}
function estimatePaycheckFromProfile(owner, profile, dateISO, hoursOverride=""){
  let hours = Number(hoursOverride || 0);
  let days = null;
  let periodLabel = "";
  let periodStart = "";
  let periodEnd = "";

  if(!hours && owner === "Mak"){
    const period = makPayPeriodForPayDate(dateISO);
    days = weekdaysBetweenInclusive(period.start, period.end);
    hours = days * Number(profile.hoursPerWorkday || 8);
    periodLabel = period.label;
    periodStart = toISO(period.start);
    periodEnd = toISO(period.end);
  }

  if(!hours){
    hours = Number(profile.defaultHours || 0);
  }

  const hourlyRate = Number(profile.hourlyRate || 0);
  const gross = hours * hourlyRate;
  const deductionPercent = Number(profile.deductionPercent || 0);
  const fixedDeduction = Number(profile.fixedDeduction || 0);
  const estimatedDeductions = Math.max(0, (gross * (deductionPercent / 100)) + fixedDeduction);
  const amount = Math.max(0, Math.round((gross - estimatedDeductions) * 100) / 100);

  return {
    amount,
    owner,
    hours,
    days,
    hourlyRate,
    gross: Math.round(gross * 100) / 100,
    deductionPercent,
    fixedDeduction,
    estimatedDeductions: Math.round(estimatedDeductions * 100) / 100,
    periodLabel,
    periodStart,
    periodEnd
  };
}
function paycheckAmountForTransaction(tx, dateISOOverride=""){
  const prof = paycheckProfileForAccount(tx.accountId);
  if(!prof) return null;
  return estimatePaycheckFromProfile(prof.owner, prof.profile, dateISOOverride || tx.date || todayISO(), tx.paycheckHoursOverride || "");
}
function shouldAutoCalcPaycheck(tx){
  return !!(tx.autoPaycheck || tx.autoMakPaycheck) && tx.type === "paycheck" && !!paycheckProfileForAccount(tx.accountId);
}
function planningAutoPaycheckShouldRegenerate(tx){
  if(!isPlanningDataContext() || !tx || tx.type !== "paycheck" || tx.status === "cleared") return false;
  if(!paycheckProfileForAccount(tx.accountId)) return false;
  // Older planned paycheck rows can carry useful autoPaycheckInfo even when an
  // old save omitted the boolean flag. In Planning Mode that metadata identifies
  // the row as auto-generated, but its stored rate/amount is never authoritative.
  const hasStoredAutoInfo=!!(tx.autoPaycheckInfo && typeof tx.autoPaycheckInfo === "object" && Object.keys(tx.autoPaycheckInfo).length);
  return !!(tx.autoPaycheck || tx.autoMakPaycheck || hasStoredAutoInfo);
}
function applyAutoPaycheckAmount(tx){
  const shouldRecalculate = isPlanningDataContext()
    ? planningAutoPaycheckShouldRegenerate(tx)
    : shouldAutoCalcPaycheck(tx);
  if(!shouldRecalculate) return tx;
  const info = paycheckAmountForTransaction(tx, tx.date);
  if(!info) return tx;
  return {
    ...tx,
    amount: info.amount,
    autoPaycheck:true,
    autoMakPaycheck: isPlanningDataContext() ? info.owner === "Mak" : !!isMakAccountId(tx.accountId),
    // Runtime/projected occurrences always carry fresh calculation details in
    // Planning Mode. The saved stale metadata is left untouched on disk unless
    // the user edits that transaction, preserving backup compatibility/history.
    autoPaycheckInfo: info
  };
}
// Backward-compatible helper name used by older UI code.


function occurrenceOverrideFor(tx, originalISO){
  return tx?.occurrenceOverrides?.[originalISO] || null;
}

function planningRecurringRouteSource(tx){
  if(!isPlanningDataContext() || !tx) return tx;
  const sourceId=tx.recurringSourceId || tx.recurrenceSourceId || tx.originalId || "";
  if(!sourceId) return tx;
  return (data.transactions || []).find(candidate=>candidate.id===sourceId) || tx;
}
function applyPlanningRecurringRoute(sourceTx, occurrenceTx, originalISO){
  if(!isPlanningDataContext() || !sourceTx || !occurrenceTx) return occurrenceTx;
  // A recurring transfer must regenerate as the same two-sided cash movement.
  // This also repairs older materialized occurrence rows that point back to a
  // recurring source but lost one of the route fields in the saved occurrence.
  if(sourceTx.type !== "transfer" && !sourceTx.transferToAccountId) return occurrenceTx;
  const override=isRecurring(sourceTx) ? occurrenceOverrideFor(sourceTx, originalISO) : null;
  const hasOwn=(key)=>!!override && Object.prototype.hasOwnProperty.call(override,key);
  const routed={...occurrenceTx};
  if(!hasOwn("accountId")) routed.accountId=routed.accountId || sourceTx.accountId || "";
  if(!hasOwn("transferToAccountId")) routed.transferToAccountId=routed.transferToAccountId || sourceTx.transferToAccountId || "";
  if(!hasOwn("type")) routed.type=routed.type || sourceTx.type;
  return routed;
}

function applyOccurrenceOverride(tx, originalISO, occurrenceISO){
  if(isSkippedOccurrenceDate(occurrenceISO)) return null;
  const override = occurrenceOverrideFor(tx, originalISO);
  const base = {
    ...tx,
    date: occurrenceISO,
    originalDate: originalISO,
    overrideFrom: occurrenceISO !== originalISO ? originalISO : ""
  };
  if(!override) return applyAutoPaycheckAmount(base);
  if(override.deleted) return null;

  const merged = {
    ...base,
    ...override,
    id: base.id,
    // Generated occurrence rows may have display ids like templateId-YYYY-MM-DD.
    // Keep originalId pointed at the real recurring template so edits reopen
    // the existing occurrence instead of opening a blank Add Transaction form.
    originalId: tx.originalId || tx.id,
    originalDate: originalISO,
    generated: originalISO !== (tx.originalId ? originalISO : tx.date) || !!base.generated,
    recurrence: tx.recurrence || {type:"none", interval:1},
    repeat:false,
    dateOverrides: tx.dateOverrides || {},
    occurrenceOverrides: tx.occurrenceOverrides || {}
  };
  return applyAutoPaycheckAmount(merged);
}

function saveRecurringOccurrenceOverride(baseTx, formTx, occurrenceOriginalDate, occurrenceDate){
  if(!baseTx) return;
  const originalISO = occurrenceOriginalDate || baseTx.date;
  baseTx.occurrenceOverrides ||= {};
  baseTx.occurrenceOverrides[originalISO] = {
    title: formTx.title,
    amount: formTx.amount,
    date: formTx.date || occurrenceDate || originalISO,
    type: formTx.type,
    status: formTx.status,
    accountId: formTx.accountId,
    debtAccountId: formTx.debtAccountId,
    categoryId: formTx.categoryId,
    spendingBucketId: normalizedSpendingBucketId(formTx.spendingBucketId),
    transferToAccountId: formTx.transferToAccountId,
    linkedDebtId: formTx.linkedDebtId,
    loanPrincipalAmount: formTx.loanPrincipalAmount,
    loanInterestAmount: formTx.loanInterestAmount,
    loanFeeAmount: formTx.loanFeeAmount,
    loanBalanceAdjustment: formTx.loanBalanceAdjustment,
    pendingReimbursement: !!formTx.pendingReimbursement,
    reimbursementToAccountId: formTx.reimbursementToAccountId || "",
    autoPaycheck: !!formTx.autoPaycheck,
    autoMakPaycheck: !!formTx.autoMakPaycheck,
    paycheckHoursOverride: formTx.paycheckHoursOverride ?? "",
    notes: formTx.notes || ""
  };
}

function transactionForOccurrenceForm(tx, originalISO, occurrenceISO){
  if(!tx) return null;
  const originalDate = originalISO || tx.date;
  const occurrenceDate = occurrenceISO || originalDate || tx.date;

  // Recurring transactions are templates. Generated occurrences after the
  // template's own date start Planned unless that exact occurrence has a
  // saved override (for example, it was marked Cleared). Mirror the same
  // default used by expandedTransactions() so Calendar rows, the editor, and
  // right-click/long-press quick actions cannot disagree about status.
  const occurrenceSource = isRecurring(tx) && originalDate !== tx.date
    ? {...tx, status:"planned", generated:true, originalId:tx.originalId || tx.id}
    : tx;

  const baseOccurrence = applyOccurrenceOverride(occurrenceSource, originalDate, occurrenceDate);
  return baseOccurrence || {...occurrenceSource, date:occurrenceDate, originalDate};
}

function recurrenceGenerationUntil(tx, untilISO){
  const requestedUntil = parseDate(untilISO);
  let generationUntil = new Date(requestedUntil);

  // A recurrence can land before its original scheduled date. The most common
  // case is "previous Friday": a Saturday/Sunday occurrence must already count
  // in balances/reports even when the original weekend date is still ahead.
  const daysBeforeDue = tx?.recurrence?.type === "monthly-due-offset"
    ? Math.max(1, Math.min(31, Number(tx.recurrence.daysBeforeDue || 5))) : 0;
  if(daysBeforeDue){
    // Include a due date in the following month when its withdrawal is already
    // inside the requested balance/calendar window.
    generationUntil = addDays(generationUntil, daysBeforeDue);
  }
  if(tx?.recurrence?.weekendHandling === "previous-friday"){
    generationUntil = addDays(generationUntil, 2);
  }

  // Explicit date/occurrence overrides can move a later original occurrence to
  // any earlier effective date. Expand far enough to discover those known moves.
  const extendForMovedEarlier = (originalISO, effectiveISO)=>{
    if(!originalISO || !effectiveISO || isSkippedOccurrenceDate(effectiveISO)) return;
    if(effectiveISO > untilISO || originalISO <= untilISO) return;
    const originalDate = parseDate(originalISO);
    if(originalDate > generationUntil) generationUntil = originalDate;
  };
  Object.entries(tx?.dateOverrides || {}).forEach(([originalISO, effectiveISO])=>{
    extendForMovedEarlier(originalISO, effectiveISO);
  });
  Object.entries(tx?.occurrenceOverrides || {}).forEach(([originalISO, override])=>{
    if(!override || override.deleted) return;
    extendForMovedEarlier(originalISO, override.date || originalISO);
  });

  return generationUntil;
}

function recurrenceRuleFor(tx){
  return tx?.recurrence || (tx?.repeat ? {type:"monthly", interval:1} : {type:"none", interval:1});
}

// v2-306 canonical cadence matcher. Any feature that needs to decide whether an
// original schedule date exists should use this instead of re-implementing
// weekly/monthly/yearly/every-X-days math. Effective dates/overrides are applied
// separately by materializeRecurrenceOccurrence().
function recurrenceOccursOn(tx, cursor, start=parseDate(tx?.date || todayISO())){
  const r = recurrenceRuleFor(tx);
  if(!r || r.type === "none") return sameDay(cursor, start);
  if(cursor < start) return false;

  if(r.type === "weekly"){
    const interval = Number(r.interval || 1);
    return cursor.getDay() === Number(r.weekday ?? start.getDay()) && daysBetween(start, cursor) % (interval * 7) === 0;
  }
  if(r.type === "biweekly"){
    return cursor.getDay() === start.getDay() && daysBetween(start, cursor) % 14 === 0;
  }
  if(r.type === "monthly" || r.type === "monthly-due-offset"){
    const interval = Number(r.interval || 1);
    return cursor.getDate() === monthlyTargetDay(start, cursor) && monthDiff(start, cursor) % interval === 0;
  }
  if(r.type === "last-day-month"){
    const interval = Number(r.interval || 1);
    return cursor.getDate() === endOfMonth(cursor).getDate() && monthDiff(start, cursor) % interval === 0;
  }
  if(r.type === "yearly"){
    const interval = Number(r.interval || 1);
    return cursor.getMonth() === start.getMonth() && cursor.getDate() === start.getDate() && ((cursor.getFullYear() - start.getFullYear()) % interval === 0);
  }
  if(r.type === "every-x-days"){
    const interval = Number(r.interval || 1);
    return daysBetween(start, cursor) % interval === 0;
  }
  if(r.type === "nth-weekday"){
    const interval = Number(r.interval || 1);
    const nth = nthWeekdayOfMonth(cursor.getFullYear(), cursor.getMonth(), r.weekday ?? start.getDay(), r.ordinal || 1);
    return !!(nth && sameDay(cursor, nth) && monthDiff(start, cursor) % interval === 0);
  }
  return false;
}

function recurrenceOriginalDateAllowed(tx, originalISO){
  return !tx?.recurrenceUntil || originalISO <= tx.recurrenceUntil;
}
// v2-334: Scenario-wide hypothetical move rules affect recurrence expansion
// only. No recurrenceUntil mutation, no plan-specific edit fingerprint, and no
// difference in real mode. The date is the first day the bill won't be paid.
function planMoveSuppressesRecurringOccurrence(sourceTx, occurrence){
  if(!isPlanningDataContext() || !isRecurring(sourceTx) || !occurrence) return false;
  const scenario=activePlanningScenario();
  const date=String(scenario?.hypotheticalMoveDate || "");
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  if(!Array.isArray(scenario.endOnMoveSeriesIds) || !scenario.endOnMoveSeriesIds.includes(String(sourceTx.id))) return false;
  // Don't hide cleared history when someone tests a move date in the past.
  return occurrence.status !== "cleared" && occurrence.date >= date;
}
function planningMoveSeriesCandidates(scenario){
  return (scenario?.dataset?.transactions || [])
    .filter(tx=>isRecurring(tx) && !tx.billArchived)
    .sort((a,b)=>String(a.title || "").localeCompare(String(b.title || "")) || String(a.id).localeCompare(String(b.id)));
}
window.filterPlanningMoveSeries = (value)=>{
  const q=String(value || "").trim().toLowerCase();
  document.querySelectorAll(".planning-move-series-option").forEach(row=>{
    row.hidden=!!q && !String(row.dataset.search || "").includes(q);
  });
};
function togglePlanMoveStopForSeries(id){
  if(!isPlanningDataContext()) return;
  const scenario=activePlanningScenario();
  if(!scenario || !planningMoveSeriesCandidates(scenario).some(tx=>tx.id===id)) return;
  if(!scenario.hypotheticalMoveDate){
    openPlanningScenarioSettings();
    const box=[...document.querySelectorAll(".planning-move-series-choice")].find(input=>input.value===id);
    if(box) box.checked=true;
    document.getElementById("planningMoveDate")?.focus();
    return;
  }
  const ids=new Set(scenario.endOnMoveSeriesIds || []);
  if(ids.has(id)) ids.delete(id); else ids.add(id);
  scenario.endOnMoveSeriesIds=[...ids];
  saveData();
}


// Turn one ORIGINAL recurrence date into the concrete transaction that every
// downstream consumer sees. This is the canonical place for weekend movement,
// saved date/occurrence overrides, deleted occurrences, Planning route repair,
// and recurrence end-date enforcement.
function materializeRecurrenceOccurrence(tx, originalISO, options={}){
  if(!tx || !originalISO) return null;
  const isBase = originalISO === tx.date;
  const respectEndDate = options.respectEndDate !== false;
  if(respectEndDate && !recurrenceOriginalDateAllowed(tx, originalISO)) return null;

  const occurrenceISO = occurrenceDateFor(tx, parseDate(originalISO));
  const seed = isBase ? tx : {
    ...tx,
    id: `${tx.id}-${originalISO}`,
    originalId: tx.id,
    // The saved series row is a template. Generated dates start Planned unless
    // an explicit occurrence override says otherwise.
    status:"planned",
    generated:true
  };
  let occurrence = applyOccurrenceOverride(seed, originalISO, occurrenceISO);
  const routeSource = options.routeSource || tx;
  occurrence = applyPlanningRecurringRoute(routeSource, occurrence, originalISO);
  // v2-334: A planning move date can suppress SELECTED recurring expenses
  // from that date forward without changing the saved rule, its mirror
  // fingerprint, or any real-world history. The effective (moved) date wins.
  if(occurrence && planMoveSuppressesRecurringOccurrence(tx, occurrence)) return null;
  return occurrence;
}

// v2-307: Recurrence expansion is one of Money Nest's most reused calculations.
// Cache the canonical expanded rows by active dataset + requested horizon, then
// hand callers shallow copies so their local sorting/annotation cannot mutate the
// cached array. Any saved financial-data change clears the cache before render.
let expandedTransactionsCache = new WeakMap();
let expandedTransactionsCacheStats = {hits:0, misses:0, invalidations:0};
function invalidateExpandedTransactionsCache(){
  expandedTransactionsCache = new WeakMap();
  expandedTransactionsCacheStats.invalidations += 1;
}
function expandedTransactionsCacheBucket(){
  if(!data || typeof data !== "object") return null;
  let bucket = expandedTransactionsCache.get(data);
  if(!bucket){
    bucket = new Map();
    expandedTransactionsCache.set(data, bucket);
  }
  return bucket;
}
function cloneExpandedTransactionRows(rows){
  return (rows || []).map(tx=>({...tx}));
}
function expandedTransactions(untilISO){
  const cacheKey=String(untilISO || "");
  const cacheBucket=expandedTransactionsCacheBucket();
  if(cacheBucket?.has(cacheKey)){
    expandedTransactionsCacheStats.hits += 1;
    return cloneExpandedTransactionRows(cacheBucket.get(cacheKey));
  }
  expandedTransactionsCacheStats.misses += 1;

  const out = [];
  const until = parseDate(untilISO);

  data.transactions.forEach(tx => {
    const generationUntil = recurrenceGenerationUntil(tx, untilISO);
    // Preserve historical behavior: even a malformed/legacy series whose end
    // date predates its saved base row still exposes that saved base row.
    const baseOccurrence = materializeRecurrenceOccurrence(tx, tx.date, {
      respectEndDate:false,
      routeSource:planningRecurringRouteSource(tx)
    });
    // Archived bills preserve cleared history but stop contributing planned/future
    // occurrences to calendars, forecasts, balances, and bill review totals.
    if(baseOccurrence && (!tx.billArchived || baseOccurrence.status === "cleared")) out.push(baseOccurrence);

    const r = recurrenceRuleFor(tx);
    if(!r || r.type === "none") return;

    const start = parseDate(tx.date);
    let cursor = addDays(start, 1);

    while(cursor <= generationUntil){
      if(recurrenceOccursOn(tx, cursor, start)){
        const originalISO = toISO(cursor);
        // Original recurrence dates are chronological, so once the series end
        // date is exceeded there can be no later valid generated occurrence.
        if(!recurrenceOriginalDateAllowed(tx, originalISO)) break;

        const generatedOccurrence = materializeRecurrenceOccurrence(tx, originalISO, {routeSource:tx});
        // Look-ahead exists only to discover occurrences whose effective date
        // moved backward. Do not leak ordinary future occurrences past the
        // caller's requested cutoff.
        const isLookAheadOccurrence = cursor > until;
        const landsByRequestedCutoff = generatedOccurrence && generatedOccurrence.date <= untilISO;
        if(generatedOccurrence && (!isLookAheadOccurrence || landsByRequestedCutoff) && (!tx.billArchived || generatedOccurrence.status === "cleared")) out.push(generatedOccurrence);
      }

      cursor = addDays(cursor, 1);
    }
  });

  const sorted=out.sort((a,b)=>a.date.localeCompare(b.date));
  if(cacheBucket) cacheBucket.set(cacheKey, sorted);
  return cloneExpandedTransactionRows(sorted);
}

function isPendingReimbursementTx(tx){
  return !!tx?.pendingReimbursement && tx.status !== "cleared" && tx.type === "transfer" && !!tx.transferToAccountId;
}
function transactionActsAsCashTransfer(tx){
  if(!tx) return false;
  if(tx.type === "transfer") return true;
  // Planning projections are route-first: if an older/generated scenario row
  // still has both cash-account route fields, keep treating it as the transfer
  // it represents even if stale metadata lost the type label.
  return isPlanningDataContext() && !!tx.accountId && !!tx.transferToAccountId;
}
function transactionTouchesCashAccount(tx, accountId){
  if(!tx || !accountId) return false;
  // IMPORTANT: account relevance is evaluated only after recurrence expansion.
  // Incoming recurring transfers originate on another account, so source-only
  // filtering would discard the series before its destination-side occurrences
  // can contribute to Calendar cards or projected balances.
  return tx.accountId === accountId || tx.transferToAccountId === accountId;
}
function cashTransferEffectOnAccount(tx, accountId){
  if(!tx || !accountId) return 0;
  const amount=Number(tx.amount || 0);
  let effect=0;
  if(tx.accountId === accountId) effect -= amount;
  if(tx.transferToAccountId === accountId) effect += amount;
  return effect;
}
// v2-305 canonical cash-account perspective. Calendar chips, account ledgers, and
// projected balances all ask this helper the same question: what does this concrete
// expanded occurrence do to this cash account? Keep recurrence expansion separate
// and first; account relevance/effect is always evaluated on the occurrence afterward.
function cashAccountPerspective(tx, accountId){
  if(!transactionTouchesCashAccount(tx, accountId)){
    return {touches:false,effect:0,sign:0,side:"none"};
  }

  let effect=0;
  if(transactionActsAsCashTransfer(tx)){
    effect=cashTransferEffectOnAccount(tx, accountId);
  }else if(tx.accountId === accountId){
    const amount=Number(tx.amount || 0);
    effect=(tx.type === "income" || tx.type === "paycheck") ? amount : -amount;
  }

  return {
    touches:true,
    effect,
    sign:effect > 0 ? 1 : effect < 0 ? -1 : 0,
    side:effect > 0 ? "in" : effect < 0 ? "out" : "neutral"
  };
}
function cashAccountOccurrences(accountId, throughISO="2999-12-31", expandedRows=null){
  if(!accountId) return [];
  const rows=Array.isArray(expandedRows) ? expandedRows : expandedTransactions(throughISO);
  return rows.filter(tx=>tx.date <= throughISO && transactionTouchesCashAccount(tx, accountId));
}
function cashAccountOccurrencesForAccounts(accountIds, throughISO="2999-12-31", expandedRows=null){
  const ids=new Set((accountIds || []).filter(Boolean));
  if(!ids.size) return [];
  const rows=Array.isArray(expandedRows) ? expandedRows : expandedTransactions(throughISO);
  return rows.filter(tx=>tx.date <= throughISO && (ids.has(tx.accountId) || ids.has(tx.transferToAccountId)));
}
// Backward-compatible name retained for older callers/tests while the cashflow
// engine is consolidated incrementally.
function expandedCashTransactionsForAccount(accountId, throughISO="2999-12-31", expandedRows=null){
  return cashAccountOccurrences(accountId, throughISO, expandedRows);
}
function txEffectOnCash(tx, accountId, projected=true){
  if(!projected && tx.status !== "cleared") return 0;
  return cashAccountPerspective(tx, accountId).effect;
}
function pendingReimbursementsToAccount(accountId, throughISO="2999-12-31"){
  return cashAccountOccurrences(accountId, throughISO)
    .filter(tx => isPendingReimbursementTx(tx) && tx.transferToAccountId === accountId)
    .reduce((sum, tx)=>sum + Number(tx.amount || 0), 0);
}
function accountBalance(accountId, projected=true, throughISO="2999-12-31"){
  const acc = accountById(accountId);
  if(!acc) return 0;
  const scenarioStart = planningScenarioSnapshotStartDate();
  return acc.startingBalance + cashAccountOccurrences(accountId, throughISO)
    .filter(tx=>(!scenarioStart || tx.date >= scenarioStart))
    .reduce((sum,tx)=>sum + txEffectOnCash(tx, accountId, projected),0);
}

function debtStartingBalance(d){
  return Number(d?.startingBalance ?? d?.originalBalance ?? d?.statementBalance ?? d?.balance ?? 0);
}
function debtStatementBaselineEnabled(d){
  if(!d) return false;
  // Auto/regular loans and medical payment plans often have lender/provider activity
  // that is not entered in Money Nest. When a statement balance/date exists, treat
  // that as the live baseline and only count cleared activity after that date.
  return (isLoanDebt(d) || isMedicalDebt(d)) && !!d.statementDate && d.statementBalance !== "" && d.statementBalance !== undefined && d.statementBalance !== null;
}
function debtCurrentSeed(d){
  // BNPL can still use a remaining-balance fallback because installments may not all exist yet.
  if(isBNPLDebt(d)) return Number(d?.balance ?? d?.startingBalance ?? 0);
  if(debtStatementBaselineEnabled(d)) return Number(d.statementBalance || 0);
  // For credit cards, loans, and medical payment plans, Current Balance is calculated
  // from the selected baseline plus cleared debt transactions/payments.
  return Number(d?.startingBalance ?? d?.balance ?? d?.statementBalance ?? 0);
}
function debtTrackingStartDate(d){
  if(debtStatementBaselineEnabled(d)) return d.statementDate || "";
  return d?.trackingStartDate || d?.balanceStartDate || d?.currentBalanceStartDate || "";
}
function debtTransactionCountsForBalance(d, tx){
  const start = debtTrackingStartDate(d);
  // A tracking start date means: the selected baseline is the balance at the end of that day;
  // only cleared debt activity after that date changes Current Balance.
  return !start || String(tx.date || "") > start;
}
function isLoanDebt(d){
  return d?.type === "Loan" || debtTypeLabel(d?.type) === "Loan";
}

function loanPaymentHasManualBreakdown(tx){
  return !!(tx && (
    (tx.loanPrincipalAmount !== "" && tx.loanPrincipalAmount !== undefined) ||
    Number(tx.loanInterestAmount || 0) ||
    Number(tx.loanFeeAmount || 0)
  ));
}
function loanBreakdownFieldIsEntered(value){
  return value !== "" && value !== undefined && value !== null && Number.isFinite(Number(value));
}
function loanPaymentBreakdownComplete(tx){
  return !!(tx &&
    loanBreakdownFieldIsEntered(tx.loanPrincipalAmount) &&
    loanBreakdownFieldIsEntered(tx.loanInterestAmount) &&
    loanBreakdownFieldIsEntered(tx.loanFeeAmount)
  );
}
function loanPaymentMissingBreakdownFields(tx){
  const fields=[];
  if(!loanBreakdownFieldIsEntered(tx?.loanPrincipalAmount)) fields.push("Principal");
  if(!loanBreakdownFieldIsEntered(tx?.loanInterestAmount)) fields.push("Interest");
  if(!loanBreakdownFieldIsEntered(tx?.loanFeeAmount)) fields.push("Fees");
  return fields;
}
function loanPrincipalReductionForPayment(tx){
  const amount = Number(tx?.amount || 0);
  const explicitPrincipal = tx?.loanPrincipalAmount === "" || tx?.loanPrincipalAmount === undefined ? null : Number(tx.loanPrincipalAmount);
  const interest = Number(tx?.loanInterestAmount || 0);
  const fees = Number(tx?.loanFeeAmount || 0);

  // If principal is entered, trust it. Otherwise, if interest/fees are entered,
  // principal is whatever remains from the total cash payment. If nothing is
  // entered, preserve old behavior and treat the whole payment as principal.
  if(explicitPrincipal !== null && !Number.isNaN(explicitPrincipal)) return Math.max(0, explicitPrincipal);
  if(interest || fees) return Math.max(0, amount - interest - fees);
  return amount;
}
function loanBreakdownSamples(d){
  if(!d) return [];
  // Use expanded transactions so cleared recurring occurrences (whose actual
  // breakdown lives in occurrenceOverrides) teach the forecast too. Only fully
  // entered breakdowns are training samples; blanks should not silently become $0.
  const txSamples = expandedTransactions(todayISO())
    .filter(tx => tx.linkedDebtId === d.id && tx.type === "transfer" && tx.status === "cleared" && Number(tx.amount || 0) > 0 && loanPaymentBreakdownComplete(tx))
    .map(tx => {
      const amount = Number(tx.amount || 0);
      const principal = loanPrincipalReductionForPayment(tx);
      const interest = Number(tx.loanInterestAmount || 0);
      const fees = Number(tx.loanFeeAmount || 0);
      return {tx, date:tx.date || "", amount, principal, interest, fees, balanceBefore:"", source:"transaction"};
    });

  // If an older history-only sample was later entered as a real transaction,
  // prefer the transaction so the same payment is not counted twice.
  const transactionKeys = new Set(txSamples.map(s => `${s.date}|${Number(s.amount || 0).toFixed(2)}`));
  const historySamples = normalizeLoanForecastHistory(d.loanForecastHistory || []).map(item => {
    const principal = item.principal === "" || item.principal === undefined
      ? Math.max(0, Number(item.amount || 0) - Number(item.interest || 0) - Number(item.fees || 0))
      : Number(item.principal || 0);
    return {
      tx:{id:`history-${d.id}-${item.date}-${item.amount}`, linkedDebtId:d.id, type:"transfer", status:"cleared", amount:item.amount, date:item.date},
      date:item.date || "",
      amount:Number(item.amount || 0),
      principal,
      interest:Number(item.interest || 0),
      fees:Number(item.fees || 0),
      balanceBefore:item.balanceBefore === "" ? "" : Number(item.balanceBefore),
      source:item.source || "history"
    };
  }).filter(s => !transactionKeys.has(`${s.date}|${Number(s.amount || 0).toFixed(2)}`));

  // Keep the most recent window so changing loan behavior is not drowned out by
  // very old payments while still learning from all recent completed breakdowns.
  return [...historySamples, ...txSamples]
    .filter(s => Number(s.amount || 0) > 0)
    .sort((a,b)=>String(a.date || "").localeCompare(String(b.date || "")))
    .slice(-18);
}
function avg(nums){
  const valid = nums.filter(n => Number.isFinite(n));
  return valid.length ? valid.reduce((a,b)=>a+b,0) / valid.length : 0;
}
function loanInferredFeeTimingFromSamples(samples){
  const withFees = samples.filter(s => Number(s.fees || 0) > 0.005);
  if(!withFees.length) return "none";
  if(withFees.length === samples.length) return "every-payment";
  // If fees only appear sometimes, Mak's real-world auto-loan case is usually
  // a monthly fee on the first payment made that month.
  return "first-payment-month";
}
function loanForecastSettings(d){
  const mode = d?.loanForecastBreakdownMode || "auto";
  const samples = loanBreakdownSamples(d);
  const manualPrincipal = d?.loanEstPrincipalPct === "" || d?.loanEstPrincipalPct === undefined ? null : Number(d.loanEstPrincipalPct);
  const manualInterest = d?.loanEstInterestPct === "" || d?.loanEstInterestPct === undefined ? null : Number(d.loanEstInterestPct);
  const manualFee = d?.loanEstFeePct === "" || d?.loanEstFeePct === undefined ? null : Number(d.loanEstFeePct);

  if(mode === "off") return null;

  let interestPct = null;
  let feePct = null;
  let principalPct = null;
  let source = "manual";

  if(mode === "manual"){
    interestPct = manualInterest ?? 0;
    feePct = manualFee ?? 0;
    principalPct = manualPrincipal;
    if(principalPct === null) principalPct = Math.max(0, 100 - interestPct - feePct);
  } else {
    source = samples.length ? `auto from ${samples.length} payment${samples.length === 1 ? "" : "s"}` : "auto";
    if(samples.length){
      interestPct = avg(samples.map(s => s.amount ? (s.interest / s.amount) * 100 : 0));
      // Fee percent is averaged only across payments that actually had fees, then
      // applied according to the fee timing setting. That handles Ty's weekly
      // payments where only the first payment of the month has the fee.
      const feeSamples = samples.filter(s => s.fees > 0.005);
      feePct = feeSamples.length ? avg(feeSamples.map(s => s.amount ? (s.fees / s.amount) * 100 : 0)) : 0;
      principalPct = avg(samples.map(s => s.amount ? (s.principal / s.amount) * 100 : 0));
    } else {
      interestPct = manualInterest;
      feePct = manualFee;
      principalPct = manualPrincipal;
      if(interestPct === null && feePct === null && principalPct === null) return null;
      interestPct = interestPct ?? 0;
      feePct = feePct ?? 0;
      principalPct = principalPct ?? Math.max(0, 100 - interestPct - feePct);
      source = "manual fallback";
    }
  }

  const balanceSamples = samples.filter(s => Number(s.balanceBefore || 0) > 0);
  const feeBalanceSamples = balanceSamples.filter(s => Number(s.fees || 0) > 0.005);
  const interestBalancePct = balanceSamples.length ? avg(balanceSamples.map(s => (Number(s.interest || 0) / Number(s.balanceBefore || 1)) * 100)) : null;
  const feeBalancePct = feeBalanceSamples.length ? avg(feeBalanceSamples.map(s => (Number(s.fees || 0) / Number(s.balanceBefore || 1)) * 100)) : null;

  const requestedTiming = d?.loanFeeTiming || "auto";
  const inferredTiming = mode === "auto" ? loanInferredFeeTimingFromSamples(samples) : "every-payment";
  const feeTiming = requestedTiming === "auto" ? inferredTiming : requestedTiming;
  return {
    mode,
    source,
    samples: samples.length,
    principalPct: Math.max(0, Number(principalPct || 0)),
    interestPct: Math.max(0, Number(interestPct || 0)),
    feePct: Math.max(0, Number(feePct || 0)),
    interestBalancePct: interestBalancePct === null ? null : Math.max(0, Number(interestBalancePct || 0)),
    feeBalancePct: feeBalancePct === null ? null : Math.max(0, Number(feeBalancePct || 0)),
    feeTiming
  };
}
function loanIsFirstPaymentInMonth(tx, allPayments){
  if(!tx?.date) return false;
  const month = String(tx.date).slice(0,7);
  const sameMonth = (allPayments || [])
    .filter(p => p.linkedDebtId === tx.linkedDebtId && p.type === "transfer" && String(p.date || "").slice(0,7) === month)
    .sort((a,b)=>String(a.date || "").localeCompare(String(b.date || "")) || String(a.id || "").localeCompare(String(b.id || "")));
  return !!sameMonth.length && sameMonth[0].id === tx.id;
}
function loanEstimatedFeeApplies(settings, tx, context={}){
  if(!settings || !settings.feePct) return false;
  const timing = settings.feeTiming || "auto";
  if(timing === "none") return false;
  if(timing === "every-payment") return true;
  if(timing === "monthly-only") return ["monthly", "monthly-due-offset", "last-day-month"].includes(tx?.recurrence?.type);
  if(timing === "first-payment-month") return loanIsFirstPaymentInMonth(tx, context.allPayments || []);
  return true;
}
function loanForecastBreakdownForPayment(d, tx, context={}){
  const amount = Number(tx?.amount || 0);
  if(!amount) return {principal:0, interest:0, fees:0, estimated:false, source:"none"};

  if(loanPaymentHasManualBreakdown(tx)){
    const principal = loanPrincipalReductionForPayment(tx);
    return {
      principal,
      interest:Number(tx.loanInterestAmount || 0),
      fees:Number(tx.loanFeeAmount || 0),
      estimated:false,
      source:"manual"
    };
  }

  const settings = loanForecastSettings(d);

  // If a loan has forecast settings from prior breakdowns, use those estimates for
  // planned/recurring/generated payments and for cleared payments that still have no
  // manual breakdown. This keeps auto-loan balances/payoff dates realistic when a
  // recurring payment is simply marked cleared.
  if(!settings){
    return {principal:amount, interest:0, fees:0, estimated:false, source:"full payment"};
  }

  const currentBalanceBefore = Number(context.currentBalanceBefore || 0);
  const useBalanceBasedInterest = currentBalanceBefore > 0 && settings.interestBalancePct !== null && settings.interestBalancePct !== undefined;
  const useBalanceBasedFee = currentBalanceBefore > 0 && settings.feeBalancePct !== null && settings.feeBalancePct !== undefined;
  const interest = useBalanceBasedInterest
    ? Math.min(amount, currentBalanceBefore * (settings.interestBalancePct / 100))
    : amount * (settings.interestPct / 100);
  const fees = loanEstimatedFeeApplies(settings, tx, context)
    ? (useBalanceBasedFee ? Math.min(amount, currentBalanceBefore * (settings.feeBalancePct / 100)) : amount * (settings.feePct / 100))
    : 0;
  const byRemainder = Math.max(0, amount - interest - fees);
  const byPrincipalPct = amount * (settings.principalPct / 100);
  // Remainder usually behaves better when interest/fee timing changes by payment.
  const principal = Math.min(amount, Math.max(0, byRemainder || byPrincipalPct));
  const source = useBalanceBasedInterest || useBalanceBasedFee ? `${settings.source}, balance-based` : settings.source;
  return {principal, interest, fees, estimated:true, source, settings};
}
function loanPrincipalReductionForDebtPayment(d, tx, context={}){
  return loanForecastBreakdownForPayment(d, tx, context).principal;
}
function loanForecastSummaryText(d){
  const settings = loanForecastSettings(d);
  if(!settings) return "No future breakdown estimate";
  const feeText = settings.feePct ? ` • fees ${settings.feePct.toFixed(1)}% (${loanFeeTimingLabel(settings.feeTiming).toLowerCase()})` : "";
  const balanceText = settings.interestBalancePct !== null || settings.feeBalancePct !== null
    ? ` • balance-based as the loan drops`
    : "";
  return `Forecast uses ${settings.source}: interest ${settings.interestPct.toFixed(1)}%${feeText}${balanceText}`;
}
function loanFeeTimingLabel(value){
  const labels = {
    "auto":"Auto",
    "every-payment":"Every payment",
    "first-payment-month":"First payment each month",
    "monthly-only":"Monthly payments only",
    "none":"No fees in forecast"
  };
  return labels[value] || labels.auto;
}
function loanProjectedBalanceBeforePayment(d, targetTx){
  if(!d || !targetTx) return debtAmountLeftNow(d);
  let bal = debtCurrentSeed(d);
  const throughISO = targetTx.date || todayISO();
  const expanded = expandedTransactions(throughISO)
    .filter(tx => tx.date <= throughISO)
    .sort((a,b)=>String(a.date || "").localeCompare(String(b.date || "")) || String(a.id || "").localeCompare(String(b.id || "")));
  const loanPaymentsForEstimate = expanded.filter(tx => tx.linkedDebtId === d.id && tx.type === "transfer");
  for(const tx of expanded){
    if(!debtTransactionCountsForBalance(d, tx)) continue;
    const isTarget = tx.id === targetTx.id;
    if(isTarget) break;
    if(tx.date === throughISO && String(tx.id || "") > String(targetTx.id || "")) continue;
    if(tx.debtAccountId === d.id && tx.type === "expense") bal += Number(tx.amount || 0);
    if(tx.linkedDebtId === d.id && tx.type === "debt-adjustment") bal += Number(tx.loanBalanceAdjustment || 0);
    if(tx.linkedDebtId === d.id && tx.type === "transfer"){
      bal -= loanPrincipalReductionForDebtPayment(d, tx, {estimateFuture:true, allPayments:loanPaymentsForEstimate, currentBalanceBefore:bal});
    }
  }
  return Math.max(0, bal);
}
function loanForecastHistoryCountText(d){
  const count = normalizeLoanForecastHistory(d?.loanForecastHistory || []).length;
  if(!count) return "No saved history-only samples yet.";
  return `${count} saved history-only sample${count === 1 ? "" : "s"} included in auto estimates.`;
}

function loanPaymentBreakdownText(tx, debt=null){
  const linked = debt || debtById(tx?.linkedDebtId);
  const hasBreakdown = loanPaymentHasManualBreakdown(tx);
  if(hasBreakdown){
    const interest = Number(tx?.loanInterestAmount || 0);
    const fees = Number(tx?.loanFeeAmount || 0);
    const principal = loanPrincipalReductionForPayment(tx);
    return `Principal ${money(principal)}${interest ? ` • interest ${money(interest)}` : ""}${fees ? ` • fees ${money(fees)}` : ""}`;
  }
  if(linked && isLoanDebt(linked)){
    const sameLoanPayments = expandedTransactions(tx?.date || todayISO()).filter(p => p.linkedDebtId === linked.id && p.type === "transfer");
    const estimate = loanForecastBreakdownForPayment(linked, tx, {estimateFuture:true, allPayments:sameLoanPayments, currentBalanceBefore:loanProjectedBalanceBeforePayment(linked, tx)});
    if(estimate.estimated){
      return `Est. principal ${money(estimate.principal)} • interest ${money(estimate.interest)}${estimate.fees ? ` • fees ${money(estimate.fees)}` : ""}`;
    }
  }
  return "";
}

function debtBalance(debtId, projected=true, throughISO=(projected ? "2999-12-31" : todayISO())){
  const debt = debtById(debtId);
  if(!debt) return 0;

  // BNPL/Klarna installment accounts are schedule-driven when linked payments
  // exist, but retain the saved Remaining Balance as a fallback for accounts
  // that have not had their installment schedule entered yet.
  if(isBNPLDebt(debt)){
    if(projected) return Math.max(0, bnplRemainingBalance(debtId, throughISO));
    return Math.max(0, debtCurrentSeed(debt));
  }

  // Loans/medical/regular debt can use linked transactions for projected payoff views.
  // For "amount left now" displays, use debtAmountLeftNow() so planned payments do not
  // make Current Balance look lower than the saved Remaining/Current Balance field.
  let bal = debtCurrentSeed(debt);
  const expanded = expandedTransactions(throughISO)
    .sort((a,b)=>String(a.date || "").localeCompare(String(b.date || "")) || String(a.id || "").localeCompare(String(b.id || "")));
  const loanPaymentsForEstimate = isLoanDebt(debt) ? expanded.filter(tx => tx.linkedDebtId === debtId && tx.type === "transfer") : [];
  expanded.forEach(tx=>{
    if(tx.date > throughISO) return;
    if(!debtTransactionCountsForBalance(debt, tx)) return;
    if(!projected && tx.status !== "cleared") return;
    if(tx.debtAccountId === debtId && tx.type === "expense") bal += Number(tx.amount || 0);
    if(tx.linkedDebtId === debtId && tx.type === "debt-adjustment") bal += Number(tx.loanBalanceAdjustment || 0);
    if(tx.linkedDebtId === debtId && tx.type === "transfer"){
      const reduction = isLoanDebt(debt)
        ? loanPrincipalReductionForDebtPayment(debt, tx, {estimateFuture: projected && tx.status !== "cleared", allPayments: loanPaymentsForEstimate, currentBalanceBefore: bal})
        : Number(tx.amount || 0);
      bal -= reduction;
    }
  });
  return Math.max(0, bal);
}

function debtAmountLeftNow(d, throughISO=todayISO()){
  if(!d) return 0;
  if(isBNPLDebt(d)) return Math.max(0, bnplRemainingBalance(d.id, toISO(addMonths(new Date(),24))));

  // Current Balance starts from the editable Current/Remaining Balance field,
  // then applies only real/cleared debt transactions. Planned or recurring future
  // payments should not lower the balance early, but entered cleared card spend
  // and cleared debt payments should update what is owed now.
  return Math.max(0, debtBalance(d.id, false, throughISO));
}
function nextPaycheckDate(accountId, includeToday=true){
  const now = todayISO();
  const futureIncome = expandedTransactions(toISO(addMonths(new Date(), 6)))
    .filter(tx => {
      if(tx.accountId !== accountId || tx.type !== "paycheck" || tx.status === "cleared") return false;
      return includeToday ? tx.date >= now : tx.date > now;
    })
    .sort((a,b)=>a.date.localeCompare(b.date));
  return futureIncome[0]?.date || toISO(addMonths(new Date(),1));
}

// A cash account is spendable; savings and HSAs are reserved balances.
// Older backups used type:"cash" for all accounts, so recognize existing
// savings/HSA names without requiring users to recreate their accounts.
function accountKind(account){
  if(!account) return "cash";
  const type = String(account.type || "").trim().toLowerCase();
  if(type === "savings" || type === "hsa") return type;
  const name = String(account.name || "").trim().toLowerCase();
  if(/\bhsa\b/.test(name) || name.includes("health savings account")) return "hsa";
  if(name.includes("savings")) return "savings";
  return "cash";
}
function accountKindLabel(account){
  const kind=accountKind(account);
  return kind === "hsa" ? "HSA" : kind === "savings" ? "Savings" : "Checking / cash";
}
function isSavingsAccount(account){
  return accountKind(account) !== "cash";
}
function savingsGoalAmount(account){
  return Number(account?.goalAmount || 0);
}
function savingsGoalRemaining(account){
  const goal = savingsGoalAmount(account);
  if(!goal) return null;
  return Math.max(0, goal - accountBalance(account.id,false,todayISO()));
}
function savingsGoalProgress(account){
  const goal = savingsGoalAmount(account);
  if(!goal) return null;
  return Math.min(100, Math.round((accountBalance(account.id,false,todayISO()) / goal) * 100));
}


function safeToSpend(account){
  if(isSavingsAccount(account)){
    return { amount: null, label:"Savings / not for spending" };
  }
  const now = todayISO();

  // Joint: protect the lowest projected balance over the next 30 days.
  if(account.id === "joint-checking"){
    const horizon = toISO(addMonths(new Date(), 1));
    let min = Infinity, minDate = now;
    let cursor = new Date(now + "T12:00:00");
    while(toISO(cursor) <= horizon){
      const bal = accountBalance(account.id, true, toISO(cursor));
      if(bal < min){ min = bal; minDate = toISO(cursor); }
      cursor.setDate(cursor.getDate()+1);
    }
    return { amount: Number(min), date:minDate, label:`lowest day: ${minDate} (${money(min)})` };
  }

  // Personal paycheck accounts: safe-to-spend is the LOWEST balance BEFORE the next paycheck.
  // On payday, use the following paycheck as the horizon so today's paycheck day
  // does not collapse the window to today's leftover balance.
  if(account.paycheckAccount){
    const next = nextPaycheckDate(account.id, false);
    const dayBeforeNext = toISO(addDays(parseDate(next), -1));

    let min = Infinity, minDate = now;
    let cursor = new Date(now + "T12:00:00");
    const end = parseDate(dayBeforeNext);

    // If payday is today, use today's pre-payday projected balance as the practical floor.
    if(end < cursor){
      const bal = accountBalance(account.id, true, now);
      return { amount: Number(bal), date:now, label:`before next paycheck: ${next}` };
    }

    while(cursor <= end){
      const iso = toISO(cursor);
      const bal = accountBalance(account.id, true, iso);
      if(bal < min){ min = bal; minDate = iso; }
      cursor.setDate(cursor.getDate()+1);
    }
    return { amount: Number(min), date:minDate, label:`lowest before paycheck: ${minDate} (${money(min)})` };
  }

  const projected = accountBalance(account.id, true, toISO(addMonths(new Date(),1)));
  return { amount: Number(projected), label:"next 30 days" };
}
function visibleTransactionsForAccount(accountId, untilISO="2999-12-31"){
  return cashAccountOccurrences(accountId, untilISO);
}
function visibleTransactionsForDebt(debtId, untilISO="2999-12-31"){
  return expandedTransactions(untilISO).filter(tx=>tx.debtAccountId===debtId || tx.linkedDebtId===debtId);
}


function accountOutflowBetween(accountId, startISO, endISO){
  return cashAccountOccurrences(accountId, endISO)
    .filter(tx => tx.date >= startISO && tx.date <= endISO)
    .reduce((sum, tx) => {
      const effect=cashAccountPerspective(tx, accountId).effect;
      return effect < 0 ? sum + Math.abs(effect) : sum;
    }, 0);
}


function accountPlannedTransfersInBetween(accountId, startISO, endISO){
  return cashAccountOccurrences(accountId, endISO)
    .filter(tx =>
      transactionActsAsCashTransfer(tx) &&
      tx.transferToAccountId === accountId &&
      tx.date >= startISO &&
      tx.date <= endISO &&
      tx.status !== "cleared"
    )
    .reduce((sum,tx)=>sum + Number(tx.amount || 0),0);
}

function isRecurringTransaction(tx){
  const r = tx?.recurrence || (tx?.repeat ? { type:"monthly", interval:1 } : { type:"none" });
  return !!r && r.type !== "none";
}

function accountPlannedTransfersInSummary(accountId){
  const now = todayISO();
  const next30End = toISO(addMonths(new Date(), 1));
  const recurringHorizon = toISO(addMonths(new Date(), 12));
  const next30 = accountPlannedTransfersInBetween(accountId, now, next30End);

  // "All planned" can be truly all for one-time transfers. Recurring transfers are
  // open-ended, so include the next 12 months unless a series ends sooner.
  const generatedThroughHorizon = expandedTransactions(recurringHorizon)
    .filter(tx =>
      tx.type === "transfer" &&
      tx.transferToAccountId === accountId &&
      tx.date >= now &&
      tx.status !== "cleared"
    )
    .reduce((sum, tx)=>sum + Number(tx.amount || 0), 0);

  const farOneTime = (data.transactions || [])
    .filter(tx =>
      tx.type === "transfer" &&
      tx.transferToAccountId === accountId &&
      tx.status !== "cleared" &&
      !isRecurringTransaction(tx) &&
      tx.date > recurringHorizon
    )
    .reduce((sum, tx)=>sum + Number(tx.amount || 0), 0);

  return { all: generatedThroughHorizon + farOneTime, next30 };
}

function billsMetricForAccount(account){
  const now = todayISO();

  if(isSavingsAccount(account)){
    const planned = accountPlannedTransfersInSummary(account.id);
    return {
      label: "Planned Transfers In",
      amount: planned.all,
      sub: `${money(planned.next30)} next 30 days`
    };
  }

  if(account.id === "joint-checking"){
    const horizon = toISO(addMonths(new Date(), 1));
    let min = Infinity, minDate = now;
    let cursor = new Date(now + "T12:00:00");

    while(toISO(cursor) <= horizon){
      const iso = toISO(cursor);
      const bal = accountBalance(account.id, true, iso);
      if(bal < min){
        min = bal;
        minDate = iso;
      }
      cursor.setDate(cursor.getDate()+1);
    }

    return {
      label: "Bills Before Low Day",
      amount: accountOutflowBetween(account.id, now, minDate),
      sub: `lowest day: ${minDate}`
    };
  }

  if(account.paycheckAccount){
    const next = nextPaycheckDate(account.id, false);
    const dayBeforeNext = toISO(addDays(parseDate(next), -1));
    const end = parseDate(dayBeforeNext) < parseDate(now) ? now : dayBeforeNext;

    return {
      label: "Bills Until Payday",
      amount: accountOutflowBetween(account.id, now, end),
      sub: `next paycheck: ${next}`
    };
  }

  const horizon = toISO(addMonths(new Date(), 1));
  return {
    label: "Bills Next 30 Days",
    amount: accountOutflowBetween(account.id, now, horizon),
    sub: "next 30 days"
  };
}



function recentPlaceKey(place){
  return `${place.view || ""}:${place.id || ""}:${place.extra || ""}`;
}
function recentPlaceTitle(place){
  if(place.title) return place.title;
  if(place.view === "accountDetail") return accountById(place.id)?.name || "Account";
  if(place.view === "debtDetail") return debtById(place.id)?.name || "Debt";
  if(place.view === "calendar") return `Calendar`;
  if(place.view === "bills") return "Bills";
  if(place.view === "accounts") return "Accounts";
  if(place.view === "debts") return "Debts";
  if(place.view === "budgets") return "Budgets";
  return place.view ? place.view[0].toUpperCase() + place.view.slice(1) : "Place";
}
function recentPlaceIcon(place){
  if(place.view === "accountDetail") return accountById(place.id)?.emoji || "💵";
  if(place.view === "debtDetail") return debtById(place.id)?.emoji || "💳";
  if(place.view === "calendar") return "📅";
  if(place.view === "bills") return "🔁";
  if(place.view === "accounts") return "💵";
  if(place.view === "debts") return "💳";
  if(place.view === "budgets") return "📊";
  return "📍";
}
function recentPlaceSub(place){
  if(place.view === "accountDetail"){
    const a = accountById(place.id);
    return a ? `${a.owner} • account` : "account";
  }
  if(place.view === "debtDetail"){
    const d = debtById(place.id);
    return d ? `${d.type} • ${d.owner}` : "debt";
  }
  if(place.view === "calendar"){
    return `${calendarDate.toLocaleString(undefined,{month:"long", year:"numeric"})}${calendarFilter !== "all" ? ` • ${calendarViewLabel()}` : ""}`;
  }
  return "page";
}
function currentPlaceForView(view){
  // Recent Places should only track specific detail pages.
  // Top-level pages are already one click away in the sidebar.
  if(view === "accountDetail" && selectedAccountId){
    return {view, id:selectedAccountId, title:accountById(selectedAccountId)?.name || "Account"};
  }
  if(view === "debtDetail" && selectedDebtId){
    return {view, id:selectedDebtId, title:debtById(selectedDebtId)?.name || "Debt"};
  }
  return null;
}
function trackRecentPlace(view){
  if(suppressRecentTracking) return;
  const place = currentPlaceForView(view);
  if(!place) return;

  const key = recentPlaceKey(place);
  recentPlaces = [place, ...recentPlaces.filter(p=>recentPlaceKey(p)!==key)].slice(0,3);
  try{ localStorage.setItem(`${STORAGE_KEY}.recentPlaces`, JSON.stringify(recentPlaces)); } catch(err){}
  renderRecentPlaces();
}
function loadRecentPlaces(){
  try{
    recentPlaces = JSON.parse(localStorage.getItem(`${STORAGE_KEY}.recentPlaces`) || "[]")
      .filter(p => p && (p.view === "accountDetail" || p.view === "debtDetail") && p.id)
      .slice(0,3);
  } catch(err){
    recentPlaces = [];
  }
}
function goRecentPlace(index){
  const place = recentPlaces[index];
  if(!place) return;

  suppressRecentTracking = true;
  if(place.view === "accountDetail"){
    selectedAccountId = place.id;
    setView("accountDetail");
  } else if(place.view === "debtDetail"){
    selectedDebtId = place.id;
    setView("debtDetail");
  } else {
    setView(place.view);
  }
  suppressRecentTracking = false;
}
function renderRecentPlaces(){
  try{
  if(typeof recentPlaces === "undefined") return;
  const list = document.getElementById("recentPlacesList");
  if(!list) return;

  if(!recentPlaces.length){
    list.innerHTML = `<div class="recent-empty">No recent places yet.</div>`;
    return;
  }

  list.innerHTML = recentPlaces.map((place,index)=>`
    <button type="button" class="recent-place" onclick="goRecentPlace(${index})">
      <span class="recent-icon">${recentPlaceIcon(place)}</span>
      <span class="recent-copy">
        <b>${recentPlaceTitle(place)}</b>
        <small>${recentPlaceSub(place)}</small>
      </span>
    </button>
  `).join("");
  } catch(err){
    console.warn("Recent places could not render", err);
  }
}

function scrollCalendarToTop(){
  window.scrollTo({top:0,left:0,behavior:"smooth"});
}
function updateCalendarBackToTop(){
  const btn=document.getElementById("calendarBackToTop");
  if(!btn) return;
  const visible=moneyNestIsPhone() && currentView === "calendar" && window.scrollY > 380;
  btn.hidden=!visible;
}
window.scrollCalendarToTop=scrollCalendarToTop;
window.addEventListener("scroll",updateCalendarBackToTop,{passive:true});
window.addEventListener("resize",updateCalendarBackToTop,{passive:true});
function setView(view){
  try{
    // v2-212: Debts is now part of Accounts. Keep old internal links/back targets working.
    if(view === "debts") view = "accounts";
    currentView = view;
    if(view === "calendar") syncCalendarDataContext();
    else {
      realDataContext();
      document.body.classList.remove("money-nest-planning-mode");
    }
    document.querySelectorAll(".view").forEach(v=>v.classList.toggle("active", v.id===view));
    document.body.classList.remove("money-nest-view-dashboard", "money-nest-view-future", "money-nest-view-calendar", "money-nest-view-accounts", "money-nest-view-budgets", "money-nest-view-bills", "money-nest-view-debts", "money-nest-view-settings", "money-nest-view-accountDetail", "money-nest-view-debtDetail");
    document.body.classList.add(`money-nest-view-${view}`);
    const navView = ["accountDetail","debtDetail"].includes(view) ? "accounts" : view;
    document.querySelectorAll(".nav-btn").forEach(b=>b.classList.toggle("active", b.dataset.view===navView));
    const mobileMore=document.getElementById("mobileMoreNavBtn");
    if(mobileMore) mobileMore.classList.toggle("active", ["budgets","bills","settings"].includes(view));
    const titles = {accountDetail: accountById(selectedAccountId)?.name || "Account", debtDetail: debtById(selectedDebtId)?.name || "Debt"};
    const titleEl = document.getElementById("viewTitle");
    if(titleEl) titleEl.textContent = titles[view] || view[0].toUpperCase()+view.slice(1);
    render();
    updateCalendarBackToTop();
    // Desktop Calendar can follow a long page. Reset its document position so a browser
    // that preserved the previous page scroll never opens Calendar clipped off-screen.
    if(view === "calendar" && window.innerWidth > 980){
      requestAnimationFrame(()=>window.scrollTo({top:0,left:0,behavior:"auto"}));
    }
    trackRecentPlace(view);
  } catch(err){
    console.error("View render failed:", view, err);
    const titleEl = document.getElementById("viewTitle");
    if(titleEl) titleEl.textContent = "Error";
    alert(`This page hit an error: ${err.message || err}`);
  }
}

function setupContextMenuEvents(){
  document.addEventListener("click", (e)=>{
    const menu = document.getElementById("txContextMenu");
    if(menu && !menu.contains(e.target)) hideTxContextMenu();
  });
  document.addEventListener("keydown", e=>{ if(e.key === "Escape") hideTxContextMenu(); });

  const menu = document.getElementById("txContextMenu");
  if(menu){
    menu.addEventListener("click", e=>e.stopPropagation());
    menu.addEventListener("mousedown", e=>e.stopPropagation());
  }

  const toggle = document.getElementById("ctxToggleCleared");
  if(toggle) toggle.onclick = (e)=>{
    e.stopPropagation();
    const id = contextTxId;
    const meta = {...contextTxMeta};
    if(id){ hideTxContextMenu(); toggleCleared(id, meta); }
  };

  const useCard = document.getElementById("ctxUseCardInstead");
  if(useCard) useCard.onclick = (e)=>{
    e.stopPropagation();
    const id = contextTxId;
    const meta = {...contextTxMeta};
    if(id){ hideTxContextMenu(); useCardInstead(id, meta); }
  };

  const createCardPayment = document.getElementById("ctxCreateCardPayment");
  if(createCardPayment) createCardPayment.onclick = (e)=>{
    e.stopPropagation();
    const id = contextTxId;
    const meta = {...contextTxMeta};
    if(id){ hideTxContextMenu(); createCardPaymentForCharge(id, meta); }
  };

  const markReimbursed = document.getElementById("ctxMarkReimbursed");
  if(markReimbursed) markReimbursed.style.display = "none";

  const duplicate = document.getElementById("ctxDuplicate");
  if(duplicate) duplicate.onclick = (e)=>{
    e.stopPropagation();
    const id = contextTxId;
    if(id){ hideTxContextMenu(); duplicateTransaction(id); }
  };

  const edit = document.getElementById("ctxEdit");
  if(edit) edit.onclick = (e)=>{
    e.stopPropagation();
    const id = contextTxId;
    const meta = {...contextTxMeta};
    if(id){
      hideTxContextMenu();
      openTransaction(id, meta.originalDate || meta.occurrenceDate ? {
        generated:true,
        occurrenceOriginalDate: meta.originalDate || meta.occurrenceDate,
        occurrenceDate: meta.occurrenceDate || meta.originalDate
      } : {});
    }
  };

  const endRepeat = document.getElementById("ctxEndRepeat");
  if(endRepeat) endRepeat.onclick = (e)=>{
    e.stopPropagation();
    const id = contextTxId;
    const meta = {...contextTxMeta};
    if(id){ hideTxContextMenu(); openEndRecurringSeries(id, meta); }
  };

  const moveStop=document.getElementById("ctxPlanStopAtMove");
  if(moveStop) moveStop.onclick=(e)=>{
    e.stopPropagation();
    const id=contextTxId;
    hideTxContextMenu();
    if(id) togglePlanMoveStopForSeries(id);
  };

  const del = document.getElementById("ctxDelete");
  if(del) del.onclick = (e)=>{
    e.stopPropagation();
    const id = contextTxId;
    const meta = {...contextTxMeta};
    if(id){ hideTxContextMenu(); deleteTransactionById(id, meta); }
  };
}


function render(){
  renderSelectors();
  renderRecentPlaces();
  if(currentView==="dashboard") renderDashboard();
  if(currentView==="future") renderMobileFuture();
  if(currentView==="calendar") renderCalendar();
  if(currentView==="accounts") renderAccounts();
  if(currentView==="accountDetail") renderAccountDetail();
  if(currentView==="budgets") renderBudgets();
  if(currentView==="bills") renderBills();
  if(currentView==="debtDetail") renderDebtDetail();
  if(currentView==="settings") renderSettings();
}


function nextDebtDueDate(d, fromISO=todayISO()){
  if(!d.dueDate) return "";
  const from = parseDate(fromISO);
  const original = parseDate(d.dueDate);
  let candidate = new Date(from.getFullYear(), from.getMonth(), original.getDate(), 12);

  // Handles due dates like the 31st in shorter months by using last day of month.
  const maxDay = endOfMonth(candidate).getDate();
  candidate.setDate(Math.min(original.getDate(), maxDay));

  if(candidate < from){
    candidate = addMonths(candidate, 1);
    const maxNext = endOfMonth(candidate).getDate();
    candidate.setDate(Math.min(original.getDate(), maxNext));
  }
  return toISO(candidate);
}
function debtDashboardDueDate(d, fromISO=todayISO()){
  // BNPL/Klarna installments should use the actual next planned installment
  // transaction instead of a manually-entered debt due day. Otherwise the
  // dashboard can claim "no planned payment found" while the installment
  // rows clearly exist on the debt detail page.
  if(isBNPLDebt(d)){
    const next = bnplNextPayment(d.id);
    if(next?.date) return next.date;
  }
  if(isMedicalDebt(d)){
    const next = medicalNextPayment(d);
    if(next?.date) return next.date;
  }
  return nextDebtDueDate(d, fromISO);
}
function normalizeMatchText(value){
  return String(value || "").toLowerCase().replace(/[^a-z0-9]+/g, "");
}
function debtPaymentMatches(d, tx){
  if(!d || !tx || tx.type !== "transfer") return false;
  if(tx.linkedDebtId === d.id || tx.debtAccountId === d.id) return true;

  // Fallback for older/manual payments that were entered as transfers but did not
  // keep a stable linkedDebtId. This lets early planned payments like
  // "Ty PlayStation6229" count as handled for the matching card/debt without
  // requiring an exact due-date match.
  const haystack = normalizeMatchText([tx.title, tx.notes, tx.linkedDebtId, tx.debtAccountId].filter(Boolean).join(" "));
  const debtNames = [d.id, d.name, `${d.owner || ""} ${d.name || ""}`]
    .map(normalizeMatchText)
    .filter(Boolean);
  return !!haystack && debtNames.some(name => name.length >= 4 && haystack.includes(name));
}
function debtPaymentSearchWindow(d, dueISO){
  const dueDate = parseDate(dueISO);
  const beforeDays = isBNPLDebt(d) ? 60 : 35;
  const afterDays = isBNPLDebt(d) ? 7 : 0;
  return {
    start: toISO(addDays(dueDate, -beforeDays)),
    end: toISO(addDays(dueDate, afterDays))
  };
}
function plannedDebtPaymentInfo(d, dueISO){
  if(!d || !dueISO) return null;
  const window = debtPaymentSearchWindow(d, dueISO);
  const today = todayISO();
  const candidates = expandedTransactions(window.end)
    .filter(tx =>
      debtPaymentMatches(d, tx) &&
      tx.date >= window.start &&
      tx.date <= window.end &&
      ["planned", "cleared"].includes(tx.status)
    )
    .sort((a,b)=>{
      const aPlanned = a.status !== "cleared" ? 0 : 1;
      const bPlanned = b.status !== "cleared" ? 0 : 1;
      const aFuture = a.status !== "cleared" && a.date >= today ? 0 : 1;
      const bFuture = b.status !== "cleared" && b.date >= today ? 0 : 1;
      return aPlanned - bPlanned || aFuture - bFuture || a.date.localeCompare(b.date);
    });
  return candidates[0] || null;
}
function hasPlannedDebtPayment(d, dueISO){
  return !!plannedDebtPaymentInfo(d, dueISO);
}
function pastPlannedNeedsAttention(tx, graceDays=7){
  if(!tx || tx.status !== "planned" || !tx.date) return false;
  const cutoff = toISO(addDays(parseDate(todayISO()), -Math.max(0, Number(graceDays || 0))));
  return tx.date < cutoff;
}
function creditCardRelevantDueDate(d, fromISO=todayISO()){
  if(!d || d.type !== "Credit Card" || !d.dueDate) return "";
  // When a statement date is known, keep the due date tied to that statement cycle.
  // This lets a genuinely missed payment stay overdue instead of silently rolling to next month.
  if(d.statementDate) return nextDebtDueDate(d, d.statementDate);
  return nextDebtDueDate(d, fromISO);
}
function activeRecurringDebtPaymentSeries(d, asOfISO=todayISO()){
  if(!d) return null;
  return (data.transactions || []).find(tx =>
    isRecurring(tx) &&
    debtPaymentMatches(d, tx) &&
    !tx.billArchived &&
    (!tx.recurrenceUntil || tx.recurrenceUntil >= asOfISO)
  ) || null;
}
function creditCardPaymentForDue(d, dueISO){
  if(!d || d.type !== "Credit Card" || !dueISO) return null;
  const previousDue = toISO(addMonthsClamped(parseDate(dueISO), -1));
  const cycleStart = toISO(addDays(parseDate(previousDue), 1));
  const candidates = expandedTransactions(dueISO)
    .filter(tx =>
      debtPaymentMatches(d, tx) &&
      tx.date >= cycleStart &&
      tx.date <= dueISO &&
      ["planned", "cleared"].includes(tx.status)
    )
    .sort((a,b)=>{
      const aPlanned = a.status === "planned" ? 0 : 1;
      const bPlanned = b.status === "planned" ? 0 : 1;
      return aPlanned - bPlanned || String(a.date || "").localeCompare(String(b.date || ""));
    });
  return candidates[0] || null;
}
function automaticCreditCardPaymentInfo(d){
  if(!d || d.type !== "Credit Card") return {status:d?.paymentStatus || "not-set", dueDate:"", paymentTx:null, recurringTx:null};
  const statementBalance = Number(d.statementBalance || 0);
  const minDue = Number(d.minDue || 0);
  const dueDate = creditCardRelevantDueDate(d);

  if(statementBalance <= 0.005 && minDue <= 0.005){
    return {status:"paid", dueDate, paymentTx:null, recurringTx:null, reason:"zero-due"};
  }

  const recurringTx = activeRecurringDebtPaymentSeries(d);
  if(recurringTx){
    return {status:"autopay", dueDate, paymentTx:null, recurringTx, reason:"recurring"};
  }

  const paymentTx = creditCardPaymentForDue(d, dueDate);
  if(paymentTx?.status === "planned") return {status:"scheduled", dueDate, paymentTx, recurringTx:null, reason:"planned"};
  if(paymentTx?.status === "cleared") return {status:"paid", dueDate, paymentTx, recurringTx:null, reason:"cleared"};

  return {status:"unpaid", dueDate, paymentTx:null, recurringTx:null, reason:dueDate ? "no-payment" : "missing-due-date"};
}
function debtPaymentsDueSoon(days=30){
  const start = todayISO();
  const end = toISO(addDays(parseDate(start), days));
  return activeDebts()
    .map(d => ({...d, nextDue: d.type === "Credit Card" ? creditCardRelevantDueDate(d, start) : debtDashboardDueDate(d, start)}))
    .filter(d => d.nextDue && d.nextDue >= start && d.nextDue <= end && debtDashboardNeedsPaymentPlanning(d))
    .sort((a,b)=>a.nextDue.localeCompare(b.nextDue));
}

function dashboardDebtPaymentBadgeInfo(d, dueISO){
  if(!d) return {status:"not-set",label:debtPaymentStatusLabel("not-set"),paymentTx:null,routeTx:null};

  if(d.type === "Credit Card"){
    const autoInfo = automaticCreditCardPaymentInfo(d);
    return {
      status:autoInfo.status,
      label:debtPaymentStatusLabel(autoInfo.status),
      paymentTx:autoInfo.paymentTx || null,
      routeTx:autoInfo.paymentTx || autoInfo.recurringTx || null
    };
  }

  const plannedTx = plannedDebtPaymentInfo(d, dueISO);
  const explicitStatus = debtDisplayPaymentStatus(d);

  // Non-card debt paymentStatus is user-managed. When it carries a meaningful
  // handled state, keep that status visible on Dashboard even though the linked
  // future transaction remains Planned until it actually clears. This keeps
  // Medical/Loan/BNPL rows consistent with their debt detail status (for example
  // AccessOne marked Autopay should not be relabeled Planned merely because its
  // next recurring transfer is still a planned occurrence).
  if(["autopay","scheduled","paid","skip"].includes(explicitStatus)){
    return {
      status:explicitStatus,
      label:debtPaymentStatusLabel(explicitStatus),
      paymentTx:plannedTx,
      routeTx:plannedTx
    };
  }

  if(plannedTx){
    const paidEarly = plannedTx.status === "cleared";
    const plannedEarly = !paidEarly && plannedTx.date && dueISO && plannedTx.date < dueISO;
    return {
      status:paidEarly ? "paid" : "scheduled",
      label:paidEarly ? "Paid early" : plannedEarly ? "Planned early" : "Planned",
      paymentTx:plannedTx,
      routeTx:plannedTx
    };
  }

  return {
    status:explicitStatus,
    label:debtPaymentStatusLabel(explicitStatus),
    paymentTx:null,
    routeTx:null
  };
}

function nextCreditCardStatementDate(d, fromISO=todayISO()){
  if(!d || d.type !== "Credit Card" || !d.statementDate) return "";
  // A statement reminder should mean "the next statement after the statement date you entered."
  // Do not roll this forward automatically forever, because if the user has not updated the
  // statement date yet, the dashboard should show it as past due / needs checking.
  return toISO(addMonths(parseDate(d.statementDate), 1));
}

function creditCardStatementsToCheck(days=7){
  const start = todayISO();
  const end = toISO(addDays(parseDate(start), days));
  return activeDebts()
    .filter(d => d.type === "Credit Card" && d.statementDate)
    .map(d => ({...d, nextStatementDate: nextCreditCardStatementDate(d, start)}))
    .filter(d => d.nextStatementDate && d.nextStatementDate <= end)
    .sort((a,b)=>a.nextStatementDate.localeCompare(b.nextStatementDate) || (a.name || "").localeCompare(b.name || ""));
}

function debtDashboardAmountDue(d){
  if(!d) return 0;
  if(isBNPLDebt(d)) return bnplRemainingBalance(d.id, toISO(addMonths(new Date(),24)));
  return debtAmountLeftNow(d);
}
function debtDashboardNeedsPaymentPlanning(d){
  if(!d) return false;
  if(isBNPLDebt(d)) return !!bnplNextPayment(d.id);
  if(isMedicalDebt(d)) return !!medicalNextPayment(d) || debtDashboardAmountDue(d) > 0.005;
  if(d.type === "Credit Card" && Number(d.statementBalance || 0) <= 0.005 && Number(d.minDue || 0) <= 0.005) return false;
  return debtDashboardAmountDue(d) > 0.005 || Number(d.minDue || 0) > 0.005;
}
function debtDashboardPaymentHandled(d, dueISO){
  if(!d || !dueISO) return false;
  if(d.type === "Credit Card") return ["paid", "autopay", "scheduled"].includes(debtDisplayPaymentStatus(d));
  if(["paid", "autopay", "scheduled", "skip"].includes(d.paymentStatus)) return true;
  return !!plannedDebtPaymentInfo(d, dueISO);
}
function clearedLoanPaymentsMissingBreakdown(){
  return expandedTransactions(todayISO())
    .filter(tx => tx.status === "cleared" && tx.type === "transfer" && Number(tx.amount || 0) > 0)
    .filter(tx => {
      const debt=debtById(tx.linkedDebtId);
      return debt && isLoanDebt(debt) && !loanPaymentBreakdownComplete(tx);
    })
    .sort((a,b)=>String(b.date || "").localeCompare(String(a.date || "")) || String(a.id || "").localeCompare(String(b.id || "")));
}
function loanPaymentReviewAction(tx){
  const id=tx.originalId || tx.id;
  const originalDate=tx.originalDate || tx.date || "";
  const occurrenceDate=tx.date || originalDate;
  return `openTransaction('${id}',{generated:${!!tx.generated}, occurrenceOriginalDate:'${originalDate}', occurrenceDate:'${occurrenceDate}'})`;
}

function dashboardNeedsAttention(){
  const items = [];
  const today = todayISO();

  data.accounts.filter(a=>!isSavingsAccount(a)).forEach(a=>{
    const safe = safeToSpend(a);
    if(safe.amount <= 0){
      items.push({level:"bad", title:`${a.name} safe to spend is ${money(safe.amount)}`, sub:safe.label, action:`openAccountDetail('${a.id}', 'dashboard')`});
    }
  });

  expandedTransactions(today)
    .filter(tx => pastPlannedNeedsAttention(tx, 7))
    .slice(0,5)
    .forEach(tx=>{
      items.push({level:"warn", title:`Past planned: ${tx.title}`, sub:`${tx.date} • ${money(tx.amount)} • ${transactionAccountText(tx)}`, action:`openTransaction('${tx.originalId || tx.id}')`});
    });

  const missingLoanBreakdowns=clearedLoanPaymentsMissingBreakdown();
  if(missingLoanBreakdowns.length){
    const first=missingLoanBreakdowns[0];
    items.push({
      level:"warn",
      title:`${missingLoanBreakdowns.length} cleared loan payment${missingLoanBreakdowns.length === 1 ? "" : "s"} missing breakdown`,
      sub:"Enter Principal, Interest, and Fees (use 0 when applicable) so future loan estimates can learn from the payment.",
      action:loanPaymentReviewAction(first)
    });
  }

  activeDebts().forEach(d=>{
    const debtRoute = debtAttentionAccountText(d);
    const needsPaymentPlanning = debtDashboardNeedsPaymentPlanning(d);
    if((d.type === "Credit Card" || d.type === "Klarna") && !d.dueDate && !isBNPLDebt(d) && needsPaymentPlanning){
      items.push({level:"warn", title:`${d.name} missing due date`, sub:`${debtRoute} • Add a due date for reminders`, action:`openDebtDetail('${d.id}')`});
    }
    if((d.type === "Credit Card" || d.type === "Klarna") && !Number(d.minDue || 0) && !isBNPLDebt(d) && needsPaymentPlanning){
      items.push({level:"warn", title:`${d.name} missing minimum due`, sub:`${debtRoute} • Add min due for payment planning`, action:`openDebtDetail('${d.id}')`});
    }
    const due = d.type === "Credit Card" ? creditCardRelevantDueDate(d) : debtDashboardDueDate(d);
    const autoCardStatus = d.type === "Credit Card" ? debtDisplayPaymentStatus(d) : "";
    if(d.type === "Credit Card"){
      if(due && due <= toISO(addDays(parseDate(today), 7)) && needsPaymentPlanning && autoCardStatus === "unpaid"){
        const overdue = due < today;
        items.push({level:"bad", title:`${d.name} unpaid`, sub:`${debtRoute} • ${overdue ? "Was due" : "Due"} ${due} • no scheduled payment found`, action:`openDebtDetail('${d.id}')`});
      }
    } else if(due && due <= toISO(addDays(parseDate(today), 7)) && needsPaymentPlanning && !debtDashboardPaymentHandled(d, due)){
      items.push({level:"bad", title:`${d.name} due soon`, sub:`${debtRoute} • Due ${due} • no planned payment found`, action:`openDebtDetail('${d.id}')`});
    }
  });

  return items.slice(0,8);
}

function mobileCashAccounts(){
  return orderedAccounts().filter(a=>!isSavingsAccount(a));
}
function mobileFriendlyDate(iso){
  if(!iso) return "—";
  if(iso===todayISO()) return "Today";
  if(iso===toISO(addDays(parseDate(todayISO()),1))) return "Tomorrow";
  try{return parseDate(iso).toLocaleDateString(undefined,{month:"short",day:"numeric"});}
  catch(err){return iso;}
}
function mobileTransactionDateLabel(tx){
  if(!tx) return "—";
  return tx.overrideFrom ? `${mobileFriendlyDate(tx.date)} • moved from ${mobileFriendlyDate(tx.overrideFrom)}` : mobileFriendlyDate(tx.date);
}
function mobileForecastFloor(accountId, days=30, spendAmount=0, spendDate=todayISO()){
  const start=todayISO();
  const end=toISO(addDays(parseDate(start), Number(days || 30)));
  let min=Infinity, minDate=start;
  let cursor=parseDate(start);
  while(toISO(cursor) <= end){
    const iso=toISO(cursor);
    let bal=accountBalance(accountId, true, iso);
    if(Number(spendAmount || 0) > 0 && iso >= (spendDate || start)) bal -= Number(spendAmount || 0);
    if(bal < min){ min=bal; minDate=iso; }
    cursor=addDays(cursor,1);
  }
  return {amount:Number.isFinite(min)?Number(min):0,date:minDate,end};
}
function mobileFutureAccount(){
  const accounts=mobileCashAccounts();
  if(!accounts.length) return null;
  if(!mobileFutureAccountId || !accounts.some(a=>a.id===mobileFutureAccountId)){
    mobileFutureAccountId = accounts.find(a=>a.id === "joint-checking")?.id || accounts[0].id;
  }
  return accountById(mobileFutureAccountId) || accounts[0];
}
function setMobileFutureAccount(id){
  mobileFutureAccountId=id || "";
  renderMobileFuture();
}
window.setMobileFutureAccount=setMobileFutureAccount;
function setMobileFutureHorizon(days){
  mobileFutureHorizonDays=[14,30,60,90].includes(Number(days)) ? Number(days) : 30;
  renderMobileFuture();
}
window.setMobileFutureHorizon=setMobileFutureHorizon;
function updateMobileWhatIf(){
  const result=document.getElementById("mobileWhatIfResult");
  const amount=Number(document.getElementById("mobileWhatIfAmount")?.value || 0);
  const date=document.getElementById("mobileWhatIfDate")?.value || todayISO();
  const account=mobileFutureAccount();
  if(!result || !account) return;
  if(!(amount > 0)){
    result.innerHTML='<span>Enter an amount to preview the impact without saving anything.</span>';
    result.className="mobile-whatif-result";
    return;
  }
  const floor=mobileForecastFloor(account.id, mobileFutureHorizonDays, amount, date);
  const currentFloor=mobileForecastFloor(account.id, mobileFutureHorizonDays);
  const level=floor.amount < 0 ? "bad" : floor.amount < 75 ? "warn" : "good";
  result.className=`mobile-whatif-result ${level}`;
  result.innerHTML=`<span>After spending <b>${money(amount)}</b> from ${escapeAttr(account.name)} on ${escapeAttr(mobileFriendlyDate(date))}:</span><strong>${money(floor.amount)}</strong><small>lowest projected balance on ${escapeAttr(mobileFriendlyDate(floor.date))} • ${money(Math.max(0,currentFloor.amount-floor.amount))} less cushion</small>`;
}
window.updateMobileWhatIf=updateMobileWhatIf;
function mobileDashboardAccounts(){
  return orderedAccounts();
}
function mobileAccountSnapshot(account){
  const actual=accountBalance(account.id,false,todayISO());
  if(isSavingsAccount(account)){
    const remaining=savingsGoalRemaining(account);
    const progress=savingsGoalProgress(account);
    return {
      actual,
      label: remaining === null ? accountKindLabel(account) : `${money(remaining)} left to ${account.goalName || "goal"}`,
      secondary: progress === null ? accountKindLabel(account) : `${progress}% of goal`,
      level:"good"
    };
  }
  const safe=safeToSpend(account);
  return {
    actual,
    label:`Safe ${money(safe.amount)}`,
    secondary:safe.label,
    level:safe.amount>75?"good":safe.amount>0?"warn":"bad"
  };
}
function mobileDefaultTransactionAccount(){
  const accounts=mobileDashboardAccounts();
  if(currentView === "calendar" && calendarFilter !== "all" && accountById(calendarFilter)) return accountById(calendarFilter);
  return accounts.find(a=>a.id === "joint-checking") || accounts.find(a=>a.paycheckAccount) || accounts[0] || null;
}
function renderMobileHome({attention=[]}={}){
  const el=document.getElementById("mobileHome");
  if(!el) return;
  const accounts=mobileDashboardAccounts();
  const defaultAccount=mobileDefaultTransactionAccount();
  const upcoming=expandedTransactions(toISO(addDays(parseDate(todayISO()),14)))
    .filter(tx=>tx.date>=todayISO() && tx.status!=="cleared")
    .sort((a,b)=>a.date.localeCompare(b.date) || String(a.title||"").localeCompare(String(b.title||"")))
    .slice(0,4);
  const reviewItems=collectNeedsReview();
  const reviewPreview=reviewItems.slice(0,2).map(item=>item.title).join(" • ");
  const accountRows=accounts.map(a=>{
    const snap=mobileAccountSnapshot(a);
    return `<button type="button" class="mobile-account-row" onclick="openAccountDetail('${a.id}', 'dashboard')">
      <span class="mobile-account-main"><b>${a.emoji||"💵"} ${escapeAttr(a.name)}</b><small>${escapeAttr(snap.secondary)}</small></span>
      <span class="mobile-account-values"><strong>${money(snap.actual)}</strong><small class="${snap.level}">${escapeAttr(snap.label)}</small></span>
      <span class="mobile-account-arrow">›</span>
    </button>`;
  }).join("");
  el.innerHTML=`
    <section class="mobile-account-overview">
      <div class="mobile-home-section-head"><div><small>CASH ACCOUNTS</small><h3>Your money</h3></div><button type="button" class="mobile-text-btn" onclick="setView('accounts')">Accounts</button></div>
      <div class="mobile-account-list">${accountRows || '<div class="mobile-home-empty">Add a cash account to get started.</div>'}</div>
    </section>

    <section class="mobile-home-actions mobile-home-actions-three" aria-label="Quick actions">
      <button type="button" class="primary" onclick="openTransaction(null,{accountId:'${defaultAccount?.id||''}'})"><span>＋</span><b>Transaction</b></button>
      <button type="button" onclick="openTransaction(null,{type:'transfer',accountId:'${defaultAccount?.id||''}'})"><span>↔</span><b>Transfer</b></button>
      <button type="button" onclick="openGlobalSearch()"><span>⌕</span><b>Search</b></button>
    </section>

    <button id="mobileReviewStrip" type="button" class="mobile-attention-strip mobile-review-strip" onclick="openNeedsReview()" ${reviewItems.length?'':'hidden'}><span>📥</span><span><b>${reviewItems.length} item${reviewItems.length===1?'':'s'} in Needs Review</b><small>${escapeAttr(reviewPreview || 'Tap to see what Money Nest found')}</small></span><span>›</span></button>

    <section class="mobile-home-section">
      <div class="mobile-home-section-head"><div><small>COMING UP</small><h3>Next transactions</h3></div><button type="button" class="mobile-text-btn" onclick="setView('calendar')">Calendar</button></div>
      <div class="mobile-home-list">${upcoming.length ? upcoming.map(tx=>{
        const cat=categoryById(tx.categoryId);
        const positive=tx.type==="income"||tx.type==="paycheck"||(tx.type==="transfer"&&tx.transferToAccountId&&!tx.accountId);
        return `<button type="button" onclick="openTransaction('${tx.originalId||tx.id}',{generated:${!!tx.generated},occurrenceOriginalDate:'${tx.originalDate||tx.date}',occurrenceDate:'${tx.date}'})"><span><b>${cat.emoji||"•"} ${escapeAttr(tx.title||"Untitled")}</b><small>${escapeAttr(mobileTransactionDateLabel(tx))} • ${escapeAttr(transactionAccountText(tx))}</small></span><strong class="${positive?'good':'bad'}">${positive?'+':'-'}${money(tx.amount)}</strong></button>`;
      }).join("") : '<div class="mobile-home-empty">Nothing planned in the next 14 days.</div>'}</div>
    </section>

    ${attention.length ? `<button type="button" class="mobile-attention-strip mobile-dashboard-alert-strip" onclick="toggleMobileDashboardDetails()"><span>⚠️</span><span><b>${attention.length} dashboard alert${attention.length===1?'':'s'}</b><small>Cash cushion, due-date, or payment follow-up</small></span><span>›</span></button>` : ""}
  `;
}
function toggleMobileDashboardDetails(){
  document.getElementById("dashboard")?.classList.toggle("mobile-dashboard-details-open");
}
window.toggleMobileDashboardDetails=toggleMobileDashboardDetails;

function mobileReviewPreviewText(items){
  return (items||[]).slice(0,2).map(item=>item.title).join(" • ") || "Tap to see what Money Nest found";
}
function updateMobileReviewStrip(items=collectNeedsReview()){
  const strip=document.getElementById("mobileReviewStrip");
  if(!strip) return;
  strip.hidden=!items.length;
  strip.innerHTML=`<span>📥</span><span><b>${items.length} item${items.length===1?'':'s'} in Needs Review</b><small>${escapeAttr(mobileReviewPreviewText(items))}</small></span><span>›</span>`;
}
function renderMobileNeedsReview(items=collectNeedsReview()){
  const modal=document.getElementById("mobileNeedsReviewModal");
  const list=document.getElementById("mobileNeedsReviewList");
  const summary=document.getElementById("mobileNeedsReviewSummary");
  const subtitle=document.getElementById("mobileNeedsReviewSubtitle");
  updateMobileReviewStrip(items);
  if(subtitle) subtitle.textContent=items.length ? `${items.length} item${items.length===1?'':'s'} worth checking. Nothing changes until you choose an action.` : "Nothing needs review right now.";
  if(summary){
    const cleanup=items.filter(x=>["bill","duplicate","stale"].includes(x.kind)).length;
    const broken=items.filter(x=>["account","route","category"].includes(x.kind)).length;
    const planned=items.filter(x=>x.kind==="past").length;
    const loan=items.filter(x=>x.kind==="loanBreakdown").length;
    summary.innerHTML=`<article><b>${items.length}</b><span>Total</span></article><article><b>${cleanup}</b><span>Cleanup</span></article><article><b>${planned+loan}</b><span>Follow-ups</span></article><article><b>${broken}</b><span>Broken refs</span></article>`;
  }
  if(list) list.innerHTML=items.length ? items.map(x=>`<div class="review-item mobile-review-item"><span><b>${escapeAttr(x.title)}</b><small>${escapeAttr(x.sub)}</small>${reviewFindingExplanationHTML(x)}</span><div class="review-actions"><button class="ghost small" type="button" onclick="closeMobileNeedsReview();${x.action}">Review</button>${x.secondary?`<button class="ghost small" type="button" onclick="closeMobileNeedsReview();${x.secondary}">${escapeAttr(x.secondaryLabel||'Review second')}</button>`:''}<button class="ghost small" type="button" title="Hide this suggestion without changing financial records" onclick="dismissReviewItem('${escapeAttr(x.key)}')">Dismiss</button></div></div>`).join('') : `<div class="empty-state">Nothing needs review right now. 🎉</div>`;
  return items;
}
function openNeedsReview(){
  if(moneyNestIsPhone()){
    renderMobileNeedsReview();
    const modal=document.getElementById("mobileNeedsReviewModal");
    if(modal && !modal.open) modal.showModal();
    return;
  }
  setView("dashboard");
  requestAnimationFrame(()=>{
    const panel=document.getElementById("dashboardReviewPanel");
    if(panel){ panel.open=true; panel.scrollIntoView({behavior:"smooth",block:"start"}); }
  });
}
function closeMobileNeedsReview(){ document.getElementById("mobileNeedsReviewModal")?.close(); }
window.openNeedsReview=openNeedsReview;
window.closeMobileNeedsReview=closeMobileNeedsReview;
window.renderMobileNeedsReview=renderMobileNeedsReview;
function renderMobileFuture(){
  const el=document.getElementById("mobileFutureContent");
  if(!el) return;
  const accounts=mobileCashAccounts();
  const account=mobileFutureAccount();
  if(!account){
    el.innerHTML='<div class="panel"><div class="empty">Add a cash account before using Future.</div></div>';
    return;
  }
  const floor=mobileForecastFloor(account.id,mobileFutureHorizonDays);
  const current=accountBalance(account.id,false,todayISO());
  const safe=safeToSpend(account);
  const end=floor.end;
  const planned=forecastWindowTransactions(account.id,end)
    .filter(tx=>tx.status!=="cleared")
    .sort((a,b)=>{
      const aPast=a.date<todayISO(), bPast=b.date<todayISO();
      if(aPast !== bPast) return aPast ? -1 : 1;
      if(aPast && bPast) return b.date.localeCompare(a.date);
      return a.date.localeCompare(b.date) || accountTransactionSortRank(a,account.id)-accountTransactionSortRank(b,account.id);
    })
    .slice(0,12);
  const accountOptions=accounts.map(a=>`<option value="${a.id}" ${a.id===account.id?'selected':''}>${escapeAttr(a.emoji||"💵")} ${escapeAttr(a.name)}</option>`).join("");
  const cushions=accounts.map(a=>{const s=safeToSpend(a);return `<button type="button" class="mobile-cushion-row ${a.id===account.id?'active':''}" onclick="setMobileFutureAccount('${a.id}')"><span><b>${a.emoji||"💵"} ${escapeAttr(a.name)}</b><small>${escapeAttr(s.label)}</small></span><strong class="${s.amount>75?'good':s.amount>0?'warn':'bad'}">${money(s.amount)}</strong></button>`}).join("");
  el.innerHTML=`
    <section class="mobile-future-hero">
      <div class="mobile-future-controls">
        <label>Account<select onchange="setMobileFutureAccount(this.value)">${accountOptions}</select></label>
        <div class="mobile-horizon-tabs" role="group" aria-label="Forecast range">${[14,30,60,90].map(d=>`<button type="button" class="${mobileFutureHorizonDays===d?'active':''}" onclick="setMobileFutureHorizon(${d})">${d}d</button>`).join("")}</div>
      </div>
      <div class="mobile-future-floor"><span><small>LOWEST PROJECTED</small><b>${escapeAttr(mobileFriendlyDate(floor.date))}</b></span><strong class="${floor.amount>75?'good':floor.amount>0?'warn':'bad'}">${money(floor.amount)}</strong></div>
      <div class="mobile-future-stats"><div><span>Current</span><b>${money(current)}</b></div><div><span>Safe to spend</span><b class="${safe.amount>75?'good':safe.amount>0?'warn':'bad'}">${money(safe.amount)}</b></div></div>
      <div class="mobile-future-actions"><button type="button" class="primary" onclick="openTransaction(null,{accountId:'${account.id}'})">+ Transaction</button><button type="button" onclick="openTransferFromAccount('${account.id}')">↔ Move money</button></div>
    </section>

    <details class="mobile-whatif" open>
      <summary><span><b>What if I have to spend?</b><small>Preview it without creating a transaction.</small></span><span>⌄</span></summary>
      <div class="mobile-whatif-body"><div class="mobile-whatif-fields"><label>Amount<input id="mobileWhatIfAmount" type="number" min="0" step="0.01" inputmode="decimal" placeholder="0.00" oninput="updateMobileWhatIf()"></label><label>Date<input id="mobileWhatIfDate" type="date" value="${todayISO()}" min="${todayISO()}" max="${end}" onchange="updateMobileWhatIf()"></label></div><div id="mobileWhatIfResult" class="mobile-whatif-result"><span>Enter an amount to preview the impact without saving anything.</span></div></div>
    </details>

    <section class="mobile-home-section mobile-future-timeline">
      <div class="mobile-home-section-head"><div><small>PLANNED CASHFLOW</small><h3>Through ${escapeAttr(mobileFriendlyDate(end))}</h3></div></div>
      <div class="mobile-home-list">${planned.length ? planned.map(tx=>{
        const incoming=tx.type==="income"||tx.type==="paycheck"||(tx.type==="transfer"&&tx.transferToAccountId===account.id);
        const outgoing=(tx.accountId===account.id && tx.type!=="income"&&tx.type!=="paycheck");
        const sign=incoming?'+':outgoing?'-':'';
        return `<button type="button" onclick="openTransaction('${tx.originalId||tx.id}',{generated:${!!tx.generated},occurrenceOriginalDate:'${tx.originalDate||tx.date}',occurrenceDate:'${tx.date}'})"><span><b>${escapeAttr(tx.title||"Untitled")}</b><small>${tx.date<todayISO()?'Past planned • ':''}${escapeAttr(mobileFriendlyDate(tx.date))} • ${escapeAttr(transactionAccountText(tx))}</small></span><strong class="${incoming?'good':outgoing?'bad':''}">${sign}${money(tx.amount)}</strong></button>`;
      }).join("") : '<div class="mobile-home-empty">No planned activity in this range.</div>'}</div>
    </section>

    <details class="mobile-cushions">
      <summary><span><b>Other cash cushions</b><small>See where money has room before moving it.</small></span><span>⌄</span></summary>
      <div>${cushions}</div>
    </details>
  `;
}
function openMobileMore(){
  const modal=document.getElementById("mobileMoreModal");
  if(modal && !modal.open) modal.showModal();
}
function closeMobileMore(){ document.getElementById("mobileMoreModal")?.close(); }
window.openMobileMore=openMobileMore;
window.closeMobileMore=closeMobileMore;

function renderDashboard(){
  try{
    const attention = dashboardNeedsAttention();
    const dueSoon = debtPaymentsDueSoon(30);
    const dueSoonRows = dueSoon.slice(0, 6);
    const dueSoonExtra = Math.max(0, dueSoon.length - dueSoonRows.length);
    const statementsToCheck = creditCardStatementsToCheck(7);
    const statementRows = statementsToCheck.slice(0, 6);
    const statementExtra = Math.max(0, statementsToCheck.length - statementRows.length);
    const cashAccounts = orderedAccounts().filter(a=>!isSavingsAccount(a));
    const cashSafe = cashAccounts.map(a=>({a,s:safeToSpend(a)}));
    const lowestSafe = cashSafe.slice().sort((x,y)=>x.s.amount-y.s.amount)[0];
    const overdrawCount = cashSafe.filter(x=>x.s.amount <= 0).length;

    document.getElementById("summaryCards").innerHTML = `
      <article class="dashboard-metric ${attention.length ? "has-alert" : ""}">
        <span class="dashboard-metric-icon" aria-hidden="true">⚠️</span>
        <div><p class="eyebrow">Needs attention</p><div class="value">${attention.length}</div><p class="sub">${attention.length ? "item(s) to review" : "nothing urgent"}</p></div>
      </article>
      <article class="dashboard-metric">
        <span class="dashboard-metric-icon" aria-hidden="true">💳</span>
        <div><p class="eyebrow">Debt due soon</p><div class="value">${dueSoon.length}</div><p class="sub">next 30 days</p></div>
      </article>
      <article class="dashboard-metric ${overdrawCount ? "has-alert" : ""}">
        <span class="dashboard-metric-icon" aria-hidden="true">📉</span>
        <div><p class="eyebrow">Overdraw risk</p><div class="value">${overdrawCount}</div><p class="sub">accounts at $0 or less safe</p></div>
      </article>
      <article class="dashboard-metric">
        <span class="dashboard-metric-icon" aria-hidden="true">📄</span>
        <div><p class="eyebrow">Statements to check</p><div class="value">${statementsToCheck.length}</div><p class="sub">past due + next 7 days</p></div>
      </article>`;

    const quick=document.getElementById("mobileQuickReview");
    if(quick){
      const next=expandedTransactions(toISO(addDays(parseDate(todayISO()),14))).filter(t=>t.date>=todayISO()&&t.status!=="cleared"&&isBudgetReviewOutflow({...t,status:"cleared"})).sort((a,b)=>a.date.localeCompare(b.date))[0];
      const bs=budgetReviewStats(todayISO().slice(0,7),"all");
      const bp=budgetPerformanceStats(todayISO().slice(0,7));
      quick.innerHTML=`<button onclick="setView('accounts')"><span>Safe to spend</span><b>${lowestSafe?money(lowestSafe.s.amount):'—'}</b><small>${lowestSafe?.a.name||'No cash account'}</small></button><button onclick="setView('bills')"><span>Next bill</span><b>${next?money(next.amount):'—'}</b><small>${next?`${next.title} • ${next.date}`:'Nothing upcoming'}</small></button><button onclick="setView('budgets')"><span>Month spending</span><b>${money(bs.totalSpent)}</b><small>${bp.needsAttentionCount} budget(s) need attention</small></button>`;
    }

    renderMobileHome({attention});

    const safeList = cashSafe.filter(({a})=>a.id !== lowestSafe?.a.id).map(({a,s})=>`<button type="button" class="dashboard-list-row dashboard-safe-row" onclick="openAccountDetail('${a.id}', 'dashboard')">
      <span class="dashboard-list-main"><b>${a.emoji || "💵"} ${a.name}</b><small>${s.label}</small></span>
      <strong class="amount ${s.amount>75?'good':s.amount>0?'warn':'bad'}">${money(s.amount)}</strong>
    </button>`).join("");
    document.getElementById("safeSpendList").innerHTML = lowestSafe ? `
      <button type="button" class="dashboard-safe-hero" onclick="openAccountDetail('${lowestSafe.a.id}', 'dashboard')">
        <span><small>Lowest cash cushion</small><b>${lowestSafe.a.emoji || "💵"} ${lowestSafe.a.name}</b><em>${lowestSafe.s.label}</em></span>
        <strong class="amount ${lowestSafe.s.amount>75?'good':lowestSafe.s.amount>0?'warn':'bad'}">${money(lowestSafe.s.amount)}</strong>
      </button>
      ${safeList ? `<div class="dashboard-flat-list">${safeList}</div>` : ""}` : `<div class="empty">No cash accounts yet.</div>`;

    const upcomingEnd = toISO(addDays(parseDate(todayISO()), 14));
    const allUpcoming = expandedTransactions(toISO(addMonths(parseDate(todayISO()), 1)))
      .filter(tx => tx.date >= todayISO() && tx.date <= upcomingEnd && tx.status !== "cleared");
    const upcoming = allUpcoming.slice(0,6);
    const upcomingExtra = Math.max(0, allUpcoming.length - upcoming.length);

    document.getElementById("upcomingList").innerHTML = upcoming.length ? `<div class="dashboard-flat-list">${upcoming.map(tx=>{
      const cat = categoryById(tx.categoryId);
      const acctText = transactionAccountText(tx);
      const isPositive = tx.type === "income" || tx.type === "paycheck";
      return `<button type="button" class="dashboard-list-row dashboard-upcoming-row" data-tx="${tx.originalId || tx.id}" data-generated="${!!tx.generated}" data-original-date="${tx.originalDate || tx.date}" data-occurrence-date="${tx.date}" onclick="openTransaction('${tx.originalId || tx.id}',{generated:${!!tx.generated}, occurrenceOriginalDate:'${tx.originalDate || tx.date}', occurrenceDate:'${tx.date}'})">
        <span class="dashboard-list-main"><b>${cat.emoji} ${tx.title}</b><small>${displayDateWithOverride(tx)} • ${cat.name} • ${acctText}</small></span>
        <strong class="amount ${isPositive?'good':'bad'}">${isPositive?'+':'-'}${money(tx.amount)}</strong>
      </button>`;
    }).join("")}</div>${upcomingExtra ? `<button type="button" class="dashboard-more-link" onclick="setView('calendar')">View ${upcomingExtra} more upcoming transaction${upcomingExtra===1?'':'s'} →</button>` : ""}` : `<div class="empty">No upcoming transactions in the next 14 days.</div>`;

    document.getElementById("debtSnapshot").innerHTML = `
      <div class="dashboard-action-groups">
        <details class="dashboard-action-group attention-group">
          <summary><span><b>⚠️ Needs attention</b><small>${attention.length ? "Items that may need a decision or correction" : "Nothing urgent right now"}</small></span><span class="dashboard-action-count">${attention.length}</span></summary>
          <div class="dashboard-action-body">
            <div class="action-list-v2 dashboard-flat-list">
              ${attention.length ? attention.map(item=>`<button type="button" class="action-row-v2 dashboard-action-row ${item.level}" onclick="${item.action}">
                <span class="action-left"><span class="action-symbol">${item.level==="bad" ? "🚨" : "⚠️"}</span><span><b class="row-title">${item.title}</b><small class="row-sub">${item.sub}</small></span></span>
              </button>`).join("") : `<div class="empty">Nothing needs attention right now.</div>`}
            </div>
          </div>
        </details>

        <details class="dashboard-action-group">
          <summary><span><b>💳 Debt payments due soon</b><small>Next 30 days${dueSoonExtra ? ` • ${dueSoonExtra} more beyond the preview` : ""}</small></span><span class="dashboard-action-count">${dueSoon.length}</span></summary>
          <div class="dashboard-action-body">
            <div class="action-list-v2 dashboard-flat-list">
              ${dueSoonRows.length ? dueSoonRows.map(d=>{
                const badge = dashboardDebtPaymentBadgeInfo(d, d.nextDue);
                const route = debtAttentionAccountText(d, badge.routeTx);
                return `<button type="button" class="action-row-v2 dashboard-action-row debt-due" onclick="openDebtDetail('${d.id}')">
                  <span class="action-left"><span class="action-symbol">${d.emoji || "💳"}</span><span><b class="row-title">${d.name}</b><small class="row-sub">Due ${d.nextDue} • Min ${debtMinDueText(d)}</small><small class="row-sub">${route}</small></span></span>
                  <span class="debt-status-pill ${debtPaymentStatusClass(badge.status)}">${badge.label}</span>
                </button>`;
              }).join("") : `<div class="empty">No debt due dates in the next 30 days.</div>`}
            </div>
            ${dueSoonExtra ? `<button type="button" class="dashboard-more-link" onclick="setView('accounts')">Review ${dueSoonExtra} more in Accounts →</button>` : ""}
          </div>
        </details>

        <details class="dashboard-action-group">
          <summary><span><b>📄 Credit card statements</b><small>Past due + next 7 days${statementExtra ? ` • ${statementExtra} more beyond the preview` : ""}</small></span><span class="dashboard-action-count">${statementsToCheck.length}</span></summary>
          <div class="dashboard-action-body">
            <div class="action-list-v2 dashboard-flat-list">
              ${statementRows.length ? statementRows.map(d=>{
                const statementUpcoming = d.nextStatementDate > todayISO();
                return `<button type="button" class="action-row-v2 dashboard-action-row" onclick="openDebtDetail('${d.id}')">
                  <span class="action-left"><span class="action-symbol">${d.emoji || "💳"}</span><span><b class="row-title">${d.name}</b><small class="row-sub">${d.nextStatementDate < todayISO() ? "Past due / check" : "Expected around"} ${d.nextStatementDate}${d.statementBalance ? ` • previous ${money(d.statementBalance)}` : ""}</small></span></span>
                  <span class="debt-status-pill ${statementUpcoming ? "warn" : "bad"}">${statementUpcoming ? "Upcoming" : "Check"}</span>
                </button>`;
              }).join("") : `<div class="empty">No credit card statements past due or expected in the next 7 days.</div>`}
            </div>
            ${statementExtra ? `<button type="button" class="dashboard-more-link" onclick="setView('accounts')">Review ${statementExtra} more in Accounts →</button>` : ""}
          </div>
        </details>
      </div>`;

    attachTransactionContextMenus();
  } catch(err){
    console.error("Dashboard render failed", err);
    document.getElementById("summaryCards").innerHTML = `<div class="empty">Dashboard hit an error: ${err.message}</div>`;
    document.getElementById("safeSpendList").innerHTML = "";
    document.getElementById("upcomingList").innerHTML = "";
    document.getElementById("debtSnapshot").innerHTML = "";
  }
}

function moveTransactionOccurrence(id, originalDate, newDate){
  let tx = data.transactions.find(t => t.id === id);

  // Generated repeating occurrence IDs are baseId-YYYY-MM-DD.
  // Base IDs can contain hyphens, so use the longest matching base id.
  if(!tx){
    tx = data.transactions
      .filter(t => id === t.id || id.startsWith(t.id + "-"))
      .sort((a,b)=>b.id.length - a.id.length)[0];
  }

  if(!tx) return;

  const isRepeating = tx.recurrence?.type && tx.recurrence.type !== "none";
  const occurrenceOriginalDate = originalDate || tx.date;

  if(isRepeating){
    tx.dateOverrides ||= {};
    tx.dateOverrides[occurrenceOriginalDate] = newDate;

    // A cleared recurring occurrence has its own occurrence override. That override
    // stores the cleared transaction's displayed date, so update it together with
    // dateOverrides or it would overwrite the newly dragged date during expansion.
    const occurrenceOverride = tx.occurrenceOverrides?.[occurrenceOriginalDate];
    if(occurrenceOverride && !occurrenceOverride.deleted){
      occurrenceOverride.date = newDate;
    }
  } else {
    tx.date = newDate;
  }

  saveData();
  renderCalendar();
}


function isCalendarHighlightAll(){
  return !calendarHighlightCategories.length || calendarHighlightCategories.includes("all");
}
function calendarHighlightMatches(tx){
  return isCalendarHighlightAll() || transactionMatchesCategorySelection(tx, calendarHighlightCategories);
}
function calendarHighlightSelectLabel(){
  if(isCalendarHighlightAll()) return "All categories";
  if(calendarHighlightCategories.length === 1){
    return categoryById(calendarHighlightCategories[0]).name;
  }
  return `${calendarHighlightCategories.length} categories`;
}


// v2-333: "Combined cash" means checking + unrestricted savings, not net worth.
// HSA funds are excluded by design. Sum individual balances, so internal cash
// transfers contribute zero and cannot create fictitious spending power.
function calendarAccountIdsForFilter(filter=calendarFilter){
  if(filter === "all") return data.accounts
    .filter(a => a.name.toLowerCase().includes("checking") && !a.name.toLowerCase().includes("savings"))
    .map(a => a.id);
  if(filter === "combined") return data.accounts
    .filter(a => accountKind(a) !== "hsa")
    .map(a => a.id);
  return accountById(filter) ? [filter] : [];
}
function calendarViewLabel(){
  if(calendarFilter === "all") return "All checking accounts";
  if(calendarFilter === "combined") return "Combined cash (checking + savings)";
  return accountById(calendarFilter)?.name || "Selected account";
}
function calendarBalanceForFilter(projected, date){
  return calendarAccountIdsForFilter().reduce((sum,id)=>sum+accountBalance(id,projected,date),0);
}
// v2-340: The calendar's monthly minimum can be in the past. Keep it, but
// separately mark the lowest UPCOMING day, using the same date as Safe to Spend
// for Joint and personal paycheck accounts. Group/savings views have no Safe to
// Spend metric, so they use the lowest projected pooled balance over one month.
// Nothing about the underlying balances, transactions, or Safe values changes.
function calendarUpcomingBalanceLow(){
  const accounts=calendarAccountIdsForFilter();
  if(!accounts.length) return null;
  const selected=accountById(calendarFilter);
  if(selected && !isSavingsAccount(selected) && (selected.id === "joint-checking" || selected.paycheckAccount)){
    const safe=safeToSpend(selected);
    if(safe.date && Number.isFinite(safe.amount)){
      return {date:safe.date, amount:safe.amount, isSafeToSpend:true};
    }
  }
  // Other single accounts and multi-account views have no minimum-based Safe
  // to Spend rule. Show a separate upcoming low without changing that metric.
  const now=todayISO();
  const end=toISO(addMonths(parseDate(now),1));
  let min=Infinity, minDate="";
  for(let day=parseDate(now);toISO(day)<=end;day=addDays(day,1)){
    const date=toISO(day);
    const balance=calendarBalanceForFilter(true,date);
    if(balance < min - 0.005){min=balance;minDate=date;}
  }
  return minDate ? {date:minDate,amount:min,isSafeToSpend:false} : null;
}
function calendarDisplayEntries(rawTxs){
  const checkingAccountIds=calendarAccountIdsForFilter("all");
  const combinedAccountIds=calendarFilter === "combined" ? calendarAccountIdsForFilter("combined") : [];

  const entries = [];
  const addPerspectiveEntry=(tx,accountId)=>{
    const perspective=cashAccountPerspective(tx,accountId);
    if(!perspective.touches || !perspective.sign) return;
    entries.push({
      ...tx,
      calendarSide:transactionActsAsCashTransfer(tx) ? perspective.side : "normal",
      calendarAccountId:accountId,
      calendarAmountSign:perspective.sign,
      calendarCashEffect:perspective.effect
    });
  };

  rawTxs.forEach(tx=>{
    if(calendarFilter === "all"){
      checkingAccountIds.forEach(accountId=>addPerspectiveEntry(tx,accountId));
      return;
    }
    if(calendarFilter === "combined"){
      const netEffect=combinedAccountIds.reduce((sum,id)=>sum+cashAccountPerspective(tx,id).effect,0);
      if(!netEffect) return; // Internal transfers are zero for combined cash.
      entries.push({
        ...tx,
        calendarSide:transactionActsAsCashTransfer(tx) ? (netEffect>0?"in":"out") : "normal",
        calendarAccountId:combinedAccountIds.includes(tx.accountId) ? tx.accountId : tx.transferToAccountId,
        calendarAmountSign:netEffect>0?1:-1,
        calendarCashEffect:netEffect
      });
      return;
    }
    addPerspectiveEntry(tx,calendarFilter);
  });

  return entries;
}
function calendarEntryLabel(tx){
  if(transactionActsAsCashTransfer(tx)){
    return transactionTransferLabel(tx);
  }
  return tx.title;
}
function calendarEntryIsPositive(tx){
  return Number(tx.calendarCashEffect ?? (Number(tx.calendarAmountSign || 0) * Number(tx.amount || 0))) > 0;
}

function setMobileCalendarAccount(accountId){
  const account=accountById(accountId);
  if(!account) return;
  if(isSavingsAccount(account) && !isPlanningDataContext()){
    openAccountDetail(account.id, "calendar");
    return;
  }
  calendarFilter=account.id;
  const select=document.getElementById("calendarAccountFilter");
  if(select) select.value=calendarFilter;
  saveUiPrefs();
  renderCalendar();
}
window.setMobileCalendarAccount=setMobileCalendarAccount;
function setCalendarGroupView(filter){
  if(!["all","combined"].includes(filter)) return;
  calendarFilter=filter;
  saveUiPrefs();
  renderCalendar();
}
window.setCalendarGroupView=setCalendarGroupView;
function renderMobileCalendarBalances(){
  const el=document.getElementById("mobileCalendarBalances");
  if(!el) return;
  const accounts=orderedAccounts();
  if(!accounts.length){ el.innerHTML=""; return; }
  const groupSelected=calendarFilter==="combined";
  const totalCash=calendarAccountIdsForFilter("combined")
    .reduce((sum,id)=>sum+accountBalance(id,false,todayISO()),0);
  const groupCard=`<button type="button" class="mobile-calendar-balance-card ${groupSelected?'selected':''}" onclick="setCalendarGroupView('combined')"><span>💵 Combined cash</span><b>${money(totalCash)}</b><small>Checking + Savings · excludes HSA</small></button>`;
  el.innerHTML=groupCard+accounts.map(a=>{
    const actual=accountBalance(a.id,false,todayISO());
    const selected=!isSavingsAccount(a) && calendarFilter===a.id;
    if(isSavingsAccount(a)){
      const remaining=savingsGoalRemaining(a);
      const sub=remaining===null ? accountKindLabel(a) : `${money(remaining)} to ${a.goalName || "goal"}`;
      return `<button type="button" class="mobile-calendar-balance-card savings" onclick="setMobileCalendarAccount('${a.id}')"><span>${a.emoji||"🏦"} ${escapeAttr(a.name)}</span><b>${money(actual)}</b><small>${escapeAttr(sub)}</small></button>`;
    }
    const safe=safeToSpend(a);
    const level=safe.amount>75?"good":safe.amount>0?"warn":"bad";
    return `<button type="button" class="mobile-calendar-balance-card ${selected?'selected':''}" onclick="setMobileCalendarAccount('${a.id}')"><span>${a.emoji||"💵"} ${escapeAttr(a.name)}</span><b>${money(actual)}</b><small class="${level}">Safe ${money(safe.amount)}</small></button>`;
  }).join("");
}

function renderCalendarPlanningControls(){
  const scenarios=planningScenarios();
  const scenario=calendarMode==="planning" ? activePlanningScenario() : null;
  const realBtn=document.getElementById("calendarModeRealBtn");
  const planningBtn=document.getElementById("calendarModePlanningBtn");
  const select=document.getElementById("planningScenarioSelect");
  const settingsBtn=document.getElementById("planningScenarioSettingsBtn");
  const banner=document.getElementById("planningModeBanner");
  const bannerCopy=document.getElementById("planningModeCopy");
  if(realBtn) realBtn.classList.toggle("active",calendarMode==="real");
  if(planningBtn){
    planningBtn.classList.toggle("active",calendarMode==="planning");
    planningBtn.textContent=scenarios.length ? "🧪 Planning" : "🧪 Planning";
  }
  if(select){
    select.hidden=calendarMode!=="planning" || !scenarios.length;
    select.innerHTML=scenarios.map(s=>`<option value="${escapeAttr(s.id)}" ${s.id===planningScenarioId?"selected":""}>${escapeAttr(s.name)}</option>`).join("");
  }
  if(settingsBtn) settingsBtn.hidden=calendarMode!=="planning" || !scenario;
  if(banner){
    if(calendarMode==="planning" && scenario){
      banner.hidden=false;
      if(bannerCopy){
        const moveCount=(scenario.endOnMoveSeriesIds || []).length;
        const moveMessage=scenario.hypotheticalMoveDate
          ? ` • 🏠 move ${escapeAttr(scenario.hypotheticalMoveDate)} (${moveCount} recurring stop)`
          : "";
        bannerCopy.innerHTML=`<small>🧪 ${scenario.syncMode === "live" ? "Live-linked planning" : "Snapshot planning"} • starts ${escapeAttr(scenario.snapshotDate)}${moveMessage} • plan-only changes stay here and never affect real finances.</small>`;
      }
    } else {
      banner.hidden=true;
      if(bannerCopy) bannerCopy.innerHTML="";
    }
  }
  document.body.classList.toggle("money-nest-planning-mode",calendarMode==="planning" && !!scenario);
}

function renderCalendar(){
  renderCalendarPlanningControls();
  renderCalendarFilter();
  renderMobileCalendarBalances();
  const monthStart = startOfMonth(calendarDate);
  document.getElementById("monthLabel").textContent = monthStart.toLocaleString(undefined,{month:"long", year:"numeric"});
  const first = new Date(monthStart); first.setDate(first.getDate() - first.getDay());
  const last = new Date(first); last.setDate(first.getDate()+41);
  const heads = ["SUN","MON","TUE","WED","THU","FRI","SAT"].map(d=>`<div class="day-head">${d}</div>`).join("");
  const scenarioStart = planningScenarioSnapshotStartDate();
  // Expand every scenario recurrence first. Only then decide whether each concrete
  // occurrence touches the selected account by source OR destination. This order is
  // shared with accountBalance() so the Calendar cards and running balance cannot
  // disagree about incoming recurring transfers.
  const calendarHorizon=toISO(addMonths(monthStart,2));
  const expandedForCalendar = expandedTransactions(calendarHorizon);
  const calendarAccountIds=calendarAccountIdsForFilter();
  const rawTxs = cashAccountOccurrencesForAccounts(calendarAccountIds, calendarHorizon, expandedForCalendar)
    .filter(tx => !scenarioStart || tx.date >= scenarioStart);
  const txs = calendarDisplayEntries(rawTxs);

  const renderChip = (tx, extraClass="")=>{
    const cat = categoryById(tx.categoryId);
    const highlighted = calendarHighlightMatches(tx);
    const softColor = hexToSoft(cat.color);
    const style = highlighted
      ? `--chip-bg:${softColor}; --chip-outline:${cat.color}; border-left-color:${cat.color}; background:${softColor}`
      : `--chip-bg:rgba(160,150,140,.14); --chip-outline:#b8b1a8; border-left-color:#b8b1a8; background:rgba(160,150,140,.14)`;
    const isPositive = calendarEntryIsPositive(tx);
    const chipStatus = tx.status === "cleared" ? "cleared" : "planned";
    return `<div class="tx-chip ${extraClass} ${chipStatus} ${highlighted ? "" : "muted-category"}" draggable="true" style="${style}" data-tx="${tx.originalId || tx.id}" data-generated="${!!tx.generated}" data-original-date="${tx.originalDate || tx.date}" data-occurrence-date="${tx.date}" data-calendar-side="${tx.calendarSide || ""}" data-calendar-account="${tx.calendarAccountId || ""}">
      <span class="tx-name">${highlighted ? cat.emoji : "◦"} ${spendingBucketMarkerForTransaction(tx,"calendar-bucket-marker")}${calendarEntryLabel(tx)}<small class="chip-meta">${accountById(tx.calendarAccountId || tx.accountId)?.name || "Unknown account"} • ${tx.status === "cleared" ? "Cleared" : "Planned"}</small></span>
      <span class="tx-chip-amount">${isPositive?'+':'-'}${money(tx.amount)}</span>
      <button type="button" class="tx-touch-actions" aria-label="Transaction quick actions" onclick="event.preventDefault();event.stopPropagation();showTxActionsFromButton(this)">•••</button>
    </div>`;
  };

  const priorISO = toISO(addDays(first, -1));
  let runningCalendarBalance = calendarBalanceForFilter(true,priorISO);
  let runningCalendarClearedBalance = calendarBalanceForFilter(false,priorISO);

  const calendarDays = [];
  let cursor = new Date(first);
  while(cursor <= last){
    const iso = toISO(cursor);
    const dayTx = txs.filter(tx=>tx.date===iso);

    // Calendar balances now advance from the same visible account-perspective entries
    // shown on the calendar. This prevents recurring transfer/paycheck display from
    // disagreeing with the day balance.
    const dayDelta = dayTx.reduce((sum,tx)=>sum + Number(tx.calendarCashEffect ?? (Number(tx.calendarAmountSign || 0) * Number(tx.amount || 0))), 0);
    const clearedDayDelta = dayTx
      .filter(tx => tx.status === "cleared")
      .reduce((sum,tx)=>sum + Number(tx.calendarCashEffect ?? (Number(tx.calendarAmountSign || 0) * Number(tx.amount || 0))), 0);
    runningCalendarBalance += dayDelta;
    runningCalendarClearedBalance += clearedDayDelta;
    const projectedTotal = runningCalendarBalance;
    const clearedTotal = runningCalendarClearedBalance;
    calendarDays.push({date:new Date(cursor), iso, dayTx, projectedTotal, clearedTotal});
    cursor.setDate(cursor.getDate()+1);
  }

  const currentMonthDays = calendarDays.filter(day => day.date.getMonth() === monthStart.getMonth());
  const monthBalances = currentMonthDays.map(day => Number(day.projectedTotal || 0));
  const lowestMonthBalance = monthBalances.length ? Math.min(...monthBalances) : null;
  const highestMonthBalance = monthBalances.length ? Math.max(...monthBalances) : null;
  const upcomingLow = calendarUpcomingBalanceLow();

  let html = heads;
  calendarDays.forEach(day => {
    const mobileCalendar = window.matchMedia && window.matchMedia("(max-width: 700px)").matches;
    const densityLimit = 3;
    const visibleTx = mobileCalendar ? day.dayTx : day.dayTx.slice(0,densityLimit);
    const hiddenCount = mobileCalendar ? 0 : Math.max(0, day.dayTx.length - visibleTx.length);
    const isCurrentMonth = day.date.getMonth() === monthStart.getMonth();
    const isLowestBalance = isCurrentMonth && lowestMonthBalance !== null && Number(day.projectedTotal || 0) === lowestMonthBalance;
    const isUpcomingLow = isCurrentMonth && !!upcomingLow && day.iso === upcomingLow.date;
    // The upcoming low must remain red even if it's also the calendar month's maximum.
    const isHighestBalance = isCurrentMonth && !isUpcomingLow && highestMonthBalance !== null && Number(day.projectedTotal || 0) === highestMonthBalance && highestMonthBalance !== lowestMonthBalance;
    const isToday = day.iso === todayISO();
    const dayClasses = ["day"];
    if(!isCurrentMonth) dayClasses.push("other");
    if(isLowestBalance) dayClasses.push("lowest-balance-day");
    if(isUpcomingLow) dayClasses.push("upcoming-lowest-day");
    if(isHighestBalance) dayClasses.push("highest-balance-day");
    if(isToday) dayClasses.push("today-day");

    const showClearedBalance = isToday;
    const lowLabel = upcomingLow?.isSafeToSpend ? "Safe low" : "Next low";
    const lowDescription = isUpcomingLow ? `${upcomingLow.isSafeToSpend ? "Safe to spend" : "Upcoming"} lowest balance ${money(upcomingLow.amount)} on ${day.iso}` : "";
    html += `<div class="${dayClasses.join(" ")}" data-day="${day.iso}" ${isUpcomingLow ? `title="${escapeAttr(lowDescription)}"` : ""} tabindex="0">
      <div class="day-top"><span class="day-num-wrap"><span class="day-num">${day.date.getDate()}</span>${isUpcomingLow ? `<span class="day-next-low-label" title="${escapeAttr(lowDescription)}">${lowLabel}</span>` : ""}</span><span class="day-balance-stack"><span class="day-balance">${money(day.projectedTotal)}</span>${showClearedBalance ? `<span class="day-cleared-balance" title="Cleared-only balance" aria-label="Cleared-only balance ${money(day.clearedTotal)}">✓ ${money(day.clearedTotal)}</span>` : ""}</span></div>
      ${visibleTx.map(tx=>renderChip(tx)).join("")}
      ${hiddenCount ? `<button type="button" class="more-chip more-badge" onclick="event.stopPropagation(); openDayModal('${day.iso}')">+${hiddenCount} more</button>
        <div class="day-hover-list">
          ${day.dayTx.map(tx=>renderChip(tx, "hover-chip")).join("")}
        </div>` : ""}
    </div>`;
  });

  document.getElementById("calendarGrid").innerHTML = html;
  document.querySelectorAll(".tx-chip").forEach(chip=>chip.addEventListener("click",(e)=>{
    e.stopPropagation();
    openTransaction(chip.dataset.tx,{
      generated: chip.dataset.generated === "true",
      occurrenceOriginalDate: chip.dataset.originalDate || "",
      occurrenceDate: chip.dataset.occurrenceDate || ""
    });
  }));
  document.querySelectorAll(".day[data-day]").forEach(day=>day.addEventListener("click",(e)=>{
    if(e.target.closest(".tx-chip") || e.target.closest(".more-chip") || e.target.closest(".day-hover-list")) return;
    openDayModal(day.dataset.day);
  }));

  document.querySelectorAll(".tx-chip").forEach(chip=>{
    chip.addEventListener("dragstart",(e)=>{
      e.stopPropagation();
      e.dataTransfer.effectAllowed = "move";
      e.dataTransfer.setData("text/plain", JSON.stringify({
        id: chip.dataset.tx,
        originalDate: chip.dataset.originalDate || chip.closest(".day")?.dataset.day || "",
        date: chip.closest(".day")?.dataset.day || ""
      }));
      document.body.classList.add("dragging-tx");
    });
    chip.addEventListener("dragend",()=>{
      document.body.classList.remove("dragging-tx");
      document.querySelectorAll(".day.drop-target").forEach(d=>d.classList.remove("drop-target"));
    });
  });

  const handleDragOver = (e)=>{
    const day = e.target.closest(".day[data-day]");
    if(!day) return;
    e.preventDefault();
    if(e.dataTransfer) e.dataTransfer.dropEffect = "move";
    document.querySelectorAll(".day.drop-target").forEach(d=>{ if(d!==day) d.classList.remove("drop-target"); });
    day.classList.add("drop-target");
  };

  const handleDrop = (e)=>{
    const day = e.target.closest(".day[data-day]");
    if(!day) return;
    e.preventDefault();
    e.stopPropagation();
    try{
      const payload = JSON.parse(e.dataTransfer.getData("text/plain"));
      moveTransactionOccurrence(payload.id, payload.originalDate || payload.date, day.dataset.day);
    } catch(err){
      console.error("Drop failed", err);
    } finally {
      document.body.classList.remove("dragging-tx");
      document.querySelectorAll(".day.drop-target").forEach(d=>d.classList.remove("drop-target"));
    }
  };

  document.querySelectorAll(".day[data-day], .day-hover-list").forEach(el=>{
    el.addEventListener("dragover", handleDragOver);
    el.addEventListener("drop", handleDrop);
    el.addEventListener("dragleave", e=>{
      const day = e.target.closest(".day[data-day]");
      if(day && !day.contains(e.relatedTarget)) day.classList.remove("drop-target");
    });
  });
  const calGrid = document.getElementById("calendarGrid");
  calGrid.addEventListener("dragover", handleDragOver);
  calGrid.addEventListener("drop", handleDrop);

  attachTransactionContextMenus();
  updateCalendarBackToTop();
}

function renderCalendarFilter(){
  const select = document.getElementById("calendarAccountFilter");
  const highlightSelect = document.getElementById("calendarCategoryHighlight");
  const highlightBtn = document.getElementById("calendarCategoryHighlightBtn");
  const highlightMenu = document.getElementById("calendarCategoryHighlightMenu");

  const calendarAccounts = data.accounts.filter(a => {
    const name = a.name.toLowerCase();
    return (name.includes("checking") && !name.includes("savings")) || isSavingsAccount(a);
  });

  if(select){
    const opts = [
      `<option value="all">All checking accounts</option>`,
      `<option value="combined">Combined cash (checking + savings)</option>`
    ].concat(calendarAccounts.map(a=>`<option value="${a.id}">${a.name}</option>`));
    select.innerHTML = opts.join("");

    if(!["all","combined"].includes(calendarFilter) && !calendarAccounts.some(a => a.id === calendarFilter)){
      calendarFilter = "all";
      saveUiPrefs();
    }
    select.value = calendarFilter;
  }
  const combinedHint=document.getElementById("calendarCombinedHint");
  if(combinedHint) combinedHint.hidden=calendarFilter!=="combined";

  const normalizeCalendarHighlightCategories = ()=>{
    const validIds = data.categories.map(c=>c.id);
    const normalizedHighlightCategories = calendarHighlightCategories.filter(id => id === "all" || validIds.includes(id));
    if(normalizedHighlightCategories.join("|") !== calendarHighlightCategories.join("|")){
      calendarHighlightCategories = normalizedHighlightCategories.length ? normalizedHighlightCategories : ["all"];
      saveUiPrefs();
    }
    if(!calendarHighlightCategories.length) calendarHighlightCategories = ["all"];
  };

  normalizeCalendarHighlightCategories();

  if(highlightBtn && highlightMenu){
    highlightBtn.textContent = calendarHighlightSelectLabel();
    highlightBtn.title = calendarHighlightSelectLabel();

    const rows = [
      `<label class="check-row"><input type="checkbox" value="all" ${isCalendarHighlightAll() ? "checked" : ""}> <span>All categories</span></label>`,
      ...sortedCategories().map(c=>`<label class="check-row"><input type="checkbox" value="${c.id}" ${calendarHighlightCategories.includes(c.id) ? "checked" : ""}> <span>${c.emoji} ${c.name}</span></label>`)
    ];
    highlightMenu.innerHTML = rows.join("");

    highlightMenu.querySelectorAll("input[type='checkbox']").forEach(input=>{
      input.onchange = ()=>{
        let selected = [...highlightMenu.querySelectorAll("input[type='checkbox']:checked")].map(i=>i.value);

        if(input.value === "all" && input.checked){
          selected = ["all"];
        } else {
          selected = selected.filter(v=>v !== "all");
        }

        calendarHighlightCategories = selected.length ? selected : ["all"];
        saveUiPrefs();
        renderCalendar();
        document.getElementById("calendarCategoryHighlightDropdown")?.classList.add("open");
      };
    });
  }

  // Legacy fallback if an older index.html still has the native multi-select.
  if(highlightSelect){
    highlightSelect.innerHTML = [`<option value="all">All categories</option>`]
      .concat(sortedCategories().map(c=>`<option value="${c.id}">${c.emoji} ${c.name}</option>`))
      .join("");
    [...highlightSelect.options].forEach(opt=>{
      opt.selected = calendarHighlightCategories.includes(opt.value);
    });
    highlightSelect.title = calendarHighlightSelectLabel();
  }
}
function hexToSoft(hex){
  const h = hex.replace("#","");
  const r = parseInt(h.substring(0,2),16), g = parseInt(h.substring(2,4),16), b = parseInt(h.substring(4,6),16);
  return `rgba(${r},${g},${b},.20)`;
}


function orderedAccounts(){
  return [...data.accounts].sort((a,b)=>(a.order ?? 0) - (b.order ?? 0));
}
function orderedDebts(list=data.debts){
  return [...list].sort((a,b)=>(a.order ?? 0) - (b.order ?? 0));
}
function reorderItems(collection, draggedId, targetId){
  const items = collection.sort((a,b)=>(a.order ?? 0) - (b.order ?? 0));
  const from = items.findIndex(x=>x.id === draggedId);
  const to = items.findIndex(x=>x.id === targetId);
  if(from < 0 || to < 0 || from === to) return;
  const [moved] = items.splice(from, 1);
  items.splice(to, 0, moved);
  items.forEach((item, index)=>item.order = index);
  saveData();
}
function setupReorder(selector, kind){
  document.querySelectorAll(selector).forEach(card=>{
    card.addEventListener("dragstart", e=>{
      e.dataTransfer.setData("text/plain", JSON.stringify({kind, id:card.dataset.id}));
    });
    card.addEventListener("dragover", e=>e.preventDefault());
    card.addEventListener("drop", e=>{
      e.preventDefault();
      try{
        const payload = JSON.parse(e.dataTransfer.getData("text/plain"));
        if(payload.kind !== kind) return;
        if(kind === "account") reorderItems(data.accounts, payload.id, card.dataset.id);
        if(kind === "debt") reorderItems(data.debts, payload.id, card.dataset.id);
      } catch(err){
        console.error("Reorder failed", err);
      }
    });
  });
}


window.moveAccount = (id, direction)=>{
  const ordered = orderedAccounts();
  const index = ordered.findIndex(a=>a.id === id);
  const target = index + Number(direction || 0);
  if(index < 0 || target < 0 || target >= ordered.length) return;
  const [moved] = ordered.splice(index, 1);
  ordered.splice(target, 0, moved);
  ordered.forEach((a, i)=>a.order = i);
  saveData();
  renderAccounts();
};

window.toggleAccountReorderMode = ()=>{
  accountReorderMode = !accountReorderMode;
  renderAccounts();
};

function renderAccounts(){
  const reorderBtn = document.getElementById("toggleAccountReorderBtn");
  if(reorderBtn){
    reorderBtn.textContent = accountReorderMode ? "Done arranging" : "Arrange";
    reorderBtn.classList.toggle("active", accountReorderMode);
  }
  const ordered = orderedAccounts();
  document.getElementById("accountList").innerHTML = ordered.map((a,index)=>`
    <div class="account-card tinted-card ${accountReorderMode ? "is-arranging" : ""}" draggable="${accountReorderMode ? "true" : "false"}" data-id="${a.id}" style="--card-color:${a.color || "#8c6f4d"}; background:${hexToSoft(a.color || "#8c6f4d")}" onclick="${accountReorderMode ? "event.preventDefault(); event.stopPropagation();" : `openAccountDetail('${a.id}', 'accounts')`}">
      <div class="account-card-main"><div class="row-title">${a.emoji || "💵"} ${a.name}</div><div class="row-sub">${a.owner} • ${isSavingsAccount(a) ? accountKindLabel(a) : (a.paycheckAccount ? "personal/paycheck" : "Checking / cash")}</div></div>
      <div class="account-metric account-metric-actual"><div class="label">Actual</div><div class="amount">${money(accountBalance(a.id,false,todayISO()))}</div></div>
      <div class="account-metric account-metric-secondary"><div class="label">${billsMetricForAccount(a).label}</div><div class="amount ${isSavingsAccount(a) ? "good" : "bad"}">${money(billsMetricForAccount(a).amount)}</div><div class="row-sub">${billsMetricForAccount(a).sub}</div></div>
      ${isSavingsAccount(a)
        ? `<div class="account-metric account-metric-tertiary">
            <div class="label">${savingsGoalAmount(a) ? "Left to Goal" : "Goal"}</div>
            <div class="amount">${savingsGoalAmount(a) ? money(savingsGoalRemaining(a)) : "Not set"}</div>
            <div class="row-sub">${savingsGoalAmount(a) ? `${savingsGoalProgress(a)}% of ${money(savingsGoalAmount(a))}${a.goalName ? ` • ${a.goalName}` : ""}` : "set a savings goal"}</div>
          </div>`
        : `<div class="account-metric account-metric-tertiary"><div class="label">Safe</div><div class="amount good">${money(safeToSpend(a).amount)}</div></div>`}
      ${accountReorderMode ? `<div class="inline-actions account-reorder-actions">
        <button class="ghost tiny" ${index===0 ? "disabled" : ""} onclick="event.stopPropagation(); moveAccount('${a.id}', -1)" aria-label="Move ${escapeAttr(a.name)} up">↑</button>
        <button class="ghost tiny" ${index===ordered.length-1 ? "disabled" : ""} onclick="event.stopPropagation(); moveAccount('${a.id}', 1)" aria-label="Move ${escapeAttr(a.name)} down">↓</button>
      </div>` : `<span class="account-row-chevron" aria-hidden="true">›</span>`}
    </div>`).join("");
  if(accountReorderMode) setupReorder(".account-card[data-id]", "account");
  renderDebts();
}

window.openAccountDetail = (id, backTarget="accounts")=>{
  selectedAccountId=id;
  accountBackTarget = backTarget;
  setView("accountDetail");
};


function txOccurrenceKey(tx){
  return `${tx.originalId || tx.id}::${tx.originalDate || tx.date}::${tx.date}`;
}




function forecastWindowTransactions(accountId, untilISO){
  return visibleTransactionsForAccount(accountId, untilISO);
}



function setAccountForecastRange(range){
  accountForecastRange = cleanAccountForecastRange(range);
  if(accountForecastRange === "custom"){
    const today = todayISO();
    if(!accountForecastCustomStart) accountForecastCustomStart = today;
    if(!accountForecastCustomEnd) accountForecastCustomEnd = toISO(addDays(parseDate(today), 90));
  }
  saveUiPrefs();
  renderAccountDetail();
}
window.setAccountForecastRange = setAccountForecastRange;
window.setAccountForecastCustomStart = (value)=>{
  accountForecastCustomStart = value || todayISO();
  if(accountForecastCustomEnd && accountForecastCustomEnd < accountForecastCustomStart) accountForecastCustomEnd = accountForecastCustomStart;
  saveUiPrefs();
  renderAccountDetail();
};
window.setAccountForecastCustomEnd = (value)=>{
  accountForecastCustomEnd = value || toISO(addDays(parseDate(todayISO()), 90));
  if(accountForecastCustomStart && accountForecastCustomEnd < accountForecastCustomStart) accountForecastCustomStart = accountForecastCustomEnd;
  saveUiPrefs();
  renderAccountDetail();
};



function accountTransactionSortRank(tx, accountId){
  // Same-day order for running balances:
  // 1) money coming in, 2) neutral/other, 3) money leaving.
  if(tx.type === "income" || tx.type === "paycheck") return 0;
  if(transactionActsAsCashTransfer(tx) && tx.transferToAccountId === accountId) return 0;
  if(transactionActsAsCashTransfer(tx) && tx.accountId === accountId) return 2;
  if(tx.accountId === accountId && tx.type === "expense") return 2;
  return 1;
}
function accountChronologicalSort(a,b,accountId){
  const d = txSortDateValue(a) - txSortDateValue(b);
  if(d) return d;
  const rank = accountTransactionSortRank(a, accountId) - accountTransactionSortRank(b, accountId);
  if(rank) return rank;
  return String(a.title || "").localeCompare(String(b.title || ""));
}
function accountReverseChronologicalSort(a,b,accountId){
  const d = txSortDateValue(b) - txSortDateValue(a);
  if(d) return d;
  const rank = accountTransactionSortRank(a, accountId) - accountTransactionSortRank(b, accountId);
  if(rank) return rank;
  return String(a.title || "").localeCompare(String(b.title || ""));
}

function accountBankBalanceMap(accountId, untilISO=todayISO()){
  const currentCleared = accountBalance(accountId, false, todayISO());
  let bal = currentCleared;
  const map = {};
  const txs = visibleTransactionsForAccount(accountId, untilISO)
    .filter(tx=>tx.status === "cleared" && tx.date <= todayISO())
    .sort((a,b)=>accountReverseChronologicalSort(a,b,accountId));

  txs.forEach(tx=>{
    map[txOccurrenceKey(tx)] = bal;
    bal -= txEffectOnCash(tx, accountId, false);
  });

  return map;
}

function accountRunningBalanceMap(accountId, untilISO="2999-12-31", visibleStartISO="1900-01-01"){
  const acc = accountById(accountId);
  if(!acc) return {};
  let bal = Number(acc.startingBalance || 0);
  const map = {};
  const txs = visibleTransactionsForAccount(accountId, untilISO)
    .sort((a,b)=>accountChronologicalSort(a,b,accountId));

  txs.forEach(tx=>{
    bal += txEffectOnCash(tx, accountId, true);
    if(tx.date >= visibleStartISO){
      map[txOccurrenceKey(tx)] = bal;
    }
  });

  return map;
}

function accountClearedBalance(accountId){
  return accountBalance(accountId, false, todayISO());
}

function accountProjectedBalance(accountId, throughISO="2999-12-31"){
  return accountBalance(accountId, true, throughISO);
}

function renderAccountBalanceCards(accountId){
  const cleared = accountClearedBalance(accountId);
  const projected30 = accountProjectedBalance(accountId, toISO(addDays(parseDate(todayISO()), 30)));
  const projected90 = accountProjectedBalance(accountId, toISO(addDays(parseDate(todayISO()), 90)));
  const expectedIn90 = pendingReimbursementsToAccount(accountId, toISO(addDays(parseDate(todayISO()), 90)));

  return `<div class="account-summary-row">
    <div><span>Current</span><strong>${money(cleared)}</strong></div>
    <div><span>30-day projected</span><strong class="${projected30 < 0 ? "bad" : ""}">${money(projected30)}</strong></div>
    <div><span>90-day projected</span><strong class="${projected90 < 0 ? "bad" : ""}">${money(projected90)}</strong></div>
    ${expectedIn90 ? `<div><span>Planned IOUs in</span><strong class="good">${money(expectedIn90)}</strong></div>` : ""}
  </div>`;
}

function ledgerProjectionEndISO(){
  const today = todayISO();
  if(transactionFilters.dateRange === "custom" && transactionFilters.customEnd){
    return transactionFilters.customEnd;
  }
  if(transactionFilters.dateRange === "this-month") return toISO(endOfMonth(parseDate(today)));
  if(transactionFilters.dateRange === "past-90") return today;
  if(transactionFilters.dateRange === "upcoming-90") return toISO(addDays(parseDate(today), 90));
  if(transactionFilters.dateRange === "next-12") return toISO(addMonths(parseDate(today), 12));
  // "All available" intentionally means all saved history plus a bounded
  // projection of open-ended recurring rules. Infinite series cannot be fully
  // materialized in a ledger, so use a generous one-year future horizon and
  // label the visible tail of each series with its actual repeat status.
  return toISO(addMonths(parseDate(today), 12));
}
function ledgerDateRangeSummary(projectionEndISO){
  if(transactionFilters.dateRange !== "all") return "";
  const label = parseDate(projectionEndISO).toLocaleDateString(undefined,{month:"short",day:"numeric",year:"numeric"});
  return `All saved history is shown. Open-ended recurring series are projected through ${label}; their farthest shown occurrence says whether they repeat forever or end on a set date.`;
}
function recurringSeriesSource(tx){
  if(!tx) return null;
  const sourceId = tx.originalId || tx.recurrenceSourceId || tx.recurringSourceId || tx.id;
  const source = data.transactions.find(item=>item.id===sourceId) || tx;
  return isRecurring(source) ? source : null;
}
function recurringSeriesTailKeys(txs){
  const tails = new Map();
  (txs || []).forEach(tx=>{
    const source = recurringSeriesSource(tx);
    if(!source) return;
    const current = tails.get(source.id);
    if(!current || String(tx.date || "") > String(current.date || "")) tails.set(source.id, tx);
  });
  return tails;
}
function recurrenceSeriesStatusText(source){
  if(!source || !isRecurring(source)) return "";
  if(source.recurrenceUntil){
    const label = parseDate(source.recurrenceUntil).toLocaleDateString(undefined,{month:"short",day:"numeric",year:"numeric"});
    return `Repeats until ${label}`;
  }
  return "Repeats forever";
}
function isRecurringTailRow(tx, tails){
  const source = recurringSeriesSource(tx);
  const tail = source ? tails.get(source.id) : null;
  if(!source || !tail) return false;
  return (tail.originalId || tail.id) === (tx.originalId || tx.id) &&
    (tail.originalDate || tail.date) === (tx.originalDate || tx.date) &&
    tail.date === tx.date;
}

function renderAccountDetail(){
  const a = accountById(selectedAccountId);
  if(!a){ setView("accounts"); return; }

  const throughISO = ledgerProjectionEndISO();
  const txs = visibleTransactionsForAccount(a.id, throughISO);
  const filtered = filteredLedgerTransactions(txs);
  const balances = transactionFilters.status === "cleared"
    ? accountBankBalanceMap(a.id, todayISO())
    : accountRunningBalanceMap(a.id, throughISO, "1900-01-01");
  const metric = billsMetricForAccount(a);

  document.getElementById("accountDetailContent").innerHTML = `
    <div class="detail-head compact-detail-head">
      <div class="compact-account-context">
        <button class="ghost small" onclick="setView(accountBackTarget)">← Back</button>
        <div>
          <h3><span class="visual-dot" style="background:${a.color || "#8c6f4d"}"></span>${a.emoji || "💵"} ${a.name}</h3>
          <p class="hint">${a.owner}${isSavingsAccount(a)
            ? ` • ${accountKindLabel(a)}${savingsGoalAmount(a) ? ` • ${money(savingsGoalRemaining(a))} left to goal` : ""}`
            : ` • ${metric.label} ${money(metric.amount)} • Safe ${money(safeToSpend(a).amount)}`}</p>
        </div>
      </div>
      <div class="detail-actions detail-actions-v245">
        <button class="primary" onclick="openTransaction(null,{accountId:'${a.id}'})">+ Transaction</button>
        <button class="ghost" onclick="openTransferFromAccount('${a.id}')">↔ Transfer</button>
        <details class="detail-more-actions">
          <summary class="ghost">More</summary>
          <div class="detail-more-menu">
            <button class="ghost" onclick="openPendingReimbursement('${a.id}'); this.closest('details').removeAttribute('open')">IOU / reimbursement</button>
            <button class="ghost" onclick="simpleAccount('${a.id}'); this.closest('details').removeAttribute('open')">Edit account</button>
          </div>
        </details>
      </div>
    </div>

    ${renderAccountBalanceCards(a.id)}

    <section class="panel ledger-panel">
      <div class="panel-head ledger-panel-head">
        <div><h3>Transactions</h3><span class="hint">${filtered.length} shown of ${txs.length}</span></div>
        <button type="button" class="ghost small" onclick="toggleLedgerFilters()">${ledgerFiltersOpen ? "Hide filters" : "Filters"}</button>
      </div>
      ${ledgerFiltersOpen ? renderTransactionFilters({projectionEnd:throughISO}) : ""}
      ${ledgerDateRangeSummary(throughISO) ? `<p class="hint ledger-projection-hint">${ledgerDateRangeSummary(throughISO)}</p>` : ""}
      ${renderLedger(filtered, {accountId:a.id, runningBalances:balances, mode:"timeline"})}
    </section>`;
  attachTransactionContextMenus();
}

function shortAccountName(account){
  if(!account) return "account";
  const name = account.name || "account";
  if(account.owner && /checking/i.test(name)) return account.owner;
  return name.replace(/\s+checking$/i, "").trim() || name;
}
function transactionTransferLabel(tx){
  const from = tx.accountId ? shortAccountName(accountById(tx.accountId)) : tx.debtAccountId ? (debtById(tx.debtAccountId)?.name || "debt") : "No account";
  const to = tx.transferToAccountId ? shortAccountName(accountById(tx.transferToAccountId)) : tx.linkedDebtId ? (debtById(tx.linkedDebtId)?.name || "debt") : "";
  return to ? `${from} → ${to}` : from;
}
function transactionAccountText(tx){
  if(tx.type === "transfer") return transactionTransferLabel(tx);
  const fromAccount = tx.accountId ? accountById(tx.accountId)?.name : tx.debtAccountId ? debtById(tx.debtAccountId)?.name : "No account";
  const toAccount = tx.transferToAccountId ? ` → ${accountById(tx.transferToAccountId)?.name || "account"}` : tx.linkedDebtId ? ` → ${debtById(tx.linkedDebtId)?.name || "debt"}` : "";
  return `${fromAccount}${toAccount}`;
}
function debtAttentionAccountText(d, paymentTx=null){
  if(paymentTx) return transactionAccountText(paymentTx);
  const owner = d?.owner || "Unassigned";
  const company = d?.company && d.company !== d.name ? ` • ${d.company}` : "";
  return `${owner}${company} • ${d?.name || "Debt"}`;
}


function txSortDateValue(tx){
  return new Date((tx.date || "1900-01-01") + "T12:00:00").getTime();
}

function filteredLedgerTransactions(txs){
  const today = todayISO();
  let list = [...txs];

  list = list.filter(tx => {
    const statusMatch = transactionFilters.status === "all" || tx.status === transactionFilters.status;
    const categoryMatch = transactionMatchesCategorySelection(tx, transactionFilters.category);
    const typeMatch = transactionFilters.type === "all" || tx.type === transactionFilters.type;
    const searchTerm = (transactionFilters.search || "").trim().toLowerCase();
    const searchMatch = !searchTerm || `${tx.title || ""} ${tx.notes || ""} ${categoryById(tx.categoryId).name || ""} ${spendingBucketLabel(effectiveTransactionSpendingBucketId(tx),"")}`.toLowerCase().includes(searchTerm);

    let dateMatch = true;
    if(transactionFilters.dateRange === "upcoming-90"){
      const end = toISO(addDays(parseDate(today), 90));
      dateMatch = tx.date >= today && tx.date <= end;
    } else if(transactionFilters.dateRange === "next-12"){
      const end = toISO(addMonths(parseDate(today), 12));
      dateMatch = tx.date >= today && tx.date <= end;
    } else if(transactionFilters.dateRange === "past-90"){
      const start = toISO(addDays(parseDate(today), -90));
      dateMatch = tx.date >= start && tx.date <= today;
    } else if(transactionFilters.dateRange === "this-month"){
      const start = toISO(startOfMonth(parseDate(today)));
      const end = toISO(endOfMonth(parseDate(today)));
      dateMatch = tx.date >= start && tx.date <= end;
    } else if(transactionFilters.dateRange === "custom"){
      const start = transactionFilters.customStart || "0000-01-01";
      const end = transactionFilters.customEnd || "9999-12-31";
      dateMatch = tx.date >= start && tx.date <= end;
    } else if(transactionFilters.dateRange === "all"){
      dateMatch = true;
    }

    return statusMatch && categoryMatch && typeMatch && searchMatch && dateMatch;
  });

  list.sort((a,b)=>{
    const aDate = txSortDateValue(a);
    const bDate = txSortDateValue(b);

    if(transactionFilters.sort === "date-asc"){
      if(currentView === "accountDetail" && selectedAccountId) return accountChronologicalSort(a,b,selectedAccountId);
      return aDate - bDate;
    }
    if(transactionFilters.sort === "date-desc"){
      if(currentView === "accountDetail" && selectedAccountId) return accountReverseChronologicalSort(a,b,selectedAccountId);
      return bDate - aDate;
    }
    if(transactionFilters.sort === "amount-desc") return Number(b.amount || 0) - Number(a.amount || 0);
    if(transactionFilters.sort === "amount-asc") return Number(a.amount || 0) - Number(b.amount || 0);
    if(transactionFilters.sort === "category") return categoryById(a.categoryId).name.localeCompare(categoryById(b.categoryId).name);

    return aDate - bDate;
  });

  return list;
}

function setTransactionFilter(key, value){
  transactionFilters[key] = value;
  if(key === "dateRange" && value === "custom"){
    if(!transactionFilters.customStart) transactionFilters.customStart = todayISO();
    if(!transactionFilters.customEnd) transactionFilters.customEnd = toISO(addDays(parseDate(todayISO()), 90));
  }
  if(key !== "search") saveUiPrefs();
  render();
}
window.setTransactionFilter = setTransactionFilter;
function resetTransactionFiltersToDefaults(){
  transactionFilters = {...defaultUiPrefs.transactionFilters, ...transactionFilterDefaults, search:""};
  saveUiPrefs();
  render();
}
window.resetTransactionFiltersToDefaults = resetTransactionFiltersToDefaults;

function toggleLedgerFilters(){
  ledgerFiltersOpen = !ledgerFiltersOpen;
  render();
}
window.toggleLedgerFilters = toggleLedgerFilters;

function renderTransactionFilters(options={}){
  const hideSort = !!options.hideSort;
  return `<div class="transaction-filters">
    <label>Search
      <input value="${transactionFilters.search || ""}" placeholder="Search transactions" oninput="setTransactionFilter('search', this.value)">
    </label><label>Status
      <select onchange="setTransactionFilter('status', this.value)">
        <option value="all" ${transactionFilters.status==="all"?"selected":""}>All statuses</option>
        <option value="planned" ${transactionFilters.status==="planned"?"selected":""}>Planned</option>
        <option value="cleared" ${transactionFilters.status==="cleared"?"selected":""}>Cleared</option>
      </select>
    </label>
    <label>Category
      <select onchange="setTransactionFilter('category', this.value)">
        <option value="all" ${transactionFilters.category==="all"?"selected":""}>All categories</option>
        ${data.categories.map(c=>`<option value="${c.id}" ${transactionFilters.category===c.id?"selected":""}>${c.emoji} ${c.name}</option>`).join("")}
      </select>
    </label>
    <label>Type
      <select onchange="setTransactionFilter('type', this.value)">
        <option value="all" ${transactionFilters.type==="all"?"selected":""}>All types</option>
        <option value="expense" ${transactionFilters.type==="expense"?"selected":""}>Expenses</option>
        <option value="income" ${transactionFilters.type==="income"?"selected":""}>Income</option>
        <option value="paycheck" ${transactionFilters.type==="paycheck"?"selected":""}>Paychecks</option>
        <option value="transfer" ${transactionFilters.type==="transfer"?"selected":""}>Transfers / payments</option>
      </select>
    </label>
    <label>Date range
      <select onchange="setTransactionFilter('dateRange', this.value)">
        <option value="upcoming-90" ${transactionFilters.dateRange==="upcoming-90"?"selected":""}>Upcoming 90 days</option>
        <option value="next-12" ${transactionFilters.dateRange==="next-12"?"selected":""}>Next 12 months</option>
        <option value="this-month" ${transactionFilters.dateRange==="this-month"?"selected":""}>This month</option>
        <option value="past-90" ${transactionFilters.dateRange==="past-90"?"selected":""}>Past 90 days</option>
        <option value="custom" ${transactionFilters.dateRange==="custom"?"selected":""}>Custom range…</option>
        <option value="all" ${transactionFilters.dateRange==="all"?"selected":""}>All available dates</option>
      </select>
    </label>
    ${transactionFilters.dateRange === "custom" ? `<label>From
      <input type="date" value="${transactionFilters.customStart || ""}" onchange="setTransactionFilter('customStart', this.value)">
    </label><label>Through
      <input type="date" value="${transactionFilters.customEnd || ""}" onchange="setTransactionFilter('customEnd', this.value)">
    </label>` : ""}
    ${hideSort ? "" : `<label>Sort
      <select onchange="setTransactionFilter('sort', this.value)">
        <option value="date-asc" ${transactionFilters.sort==="date-asc"?"selected":""}>Date: soonest first</option>
        <option value="date-desc" ${transactionFilters.sort==="date-desc"?"selected":""}>Date: newest / farthest first</option>
        <option value="amount-desc" ${transactionFilters.sort==="amount-desc"?"selected":""}>Amount: high to low</option>
        <option value="amount-asc" ${transactionFilters.sort==="amount-asc"?"selected":""}>Amount: low to high</option>
        <option value="category" ${transactionFilters.sort==="category"?"selected":""}>Category A-Z</option>
      </select>
    </label>`}
    <label class="filter-reset-label">Reset
      <button type="button" class="ghost small" onclick="resetTransactionFiltersToDefaults()">Reset filters</button>
    </label>
  </div>`;
}

function renderLedger(txs, options={}){
  if(!txs.length) return `<div class="empty">No transactions yet.</div>`;
  const showBalance = !!options.accountId;
  const recurringTails = recurringSeriesTailKeys(txs);
  return `<div class="ledger ${showBalance ? "with-balance" : ""}">
    <div class="ledger-row header">
      <div>Date</div><div>Title</div><div>Category</div><div>Status</div><div>Amount</div>${showBalance ? `<div>${options.mode === "bank" ? "Balance" : "Balance after"}</div>` : ""}
    </div>
    ${txs.map(tx=>{
      const cat = categoryById(tx.categoryId);
      let sign = (tx.type === "income" || tx.type === "paycheck") ? "+" : "-";
      let amountClass = (tx.type === "income" || tx.type === "paycheck") ? "good" : "bad";
      let context = isRecurring(tx) ? recurrenceDescription(tx) : "";

      if(currentView === "debtDetail" && selectedDebtId && tx.linkedDebtId === selectedDebtId && tx.type === "debt-adjustment"){
        const adj = Number(tx.loanBalanceAdjustment || 0);
        sign = adj >= 0 ? "+" : "-";
        amountClass = adj >= 0 ? "bad" : "good";
        context = `Balance adjustment${tx.notes ? ` • ${tx.notes}` : ""}`;
      } else if(currentView === "debtDetail" && selectedDebtId && tx.linkedDebtId === selectedDebtId && tx.type === "transfer"){
        sign = "+";
        amountClass = "good";
        context = `Payment from ${accountById(tx.accountId)?.name || "cash account"}${loanPaymentBreakdownText(tx) ? ` • ${loanPaymentBreakdownText(tx)}` : ""}`;
      } else if(currentView === "debtDetail" && selectedDebtId && tx.debtAccountId === selectedDebtId && tx.type === "expense"){
        sign = "-";
        amountClass = "bad";
        context = `Card/debt spend${tx.accountId ? ` from ${accountById(tx.accountId)?.name || "account"}` : ""}`;
      } else if(showBalance && isPendingReimbursementTx(tx) && tx.transferToAccountId === options.accountId){
        sign = "+";
        amountClass = "good";
        context = `Planned reimbursement from ${accountById(tx.accountId)?.name || "account"}`;
      } else if(showBalance && isPendingReimbursementTx(tx) && tx.accountId === options.accountId){
        context = `Planned reimbursement to ${accountById(tx.transferToAccountId)?.name || "account"}`;
      } else if(showBalance && tx.type === "transfer" && tx.transferToAccountId === options.accountId){
        sign = "+";
        amountClass = "good";
        context = `Transfer in from ${accountById(tx.accountId)?.name || "account"}`;
      } else if(showBalance && tx.type === "transfer" && tx.accountId === options.accountId && tx.transferToAccountId){
        context = `Transfer out to ${accountById(tx.transferToAccountId)?.name || "account"}`;
      } else if(tx.linkedDebtId){
        const linkedDebt = debtById(tx.linkedDebtId);
        if(tx.type === "debt-adjustment"){
          const adj = Number(tx.loanBalanceAdjustment || 0);
          context = `Balance adjustment for ${linkedDebt?.name || "debt"}: ${adj >= 0 ? "+" : ""}${money(adj)}`;
        } else {
          const breakdown = isLoanDebt(linkedDebt) ? loanPaymentBreakdownText(tx) : "";
          context = `Payment to ${linkedDebt?.name || "debt"}${breakdown ? ` • ${breakdown}` : ""}`;
        }
      }

      const sourceSeries = recurringSeriesSource(tx);
      if(sourceSeries && isRecurringTailRow(tx, recurringTails)){
        const repeatStatus = recurrenceSeriesStatusText(sourceSeries);
        if(repeatStatus) context = context ? `${context} • ${repeatStatus}` : repeatStatus;
      }

      const editId = tx.originalId || tx.id;
      const balanceKey = txOccurrenceKey(tx);
      const balanceAfter = showBalance ? options.runningBalances?.[balanceKey] : null;

      return `<div class="ledger-row" data-tx="${editId}" data-original-date="${tx.originalDate || tx.date}" data-occurrence-date="${tx.date}" onclick="openTransaction('${editId}',{generated:${!!tx.generated}, occurrenceOriginalDate:'${tx.originalDate || tx.date}', occurrenceDate:'${tx.date}'})">
        <div>${tx.date}</div><div><b>${tx.title}</b><div class="row-sub">${context}</div></div>
        <div><span class="cat-preview" style="background:${hexToSoft(cat.color)}">${cat.emoji} ${cat.name}</span>${spendingBucketMarkerForTransaction(tx,"ledger-bucket-marker")}</div>
        <div class="ledger-status-cell">${statusButton(tx)}</div>
        <div class="amount ${amountClass}">${sign}${money(tx.amount)}</div>
        ${showBalance ? `<div class="amount projected">${balanceAfter === null || balanceAfter === undefined ? "—" : money(balanceAfter)}</div>` : ""}
      </div>`;
    }).join("")}
  </div>`;
}

function budgetMonthRange(monthValue){
  const safe = /^\d{4}-\d{2}$/.test(monthValue || "") ? monthValue : todayISO().slice(0,7);
  const start = `${safe}-01`;
  return {month:safe, start, end:toISO(endOfMonth(parseDate(start))), label:parseDate(start).toLocaleString(undefined,{month:"long", year:"numeric"})};
}
function isBudgetReviewExpense(tx){
  if(!tx || tx.status !== "cleared") return false;
  if(tx.type !== "expense") return false;
  if(isPendingReimbursementTx(tx)) return false;
  return Number(tx.amount || 0) > 0;
}
function isCardBackedCategorySpend(tx){
  if(!tx || tx.status !== "cleared") return false;
  if(tx.type !== "transfer") return false;
  if(isPendingReimbursementTx(tx)) return false;
  if(!(tx.linkedDebtId || tx.debtAccountId)) return false;
  if(["banking","credit-card-payment","loan-payment"].includes(tx.categoryId || "")) return false;
  return Number(tx.amount || 0) > 0;
}
function isBudgetReviewTransferOutflow(tx){
  if(!tx || tx.status !== "cleared") return false;
  if(tx.type !== "transfer") return false;
  if(isPendingReimbursementTx(tx)) return false;
  return Number(tx.amount || 0) > 0;
}
function isBudgetExcludedCategory(categoryId){
  // Banking is only for cash-account movement and should never affect budgets.
  return categoryId === "banking";
}
function isBudgetReviewOutflow(tx){
  // Budgets are cash-account based. Debt/credit-card ledger entries may carry a
  // debt id (or no current cash account id) in accountId, so never count those
  // directly in budget totals or drill-downs.
  if(!tx || !accountById(tx.accountId)) return false;
  if(isBudgetExcludedCategory(tx.categoryId)) return false;
  if(isBudgetReviewExpense(tx)) return true;
  if(isCardBackedCategorySpend(tx)) return true;
  if(isBudgetReviewTransferOutflow(tx)) return true;
  return false;
}
function transactionBelongsToRecurringBill(tx){
  if(!tx) return false;
  if(isRecurring(tx)) return true;

  // Preserve the recurring identity on occurrence-only replacements created by
  // older/newer save paths whenever that metadata is available.
  const sourceId = tx.recurringSourceId || tx.originalId || tx.recurrenceSourceId || "";
  if(sourceId){
    const source = data.transactions.find(item => item?.id === sourceId);
    if(source && isRecurring(source)) return true;
  }
  if(tx.wasRecurringOccurrence || tx.fromRecurringBill) return true;

  // Older occurrence-only edits may have been saved as ordinary one-time rows
  // with no recurrence metadata. Match those rows back to a recurring bill by
  // routing/category/title/amount and a nearby scheduled occurrence. This uses
  // the same loose bill matching rules as the Bills page, while keeping the
  // date window narrow enough to avoid hiding unrelated purchases.
  try{
    const txDate = parseDate(tx.date || todayISO());
    return data.transactions.some(template => {
      if(!template || template.id === tx.id || !isRecurring(template)) return false;
      if(!billRouteMatches(template, tx)) return false;

      // v2-294: for ordinary cash expenses, matching account + category alone is
      // not enough to call a one-off purchase a recurring bill. A weekly Grocery
      // placeholder otherwise made unrelated one-off grocery purchases look like
      // Bills simply because they shared the same cash account + category.
      // Keep the legacy fallback conservative: unlinked expenses also need the
      // recurring series title/notes to identify the same charge. Strong routed
      // transfers/card/debt payments keep the existing loose route matching.
      const plainExpense = String(template.type || "") === "expense" && String(tx.type || "") === "expense" &&
        !template.transferToAccountId && !template.linkedDebtId && !template.debtAccountId &&
        !tx.transferToAccountId && !tx.linkedDebtId && !tx.debtAccountId;
      if(plainExpense){
        const sameChargeIdentity = billLooseTitleMatch(template.title, tx.title) || billLooseTitleMatch(template.notes, tx.notes);
        if(!sameChargeIdentity) return false;
      }

      const seriesStart = parseDate(template.date);
      for(let offset=-7; offset<=7; offset++){
        const cursor = addDays(txDate, offset);
        if(cursor < seriesStart) continue;
        if(recurrenceOccursOn(template, cursor, seriesStart)) return true;
      }
      return false;
    });
  } catch(err){
    console.warn("Could not determine recurring-bill membership for budget review", tx?.title, err);
    return false;
  }
}
function normalizedBudgetSpendingType(budget){
  return ["bills","extra"].includes(budget?.spendingType) ? budget.spendingType : "auto";
}
function normalizedCategorySpendingType(category){
  return ["bills","extra"].includes(category?.spendingType) ? category.spendingType : "auto";
}
function categorySpendingTypeOverrideForTransaction(tx){
  if(!tx?.categoryId) return "auto";
  return normalizedCategorySpendingType(categoryById(tx.categoryId));
}
function budgetOverrideSpecificity(budget){
  const categoryIds = budgetCategoryIds(budget);
  const categoryCount = categoryIds.length || 999;
  const exclusionCount = budgetExcludedCategoryIds(budget).length;
  const bucketRank = budgetSpendingBucketId(budget) ? 1 : 0;
  const scope = budget?.accountScope || (budget?.accountId ? "single" : "all");
  const accountCount = scope === "all" ? 999 : Math.max(1, budgetScopeAccountIds(budget).length);
  const scopeRank = scope === "single" ? 3 : (scope === "selected" ? 2 : 1);
  // Narrow category/bucket/account scopes should beat broad grouping budgets.
  // More explicit exclusions also make an otherwise-equal selector narrower.
  return {categoryCount, exclusionCount, bucketRank, scopeRank, accountCount};
}
function compareBudgetOverrideSpecificity(a,b){
  const sa=budgetOverrideSpecificity(a), sb=budgetOverrideSpecificity(b);
  if(sa.categoryCount !== sb.categoryCount) return sa.categoryCount - sb.categoryCount;
  if(sa.exclusionCount !== sb.exclusionCount) return sb.exclusionCount - sa.exclusionCount;
  if(sa.bucketRank !== sb.bucketRank) return sb.bucketRank - sa.bucketRank;
  if(sa.scopeRank !== sb.scopeRank) return sb.scopeRank - sa.scopeRank;
  if(sa.accountCount !== sb.accountCount) return sa.accountCount - sb.accountCount;
  return 0;
}
function budgetSpendingTypeOverrideForTransaction(tx){
  if(!tx) return "auto";
  const matches=(data.budgets || []).filter(b=>
    normalizedBudgetSpendingType(b) !== "auto" &&
    budgetHasSelector(b) &&
    txMatchesBudgetDefinition(tx,b) &&
    txMatchesBudgetScope(tx,b)
  );
  if(!matches.length) return "auto";
  matches.sort(compareBudgetOverrideSpecificity);
  const best=matches[0];
  const tied=matches.filter(b=>compareBudgetOverrideSpecificity(b,best)===0);
  const types=[...new Set(tied.map(normalizedBudgetSpendingType))];
  // If two equally-specific budgets explicitly disagree, preserve the v2-276
  // behavior: use automatic recurring detection instead of silently choosing
  // either budget or allowing a broader category override to break the tie.
  return types.length === 1 ? types[0] : "conflict";
}
function transactionBudgetSpendingType(tx){
  const budgetOverride=budgetSpendingTypeOverrideForTransaction(tx);
  if(budgetOverride === "conflict") return transactionBelongsToRecurringBill(tx) ? "bills" : "extra";
  if(budgetOverride !== "auto") return budgetOverride;
  const categoryOverride=categorySpendingTypeOverrideForTransaction(tx);
  if(categoryOverride !== "auto") return categoryOverride;
  return transactionBelongsToRecurringBill(tx) ? "bills" : "extra";
}
function budgetIncludesTransaction(tx, includeRecurringBills=budgetReviewIncludeRecurringBills){
  if(!isBudgetReviewOutflow(tx)) return false;
  const spendingType = transactionBudgetSpendingType(tx);
  if(budgetReviewMode === "extra" && spendingType !== "extra") return false;
  if(budgetReviewMode === "bills" && spendingType !== "bills") return false;
  if(!includeRecurringBills && spendingType === "bills") return false;
  return true;
}
function budgetCategoryIds(budget){
  if(!budget) return [];
  const ids = Array.isArray(budget.categoryIds) && budget.categoryIds.length
    ? budget.categoryIds
    : (budget.categoryId ? [budget.categoryId] : []);
  return [...new Set(ids.filter(id => id && !isBudgetExcludedCategory(id)))];
}
function budgetExcludedCategoryIds(budget){
  if(!budget || !Array.isArray(budget.excludedCategoryIds)) return [];
  return [...new Set(budget.excludedCategoryIds.filter(id => id && !isBudgetExcludedCategory(id)))];
}
function txMatchesBudgetCategories(tx, budget){
  if(budgetExcludedCategoryIds(budget).includes(tx?.categoryId)) return false;
  const ids = budgetCategoryIds(budget);
  return !ids.length || ids.includes(tx?.categoryId);
}
function txMatchesBudgetSpendingBucket(tx, budget){
  const bucketId = budgetSpendingBucketId(budget);
  return !bucketId || effectiveTransactionSpendingBucketId(tx) === bucketId;
}
function txMatchesBudgetDefinition(tx, budget){
  if(isNetSavedBudget(budget)) return false;
  const txBucketId = effectiveTransactionSpendingBucketId(tx);
  const budgetBucketId = budgetSpendingBucketId(budget);

  // v2-286: an explicit/effective personal spending bucket owns budget
  // membership. Once a transaction belongs to Mak Spending or Ty Spending,
  // ordinary category-only budgets must not also claim it. Category remains
  // available for reporting and may still narrow a budget that explicitly
  // targets the same bucket.
  if(txBucketId){
    if(!budgetBucketId || budgetBucketId !== txBucketId) return false;
  } else if(budgetBucketId){
    return false;
  }

  return txMatchesBudgetCategories(tx, budget) && txMatchesBudgetSpendingBucket(tx, budget);
}
function budgetCategoryLabel(budget){
  const customName = String(budget?.name || "").trim();
  const customEmoji = String(budget?.emoji || "").trim();
  if(isNetSavedBudget(budget)){
    const account = accountById(budgetSavingsAccountId(budget));
    return {text:customName || `${account?.name || "Savings"} growth`, emoji:customEmoji || account?.emoji || "🏦", color:account?.color || "#5a8443", cats:[], bucket:null};
  }
  const cats = budgetCategoryIds(budget).map(categoryById).filter(Boolean);
  const bucket = spendingBucketCategory(budgetSpendingBucketId(budget));
  if(!cats.length && bucket) return {text:customName || bucket.name, emoji:customEmoji || bucket.emoji || "🎯", color:bucket.color || "#8c6f4d", cats:[], bucket};
  if(!cats.length) return {text:customName || "Unassigned", emoji:customEmoji || "🏷️", color:"#8c6f4d", cats:[], bucket:null};
  if(cats.length === 1) return {text:customName || cats[0].name, emoji:customEmoji || cats[0].emoji || "🏷️", color:cats[0].color || "#8c6f4d", cats, bucket};
  return {text:customName || cats.map(c=>c.name).join(" + "), emoji:customEmoji || "🧺", color:cats[0].color || "#8c6f4d", cats, bucket};
}
function compareBudgetsByTitle(a,b){
  const aTitle = String(budgetCategoryLabel(a)?.text || "").trim();
  const bTitle = String(budgetCategoryLabel(b)?.text || "").trim();
  return aTitle.localeCompare(bTitle, undefined, {sensitivity:"base", numeric:true});
}
function budgetTransactionAmount(tx){
  const amount = Number(tx?.amount || 0);
  if(!amount || isBudgetExcludedCategory(tx?.categoryId)) return 0;

  // Savings-category transfers are net contributions: money moved into a
  // savings account counts positive, while money moved back out reduces the
  // month's Savings spending. Transfers between two savings accounts net to 0.
  if(tx.type === "transfer" && tx.categoryId === "savings"){
    const fromSavings = isSavingsAccount(accountById(tx.accountId));
    const toSavings = isSavingsAccount(accountById(tx.transferToAccountId));
    if(toSavings && !fromSavings) return amount;
    if(fromSavings && !toSavings) return -amount;
    if(fromSavings && toSavings) return 0;
  }
  return amount;
}
function isBudgetReserveAdjustment(tx){
  if(!tx || tx.status !== "cleared") return false;
  if(tx.categoryId !== "banking") return false;
  if(!accountById(tx.accountId)) return false;
  if(!normalizedSpendingBucketId(tx.spendingBucketId)) return false;
  if(!["expense","income","paycheck"].includes(tx.type)) return false;
  return Number(tx.amount || 0) > 0;
}
function budgetReserveAdjustmentAmount(tx){
  if(!isBudgetReserveAdjustment(tx)) return 0;
  const amount = Number(tx.amount || 0);
  return tx.type === "expense" ? amount : -amount;
}
function budgetNetSavedEffect(tx, budget){
  if(!tx || !budget || !isNetSavedBudget(budget) || tx.status !== "cleared") return 0;
  const savingsAccountId = budgetSavingsAccountId(budget);
  if(!savingsAccountId) return 0;
  return cashAccountPerspective(tx, savingsAccountId).effect;
}
function budgetPerformanceActivityAmount(tx, budget=null){
  if(isNetSavedBudget(budget)) return budgetNetSavedEffect(tx, budget);
  if(isBudgetReserveAdjustment(tx)) return budgetReserveAdjustmentAmount(tx);
  if(isBudgetReviewOutflow(tx)) return budgetTransactionAmount(tx);
  return 0;
}
function budgetPerformanceIncludesTransaction(tx, budget){
  if(!tx || !budget) return false;
  if(isNetSavedBudget(budget)) return Math.abs(budgetNetSavedEffect(tx, budget)) > 0.005;
  if(!txMatchesBudgetDefinition(tx, budget)) return false;
  if(!txMatchesBudgetScope(tx, budget)) return false;
  return isBudgetReviewOutflow(tx) || isBudgetReserveAdjustment(tx);
}
function isBudgetReviewIncome(tx){
  if(!tx || tx.status !== "cleared") return false;
  if(isBudgetReserveAdjustment(tx)) return false;
  return (tx.type === "income" || tx.type === "paycheck") && Number(tx.amount || 0) > 0;
}
function normalizedBudgetReviewAccountIds(accountIds=budgetReviewAccountIds){
  if(Array.isArray(accountIds)) return [...new Set(accountIds.filter(Boolean))];
  if(!accountIds || accountIds === "all") return [];
  return [accountIds];
}
function txMatchesBudgetAccount(tx, accountIds=budgetReviewAccountIds){
  const ids = normalizedBudgetReviewAccountIds(accountIds);
  return !ids.length || ids.includes(tx.accountId);
}
function budgetScopeAccountIds(budget){
  if(!budget) return [];
  if(budget.accountScope === "all") return [];
  if(budget.accountScope === "selected") return [...new Set((budget.accountIds || []).filter(Boolean))];
  return budget.accountId ? [budget.accountId] : [];
}
function txMatchesBudgetScope(tx, budget){
  if(!budget || budget.accountScope === "all" || (!budget.accountScope && !budget.accountId)) return true;
  return budgetScopeAccountIds(budget).includes(tx.accountId);
}
function budgetMatchesReviewAccount(budget, accountIds=budgetReviewAccountIds){
  const ids = normalizedBudgetReviewAccountIds(accountIds);
  if(!ids.length) return true;
  if(isNetSavedBudget(budget)) return ids.includes(budgetSavingsAccountId(budget));
  if(!budget || budget.accountScope === "all" || (!budget.accountScope && !budget.accountId)) return true;
  return budgetScopeAccountIds(budget).some(id=>ids.includes(id));
}
function budgetScopeLabel(budget){
  if(isNetSavedBudget(budget)){
    const account=accountById(budgetSavingsAccountId(budget));
    return account ? `${account.emoji || "🏦"} ${account.name} net change` : "🏦 Savings net change";
  }
  if(!budget || budget.accountScope === "all" || (!budget.accountScope && !budget.accountId)) return "🌐 All accounts";
  const ids = budgetScopeAccountIds(budget);
  const accounts = ids.map(accountById).filter(Boolean);
  if((budget.accountScope || "single") === "single"){
    const a = accounts[0];
    return a ? `${a.emoji || "💵"} ${a.name}` : "💵 Unknown account";
  }
  if(!accounts.length) return "👥 Selected accounts";
  return `👥 ${accounts.map(a=>a.name).join(" + ")}`;
}
function budgetReviewAccountLabel(accountIds=budgetReviewAccountIds){
  const ids = normalizedBudgetReviewAccountIds(accountIds);
  if(!ids.length) return "All accounts";
  const names = ids.map(id=>accountById(id)?.name).filter(Boolean);
  return names.length ? names.join(" + ") : "Selected accounts";
}
function piePoint(cx, cy, r, pct){
  const angle = ((pct * 3.6) - 90) * Math.PI / 180;
  return [cx + r * Math.cos(angle), cy + r * Math.sin(angle)];
}
function pieSlicePath(startPct, endPct, r=20){
  const cx = 21, cy = 21;
  const [sx, sy] = piePoint(cx, cy, r, startPct);
  const [ex, ey] = piePoint(cx, cy, r, endPct);
  const largeArc = (endPct - startPct) > 50 ? 1 : 0;
  return `M ${cx} ${cy} L ${sx.toFixed(3)} ${sy.toFixed(3)} A ${r} ${r} 0 ${largeArc} 1 ${ex.toFixed(3)} ${ey.toFixed(3)} Z`;
}
function spendingPieTooltip(item, pieTotal){
  const pct = pieTotal ? Math.round((item.amount / pieTotal) * 100) : 0;
  const account = budgetReviewAccountLabel();
  if(item.categoryId === "other" && item.children?.length){
    const parts = item.children.map(c=>`${c.cat.emoji} ${c.cat.name}: ${money(c.amount)}`).join("\n");
    return `${account}\nOther: ${pct}% • ${money(item.amount)}\n${parts}`;
  }
  return `${account}\n${item.cat.emoji} ${item.cat.name}: ${pct}% • ${money(item.amount)}`;
}
function budgetReviewPieData(stats){
  const total = Math.max(0, Number(stats?.totalSpent || 0));
  const categories = Array.isArray(stats?.categories) ? stats.categories : [];
  const minStandaloneAmount = 100;
  const minStandalonePct = 0.03;
  const maxSlicesBeforeOther = 12;

  let visible = [];
  let grouped = [];
  categories.forEach(item=>{
    const pct = total ? Number(item.amount || 0) / total : 0;
    // v2-287: Spending by Category is analysis, not budget ownership. Personal
    // bucket transactions still belong to their real category here, so a
    // category budget must not influence whether a slice appears or imply that
    // all category spending consumes that category-only budget.
    const isMeaningful = Number(item.amount || 0) >= minStandaloneAmount || pct >= minStandalonePct;
    (isMeaningful ? visible : grouped).push(item);
  });

  if(visible.length > maxSlicesBeforeOther){
    grouped = visible.slice(maxSlicesBeforeOther).concat(grouped);
    visible = visible.slice(0, maxSlicesBeforeOther);
  }

  const otherAmount = grouped.reduce((s,c)=>s+Number(c.amount || 0),0);
  const data = visible.concat(otherAmount > 0.005 ? [{
    categoryId:"other",
    cat:{name:"Other", emoji:"➕", color:"#9c7a54"},
    amount:otherAmount,
    budgetAmount:0,
    children:grouped
  }] : []);

  return {
    data,
    grouped,
    cutoff:minStandaloneAmount,
    maxSlices:maxSlicesBeforeOther,
    note:`Categories $${minStandaloneAmount}+ or 3%+ of spending show separately; tiny categories roll into Other.`
  };
}
function normalizedBudgetTargetDirection(budget){
  return budget?.targetDirection === "min" ? "min" : "max";
}
function budgetTargetDirectionLabel(budget){
  return normalizedBudgetTargetDirection(budget) === "min" ? "Reach at least" : "Stay under";
}
function budgetPerformanceEvaluation(spent, amount, budgetOrDirection){
  const direction = typeof budgetOrDirection === "string"
    ? (budgetOrDirection === "min" ? "min" : "max")
    : normalizedBudgetTargetDirection(budgetOrDirection);
  const actual = Number(spent || 0);
  const target = Math.max(0, Number(amount || 0));
  const delta = actual - target;
  const epsilon = 0.005;
  if(direction === "min"){
    if(delta < -epsilon) return {direction,state:"bad",met:false,label:`${money(Math.abs(delta))} short`,delta};
    if(delta > epsilon) return {direction,state:"good",met:true,label:`${money(delta)} extra`,delta};
    return {direction,state:"good",met:true,label:"Goal met",delta:0};
  }
  if(delta > epsilon) return {direction,state:"bad",met:false,label:`Over by ${money(delta)}`,delta};
  return {direction,state:"good",met:true,label:`${money(Math.max(0,-delta))} left`,delta};
}
function normalizedBudgetAmountMethod(budget){
  return ["occurrence","paycheck"].includes(budget?.amountMethod) ? budget.amountMethod : "fixed";
}
function budgetMonthlyAmountOverrides(budget){
  return budget?.monthlyAmountOverrides && typeof budget.monthlyAmountOverrides === "object" && !Array.isArray(budget.monthlyAmountOverrides)
    ? budget.monthlyAmountOverrides
    : {};
}
function budgetMonthOverrideAmount(budget, monthValue){
  const value = budgetMonthlyAmountOverrides(budget)[monthValue];
  return value === undefined || value === null || value === "" || !Number.isFinite(Number(value)) ? null : Math.max(0, Number(value));
}
function countWeekdayInBudgetMonth(monthRange, weekday){
  const targetDay = Math.min(6, Math.max(0, Number(weekday)));
  let count = 0;
  let cursor = parseDate(monthRange.start);
  const end = parseDate(monthRange.end);
  while(cursor <= end){
    if(cursor.getDay() === targetDay) count++;
    cursor = addDays(cursor, 1);
  }
  return count;
}
function budgetPaycheckOccurrences(owner, monthRange){
  if(!["Mak","Ty"].includes(owner)) return [];
  const seen = new Set();
  return expandedTransactions(monthRange.end).filter(tx=>{
    if(!tx || tx.date < monthRange.start || tx.date > monthRange.end) return false;
    if(tx.type !== "paycheck" && !/paycheck/i.test(tx.title || "")) return false;
    const accountOwner = accountById(tx.accountId)?.owner || "";
    if(accountOwner !== owner && !new RegExp(`^${owner}\\b`, "i").test(String(tx.title || ""))) return false;
    const key = `${tx.originalId || tx.id || tx.title}|${tx.originalDate || tx.date}`;
    if(seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
function budgetTargetForMonth(budget, monthValue=budgetReviewMonth){
  const range = budgetMonthRange(monthValue);
  const override = budgetMonthOverrideAmount(budget, range.month);
  const unitAmount = Math.max(0, Number(budget?.amount || 0));
  if(override !== null){
    return {amount:override, method:"override", baseAmount:unitAmount, count:null, formula:`${range.label} override`, detail:`Monthly override: ${money(override)}`};
  }
  const method = normalizedBudgetAmountMethod(budget);
  if(method === "occurrence"){
    const weekday = Math.min(6, Math.max(0, Number(budget?.occurrenceWeekday ?? 3)));
    const count = countWeekdayInBudgetMonth(range, weekday);
    const amount = unitAmount * count;
    return {amount, method, baseAmount:unitAmount, count, formula:`${money(unitAmount)} × ${count} ${weekdayName(weekday)}${count===1?"":"s"}`, detail:`${money(unitAmount)} each ${weekdayName(weekday)} × ${count}`};
  }
  if(method === "paycheck"){
    const owner = ["Mak","Ty"].includes(budget?.paycheckOwner) ? budget.paycheckOwner : "Ty";
    const count = budgetPaycheckOccurrences(owner, range).length;
    const amount = unitAmount * count;
    return {amount, method, baseAmount:unitAmount, count, owner, formula:`${money(unitAmount)} × ${count} ${owner} paycheck${count===1?"":"s"}`, detail:`${money(unitAmount)} per ${owner} paycheck × ${count}`};
  }
  return {amount:unitAmount, method:"fixed", baseAmount:unitAmount, count:1, formula:"Fixed monthly", detail:"Fixed monthly target"};
}
function budgetActualActivity(budget, monthRange){
  // Budget performance is the monthly plan itself. Quick-view Bills/Extra and
  // account-analysis filters must not change how much a configured budget used.
  // Banking stays excluded from ordinary spending analysis, but an explicitly
  // bucketed Banking entry acts like envelope bookkeeping: an expense reserves
  // allowance in that month, while income/paycheck releases prior set-aside money
  // as a credit against the matching personal-spending budget.
  const transactions = expandedTransactions(monthRange.end)
    .filter(tx => tx.date >= monthRange.start && tx.date <= monthRange.end)
    .filter(tx => budgetPerformanceIncludesTransaction(tx, budget));
  if(isNetSavedBudget(budget)){
    const deposits = transactions.reduce((sum,tx)=>sum + Math.max(0,budgetNetSavedEffect(tx,budget)),0);
    const withdrawals = transactions.reduce((sum,tx)=>sum + Math.max(0,-budgetNetSavedEffect(tx,budget)),0);
    return {transactions, grossSpent:deposits, reserveAdjustment:-withdrawals, deposits, withdrawals, used:deposits-withdrawals, measurement:"net-saved"};
  }
  const grossSpent = transactions.filter(isBudgetReviewOutflow).reduce((sum, tx)=>sum + budgetTransactionAmount(tx), 0);
  const reserveAdjustment = transactions.filter(isBudgetReserveAdjustment).reduce((sum, tx)=>sum + budgetReserveAdjustmentAmount(tx), 0);
  return {transactions, grossSpent, reserveAdjustment, deposits:0, withdrawals:0, used:grossSpent + reserveAdjustment, measurement:"activity"};
}
function budgetActualSpent(budget, monthRange){
  return budgetActualActivity(budget, monthRange).used;
}

function budgetPerformanceStats(monthValue=budgetReviewMonth){
  const range = budgetMonthRange(monthValue);
  const budgets = (data.budgets || []).filter(b => budgetHasSelector(b));
  const budgetRows = budgets.map(b=>{
    const activity = budgetActualActivity(b, range);
    const spent = activity.used;
    const target = budgetTargetForMonth(b, range.month);
    const amount = target.amount;
    const evaluation = budgetPerformanceEvaluation(spent, amount, b);
    return {
      budget:b,
      account:accountById(b.accountId),
      scopeLabel:budgetScopeLabel(b),
      cat:budgetCategoryLabel(b),
      spent,
      grossSpent:activity.grossSpent,
      reserveAdjustment:activity.reserveAdjustment,
      deposits:activity.deposits || 0,
      withdrawals:activity.withdrawals || 0,
      measurement:normalizedBudgetMeasurement(b),
      amount,
      left: amount - spent,
      pct: amount ? Math.max(0, Math.round((spent / amount) * 100)) : 0,
      targetDirection:normalizedBudgetTargetDirection(b),
      evaluation,
      target
    };
  }).sort((a,b)=>compareBudgetsByTitle(a.budget,b.budget));
  return {
    range,
    budgets,
    budgetRows,
    totalBudgeted:budgetRows.filter(row=>row.measurement !== "net-saved").reduce((s,row)=>s+Number(row.amount || 0),0),
    trackingTargetCount:budgetRows.filter(row=>row.measurement === "net-saved").length,
    overBudgetCount:budgetRows.filter(r=>r.targetDirection === "max" && r.evaluation?.state === "bad").length,
    needsAttentionCount:budgetRows.filter(r=>r.evaluation?.state === "bad").length
  };
}

function budgetReviewStats(monthValue=budgetReviewMonth, accountIds=budgetReviewAccountIds){
  const range = budgetMonthRange(monthValue);
  const monthTx = expandedTransactions(range.end).filter(tx => tx.date >= range.start && tx.date <= range.end);
  const expenses = monthTx.filter(tx => budgetIncludesTransaction(tx, budgetReviewIncludeRecurringBills)).filter(tx => txMatchesBudgetAccount(tx, accountIds));
  const income = monthTx.filter(isBudgetReviewIncome).filter(tx => txMatchesBudgetAccount(tx, accountIds));
  const budgets = (data.budgets || []).filter(b => budgetHasSelector(b)).filter(b => budgetMatchesReviewAccount(b, accountIds));

  const byCategory = new Map();
  expenses.forEach(tx=>{
    const key = tx.categoryId || "uncat";
    byCategory.set(key, (byCategory.get(key) || 0) + budgetTransactionAmount(tx));
  });
  const categories = [...byCategory.entries()].filter(([, amount])=>amount > 0.005).map(([categoryId, amount])=>{
    const cat = categoryById(categoryId);
    return {categoryId, cat, amount};
  }).sort((a,b)=>b.amount-a.amount);

  const totalSpent = expenses.reduce((s,tx)=>s+budgetTransactionAmount(tx),0);
  const totalIncome = income.reduce((s,tx)=>s+Number(tx.amount || 0),0);
  // A budget may now be bucket-only, so “unbudgeted” must be determined by
  // actual transaction membership rather than category ids alone. Net-saved
  // tracking goals are intentionally separate from assigned spending targets,
  // but movements touching their selected savings accounts are still explained
  // by that tracking goal and should not appear as mystery/unbudgeted activity.
  const ordinaryUnmatched = expenses
    .filter(tx=>!budgets.some(b=>txMatchesBudgetDefinition(tx,b) && txMatchesBudgetScope(tx,b)));
  const netSavedTrackingBudgets = (data.budgets || []).filter(b=>isNetSavedBudget(b) && budgetHasSelector(b));
  const isTrackedByNetSavedGoal = tx=>netSavedTrackingBudgets.some(b=>Math.abs(budgetNetSavedEffect(tx,b)) > 0.005);
  const netSavedExcludedTransactions = ordinaryUnmatched.filter(isTrackedByNetSavedGoal);
  const unbudgetedTransactions = ordinaryUnmatched.filter(tx=>!isTrackedByNetSavedGoal(tx));
  const unbudgetedSpent = unbudgetedTransactions.reduce((sum,tx)=>sum+budgetTransactionAmount(tx),0);
  return {range, monthTx, expenses, income, budgets, categories, totalSpent, totalIncome, unbudgetedSpent, unbudgetedTransactions, netSavedExcludedTransactions};
}
function budgetTrendMonths(count=6, accountIds=budgetReviewAccountIds){
  const selectedStart = parseDate(`${budgetReviewMonth}-01`);
  return Array.from({length:count}, (_,i)=>{
    const d = addMonths(selectedStart, i-(count-1));
    const range = budgetMonthRange(toISO(d).slice(0,7));
    const spent = expandedTransactions(range.end)
      .filter(tx => tx.date >= range.start && tx.date <= range.end)
      .filter(tx => budgetIncludesTransaction(tx, budgetReviewIncludeRecurringBills))
      .filter(tx => txMatchesBudgetAccount(tx, accountIds))
      .reduce((s,tx)=>s+budgetTransactionAmount(tx),0);
    return {month:range.month, label:parseDate(range.start).toLocaleString(undefined,{month:"short"}), spent};
  });
}
function setBudgetReviewMonth(value){
  budgetReviewMonth = /^\d{4}-\d{2}$/.test(value || "") ? value : todayISO().slice(0,7);
  renderBudgets();
}
window.setBudgetReviewMonth = setBudgetReviewMonth;

function setBudgetReviewMode(mode){
  budgetReviewMode = ["all","extra","bills"].includes(mode) ? mode : "all";
  budgetReviewIncludeRecurringBills = budgetReviewMode !== "extra";
  renderBudgets();
}
window.setBudgetReviewMode=setBudgetReviewMode;
function toggleBudgetReviewAccount(name){
  const match=orderedAccounts().find(a=>String(a.name||"").toLowerCase().includes(name));
  if(!match) return;
  const selected=new Set(budgetReviewAccountIds);
  if(selected.has(match.id)) selected.delete(match.id); else selected.add(match.id);
  budgetReviewAccountIds=[...selected];
  renderBudgets();
}
window.toggleBudgetReviewAccount=toggleBudgetReviewAccount;
function applyBudgetPreset(name){
  if(["all","extra","bills"].includes(name)){ setBudgetReviewMode(name); return; }
  toggleBudgetReviewAccount(name);
}
window.applyBudgetPreset=applyBudgetPreset;
function budgetAccountPresetActive(name){
  const match=orderedAccounts().find(a=>String(a.name||"").toLowerCase().includes(name));
  return !!match && budgetReviewAccountIds.includes(match.id);
}
function renderBudgetPresetBar(){
 const el=document.getElementById("budgetPresetBar"); if(!el)return;
 el.innerHTML=`<div class="budget-preset-heading"><div><b>Spending views</b><small>Filters spending analysis only. Budget performance always uses the full month and each budget's own account scope.</small></div></div><div class="budget-preset-buttons">
 <button class="${budgetReviewMode==='all'?'active':''}" onclick="applyBudgetPreset('all')">All spending</button>
 <button class="${budgetReviewMode==='extra'?'active':''}" onclick="applyBudgetPreset('extra')">Extra spending</button>
 <button class="${budgetReviewMode==='bills'?'active':''}" onclick="applyBudgetPreset('bills')">Bills</button>
 <span class="budget-preset-divider" aria-hidden="true"></span>
 <button class="${budgetAccountPresetActive('mak')?'active':''}" onclick="applyBudgetPreset('mak')">Mak</button>
 <button class="${budgetAccountPresetActive('ty')?'active':''}" onclick="applyBudgetPreset('ty')">Ty</button>
 <button class="${budgetAccountPresetActive('joint')?'active':''}" onclick="applyBudgetPreset('joint')">Joint</button></div>`;
}
function budgetMonthComparison(){
 const current=budgetReviewStats(); const prevMonth=toISO(addMonths(parseDate(`${budgetReviewMonth}-01`),-1)).slice(0,7); const previous=budgetReviewStats(prevMonth,budgetReviewAccountIds);
 const delta=current.totalSpent-previous.totalSpent; const pct=previous.totalSpent?Math.round(delta/previous.totalSpent*100):null;
 const currentMap=new Map(current.categories.map(c=>[c.categoryId,c.amount])); const previousMap=new Map(previous.categories.map(c=>[c.categoryId,c.amount]));
 const changes=[...new Set([...currentMap.keys(),...previousMap.keys()])].map(id=>({id,delta:(currentMap.get(id)||0)-(previousMap.get(id)||0)})).sort((a,b)=>Math.abs(b.delta)-Math.abs(a.delta));
 return {previous,delta,pct,biggest:changes[0]};
}
function explainBudgetTotals(){
 const stats=budgetReviewStats(); const comp=budgetMonthComparison(); const modal=document.getElementById('budgetDetailModal'); const content=document.getElementById('budgetDetailContent');
 document.getElementById('budgetDetailTitle').textContent='🧮 Why these totals?'; document.getElementById('budgetDetailSub').textContent=`${stats.range.label} • ${budgetReviewAccountLabel()}`;
 content.innerHTML=`<section class="budget-insight-card"><h4>Spending includes</h4><p>Cleared cash-account expenses and categorized cash transfers, excluding Banking. Savings transfers are netted by direction.</p><h4>Current spending filters</h4><p><b>View:</b> ${budgetReviewMode==='extra'?'Extra spending only':budgetReviewMode==='bills'?'Bills only (recurring + budget/category overrides)':'All spending'}<br><b>Account:</b> ${budgetReviewAccountLabel()}</p><p class="hint"><b>Budget performance is separate:</b> How you did vs budget always uses the full selected month and each budget's configured account/category/bucket scope, regardless of these spending-view filters. A cleared Banking transaction with an explicit Mak/Ty Spending bucket is treated only as a budget set-aside adjustment: expense reserves allowance now; income releases prior set-aside money as a credit. Those adjustments do not change Spending or Income analysis totals.</p><h4>Unbudgeted</h4><p>Unbudgeted means cleared spending in this view that matches no ordinary budget. Money moving into or out of a savings account already tracked by a <b>Net saved</b> goal is excluded from Unbudgeted because that movement is explained by the savings goal instead.</p><h4>Counted activity</h4><p>${stats.expenses.length} transactions total ${money(stats.totalSpent)}. Ordinary income is displayed separately and does not reduce spending totals.</p></section>`;
 if(!modal.open)modal.showModal();
}
window.explainBudgetTotals=explainBudgetTotals;

function openUnbudgetedBudgetDetail(){
  const stats=budgetReviewStats();
  const modal=document.getElementById("budgetDetailModal");
  const content=document.getElementById("budgetDetailContent");
  if(!modal || !content) return;
  const txs=[...(stats.unbudgetedTransactions || [])].sort((a,b)=>String(b.date).localeCompare(String(a.date)) || String(a.title || "").localeCompare(String(b.title || "")));
  const excludedCount=(stats.netSavedExcludedTransactions || []).length;
  document.getElementById("budgetDetailTitle").textContent="🕵️ Unbudgeted activity";
  document.getElementById("budgetDetailSub").textContent=`${stats.range.label} • ${budgetReviewAccountLabel()}`;
  content.innerHTML=`
    <div class="budget-detail-summary category-only">
      <article class="mini-card"><span>Unbudgeted</span><b>${money(stats.unbudgetedSpent)}</b><small>${txs.length} unmatched transaction${txs.length===1?"":"s"}</small></article>
      <article class="mini-card"><span>Net-saved movements excluded</span><b>${excludedCount}</b><small>Already explained by a Net saved tracking goal</small></article>
      <article class="mini-card"><span>Selected view</span><b>${escapeAttr(budgetReviewAccountLabel())}</b><small>${escapeAttr(stats.range.label)}</small></article>
    </div>
    <section class="budget-insight-card"><div class="section-kicker">What this means</div><h4>Transactions with no matching budget</h4><p>These cleared transactions are included in the current spending view but do not match any ordinary budget's account/category/spending-bucket rules. Savings movements covered by a Net saved goal are intentionally left out here.</p></section>
    <section class="budget-insight-card budget-detail-transactions">
      <div class="section-kicker">Unbudgeted activity</div><h4>Tap a transaction to review it</h4>
      ${txs.length ? `<div class="budget-detail-tx-list">${txs.map(tx=>{
        const a=accountById(tx.accountId), c=categoryById(tx.categoryId);
        const amount=budgetTransactionAmount(tx);
        const editId=escapeAttr(tx.originalId || tx.id || "");
        const originalDate=escapeAttr(tx.originalDate || tx.date || "");
        const occurrenceDate=escapeAttr(tx.date || "");
        return `<button type="button" class="budget-detail-tx-card budget-unbudgeted-tx" onclick="document.getElementById('budgetDetailModal').close();openTransaction('${editId}',{generated:${!!tx.generated},occurrenceOriginalDate:'${originalDate}',occurrenceDate:'${occurrenceDate}'})">
          <div class="budget-detail-tx-top"><div><b>${escapeAttr(tx.title || "Untitled")}</b><span>${parseDate(tx.date).toLocaleDateString(undefined,{month:"short",day:"numeric",year:"numeric"})}</span></div><strong>${money(amount)}</strong></div>
          <div class="budget-detail-tx-meta"><span>${a?.emoji || "💵"} ${escapeAttr(a?.name || "Unknown account")}</span><span>${c?.emoji || "🏷️"} ${escapeAttr(c?.name || "Unassigned")}</span>${spendingBucketMarkerForTransaction(tx,"budget-bucket-marker")}<span class="status-pill ${tx.status || "planned"}">${tx.status === "cleared" ? "✓ Cleared" : "○ Planned"}</span></div>
        </button>`;
      }).join("")}</div>` : `<div class="empty-state">Nothing is unbudgeted for ${stats.range.label}. 🎉</div>`}
    </section>`;
  if(!modal.open) modal.showModal();
}
window.openUnbudgetedBudgetDetail=openUnbudgetedBudgetDetail;

// v2-351: Smart Contribution Split. A rule is saved per owner, but approval is
// per MONTH. The underlying recurring cadence is never rewritten with one
// month's amounts. Only the matching original recurrence dates get overrides.
const SMART_SPLIT_DEFAULTS=Object.freeze({includeSavings:false,includeKlarna:true,includeOneTime:true,includeDebtPayments:true,includeOtherTransfers:false});
let smartSplitDraft=null;
function smartSplitSaved(owner){return data.settings?.smartContributionSplits?.[owner] || null;}
function smartSplitJointAccounts(){return new Set((data.accounts||[]).filter(a=>a.owner==="Joint" && /checking|cash/i.test(String(a.name||""))).map(a=>a.id));}
function smartSplitSeries(owner){
  const joint=smartSplitJointAccounts();
  return (data.transactions||[]).filter(tx=>isRecurring(tx)&&tx.type==="transfer"&&joint.has(tx.transferToAccountId)&&accountById(tx.accountId)?.owner===owner && !tx.billArchived);
}
function smartSplitSourceId(tx){return String(tx?.originalId||tx?.id||"");}
function smartSplitCents(v){return Math.max(0,Math.round(Number(v||0)*100));}
function smartSplitTargetDefault(owner,month,ids){
  const range=budgetMonthRange(month);
  const wanted=new Set(ids);
  return Math.round(expandedTransactions(range.end).filter(tx=>wanted.has(smartSplitSourceId(tx)) && tx.date>=range.start && tx.date<=range.end).reduce((sum,tx)=>sum+Number(tx.amount||0),0)*100)/100;
}
function smartSplitLoadOwner(owner,month=budgetReviewMonth){
  const saved=smartSplitSaved(owner);
  const series=smartSplitSeries(owner);
  const selected=saved?.seriesIds?.filter(id=>series.some(tx=>tx.id===id)) || series.filter(tx=>/\bto joint\b/i.test(tx.title||"")).map(tx=>tx.id);
  smartSplitDraft={owner,month,target:saved ? String(saved.target) : String(smartSplitTargetDefault(owner,month,selected)),rounding:Number(saved?.rounding||0),
    seriesIds:selected,excludedSourceIds:[...(saved?.excludedSourceIds||[])],
    includeSavings:saved?.includeSavings??SMART_SPLIT_DEFAULTS.includeSavings,
    includeKlarna:saved?.includeKlarna??SMART_SPLIT_DEFAULTS.includeKlarna,
    includeOneTime:saved?.includeOneTime??SMART_SPLIT_DEFAULTS.includeOneTime,
    includeDebtPayments:saved?.includeDebtPayments??SMART_SPLIT_DEFAULTS.includeDebtPayments,
    includeOtherTransfers:saved?.includeOtherTransfers??SMART_SPLIT_DEFAULTS.includeOtherTransfers};
}
function smartSplitIsSavings(tx){
  const destination=accountById(tx.transferToAccountId);
  return tx.categoryId==="savings" || (destination && (/savings|\bhsa\b/i.test(destination.name||"") || ["savings","hsa"].includes(destination.type)));
}
function smartSplitExpenseEligible(tx,draft){
  if(!tx || !["expense","transfer"].includes(tx.type) || Number(tx.amount)<=0) return false;
  // The user's personal checking account must pay it. Card charges without a
  // cash-account route are intentionally not added on top of debt payments.
  if(accountById(tx.accountId)?.owner!==draft.owner || !["cash","checking", "savings"].includes(accountById(tx.accountId)?.type||"cash")) return false;
  if(tx.categoryId==="klarna" && !draft.includeKlarna)return false;
  if(tx.type==="transfer"){
    if(smartSplitJointAccounts().has(tx.transferToAccountId)) return false; // any joint contribution, not only selected series
    if(smartSplitIsSavings(tx)) return draft.includeSavings;
    const debt=debtById(tx.linkedDebtId||tx.debtAccountId);
    if(!debt && ["credit-card-payment","loan-payment","medical"].includes(tx.categoryId||"") && !tx.transferToAccountId)return draft.includeDebtPayments;
    if(debt){
      if(/klarna|pay later/i.test(`${debt.type||""} ${debt.company||""} ${tx.categoryId||""}`)) return draft.includeKlarna;
      return draft.includeDebtPayments;
    }
    return draft.includeOtherTransfers;
  }
  if(tx.categoryId==="banking" || tx.categoryId==="credit-card-payment") return false;
  if(!draft.includeOneTime){
    const source=(data.transactions||[]).find(row=>row.id===smartSplitSourceId(tx));
    if(!source || !isRecurring(source)) return false;
  }
  return true;
}
function smartSplitAllocate(available,targetCents,step=0){
  // Water-fill the richest paycheck first. Lower-bound each contribution at $0.
  // Dollars are stored as INTEGER CENTS to preserve the requested monthly sum.
  const capacities=available.map(v=>Math.max(0,Math.floor(v)));
  const capacity=capacities.reduce((a,b)=>a+b,0);
  const spend=Math.min(Math.max(0,Math.floor(targetCents)),capacity);
  if(!capacities.length) return {amounts:[],unfunded:spend};
  let lo=0,hi=Math.max(...capacities);
  for(let i=0;i<55;i++){
    const mid=(lo+hi)/2;
    if(capacities.reduce((sum,a)=>sum+Math.max(0,a-mid),0)>spend) lo=mid;
    else hi=mid;
  }
  const raw=capacities.map(a=>Math.max(0,a-hi));
  let amounts=raw.map(v=>Math.floor(v));
  let remaining=spend-amounts.reduce((a,b)=>a+b,0);
  const order=raw.map((value,i)=>({i,frac:value-Math.floor(value),capacity:capacities[i]})).sort((a,b)=>b.frac-a.frac||b.capacity-a.capacity);
  for(const entry of order){if(remaining<=0)break;if(amounts[entry.i]<entry.capacity){amounts[entry.i]++;remaining--;}}
  if(step>=500){
    // Keep rounded paychecks at $5/$10 wherever possible; ONE balancing row
    // may carry the cents remainder when the monthly target isn't divisible.
    const increment=Math.round(step);
    const rounded=amounts.map((a,i)=>Math.min(Math.floor(capacities[i]/increment)*increment,Math.round(a/increment)*increment));
    let delta=spend-rounded.reduce((a,b)=>a+b,0);
    let guard=0;
    while(Math.abs(delta)>=increment && guard++<20000){
      let candidate=-1,best=Infinity;
      for(let i=0;i<rounded.length;i++){
        const next=rounded[i]+(delta>0?increment:-increment);
        if(next<0||next>capacities[i])continue;
        const penalty=(next-amounts[i])**2-(rounded[i]-amounts[i])**2;
        if(penalty<best){best=penalty;candidate=i;}
      }
      if(candidate<0)break;
      rounded[candidate]+=delta>0?increment:-increment;
      delta+=delta>0?-increment:increment;
    }
    // If every paycheck has less than one rounding step of headroom, fall back
    // to precise cents rather than silently missing the monthly target.
    if(delta){
      const possible=rounded.map((v,i)=>({i,room:capacities[i]-v,delta:Math.abs(v-amounts[i])})).filter(v=>delta>0?v.room>=delta:rounded[v.i]>=-delta).sort((a,b)=>a.delta-b.delta||b.room-a.room);
      if(possible.length){rounded[possible[0].i]+=delta;delta=0;}
    }
    if(delta===0)amounts=rounded;
  }
  return {amounts,unfunded:Math.max(0,targetCents-capacity)};
}
function smartSplitFingerprint(snapshot){
  const source=JSON.stringify(snapshot);
  let hash=2166136261;
  for(let i=0;i<source.length;i++)hash=Math.imul(hash^source.charCodeAt(i),16777619)>>>0;
  return `${source.length}:${hash.toString(16)}`;
}
function smartSplitPreview(draft){
  const range=budgetMonthRange(draft.month);
  const future=toISO(addDays(parseDate(range.end),50));
  const all=expandedTransactions(future);
  const owned=(data.accounts||[]).filter(a=>a.owner===draft.owner && a.paycheckAccount).map(a=>a.id);
  if(!owned.length)owned.push(...(data.accounts||[]).filter(a=>a.owner===draft.owner && /checking/i.test(a.name)).map(a=>a.id));
  const uniquePay=new Map();
  all.filter(tx=>tx.type==="paycheck"&&owned.includes(tx.accountId)&&tx.date>=range.start).forEach(tx=>{
    const key=`${tx.accountId}|${tx.date}`;
    if(!uniquePay.has(key)|| (tx.status==="cleared" && uniquePay.get(key).status!=="cleared"))uniquePay.set(key,tx);
  });
  const paychecks=[...uniquePay.values()].sort((a,b)=>a.date.localeCompare(b.date));
  const inMonth=paychecks.filter(tx=>tx.date<=range.end);
  const warnings=[];
  if(!inMonth.length)warnings.push(`No ${draft.owner} paychecks found in ${range.label}.`);
  if(inMonth.some(pay=>!paychecks.some(p=>p.date>pay.date)))warnings.push("At least one next payday is missing; pay-period bills cannot be assigned reliably.");
  const chosen=new Set(draft.seriesIds);
  const contributionRows=all.filter(tx=>chosen.has(smartSplitSourceId(tx))&&tx.date>=range.start&&tx.date<=range.end && tx.type==="transfer");
  const allBills=[];
  const rows=inMonth.map((pay)=>{
    const next=paychecks.find(p=>p.date>pay.date);
    const until=next?.date||future;
    const linked=contributionRows.filter(tx=>tx.date>=pay.date && tx.date<until);
    const expenses=all.filter(tx=>tx.date>=pay.date && tx.date<until && smartSplitExpenseEligible(tx,draft))
      .map(tx=>({...tx,sourceId:smartSplitSourceId(tx),selected:!draft.excludedSourceIds.includes(smartSplitSourceId(tx))}));
    const totalExpense=smartSplitCents(expenses.filter(tx=>tx.selected).reduce((s,tx)=>s+Number(tx.amount||0),0));
    const paycheckIncome=smartSplitCents(pay.amount);
    const locked=linked.some(tx=>tx.status==="cleared");
    const lockedCents=locked?smartSplitCents(linked[0]?.amount):0;
    allBills.push(...expenses.map(tx=>({...tx,payDate:pay.date})));
    return {pay,until,linked,expenses,locked,lockedCents,income:paycheckIncome,bills:totalExpense,available:paycheckIncome-totalExpense,proposed:0};
  });
  if(!draft.seriesIds.length)warnings.push("Select the recurring contribution series you want the rule to manage.");
  if(rows.some(row=>row.linked.length!==1))warnings.push("Each paycheck must match exactly one selected recurring Joint transfer. Review your contribution series and their dates.");
  if(contributionRows.length!==rows.reduce((sum,row)=>sum+row.linked.length,0))warnings.push("Some selected Joint transfers fall outside their matching paycheck period.");
  if(rows.some(row=>row.locked && row.lockedCents>row.available))warnings.push("A cleared Joint contribution exceeds the income left after that paycheck’s selected bills.");
  if(rows.some(row=>row.available<0))warnings.push("At least one paycheck's personal bills exceed its income, even before contributing to Joint.");
  const target=smartSplitCents(draft.target);
  const lockedTotal=rows.reduce((s,row)=>s+row.lockedCents,0);
  if(lockedTotal>target)warnings.push("Cleared contributions already exceed the selected monthly target.");
  const editable=rows.filter(row=>!row.locked);
  const remaining=Math.max(0,target-lockedTotal);
  const alloc=smartSplitAllocate(editable.map(row=>row.available),remaining,Number(draft.rounding)||0);
  editable.forEach((row,index)=>row.proposed=alloc.amounts[index]||0);
  rows.filter(row=>row.locked).forEach(row=>row.proposed=row.lockedCents);
  if(alloc.unfunded>0)warnings.push(`Monthly target exceeds available paycheck income after selected bills by ${money(alloc.unfunded/100)}.`);
  const proposedTotal=rows.reduce((sum,row)=>sum+row.proposed,0);
  if(proposedTotal!==target)warnings.push(`Could only allocate ${money(proposedTotal/100)} of the ${money(target/100)} target.`);
  const signature=smartSplitFingerprint({month:draft.month,owner:draft.owner,target,rounding:Number(draft.rounding)||0,chosen:[...chosen].sort(),
    options:Object.fromEntries(Object.keys(SMART_SPLIT_DEFAULTS).map(k=>[k,!!draft[k]])),excluded:[...draft.excludedSourceIds].sort(),
    pay:rows.map(row=>[row.pay.date,row.income,row.pay.originalDate||row.pay.date,row.until,row.linked.map(tx=>[smartSplitSourceId(tx),tx.originalDate||tx.date,tx.status]),row.expenses.filter(tx=>tx.selected).map(tx=>[tx.sourceId,tx.date,smartSplitCents(tx.amount)])])});
  const approved=smartSplitSaved(draft.owner)?.approvedMonths?.[draft.month];
  const approvedAmountsMatch=!!approved && rows.every(row=>row.linked.length===1 && smartSplitCents(row.linked[0].amount)===Number(approved.allocations?.[row.linked[0].originalDate||row.linked[0].date] ?? -1));
  return {rows,allBills,warnings,target,proposedTotal,signature,approved,approvedAmountsMatch,valid:!warnings.length};
}
function smartSplitCommit(draft,preview,approve=false){
  const old=smartSplitSaved(draft.owner)||{};
  const record={...old,seriesIds:[...draft.seriesIds],target:Number(draft.target),rounding:Number(draft.rounding)||0,
    excludedSourceIds:[...draft.excludedSourceIds],approvedMonths:{...(old.approvedMonths||{})}};
  Object.keys(SMART_SPLIT_DEFAULTS).forEach(k=>record[k]=!!draft[k]);
  if(approve){
    const allocations={};
    preview.rows.forEach(row=>{
      const occurrence=row.linked[0];
      const source=(data.transactions||[]).find(tx=>tx.id===smartSplitSourceId(occurrence));
      const date=occurrence.originalDate||occurrence.date;
      if(!source)return;
      allocations[date]=row.proposed;
      if(row.locked)return;
      source.occurrenceOverrides ||= {};
      source.occurrenceOverrides[date]={...(source.occurrenceOverrides[date]||{}),amount:row.proposed/100};
    });
    record.approvedMonths[draft.month]={approvedAt:new Date().toISOString(),fingerprint:preview.signature,target:preview.target,allocations};
  }
  data.settings ||= {};
  data.settings.smartContributionSplits ||= {};
  data.settings.smartContributionSplits[draft.owner]=record;
  invalidateExpandedTransactionsCache();
  return record;
}
function smartSplitSaveRule(approve=false){
  if(!smartSplitDraft)return;
  const draft=smartSplitDraft;
  if(!/^\d{4}-\d{2}$/.test(draft.month)||!Number.isFinite(Number(draft.target))||Number(draft.target)<0||!/^\d+(\.\d{1,2})?$/.test(String(draft.target))) {alert("Enter a valid monthly target with up to two decimal places.");return;}
  const preview=smartSplitPreview(draft);
  if(approve && !preview.valid){alert(`Cannot apply contributions yet:\n\n${preview.warnings.join("\n")}`);return;}
  if(approve && preview.approved && !confirm(`Replace the previously approved ${draft.month} amounts for ${draft.owner}? Cleared payments will remain unchanged.`))return;
  smartSplitCommit(draft,preview,approve);
  const saved=saveData();
  if(!saved)return;
  if(approve)alert(`${draft.owner}'s ${draft.month} contributions approved. Only this month's recurring occurrences were adjusted. Future months still require their own approval.`);
  else alert("Smart contribution preferences saved. No transactions changed.");
  renderSmartSplitModal();
}
function renderSmartSplitModal(){
  const modal=document.getElementById("smartContributionModal"),content=document.getElementById("smartContributionContent");
  if(!modal||!content||!smartSplitDraft)return;
  const d=smartSplitDraft;
  const series=smartSplitSeries(d.owner),p=smartSplitPreview(d);
  const approval=p.approved ? (p.approved.fingerprint!==p.signature||!p.approvedAmountsMatch ? '<span class="smart-split-warning">Recalculation available — inputs or applied amounts have changed since approval.</span>' : '<span class="smart-split-ok">Approved for this month ✓</span>') : '<span class="hint">Not approved for this month</span>';
  content.innerHTML=`<div class="smart-split-controls">
    <label>Person<select onchange="smartSplitChange('owner',this.value)"><option value="Mak" ${d.owner==="Mak"?"selected":""}>Mak</option><option value="Ty" ${d.owner==="Ty"?"selected":""}>Ty</option></select></label>
    <label>Contribution month<input type="month" value="${escapeAttr(d.month)}" onchange="smartSplitChange('month',this.value)"></label>
    <label>Monthly Joint target ($)<input type="number" min="0" step="0.01" value="${escapeAttr(d.target)}" onchange="smartSplitChange('target',this.value)"></label>
    <label>Round contributions<select onchange="smartSplitChange('rounding',this.value)"><option value="0" ${!d.rounding?"selected":""}>Exact cents</option><option value="500" ${d.rounding===500?"selected":""}>Nearest $5</option><option value="1000" ${d.rounding===1000?"selected":""}>Nearest $10</option></select></label>
  </div>
  <details class="smart-split-options" open><summary><b>Recurring Joint transfers to manage</b><small>${d.seriesIds.length} selected</small></summary><div class="smart-split-checks">${series.map(tx=>`<label><input type="checkbox" data-id="${escapeAttr(tx.id)}" ${d.seriesIds.includes(tx.id)?"checked":""} onchange="smartSplitToggleSeries(this.dataset.id,this.checked)"><span>${escapeAttr(tx.title)} • ${escapeAttr(accountById(tx.accountId)?.name||"")} • ${escapeAttr(recurrenceDescription(tx))}</span></label>`).join("")||'<p class="hint">No recurring transfers to Joint are configured for this person. Create the appropriate series in Calendar first.</p>'}</div></details>
  <details class="smart-split-options"><summary><b>Which personal expenses count?</b><small>Choose by type, then exclude individual bills below</small></summary><div class="smart-split-checks">${[
    ["includeDebtPayments","Credit card and loan payments (cash leaving checking)"],["includeKlarna","Klarna / Buy Now Pay Later payments"],["includeSavings","Savings and HSA contributions"],
    ["includeOneTime","One-time expenses"],["includeOtherTransfers","Other personal cash transfers (not Joint contributions)"]].map(([key,label])=>`<label><input type="checkbox" ${d[key]?"checked":""} onchange="smartSplitChange('${key}',this.checked)"><span>${label}</span></label>`).join("")}</div><p class="hint">Joint contributions are always excluded. Card purchases without a checking-account withdrawal are excluded to avoid counting both a purchase and its card payment.</p></details>
  <div class="smart-split-status">${approval}</div>
  ${p.warnings.length?`<div class="smart-split-alert"><b>Review before applying</b>${p.warnings.map(w=>`<p>${escapeAttr(w)}</p>`).join("")}</div>`:""}
  <div class="smart-split-summary"><div><small>Monthly target</small><b>${money(p.target/100)}</b></div><div><small>Suggested total</small><b>${money(p.proposedTotal/100)}</b></div><div><small>Paychecks</small><b>${p.rows.length}</b></div></div>
  <div class="smart-split-table-wrap"><table class="smart-split-table"><thead><tr><th>Payday / covered through</th><th>Projected paycheck</th><th>Personal bills</th><th>Available</th><th>Current Joint</th><th>Suggested Joint</th><th>Leftover</th></tr></thead><tbody>${p.rows.map(row=>`<tr><td><b>${row.pay.date}</b><small>to ${row.until} (exclusive)</small>${row.locked?'<small>Cleared — locked</small>':''}</td><td>${money(row.income/100)}</td><td>${money(row.bills/100)}</td><td>${money(row.available/100)}</td><td>${money(row.linked.reduce((s,t)=>s+Number(t.amount||0),0))}</td><td><b>${money(row.proposed/100)}</b></td><td class="${row.available - row.proposed<0?'bad':''}">${money((row.available - row.proposed)/100)}</td></tr>`).join("")}</tbody></table></div>
  <details class="smart-split-options"><summary><b>Review individual bills</b><small>${p.allBills.filter(tx=>tx.selected).length} included • by payday-to-next-payday period</small></summary><div class="smart-split-bills">${p.rows.map(row=>`<div class="smart-split-pay-bills"><b>Paycheck ${row.pay.date} — ${money(row.bills/100)} selected</b>${row.expenses.map(tx=>`<label><input type="checkbox" data-id="${escapeAttr(tx.sourceId)}" ${tx.selected?"checked":""} onchange="smartSplitToggleExpense(this.dataset.id,this.checked)"><span>${escapeAttr(tx.date)} · ${escapeAttr(tx.title)} <small>${escapeAttr(categoryById(tx.categoryId)?.name||tx.categoryId||"")}</small></span><b>${money(tx.amount)}</b></label>`).join("")||'<small>No selected personal bill candidates in this pay period.</small>'}</div>`).join("")}</div></details>
  <p class="hint">Each paycheck covers its payment date through the day before the next payday, including bills in the next calendar month. Cleared Joint contributions stay locked. A month is never automatically applied: save your smart rule once, then preview and approve each month as needed.</p>
  <div class="modal-actions"><button type="button" class="ghost" onclick="smartSplitSaveRule(false)">Save smart rule</button><button type="button" class="primary" ${p.valid?"":"disabled"} onclick="smartSplitSaveRule(true)">Approve ${escapeAttr(d.month)} contributions</button></div>`;
}
window.openSmartContributionSplit=()=>{
  smartSplitLoadOwner(smartSplitDraft?.owner||"Mak",budgetReviewMonth);
  renderSmartSplitModal();
  const modal=document.getElementById("smartContributionModal");if(modal&&!modal.open)modal.showModal();
};
window.smartSplitChange=(key,value)=>{
  if(!smartSplitDraft)return;
  if(key==="owner"){smartSplitLoadOwner(value,smartSplitDraft.month);}
  else smartSplitDraft[key]=key==="rounding"?Number(value):value;
  renderSmartSplitModal();
};
window.smartSplitToggleSeries=(id,on)=>{
  if(!smartSplitDraft)return;
  smartSplitDraft.seriesIds=on?[...new Set([...smartSplitDraft.seriesIds,id])]:smartSplitDraft.seriesIds.filter(x=>x!==id);
  renderSmartSplitModal();
};
window.smartSplitToggleExpense=(id,on)=>{
  if(!smartSplitDraft)return;
  smartSplitDraft.excludedSourceIds=on?smartSplitDraft.excludedSourceIds.filter(x=>x!==id):[...new Set([...smartSplitDraft.excludedSourceIds,id])];
  renderSmartSplitModal();
};
window.smartSplitSaveRule=smartSplitSaveRule;

function renderBudgetReview(){
  const el = document.getElementById("budgetReview");
  if(!el) return;
  renderBudgetPresetBar();
  const stats = budgetReviewStats();
  const performance = budgetPerformanceStats();
  const monthCompare = budgetMonthComparison();
  const trend = budgetTrendMonths(6, budgetReviewAccountIds);
  const maxTrend = Math.max(1, ...trend.map(t=>t.spent));
  const monthOptions = [];
  const selectedStart = parseDate(`${budgetReviewMonth}-01`);
  for(let i=-12; i<=3; i++){
    const d = addMonths(selectedStart, i);
    const value = toISO(d).slice(0,7);
    const label = parseDate(`${value}-01`).toLocaleString(undefined,{month:"short", year:"numeric"});
    monthOptions.push(`<option value="${value}" ${value===budgetReviewMonth?"selected":""}>${label}</option>`);
  }
  const budgetMood = performance.needsAttentionCount
    ? `${performance.needsAttentionCount} target${performance.needsAttentionCount===1?"":"s"} need attention`
    : (performance.budgetRows.length ? "all tracked budgets on target" : "no budgets set yet");
  const pieGroup = budgetReviewPieData(stats);
  const pieData = pieGroup.data;
  const pieTotal = Math.max(0, stats.totalSpent);
  let pieCursor = 0;
  const pieSlices = pieData.map((item, index)=>{
    const start = pieTotal ? (pieCursor / pieTotal) * 100 : 0;
    pieCursor += item.amount;
    const end = pieTotal ? (pieCursor / pieTotal) * 100 : 0;
    const title = spendingPieTooltip(item, pieTotal);
    const click = item.categoryId === "other" ? `chooseOtherBudgetCategory()` : `openCategoryBudgetDetail('${escapeAttr(item.categoryId)}')`;
    if(end - start >= 99.9){
      return `<circle cx="21" cy="21" r="20" fill="${escapeAttr(item.cat.color)}" class="spending-pie-slice" tabindex="0" role="button" onclick="${click}"><title>${escapeAttr(title)}</title></circle>`;
    }
    return `<path d="${pieSlicePath(start, end)}" fill="${escapeAttr(item.cat.color)}" class="spending-pie-slice" tabindex="0" role="button" onclick="${click}"><title>${escapeAttr(title)}</title></path>`;
  }).join("");
  const spendingPie = pieData.length ? `<div class="spending-pie-wrap">
      <svg class="spending-pie" viewBox="0 0 42 42" aria-label="Interactive spending by category pie chart"><defs><clipPath id="spendingPieClip"><circle cx="21" cy="21" r="20"></circle></clipPath></defs><g class="spending-pie-slices">${pieSlices}</g><circle cx="21" cy="21" r="9" class="spending-pie-hole"></circle></svg>
      <div class="spending-legend">
        ${pieData.map(item=>{
          const pct = pieTotal ? Math.round((item.amount / pieTotal) * 100) : 0;
          const budgetNote = item.categoryId === "other" && item.children?.length
            ? `${money(item.amount)} across ${item.children.length} smaller categories`
            : `${money(item.amount)} spent`;
          const click = item.categoryId === "other" ? `chooseOtherBudgetCategory()` : `openCategoryBudgetDetail('${escapeAttr(item.categoryId)}')`;
          const title = spendingPieTooltip(item, pieTotal);
          return `<button type="button" class="spending-legend-row" title="${escapeAttr(title)}" onclick="${click}">
            <span class="legend-dot" style="background:${item.cat.color}"></span>
            <span class="legend-name">${item.cat.emoji} ${item.cat.name}</span>
            <b>${pct}%</b>
            <small>${budgetNote} • tap to review</small>
          </button>`;
        }).join("")}
      </div>
    </div>` : `<div class="empty-state">No cleared outflow for ${stats.range.label} yet.</div>`;

  const budgetRows = performance.budgetRows.map(r=>{
    const pct = Math.min(140, Math.max(0, r.pct));
    const isContributionGoal = r.targetDirection === "min";
    const status = r.evaluation?.label || budgetPerformanceEvaluation(r.spent,r.amount,r.budget).label;
    const state = r.evaluation?.state || "good";
    const reserveNote = r.reserveAdjustment < -0.005
      ? ` • ${money(Math.abs(r.reserveAdjustment))} prior set-aside credit`
      : (r.reserveAdjustment > 0.005 ? ` • ${money(r.reserveAdjustment)} set aside this month` : "");
    const rowClass = isContributionGoal ? (state === "bad" ? "goal-short" : "goal-met") : (state === "bad" ? "over" : "");
    const activityText = r.measurement === "net-saved"
      ? `${money(r.spent)} net saved of ${money(r.amount)} • ${money(r.deposits)} in − ${money(r.withdrawals)} out`
      : (isContributionGoal
        ? `${money(r.spent)} contributed of ${money(r.amount)} • ${r.pct}% of goal${reserveNote}`
        : `${money(r.spent)} used of ${money(r.amount)} • ${r.pct}% used${reserveNote}`);
    return `<button type="button" class="budget-review-row budget-drill-row ${rowClass}" onclick="openBudgetDetail('${r.budget.id}')">
      <div class="budget-review-main budget-target-main">
        <div class="budget-category-title"><span class="cat-preview" style="background:${hexToSoft(r.cat.color)}">${r.cat.emoji} ${r.cat.text}</span></div>
        <div class="budget-account-sub">${escapeAttr(r.scopeLabel)} • ${r.measurement === "net-saved" ? "Net saved • Reach at least" : (isContributionGoal ? "Reach at least" : "Stay under")}</div>
        <div class="row-sub">${activityText}</div>
        ${r.target?.method !== "fixed" ? `<div class="row-sub budget-target-formula">${escapeAttr(r.target.formula)}</div>` : ""}
        <div class="progress"><span style="width:${Math.min(100,pct)}%"></span></div>
      </div>
      <div class="amount ${state}">${status}</div>
    </button>`;
  }).join("") || `<div class="empty-state">Add a budget to compare monthly targets against real spending.</div>`;

  const trendBars = trend.map(t=>`<div class="trend-bar-item" title="${t.label}: ${money(t.spent)}">
      <span class="trend-bar" style="height:${Math.max(6, Math.round((t.spent / maxTrend) * 100))}%"></span>
      <small>${t.label}</small>
    </div>`).join("");

  el.innerHTML = `
    <div class="budget-review-controls">
      <label>Month<select onchange="setBudgetReviewMonth(this.value)">${monthOptions.join("")}</select></label>
      <button type="button" class="ghost small" onclick="explainBudgetTotals()">ⓘ Why these totals?</button>
    </div>
    <section class="budget-summary-strip" aria-label="Budget review summary">
      <article><span>💸 Spending</span><b>${money(stats.totalSpent)}</b></article>
      <article><span>💰 Income</span><b>${money(stats.totalIncome)}</b></article>
      <article><span>🎯 Monthly targets</span><b>${money(performance.totalBudgeted)}</b><small>${budgetMood}${performance.trackingTargetCount ? ` • ${performance.trackingTargetCount} net-saved tracking goal${performance.trackingTargetCount===1?"":"s"} excluded from assigned total` : ""}</small></article>
      <button type="button" class="budget-summary-action" onclick="openUnbudgetedBudgetDetail()"><span>🕵️ Unbudgeted</span><b>${money(stats.unbudgetedSpent)}</b><small>${stats.unbudgetedTransactions.length} item${stats.unbudgetedTransactions.length===1?"":"s"} • tap to review</small></button>
    </section>
    <details class="budget-more-insights">
      <summary><span><b>More insights</b><small>Month comparison and six-month trend</small></span><span aria-hidden="true">⌄</span></summary>
      <div class="budget-more-insights-body">
        <section class="budget-month-compare">
          <article class="mini-card"><span>Vs. last month</span><b class="${monthCompare.delta>0?'bad':'good'}">${monthCompare.delta>0?'+':''}${money(monthCompare.delta)}</b><small>${monthCompare.pct===null?'No prior-month baseline':`${monthCompare.pct>0?'+':''}${monthCompare.pct}% change`}</small></article>
          <article class="mini-card"><span>Biggest category change</span><b>${monthCompare.biggest ? `${categoryById(monthCompare.biggest.id)?.emoji || '🏷️'} ${categoryById(monthCompare.biggest.id)?.name || 'Unknown category'}` : '—'}</b><small>${monthCompare.biggest ? `${monthCompare.biggest.delta>0?'+':''}${money(monthCompare.biggest.delta)}` : 'No comparison data'}</small></article>
        </section>
        <section class="budget-trend-compact">
          <div class="budget-trend-heading">
            <div><div class="section-kicker">Monthly pattern</div><h4>Last 6 months spending</h4></div>
          </div>
          <div class="budget-trend-chart">${trendBars}</div>
        </section>
      </div>
    </details>
    <section class="budget-review-section spending-pie-section">
      <div class="budget-section-head"><div><div class="section-kicker">Where money went</div><h4>Spending by category</h4></div><small>Tap a category to review transactions</small></div>
      ${spendingPie}
      <p class="budget-section-note">Cleared spending for the selected spending/account view. Personal buckets do not replace the purchase category here. ${pieGroup.note}</p>
    </section>
    <section class="budget-review-section budget-performance-section">
      <div class="budget-section-head"><div><div class="section-kicker">Budget performance</div><h4>How you did vs budget</h4></div><small>Full month • unaffected by spending views</small></div>
      <div class="budget-review-list">${budgetRows}</div>
    </section>`;
}
function renderBudgets(){
  renderBudgetReview();
}
// v2-342: Separate card-purchase analysis. These are purchases charged to a
// CREDIT CARD (not card payments, transfers, BNPL, or bookkeeping reconciliations).
// Keep this independent of cash-account budget performance and debt balances.
const CARD_SPENDING_BATCH_SIZE = 60;
let cardSpendingVisibleCount = CARD_SPENDING_BATCH_SIZE;
function isCreditCardPurchase(tx, asOf=todayISO()){
  if(!tx || tx.type !== "expense" || tx.status !== "cleared" || String(tx.date || "") > asOf) return false;
  const card = debtById(tx.debtAccountId);
  if(!isCreditCardDebt(card)) return false;
  if(["banking", "credit-card-payment", "loan-payment", "savings", "income", "transfer"].includes(String(tx.categoryId || "").toLowerCase())) return false;
  return !/^reconcil(?:e|iation)$/i.test(String(tx.title || "").trim());
}
function creditCardPurchaseRows({from="", through="", owner="", categoryId="", cardId="", bucketId=""}={}, asOf=todayISO()){
  const end = through && through < asOf ? through : asOf;
  return expandedTransactions(end).filter(tx=>{
    if(!isCreditCardPurchase(tx,asOf)) return false;
    if(from && tx.date < from) return false;
    if(through && tx.date > through) return false;
    const card=debtById(tx.debtAccountId);
    if(owner && card?.owner !== owner) return false;
    if(categoryId && tx.categoryId !== categoryId) return false;
    if(cardId && tx.debtAccountId !== cardId) return false;
    if(bucketId && effectiveTransactionSpendingBucketId(tx) !== bucketId) return false;
    return true;
  }).sort((a,b)=>String(b.date).localeCompare(String(a.date)) || String(a.title || "").localeCompare(String(b.title || "")));
}
function cardSpendingFilterValues(){
  const field=id=>document.getElementById(id)?.value || "";
  return {from:field("cardSpendingFrom"),through:field("cardSpendingThrough"),owner:field("cardSpendingOwner"),categoryId:field("cardSpendingCategory"),cardId:field("cardSpendingCard"),bucketId:field("cardSpendingBucket")};
}
function cardSpendingOptions(){
  const sel=id=>document.getElementById(id);
  const owners=[...new Set(data.debts.filter(isCreditCardDebt).map(d=>d.owner).filter(Boolean))].sort();
  if(sel("cardSpendingOwner")) sel("cardSpendingOwner").innerHTML='<option value="">All card owners</option>'+owners.map(owner=>`<option value="${escapeAttr(owner)}">${escapeAttr(owner)}</option>`).join('');
  if(sel("cardSpendingCategory")) sel("cardSpendingCategory").innerHTML='<option value="">All categories</option>'+[...data.categories].sort((a,b)=>String(a.name).localeCompare(String(b.name))).map(cat=>`<option value="${escapeAttr(cat.id)}">${escapeAttr(cat.emoji || "🏷️")} ${escapeAttr(cat.name)}</option>`).join('');
  if(sel("cardSpendingCard")) sel("cardSpendingCard").innerHTML='<option value="">All credit cards</option>'+data.debts.filter(isCreditCardDebt).sort((a,b)=>String(a.name).localeCompare(String(b.name))).map(card=>`<option value="${escapeAttr(card.id)}">${escapeAttr(card.name)} (${escapeAttr(card.owner||"Unknown owner")})</option>`).join('');
  const buckets=(data.spendingBuckets || data.settings?.spendingBuckets || []);
  if(sel("cardSpendingBucket")){
    const assigned=[...new Set(data.transactions.map(tx=>effectiveTransactionSpendingBucketId(tx)).filter(Boolean))];
    const ids=[...new Set([...(Array.isArray(buckets)?buckets.map(b=>b.id):[]),...assigned])].filter(Boolean);
    sel("cardSpendingBucket").innerHTML='<option value="">All spending buckets</option>'+ids.map(id=>`<option value="${escapeAttr(id)}">${escapeAttr(spendingBucketLabel(id,id))}</option>`).join('');
  }
}
function openCardSpending(){
  const modal=document.getElementById("cardSpendingModal");
  if(!modal) return;
  cardSpendingOptions();
  const month=budgetMonthRange(budgetReviewMonth);
  document.getElementById("cardSpendingFrom").value=month.start;
  document.getElementById("cardSpendingThrough").value=month.end;
  cardSpendingVisibleCount=CARD_SPENDING_BATCH_SIZE;
  renderCardSpending();
  if(!modal.open) modal.showModal();
}
window.openCardSpending=openCardSpending;
function changeCardSpendingFilters(){
  cardSpendingVisibleCount=CARD_SPENDING_BATCH_SIZE;
  renderCardSpending();
}
window.changeCardSpendingFilters=changeCardSpendingFilters;
function cardSpendingDatePreset(preset){
  const month=budgetMonthRange(budgetReviewMonth);
  document.getElementById("cardSpendingFrom").value=preset==="month"?month.start:"";
  document.getElementById("cardSpendingThrough").value=preset==="month"?month.end:"";
  changeCardSpendingFilters();
}
window.cardSpendingDatePreset=cardSpendingDatePreset;
function showMoreCardSpending(){cardSpendingVisibleCount+=CARD_SPENDING_BATCH_SIZE;renderCardSpending();}
window.showMoreCardSpending=showMoreCardSpending;
function renderCardSpending(){
  const el=document.getElementById("cardSpendingContent");
  if(!el) return;
  const filters=cardSpendingFilterValues();
  if(filters.from && filters.through && filters.from>filters.through){
    el.innerHTML='<div class="empty-state">The start date must be on or before the end date.</div>';
    return;
  }
  const rows=creditCardPurchaseRows(filters);
  const total=rows.reduce((sum,tx)=>sum+Number(tx.amount||0),0);
  const categoryTotals=new Map(), cardTotals=new Map();
  rows.forEach(tx=>{
    categoryTotals.set(tx.categoryId||"unassigned",(categoryTotals.get(tx.categoryId||"unassigned")||0)+Number(tx.amount||0));
    cardTotals.set(tx.debtAccountId,(cardTotals.get(tx.debtAccountId)||0)+Number(tx.amount||0));
  });
  const categories=[...categoryTotals.entries()].map(([id,amount])=>({label:`${categoryById(id)?.emoji||"🏷️"} ${categoryById(id)?.name||"Unassigned"}`,amount})).sort((a,b)=>b.amount-a.amount);
  const cards=[...cardTotals.entries()].map(([id,amount])=>({label:debtById(id)?.name||"Unknown credit card",amount})).sort((a,b)=>b.amount-a.amount);
  const visible=rows.slice(0,cardSpendingVisibleCount);
  el.innerHTML=`
    <div class="card-spending-metrics">
      <article class="mini-card"><span>Credit-card purchases</span><b>${money(total)}</b><small>Cleared charges only</small></article>
      <article class="mini-card"><span>Number of purchases</span><b>${rows.length.toLocaleString()}</b><small>Not payments or reconciliation</small></article>
      <article class="mini-card"><span>Largest category</span><b>${escapeAttr(categories[0]?.label||"—")}</b><small>${categories.length?money(categories[0].amount):"No purchases yet"}</small></article>
    </div>
    <p class="hint card-spending-explainer">Amounts are purchases made on credit cards, grouped by the card's owner—not the account that later pays the bill. Card payments, Banking/reconciliation entries and planned charges are excluded. These totals do not change your budget targets.</p>
    <div class="budget-detail-grid">
      <section class="budget-insight-card"><div class="section-kicker">What you bought</div><h4>By category</h4>${renderBudgetBreakdown(categories,"No matching card purchases.")}</section>
      <section class="budget-insight-card"><div class="section-kicker">Where you charged it</div><h4>By credit card</h4>${renderBudgetBreakdown(cards,"No matching credit-card activity.")}</section>
    </div>
    <section class="budget-insight-card card-spending-results">
      <div class="card-spending-list-head"><h4>Purchases</h4><small>Showing ${visible.length.toLocaleString()} of ${rows.length.toLocaleString()}</small></div>
      ${rows.length?`<div class="budget-detail-tx-list">${visible.map(tx=>{
        const c=categoryById(tx.categoryId), d=debtById(tx.debtAccountId);
        return `<button type="button" class="budget-detail-tx-card card-spending-tx" onclick="openTransaction(${escapeAttr(jsString(tx.originalId||tx.id))},{generated:${!!tx.generated},occurrenceOriginalDate:${escapeAttr(jsString(tx.originalDate||tx.date))},occurrenceDate:${escapeAttr(jsString(tx.date))}})">
          <span class="budget-detail-tx-top"><span class="card-spending-tx-info"><b>${escapeAttr(tx.title||"Untitled")}</b><small>${escapeAttr(tx.date)}</small></span><strong>${money(Number(tx.amount||0))}</strong></span>
          <span class="budget-detail-tx-meta"><span>💳 ${escapeAttr(d?.name||"Unknown card")}</span><span>${escapeAttr(c?.emoji||"🏷️")} ${escapeAttr(c?.name||"Unassigned")}</span>${spendingBucketMarkerForTransaction(tx,"budget-bucket-marker")}</span>
        </button>`;
      }).join("")}</div>${visible.length<rows.length?`<button type="button" class="ghost card-spending-more" onclick="showMoreCardSpending()">Show ${Math.min(CARD_SPENDING_BATCH_SIZE,rows.length-visible.length)} more (${rows.length-visible.length} remaining)</button>`:""}`:'<div class="empty-state">No cleared card purchases match these filters.</div>'}
    </section>`;
}
window.renderCardSpending=renderCardSpending;

function budgetManagerCategoryText(budget){
  if(isNetSavedBudget(budget)){
    const account=accountById(budgetSavingsAccountId(budget));
    return `Net saved in ${account?.name || "Savings"} • deposits − withdrawals`;
  }
  const ids = budgetCategoryIds(budget);
  const excludedIds = budgetExcludedCategoryIds(budget);
  const bucketId = budgetSpendingBucketId(budget);
  const bucketText = bucketId ? spendingBucketLabel(bucketId, "") : "";
  const labels = ids.map(id=>{
    const cat=categoryById(id);
    return cat ? `${cat.emoji || "🏷️"} ${cat.name}` : "Unknown category";
  });
  const excludedLabels = excludedIds.map(id=>{
    const cat=categoryById(id);
    return cat ? `${cat.emoji || "🏷️"} ${cat.name}` : "Unknown category";
  });
  const categoryText = !labels.length ? "All categories" : (labels.length <= 3 ? labels.join(" • ") : `${labels.slice(0,3).join(" • ")} +${labels.length-3} more`);
  const base = bucketText ? `${bucketText} • ${categoryText}` : (labels.length ? categoryText : "No categories");
  const exclusionText = excludedLabels.length ? ` • except ${excludedLabels.length <= 3 ? excludedLabels.join(" • ") : `${excludedLabels.slice(0,3).join(" • ")} +${excludedLabels.length-3} more`}` : "";
  return `${base}${exclusionText}`;
}
function renderBudgetManager(){
  const list=document.getElementById("budgetManagerList");
  if(!list) return;
  const budgets=(data.budgets || []).filter(b=>budgetHasSelector(b)).sort(compareBudgetsByTitle);
  list.innerHTML=budgets.map(b=>{
    const cat=budgetCategoryLabel(b);
    const spendingType=normalizedBudgetSpendingType(b);
    const spendingLabel=spendingType==="bills" ? "🧾 Bills" : spendingType==="extra" ? "✨ Extra spending" : "↻ Auto";
    const target=budgetTargetForMonth(b, budgetReviewMonth);
    return `<button type="button" class="budget-manager-row" onclick="simpleBudget('${b.id}', {}, {returnToBudgetManager:true})">
      <span class="budget-manager-main">
        <span class="budget-category-title"><span class="cat-preview" style="background:${hexToSoft(cat.color)}">${cat.emoji} ${escapeAttr(cat.text)}</span></span>
        <small>${escapeAttr(budgetScopeLabel(b))}</small>
        <small>${escapeAttr(budgetManagerCategoryText(b))}</small>
        <small>${isNetSavedBudget(b) ? "🏦 Net saved • reach at least" : (normalizedBudgetTargetDirection(b)==="min" ? "🎯 Reach at least target" : "🧾 Stay under target")}</small>
        ${target.method !== "fixed" ? `<small>${escapeAttr(target.formula)}</small>` : ""}
      </span>
      <span class="budget-manager-side"><strong>${money(target.amount)}</strong><small>${spendingLabel}</small><span aria-hidden="true">›</span></span>
    </button>`;
  }).join("") || `<div class="empty-state">No budgets yet. Add one to start tracking monthly targets.</div>`;
}
window.openBudgetManager=()=>{
  const modal=document.getElementById("budgetManagerModal");
  if(!modal) return;
  renderBudgetManager();
  if(!modal.open) modal.showModal();
};


function budgetBreakdown(items, keyFn, labelFn, budget=null){
  const totals = new Map();
  items.forEach(tx=>{
    const key = keyFn(tx) || "unknown";
    totals.set(key, (totals.get(key) || 0) + budgetPerformanceActivityAmount(tx,budget));
  });
  return [...totals.entries()].map(([key, amount])=>({key, label:labelFn(key), amount})).sort((a,b)=>b.amount-a.amount);
}
function renderBudgetBreakdown(items, emptyText){
  if(!items.length) return `<div class="empty-state">${emptyText}</div>`;
  const max = Math.max(1, ...items.map(x=>Math.abs(x.amount)));
  return `<div class="budget-detail-breakdown">${items.map((item,index)=>`<div class="budget-detail-breakdown-row">
    <div><b>${index+1}. ${escapeAttr(item.label)}</b><span>${money(item.amount)}</span></div>
    <div class="budget-detail-meter"><span style="width:${Math.max(4,Math.round(Math.abs(item.amount)/max*100))}%"></span></div>
  </div>`).join("")}</div>`;
}
function openBudgetDetailView({categoryId, categoryIds=null, budget=null, accountId=budgetReviewAccountIds}){
  const modal = document.getElementById("budgetDetailModal");
  const content = document.getElementById("budgetDetailContent");
  const selectedCategoryIds = budget ? budgetCategoryIds(budget) : (Array.isArray(categoryIds) ? categoryIds : [categoryId]).filter(Boolean);
  if((!budget && !selectedCategoryIds.length) || (budget && !budgetHasSelector(budget)) || !modal || !content) return;
  const range = budgetMonthRange(budgetReviewMonth);
  const cat = budget ? budgetCategoryLabel(budget) : budgetCategoryLabel({categoryIds:selectedCategoryIds});
  const activity = budget ? budgetActualActivity(budget, range) : null;
  const txs = (budget ? [...activity.transactions] : expandedTransactions(range.end)
    .filter(tx=>tx.date >= range.start && tx.date <= range.end)
    .filter(tx=>budgetIncludesTransaction(tx, budgetReviewIncludeRecurringBills))
    .filter(tx=>transactionMatchesCategorySelection(tx, selectedCategoryIds))
    .filter(tx=>txMatchesBudgetAccount(tx, accountId)))
    .sort((a,b)=>String(b.date).localeCompare(String(a.date)) || String(a.title || "").localeCompare(String(b.title || "")));
  const total = budget ? activity.used : txs.reduce((sum,tx)=>sum+budgetTransactionAmount(tx),0);
  const grossSpent = budget ? activity.grossSpent : total;
  const reserveAdjustment = budget ? activity.reserveAdjustment : 0;
  const netSaved = !!(budget && isNetSavedBudget(budget));
  const deposits = netSaved ? activity.deposits : 0;
  const withdrawals = netSaved ? activity.withdrawals : 0;
  const budgetTarget = budget ? budgetTargetForMonth(budget, range.month) : null;
  const amount = budgetTarget ? budgetTarget.amount : null;
  const remaining = amount === null ? null : amount-total;
  const targetDirection = budget ? normalizedBudgetTargetDirection(budget) : "max";
  const performanceEvaluation = budget ? budgetPerformanceEvaluation(total, amount, budget) : null;
  const accounts = budgetBreakdown(txs, tx=>tx.accountId || tx.debtAccountId || "unknown", id=>{
    const a=accountById(id), d=debtById(id);
    return a ? `${a.emoji || "💵"} ${a.name}` : d ? `${d.emoji || "💳"} ${d.name}` : "Unknown account";
  }, budget);
  const merchants = budgetBreakdown(txs, tx=>String(tx.title || "Untitled").trim().toLowerCase(), key=>{
    const match=txs.find(tx=>String(tx.title || "Untitled").trim().toLowerCase()===key); return match?.title || "Untitled";
  }, budget);
  const categories = budgetBreakdown(txs, tx=>tx.categoryId || "unassigned", id=>{
    const c=categoryById(id); return c ? `${c.emoji || "🏷️"} ${c.name}` : "Unassigned";
  }, budget);
  const topAccount = accounts[0]?.label || "No spending yet";
  const topMerchant = merchants[0]?.label || "No spending yet";
  document.getElementById("budgetDetailTitle").textContent = `${cat.emoji || "📊"} ${cat.text || cat.name}${budget ? " budget" : " spending"}`;
  const excludedBudgetLabels = budget ? budgetExcludedCategoryIds(budget).map(id=>categoryById(id)?.name || id) : [];
  document.getElementById("budgetDetailSub").textContent = `${range.label} • ${budget ? budgetScopeLabel(budget) : budgetReviewAccountLabel(accountId)}${!netSaved && excludedBudgetLabels.length ? ` • excludes ${excludedBudgetLabels.join(", ")}` : ""}`;
  content.innerHTML = `
    <div class="budget-detail-summary ${budget ? "" : "category-only"}">
      <article class="mini-card"><span>${netSaved ? "Net saved" : (budget ? (targetDirection === "min" ? "Contributed" : "Budget used") : "Total spent")}</span><b>${money(total)}</b><small>${netSaved ? `${money(deposits)} deposited • ${money(withdrawals)} withdrawn` : (budget && Math.abs(reserveAdjustment) > 0.005 ? `${money(grossSpent)} actual spending • ${reserveAdjustment < 0 ? `${money(Math.abs(reserveAdjustment))} prior set-aside credit` : `${money(reserveAdjustment)} set aside this month`}` : `${txs.length} included transaction${txs.length===1?"":"s"}`)}</small></article>
      ${budget ? `<article class="mini-card"><span>${targetDirection === "min" ? "Goal amount" : "Budget amount"}</span><b>${money(amount)}</b><small>${escapeAttr(budgetTarget?.detail || "Monthly target")} • ${targetDirection === "min" ? "reach at least" : "stay under"}</small></article>
      ${targetDirection === "min"
        ? `<article class="mini-card"><span>Goal status</span><b class="${performanceEvaluation.state}">${escapeAttr(performanceEvaluation.label)}</b><small>${amount ? Math.round(total/amount*100) : 0}% of goal</small></article>`
        : `<article class="mini-card"><span>${remaining < -0.005 ? "Over budget" : "Remaining"}</span><b class="${remaining < -0.005 ? "bad" : "good"}">${money(Math.abs(remaining))}</b><small>${amount ? Math.round(total/amount*100) : 0}% used</small></article>`}` : ""}
      ${netSaved
        ? `<article class="mini-card"><span>Deposited</span><b class="good">${money(deposits)}</b><small>Money into ${escapeAttr(accountById(budgetSavingsAccountId(budget))?.name || "Savings")}</small></article><article class="mini-card"><span>Withdrawn</span><b class="${withdrawals > 0.005 ? "bad" : "good"}">${money(withdrawals)}</b><small>Money taken back out</small></article>`
        : `<article class="mini-card"><span>Top account</span><b>${escapeAttr(topAccount)}</b><small>${accounts[0] ? money(accounts[0].amount) : "—"}</small></article><article class="mini-card"><span>Top place</span><b>${escapeAttr(topMerchant)}</b><small>${merchants[0] ? money(merchants[0].amount) : "—"}</small></article>`}
    </div>
    ${netSaved ? "" : `<div class="budget-detail-grid">
      ${budgetSpendingBucketId(budget) ? `<section class="budget-insight-card"><div class="section-kicker">What it was for</div><h4>Category breakdown</h4>${renderBudgetBreakdown(categories,"No categorized spending in this personal bucket yet.")}</section>` : ""}
      <section class="budget-insight-card"><div class="section-kicker">By place</div><h4>Merchant/place breakdown</h4>${renderBudgetBreakdown(merchants,"No merchant spending in this category yet.")}</section>
      <section class="budget-insight-card"><div class="section-kicker">By account</div><h4>Account breakdown</h4>${renderBudgetBreakdown(accounts,"No account spending in this category yet.")}</section>
    </div>`}
    <section class="budget-insight-card budget-detail-transactions">
      <div class="section-kicker">Included activity</div><h4>Transactions in this total</h4>
      ${txs.length ? `<div class="budget-detail-tx-list">${txs.map(tx=>{
        const a=accountById(tx.accountId), c=categoryById(tx.categoryId);
        const activityAmount = budget ? budgetPerformanceActivityAmount(tx,budget) : budgetTransactionAmount(tx);
        const reserveLabel = netSaved ? `<span>${activityAmount < 0 ? "↩ Withdrawal" : "🏦 Deposit"}</span>` : (budget && isBudgetReserveAdjustment(tx) ? `<span>${activityAmount < 0 ? "↩ Prior set-aside credit" : "🔒 Set aside"}</span>` : "");
        return `<article class="budget-detail-tx-card">
          <div class="budget-detail-tx-top"><div><b>${escapeAttr(tx.title || "Untitled")}</b><span>${parseDate(tx.date).toLocaleDateString(undefined,{month:"short",day:"numeric",year:"numeric"})}</span></div><strong>${money(activityAmount)}</strong></div>
          <div class="budget-detail-tx-meta"><span>${escapeAttr(transactionFundingLabel(tx))}</span><span>${c?.emoji || "🏷️"} ${escapeAttr(c?.name || "Unassigned")}</span>${spendingBucketMarkerForTransaction(tx,"budget-bucket-marker")}${reserveLabel}<span class="status-pill ${tx.status || "planned"}">${tx.status === "cleared" ? "✓ Cleared" : "○ Planned"}</span></div>
        </article>`;
      }).join("")}</div>` : `<div class="empty-state">No included transactions for ${range.label}.</div>`}
    </section>`;
  if(!modal.open) modal.showModal();
}
window.openBudgetDetail = (budgetId)=>{
  const budget = (data.budgets || []).find(b=>b.id===budgetId);
  if(budget) openBudgetDetailView({categoryIds:budgetCategoryIds(budget), budget});
};
window.openCategoryBudgetDetail = (categoryId)=>openBudgetDetailView({categoryId, accountId:budgetReviewAccountIds});


function debtUtilization(d){
  if(!d.limit) return null;
  const bal = debtAmountLeftNow(d);
  return Math.round((bal / Number(d.limit)) * 100);
}
function debtCreditLineText(d){
  if(isBNPLDebt(d)) return `Original ${money(bnplOriginalPurchaseAmount(d.id, toISO(addMonths(new Date(),24))))}`;
  if(isMedicalDebt(d)) return "Interest-free plan";
  if(isLoanDebt(d)) return `Start ${money(debtStartingBalance(d))}`;
  return d.limit ? `Limit ${money(Number(d.limit))}` : "No credit line";
}
function debtAvailableCredit(d, currentBal=debtAmountLeftNow(d)){
  if(!d?.limit) return null;
  return Number(d.limit || 0) - Number(currentBal || 0);
}
function debtCreditLineSubText(d, currentBal=debtAmountLeftNow(d), util=debtUtilization(d)){
  if(!d?.limit) return "No limit set";
  const available = debtAvailableCredit(d, currentBal);
  const utilText = util !== null ? `${util}% used` : "Usage not calculated";
  const availableText = available >= 0 ? `${money(available)} available` : `${money(Math.abs(available))} over limit`;
  return `${utilText} • ${availableText}`;
}
function debtMinimumDueText(d){
  if(isBNPLDebt(d)){
    const next = bnplNextPayment(d.id);
    return next ? `Next due ${money(next.amount)}` : "Complete";
  }
  if(isMedicalDebt(d)){
    const next = medicalNextPayment(d);
    if(next) return `Next due ${money(next.amount)}`;
  }
  const linked = data.transactions.find(tx => tx.linkedDebtId === d.id && isRecurring(tx));
  if(linked) return `Recurring ${money(linked.amount)}`;
  return isMedicalDebt(d) ? "Payment not set" : "Min due not set";
}


function debtPaymentStatusLabel(status){
  const labels = {
    "not-set": "Not set",
    "unpaid": "Unpaid",
    "scheduled": "Scheduled",
    "planned": "Planned",
    "autopay": "Autopay",
    "paid": "Paid",
    "skip": "Skip/Ignore"
  };
  return labels[status] || "Not set";
}
function debtPaymentStatusClass(status){
  if(status === "paid" || status === "autopay") return "good";
  if(status === "scheduled" || status === "planned") return "warn";
  if(status === "unpaid") return "bad";
  return "";
}
function debtDisplayPaymentStatus(d){
  if(d?.type === "Credit Card") return automaticCreditCardPaymentInfo(d).status;
  if(isBNPLDebt(d)){
    const explicit = d?.paymentStatus || "not-set";
    if(explicit && explicit !== "not-set") return explicit;
    const payments = bnplPaymentTransactions(d.id, toISO(addMonths(new Date(),24)));
    if(!payments.length) return debtCurrentSeed(d) > 0.005 ? "not-set" : "paid";
    return bnplNextPayment(d.id) ? "planned" : "paid";
  }
  return d?.paymentStatus || "not-set";
}

function debtMinDueText(d){
  if(isBNPLDebt(d)){
    const next = bnplNextPayment(d.id);
    if(next) return money(next.amount);
    const payments = bnplPaymentTransactions(d.id, toISO(addMonths(new Date(),24)));
    if(!payments.length) return Number(d.minDue || 0) ? money(d.minDue) : "Not set";
    return "Complete";
  }
  const direct = Number(d.minDue || 0);
  if(direct) return money(direct);
  const linked = data.transactions.find(tx => tx.linkedDebtId === d.id && isRecurring(tx));
  if(linked) return `${money(linked.amount)} recurring`;
  return "Not set";
}

function debtMonthlyPaymentAmount(d){
  if(!d) return 0;
  if(isBNPLDebt(d)){
    const next = bnplNextPayment(d.id);
    return next ? Number(next.amount || 0) : Number(d.minDue || 0);
  }

  const min = Number(d.minDue || 0);
  const extra = Number(d.manualExtra || 0);
  const sum = min + extra;
  const stored = Number(d.totalMonthlyPayment || 0);
  const linkedRecurring = data.transactions.find(tx => tx.linkedDebtId === d.id && tx.type === "transfer" && isRecurring(tx));
  const linkedAmount = Number(linkedRecurring?.amount || 0);

  // Old versions sometimes kept totalMonthlyPayment equal to the minimum due,
  // even after a manual extra amount was added. In that common case, prefer
  // min + extra. If Mak intentionally enters a different total, keep it.
  if(stored && Math.abs(stored - min) > 0.005 && Math.abs(stored - sum) > 0.005) return stored;
  return sum || stored || min || linkedAmount;
}
function debtMonthlyPaymentText(d){
  const amount = debtMonthlyPaymentAmount(d);
  return amount ? money(amount) : "Not set";
}
function debtMonthlyPaymentSubText(d){
  if(isBNPLDebt(d)) return debtDueText(d);
  const min = Number(d.minDue || 0);
  const extra = Number(d.manualExtra || 0);
  const stored = Number(d.totalMonthlyPayment || 0);
  const sum = min + extra;
  const linkedRecurring = data.transactions.find(tx => tx.linkedDebtId === d.id && tx.type === "transfer" && isRecurring(tx));
  if(extra) return `Min ${money(min)} + extra ${money(extra)}`;
  if(stored && Math.abs(stored - sum) > 0.005) return "Custom total";
  if(linkedRecurring && !(sum || stored)) return `Recurring ${recurrenceDescription(linkedRecurring).toLowerCase()}`;
  return d.dueDate || "No due date";
}

function debtNextScheduledPayment(d){
  const now = todayISO();
  const horizon = toISO(addMonths(new Date(), 24));
  const nextTx = visibleTransactionsForDebt(d.id, horizon)
    .filter(tx => tx.linkedDebtId === d.id && tx.type === "transfer" && tx.status !== "cleared" && tx.date >= now)
    .sort((a,b)=>a.date.localeCompare(b.date))[0];
  if(nextTx) return {date:nextTx.date, amount:Number(nextTx.amount || 0), source:"scheduled"};
  if(d?.dueDate && Number(debtMonthlyPaymentAmount(d) || 0)){
    return {date:d.dueDate, amount:Number(debtMonthlyPaymentAmount(d) || 0), source:"debt settings"};
  }
  return null;
}
function formatDebtPayoffDate(dateISO){
  if(!dateISO) return "—";
  return parseDate(dateISO).toLocaleDateString(undefined,{month:"short", year:"numeric"});
}
function debtEstimatedPayoff(d){
  const balance = debtAmountLeftNow(d);
  if(balance <= 0.005) return {value:"Paid off", sub:"No balance remaining", status:"good"};

  if(isBNPLDebt(d)){
    const unpaid = bnplPaymentTransactions(d.id, toISO(addMonths(new Date(), 120)))
      .filter(tx => tx.status !== "cleared")
      .sort((a,b)=>a.date.localeCompare(b.date));
    if(unpaid.length){
      const last = unpaid[unpaid.length - 1];
      return {value:formatDebtPayoffDate(last.date), sub:`${unpaid.length} installment${unpaid.length === 1 ? "" : "s"} left`, status:"warn"};
    }
    return {value:"Unknown", sub:"No unpaid installment schedule found", status:""};
  }

  const payment = Number(debtMonthlyPaymentAmount(d) || 0);
  if(!payment) return {value:"Unknown", sub:"Add a monthly/recurring payment", status:""};

  const apr = Math.max(0, Number(d.apr || 0));
  const loanForecast = isLoanDebt(d) ? loanForecastSettings(d) : null;
  const interestNote = loanForecast ? `, ${loanForecast.source} split est.` : (apr ? `, ${apr.toFixed(2)}% APR est.` : ", no interest");
  const scheduledPayments = visibleTransactionsForDebt(d.id, toISO(addMonths(new Date(), 120)))
    .filter(tx => tx.linkedDebtId === d.id && tx.type === "transfer" && tx.status !== "cleared" && tx.date >= todayISO())
    .sort((a,b)=>a.date.localeCompare(b.date));
  const hasRecurringSchedule = data.transactions.some(tx => tx.linkedDebtId === d.id && tx.type === "transfer" && isRecurring(tx));

  // If Mak has an actual recurring payment schedule, use those generated dates first.
  // For loans, future planned payments can use estimated principal/interest/fee
  // splits instead of pretending the whole payment lowers principal.
  if(hasRecurringSchedule && scheduledPayments.length){
    let remaining = balance;
    let lastDate = parseDate(todayISO());
    let payments = 0;
    for(const tx of scheduledPayments){
      const payDate = parseDate(tx.date);
      if(apr && !loanForecast){
        const days = Math.max(0, Math.floor((payDate - lastDate) / 86400000));
        remaining += remaining * (apr / 100 / 365) * days;
      }
      const reduction = isLoanDebt(d)
        ? loanPrincipalReductionForDebtPayment(d, tx, {estimateFuture:true, allPayments:scheduledPayments, currentBalanceBefore:remaining})
        : Number(tx.amount || 0);
      remaining -= reduction;
      payments += 1;
      lastDate = payDate;
      if(remaining <= 0.005){
        return {
          value:formatDebtPayoffDate(tx.date),
          sub:`≈ ${payments} scheduled payment${payments === 1 ? "" : "s"}${interestNote}`,
          status: payments <= 12 ? "good" : "warn"
        };
      }
    }
    return {value:"10+ years", sub:`Recurring payments found, but payoff is beyond the estimate window${interestNote}`, status:"warn"};
  }

  const monthlyRate = apr / 100 / 12;
  let firstDateForFallback = debtNextScheduledPayment(d)?.date || toISO(addMonths(new Date(), 1));
  let fallbackPaymentTx = {
    id:`forecast-${d.id}`,
    linkedDebtId:d.id,
    type:"transfer",
    status:"planned",
    amount:payment,
    date:firstDateForFallback,
    recurrence:{type:"monthly", interval:1}
  };
  const fallbackPrincipal = isLoanDebt(d)
    ? loanPrincipalReductionForDebtPayment(d, fallbackPaymentTx, {estimateFuture:true, allPayments:[fallbackPaymentTx], currentBalanceBefore:balance})
    : payment;

  if(loanForecast){
    if(fallbackPrincipal <= 0.005) return {value:"Not decreasing", sub:"Estimated principal is $0 after interest/fees", status:"bad"};
  } else if(monthlyRate && payment <= balance * monthlyRate){
    return {value:"Not decreasing", sub:`${money(payment)} does not cover estimated monthly interest`, status:"bad"};
  }

  let remaining = balance;
  let payments = 0;
  while(remaining > 0.005 && payments < 600){
    if(loanForecast){
      const paymentDate = toISO(addMonths(parseDate(firstDateForFallback), payments));
      const tx = {...fallbackPaymentTx, id:`forecast-${d.id}-${paymentDate}`, date:paymentDate};
      remaining -= loanPrincipalReductionForDebtPayment(d, tx, {estimateFuture:true, allPayments:[tx], currentBalanceBefore:remaining});
    } else {
      if(monthlyRate) remaining += remaining * monthlyRate;
      remaining -= payment;
    }
    payments += 1;
  }
  if(remaining > 0.005) return {value:"600+ months", sub:"Payment is too low for a useful estimate", status:"bad"};

  const firstDate = parseDate(firstDateForFallback);
  const payoffDate = toISO(addMonths(firstDate, Math.max(0, payments - 1)));
  return {
    value:formatDebtPayoffDate(payoffDate),
    sub:`≈ ${payments} payment${payments === 1 ? "" : "s"} at ${money(payment)}${interestNote}`,
    status: payments <= 12 ? "good" : "warn"
  };
}
function debtEstimatedPayoffCardHTML(d){
  const estimate = debtEstimatedPayoff(d);
  return `<div class="card mini"><p class="eyebrow">Estimated payoff</p><div class="value">${estimate.value}</div><p class="sub">${estimate.sub}</p></div>`;
}

function debtStatementLine(d){
  if(isBNPLDebt(d)){
    return `Original ${money(bnplOriginalPurchaseAmount(d.id, toISO(addMonths(new Date(),24))))}`;
  }
  const bal = debtStatementBalanceText(d);
  const date = d.statementDate ? ` • ${d.statementDate}` : "";
  return `Stmt ${bal}${date}`;
}
function debtAfterPaymentText(d){
  const stmt = Number(d.statementBalance || 0);
  if(!stmt) return "";
  const after = Math.max(0, stmt - Number(d.minDue || 0) - Number(d.manualExtra || 0));
  return `After pymt ${money(after)}`;
}
function debtNextStatementText(d){
  if(!d || d.type !== "Credit Card") return "";
  const next = nextCreditCardStatementDate(d);
  if(!next) return "Next statement not set";
  return `${next < todayISO() ? "Next statement overdue" : "Next statement"} ${next}`;
}
function debtUtilAfterPaymentText(d){
  if(!d.limit || !Number(d.statementBalance || 0)) return "";
  const after = Math.max(0, Number(d.statementBalance || 0) - Number(d.minDue || 0) - Number(d.manualExtra || 0));
  return `${Math.round((after / Number(d.limit)) * 100)}% after pymt`;
}

function debtStatementBalanceText(d){
  const val = Number(d.statementBalance || 0);
  return val ? money(val) : "Not set";
}
function debtDueText(d){
  if(isBNPLDebt(d)){
    const next = bnplNextPayment(d.id);
    if(next) return next.date;
    const payments = bnplPaymentTransactions(d.id, toISO(addMonths(new Date(),24)));
    if(!payments.length) return d.dueDate || "No installment schedule";
    return "Complete";
  }
  return d.dueDate || "No due date";
}
function debtFrozenText(d){
  if(isDebtArchived(d)) return "Archived";
  return d.frozenLocked ? "Frozen/locked" : "Active";
}


const debtOpenState = {
  openDebtTypes: new Set(),
  openDebtCompanies: new Set(),
  archivedDebtsOpen: false
};

function isDebtExpanded(listName, key){
  return debtOpenState[listName]?.has(key) || false;
}

function rememberExpanded(listName, key, isOpen){
  if(!debtOpenState[listName]) debtOpenState[listName] = new Set();
  if(isOpen) debtOpenState[listName].add(key);
  if(!isOpen) debtOpenState[listName].delete(key);

  // Keep the legacy settings fields for backup/import compatibility,
  // but do not persist expansion state. Debt groups should start collapsed
  // whenever the app/page loads unless Mak expands them manually.
  data.settings[listName] ||= [];
}
function rememberArchivedDebtsOpen(isOpen){
  debtOpenState.archivedDebtsOpen=!!isOpen;
}
window.rememberArchivedDebtsOpen=rememberArchivedDebtsOpen;
function debtCompanyKey(type, company){
  return `${type}::${company}`;
}

function expandDebtTypeAccounts(type){
  // Expand one top-level debt type plus all company/account groups inside it.
  // This is intentionally scoped to the clicked type only, not every debt group.
  debtOpenState.openDebtTypes.add(type);
  const debts = orderedDebts(activeDebts()).filter(d => d.type === type);
  Object.keys(groupBy(debts, "company")).forEach(company=>{
    debtOpenState.openDebtCompanies.add(debtCompanyKey(type, company));
  });
  renderDebts();
}

function collapseDebtTypeAccounts(type){
  // Collapse only the account/company groups inside this debt type.
  const debts = orderedDebts(activeDebts()).filter(d => d.type === type);
  Object.keys(groupBy(debts, "company")).forEach(company=>{
    debtOpenState.openDebtCompanies.delete(debtCompanyKey(type, company));
  });
  renderDebts();
}


function debtTypeLabel(type){
  return data.settings.debtTypeLabels?.[type] || type;
}
function editDebtTypes(){
  simpleTitle.textContent = "Edit debt category labels";
  const types = Array.from(new Set(data.debts.map(d=>d.type))).sort();
  simpleFields.innerHTML = `
    <p class="hint">These are display labels only. The underlying debt type stays the same for filtering/calculations.</p>
    ${types.map(type=>`
      <label>${type}
        <input class="debt-type-label-input" data-type="${type}" value="${debtTypeLabel(type)}">
      </label>
    `).join("")}`;
  simpleSubmit = ()=>{
    data.settings.debtTypeLabels ||= {};
    document.querySelectorAll(".debt-type-label-input").forEach(input=>{
      data.settings.debtTypeLabels[input.dataset.type] = input.value || input.dataset.type;
    });
  };
  simpleDelete = null;
  deleteSimpleBtn.style.display = "none";
  simpleModal.showModal();
}


function isBNPLDebt(d){
  return d?.type === "Buy Now, Pay Later" || d?.type === "Klarna" || debtTypeLabel(d?.type) === "Buy Now, Pay Later";
}
function splitAmount(total, count){
  const cents = Math.round(Number(total || 0) * 100);
  const base = Math.floor(cents / count);
  const remainder = cents - base * count;
  return Array.from({length:count}, (_,i)=>((base + (i < remainder ? 1 : 0)) / 100));
}
function addMonthsClamped(date, months){
  const source = new Date(date);
  const day = source.getDate();
  const candidate = new Date(source.getFullYear(), source.getMonth() + Number(months || 0), 1, 12);
  candidate.setDate(Math.min(day, endOfMonth(candidate).getDate()));
  return candidate;
}
function bnplPaymentDateForIndex(first, index, frequencyValue, scheduleMode="days"){
  if(scheduleMode === "monthly-same-day"){
    return toISO(addMonthsClamped(first, index * Math.max(1, Number(frequencyValue || 1))));
  }
  return toISO(addDays(first, index * Math.max(1, Number(frequencyValue || 14))));
}
function bnplPaymentRowsHTML(total, count, firstDate, frequencyValue, scheduleMode="days"){
  const amounts = splitAmount(total, count);
  const first = parseDate(firstDate || todayISO());
  return amounts.map((amt, i)=>{
    const due = bnplPaymentDateForIndex(first, i, frequencyValue, scheduleMode);
    return `<div class="bnpl-payment-row">
      <label>Payment ${i+1} date<input class="bnpl-date" type="date" value="${due}"></label>
      <label>Amount<input class="bnpl-amount" type="number" step="0.01" value="${amt.toFixed(2)}"></label>
    </div>`;
  }).join("");
}


function creditCardUtilizationSummariesHTML(){
  const cards = activeDebts().filter(d => d.type === "Credit Card" && Number(d.limit || 0) > 0);
  if(!cards.length) return "";
  const owners = [...new Set(cards.map(d=>d.owner || "Unassigned"))].sort();
  const rows = owners.map(owner=>{
    const ownerCards = cards.filter(d=>(d.owner || "Unassigned") === owner);
    const limit = ownerCards.reduce((s,d)=>s+Number(d.limit || 0),0);
    const current = ownerCards.reduce((s,d)=>s+Math.max(0, debtAmountLeftNow(d)),0);
    const statement = ownerCards.reduce((s,d)=>s+Math.max(0, Number(d.statementBalance || 0)),0);
    const currentPct = limit ? Math.round((current / limit) * 100) : 0;
    const statementPct = limit ? Math.round((statement / limit) * 100) : 0;
    return `<div class="utilization-card">
      <div>
        <div class="row-title">${owner}</div>
        <div class="row-sub">${ownerCards.length} card${ownerCards.length === 1 ? "" : "s"} • limit ${money(limit)}</div>
        <button class="ghost tiny" onclick='event.stopPropagation(); openCreditUtilizationSimulator(${jsString(owner)})'>Simulate payoff</button>
      </div>
      <div><div class="label">Current util.</div><div class="amount ${currentPct <= 30 ? "good" : currentPct <= 50 ? "warn" : "bad"}">${currentPct}%</div><div class="row-sub">${money(current)} current</div></div>
      <div><div class="label">Statement util.</div><div class="amount ${statementPct <= 30 ? "good" : statementPct <= 50 ? "warn" : "bad"}">${statementPct}%</div><div class="row-sub">${money(statement)} statements</div></div>
    </div>`;
  }).join("");
  return `<section class="credit-util-summary">
    <div class="panel-head compact-head"><div><h3>Credit utilization</h3><p class="hint">By owner, using credit card limits, current balances, and statement balances.</p></div></div>
    <div class="utilization-grid">${rows}</div>
  </section>`;
}


function openCreditUtilizationSimulator(owner){
  const cards = activeDebts().filter(d => d.type === "Credit Card" && (d.owner || "Unassigned") === owner && Number(d.limit || 0) > 0);
  if(!cards.length){ alert(`No credit cards found for ${owner}.`); return; }
  simpleTitle.textContent = `${owner} credit utilization simulator`;
  simpleFields.innerHTML = `
    <p class="hint">Temporary what-if math only. Edit balances here to test payoff ideas; this will not save to your real card balances.</p>
    <div id="utilSimSummary" class="util-sim-summary"></div>
    <div class="stack">
      ${cards.map((d,i)=>{
        const current = Math.max(0, debtAmountLeftNow(d));
        const statement = Math.max(0, Number(d.statementBalance || 0));
        const limit = Number(d.limit || 0);
        return `<div class="card compact-card util-sim-card" data-limit="${limit}">
          <div class="panel-head compact-head">
            <div>
              <b>${d.emoji || "💳"} ${d.name}</b>
              <p class="hint">Limit ${money(limit)} • current ${money(current)} • statement ${money(statement)}</p>
            </div>
            <button type="button" class="ghost tiny" onclick="setUtilSimCardBalance(${i},0,0)">Pay off</button>
          </div>
          <div id="utilSimCardSummary${i}" class="util-sim-card-summary"></div>
          <div class="two-col">
            <label>Sim current balance<input id="utilSimCurrent${i}" class="util-sim-input" type="number" step="0.01" value="${current.toFixed(2)}"></label>
            <label>Sim statement balance<input id="utilSimStatement${i}" class="util-sim-input" type="number" step="0.01" value="${statement.toFixed(2)}"></label>
            <label>Payment amount<input id="utilSimPayment${i}" type="number" step="0.01" placeholder="0.00"></label>
            <label>&nbsp;<button type="button" class="ghost" onclick="applyUtilSimPayment(${i})">Apply payment to current</button></label>
            <label>Target current utilization %<input id="utilSimTargetPct${i}" class="util-sim-target" type="number" step="0.1" min="0" max="100" placeholder="30"></label>
            <label>&nbsp;<button type="button" class="ghost" onclick="applyUtilTargetPayment(${i})">Apply target payment</button></label>
          </div>
        </div>`;
      }).join("")}
    </div>`;
  simpleSubmit = ()=>{};
  simpleDelete = null;
  deleteSimpleBtn.style.display = "none";
  simpleModal.showModal();
  document.querySelectorAll(".util-sim-input").forEach(input=>input.addEventListener("input", updateUtilSimSummary));
  document.querySelectorAll(".util-sim-target").forEach(input=>input.addEventListener("input", updateUtilSimSummary));
  updateUtilSimSummary();
}

function setUtilSimCardBalance(index, current, statement){
  const cur = document.getElementById(`utilSimCurrent${index}`);
  const stmt = document.getElementById(`utilSimStatement${index}`);
  if(cur) cur.value = Number(current || 0).toFixed(2);
  if(stmt) stmt.value = Number(statement || 0).toFixed(2);
  updateUtilSimSummary();
}

function applyUtilSimPayment(index){
  const cur = document.getElementById(`utilSimCurrent${index}`);
  const pay = document.getElementById(`utilSimPayment${index}`);
  if(!cur || !pay) return;
  const next = Math.max(0, Number(cur.value || 0) - Number(pay.value || 0));
  cur.value = next.toFixed(2);
  pay.value = "";
  updateUtilSimSummary();
}

function utilTargetPaymentNeeded(index){
  const card = document.querySelectorAll(".util-sim-card")[index];
  const cur = document.getElementById(`utilSimCurrent${index}`);
  const target = document.getElementById(`utilSimTargetPct${index}`);
  if(!card || !cur || !target || target.value === "") return null;
  const limit = Number(card.dataset.limit || 0);
  const current = Math.max(0, Number(cur.value || 0));
  const targetPct = Math.max(0, Math.min(100, Number(target.value || 0)));
  const targetBalance = Math.max(0, limit * (targetPct / 100));
  return Math.max(0, current - targetBalance);
}
function applyUtilTargetPayment(index){
  const cur = document.getElementById(`utilSimCurrent${index}`);
  const needed = utilTargetPaymentNeeded(index);
  if(!cur || needed === null) return;
  cur.value = Math.max(0, Number(cur.value || 0) - needed).toFixed(2);
  updateUtilSimSummary();
}

function updateUtilSimSummary(){
  const cards = Array.from(document.querySelectorAll(".util-sim-card"));
  cards.forEach((card, i)=>{
    const limit = Number(card.dataset.limit || 0);
    const current = Math.max(0, Number(document.getElementById(`utilSimCurrent${i}`)?.value || 0));
    const statement = Math.max(0, Number(document.getElementById(`utilSimStatement${i}`)?.value || 0));
    const currentPct = limit ? (current / limit) * 100 : 0;
    const statementPct = limit ? (statement / limit) * 100 : 0;
    const cardSummary = document.getElementById(`utilSimCardSummary${i}`);
    const targetInput = document.getElementById(`utilSimTargetPct${i}`);
    const needed = utilTargetPaymentNeeded(i);
    const targetLine = needed === null ? "" : `<div class="util-sim-target-line"><span>Payment needed for ${Number(targetInput?.value || 0)}% current util.</span><b>${money(needed)}</b></div>`;
    if(cardSummary){
      cardSummary.innerHTML = `<div class="util-sim-mini-grid">
        <div><div class="label">Card current util.</div><b class="${currentPct <= 30 ? "good" : currentPct <= 50 ? "warn" : "bad"}">${Math.round(currentPct)}%</b><span>${money(current)} / ${money(limit)}</span></div>
        <div><div class="label">Card statement util.</div><b class="${statementPct <= 30 ? "good" : statementPct <= 50 ? "warn" : "bad"}">${Math.round(statementPct)}%</b><span>${money(statement)} / ${money(limit)}</span></div>
      </div>${targetLine}`;
    }
  });
  const limit = cards.reduce((s,card)=>s + Number(card.dataset.limit || 0), 0);
  const current = cards.reduce((s,_,i)=>s + Math.max(0, Number(document.getElementById(`utilSimCurrent${i}`)?.value || 0)), 0);
  const statement = cards.reduce((s,_,i)=>s + Math.max(0, Number(document.getElementById(`utilSimStatement${i}`)?.value || 0)), 0);
  const currentPct = limit ? (current / limit) * 100 : 0;
  const statementPct = limit ? (statement / limit) * 100 : 0;
  const el = document.getElementById("utilSimSummary");
  if(!el) return;
  el.innerHTML = `<div class="utilization-card sim-result">
    <div><div class="label">Total limit</div><div class="amount">${money(limit)}</div></div>
    <div><div class="label">Sim current util.</div><div class="amount ${currentPct <= 30 ? "good" : currentPct <= 50 ? "warn" : "bad"}">${Math.round(currentPct)}%</div><div class="row-sub">${money(current)} current</div></div>
    <div><div class="label">Sim statement util.</div><div class="amount ${statementPct <= 30 ? "good" : statementPct <= 50 ? "warn" : "bad"}">${Math.round(statementPct)}%</div><div class="row-sub">${money(statement)} statements</div></div>
  </div>`;
}

function archivedDebtSectionHTML(archived=orderedDebts(archivedDebts()), options={}){
  if(!archived.length) return "";
  const isOpen=options.open ?? debtOpenState.archivedDebtsOpen;
  return `<details class="debt-type-section archived-debt-section" ${isOpen ? "open" : ""} ontoggle="rememberArchivedDebtsOpen(this.open)">
    <summary class="debt-type-summary">
      <span class="debt-type-name">Archived debts</span>
      <span class="debt-type-total">${archived.length} account${archived.length===1?"":"s"} • ${isOpen ? "history preserved" : "click to view / restore"} <span aria-hidden="true">⌄</span></span>
    </summary>
    <div class="debt-type-body">
      <p class="hint">Archived debts are excluded from active totals, reminders, utilization, and new-payment pickers. Their historical transaction links are preserved.</p>
      <div class="debt-cards open">
        ${archived.map(d=>`<div class="debt-account-card tinted-card clickable debt-archived" data-archived-debt-id="${escapeAttr(d.id)}" style="--card-color:${d.color || "#8c6f4d"}; background:${hexToSoft(d.color || "#8c6f4d")}" onclick="openDebtDetail('${d.id}')">
          <div class="debt-card-main"><div class="row-title">📦 ${d.emoji || "💳"} ${d.name}</div><div class="row-sub">${d.company} • ${d.owner} • Archived${d.archivedAt ? ` ${String(d.archivedAt).slice(0,10)}` : ""}</div></div>
          <div class="debt-card-metric debt-card-current"><div class="label">Last/current balance</div><div class="amount">${money(debtAmountLeftNow(d))}</div><div class="row-sub">History remains linked</div></div>
          <div class="debt-card-status"><button type="button" class="ghost small" onclick="event.stopPropagation(); restoreDebt('${d.id}')">Restore</button></div>
          <span class="debt-row-chevron" aria-hidden="true">›</span>
        </div>`).join("")}
      </div>
    </div>
  </details>`;
}

function renderDebts(){
  const active=orderedDebts(activeDebts());
  const archived=orderedDebts(archivedDebts());
  const groupedType = groupBy(active, "type");
  const debtTools = `<details class="account-tools-disclosure">
    <summary><span><b>Debt tools</b><small>BNPL purchases and category-label maintenance.</small></span><span class="account-tools-chevron" aria-hidden="true">⌄</span></summary>
    <div class="account-tools-body"><button class="primary small" onclick="addBNPLPurchase()">+ BNPL purchase</button><button class="ghost small" onclick="editDebtTypes()">Edit debt category labels</button></div>
  </details>`;
  const activeSections=Object.entries(groupedType).map(([type,debts])=>{
    const typeTotal = debts.reduce((s,d)=>s+debtAmountLeftNow(d),0);
    const byCompany = groupBy(orderedDebts(debts), "company");
    const companies = Object.keys(byCompany);
    const allCompaniesOpen = companies.length > 0 && companies.every(company=>isDebtExpanded("openDebtCompanies", debtCompanyKey(type, company)));
    return `<details class="debt-type-section" ${isDebtExpanded("openDebtTypes", type) ? "open" : ""} ontoggle="rememberExpanded('openDebtTypes','${type}',this.open)">
      <summary class="debt-type-summary">
        <span class="debt-type-name">${debtTypeLabel(type)}</span>
        <span class="debt-type-summary-actions">
          <button class="ghost tiny debt-company-toggle" onclick="event.preventDefault(); event.stopPropagation(); ${allCompaniesOpen ? "collapseDebtTypeAccounts" : "expandDebtTypeAccounts"}('${type}')">${allCompaniesOpen ? "Collapse accounts" : "Expand accounts"}</button>
          <span class="debt-type-total">${money(typeTotal)} • ${debts.length} account${debts.length === 1 ? "" : "s"} <span aria-hidden="true">⌄</span></span>
        </span>
      </summary>
      <div class="debt-type-body">
        ${Object.entries(byCompany).map(([company,cards])=>`
          <div class="debt-company ${isDebtExpanded("openDebtCompanies", debtCompanyKey(type, company)) ? "open" : ""}" onclick="this.classList.toggle('open'); rememberExpanded('openDebtCompanies', debtCompanyKey('${type}', '${company.replaceAll("'", "\\'")}'), this.classList.contains('open'))">
            <strong>${company}</strong>
            <span>${money(cards.reduce((s,d)=>s+debtAmountLeftNow(d),0))} <span aria-hidden="true">⌄</span></span>
          </div>
          <div class="debt-cards ${isDebtExpanded("openDebtCompanies", debtCompanyKey(type, company)) ? "open" : ""}">
            ${orderedDebts(cards).map(d=>{
              const util = debtUtilization(d);
              const bal = debtAmountLeftNow(d);
              const displayStatus = debtDisplayPaymentStatus(d);
              const statusClass = debtPaymentStatusClass(displayStatus);
              return `<div class="debt-account-card tinted-card clickable ${d.frozenLocked ? "debt-frozen" : ""}" draggable="true" data-id="${d.id}" style="--card-color:${d.color || "#8c6f4d"}; background:${hexToSoft(d.color || "#8c6f4d")}" onclick="openDebtDetail('${d.id}')">
                <div class="debt-card-main">
                  <div class="row-title">${d.frozenLocked ? "🔒 " : ""}${d.emoji || "💳"} ${d.name}</div>
                  <div class="row-sub">${d.owner} • ${debtFrozenText(d)}${d.apr ? ` • ${d.apr}% APR` : ""}</div>
                </div>
                <div class="debt-card-metric debt-card-current">
                  <div class="label">Current</div>
                  <div class="amount bad">${money(bal)}</div>
                  <div class="row-sub">${debtStatementLine(d)}</div>
                  ${debtNextStatementText(d) ? `<div class="row-sub">${debtNextStatementText(d)}</div>` : (debtAfterPaymentText(d) ? `<div class="row-sub">${debtAfterPaymentText(d)}</div>` : "")}
                </div>
                <div class="debt-card-metric debt-card-credit">
                  <div class="label">Credit line</div>
                  <div class="row-sub">${debtCreditLineText(d)}</div>
                  ${d.limit && !isBNPLDebt(d) && !isMedicalDebt(d) && !isLoanDebt(d) ? `<div class="row-sub">${debtCreditLineSubText(d, bal, util)}</div>` : (util !== null ? `<div class="row-sub">${util}% used</div>` : "")}
                </div>
                <div class="debt-card-metric debt-card-due">
                  <div class="label">Due / Payment</div>
                  <div class="row-sub">${debtDueText(d)}</div>
                  <div class="row-sub">${debtMonthlyPaymentText(d)}</div>
                </div>
                <div class="debt-card-status">
                  <div class="label">Status</div>
                  <div class="debt-status-pill ${statusClass}">${debtPaymentStatusLabel(displayStatus)}</div>
                </div>
                <span class="debt-row-chevron" aria-hidden="true">›</span>
              </div>`;
            }).join("")}
          </div>`).join("")}
      </div>
    </details>`;
  }).join("");
  const archivedSection=archivedDebtSectionHTML(archived);
  document.getElementById("debtGroups").innerHTML = creditCardUtilizationSummariesHTML() + debtTools + activeSections + archivedSection;
  setupReorder(".debt-account-card[data-id]", "debt");
}

window.openDebtDetail = (id)=>{ selectedDebtId=id; setView("debtDetail"); };

function bnplPaymentTransactions(debtId, untilISO="2999-12-31"){
  return visibleTransactionsForDebt(debtId, untilISO)
    .filter(tx => tx.linkedDebtId === debtId && tx.type === "transfer")
    .sort((a,b)=>a.date.localeCompare(b.date));
}
function bnplRemainingBalance(debtId, untilISO="2999-12-31"){
  const payments = bnplPaymentTransactions(debtId, untilISO);
  // If a BNPL account has no linked installment schedule yet, fall back to the
  // saved Remaining Balance instead of reporting $0. Once a schedule exists,
  // the schedule is authoritative; an all-cleared schedule correctly returns $0.
  if(!payments.length){
    const d = debtById(debtId);
    return Math.max(0, debtCurrentSeed(d));
  }
  return payments
    .filter(tx => tx.status !== "cleared")
    .reduce((sum,tx)=>sum + Number(tx.amount || 0),0);
}
function bnplOriginalPurchaseAmount(debtId, untilISO="2999-12-31"){
  const d = debtById(debtId);
  const paymentTotal = bnplPaymentTransactions(debtId, untilISO)
    .reduce((sum,tx)=>sum + Number(tx.amount || 0),0);

  // The saved starting/original balance is the best record of the original
  // purchase. The payment schedule may contain only the remaining installments
  // when an older/orphan BNPL account has its schedule rebuilt later.
  return debtStartingBalance(d) || Number(d?.statementBalance || 0) || paymentTotal || Number(d?.limit || 0) || Number(d?.balance || 0);
}
function bnplPaidSoFar(debtId, untilISO="2999-12-31"){
  const clearedPayments = bnplPaymentTransactions(debtId, untilISO)
    .filter(tx => tx.status === "cleared")
    .reduce((sum,tx)=>sum + Number(tx.amount || 0),0);
  const original = bnplOriginalPurchaseAmount(debtId, untilISO);
  const remaining = bnplRemainingBalance(debtId, untilISO);
  const inferredPaid = original > remaining ? original - remaining : 0;
  return Math.max(0, clearedPayments, inferredPaid);
}
function bnplNextPayment(debtId){
  const now = todayISO();
  return bnplPaymentTransactions(debtId, toISO(addMonths(new Date(), 24)))
    .filter(tx => tx.status !== "cleared" && tx.date >= now)
    .sort((a,b)=>a.date.localeCompare(b.date))[0] || null;
}
function bnplProgressText(debtId){
  const payments = bnplPaymentTransactions(debtId, toISO(addMonths(new Date(), 24)));
  if(!payments.length) return "No installments found";
  const paid = payments.filter(tx=>tx.status === "cleared").length;
  return `${paid} of ${payments.length} paid`;
}
function medicalPaymentTransactions(debtId, untilISO="2999-12-31"){
  return visibleTransactionsForDebt(debtId, untilISO)
    .filter(tx => tx.linkedDebtId === debtId && tx.type === "transfer")
    .sort((a,b)=>a.date.localeCompare(b.date));
}
function medicalPaidSoFar(d, untilISO="2999-12-31"){
  const starting = debtStartingBalance(d);
  const current = debtAmountLeftNow(d);
  return starting ? Math.max(0, starting - current) : 0;
}
function medicalNextPayment(d){
  const now = todayISO();
  const nextTx = medicalPaymentTransactions(d.id, toISO(addMonths(new Date(), 24)))
    .filter(tx => tx.status !== "cleared" && tx.date >= now)
    .sort((a,b)=>a.date.localeCompare(b.date))[0];
  if(nextTx) return nextTx;
  if(d?.dueDate && Number(d.minDue || 0)){
    return {date:d.dueDate, amount:debtMonthlyPaymentAmount(d), title:`${d.name || "Medical"} payment`, status:d.paymentStatus || "not-set"};
  }
  return null;
}
function medicalPaymentPlanMetricsHTML(d, currentBal){
  const starting = debtStartingBalance(d);
  const paid = medicalPaidSoFar(d, toISO(addMonths(new Date(), 24)));
  const paidPct = starting ? Math.round((Math.min(starting, paid) / starting) * 100) : 0;
  const next = medicalNextPayment(d);
  return `
    <div class="debt-metrics medical-metrics">
      <div class="card mini"><p class="eyebrow">Current balance</p><div class="value">${money(currentBal)}</div><p class="sub">amount left now</p></div>
      <div class="card mini"><p class="eyebrow">Starting balance</p><div class="value">${money(starting)}</div><p class="sub">original/payment-plan amount</p></div>
      <div class="card mini"><p class="eyebrow">Paid so far</p><div class="value">${money(paid)}</div><p class="sub">${starting ? `${paidPct}% paid` : "tracked from payments"}</p></div>
      <div class="card mini"><p class="eyebrow">Monthly payment</p><div class="value">${debtMonthlyPaymentText(d)}</div><p class="sub">${debtMonthlyPaymentSubText(d)}</p></div>
      ${debtEstimatedPayoffCardHTML(d)}
      <div class="card mini"><p class="eyebrow">Plan type</p><div class="debt-status-pill ${debtPaymentStatusClass(d.paymentStatus)}">${debtPaymentStatusLabel(d.paymentStatus)}</div><p class="sub">Interest-free payment plan</p></div>
    </div>`;
}

function bnplDetailMetricsHTML(d){
  const horizon = toISO(addMonths(new Date(), 24));
  const payments = bnplPaymentTransactions(d.id, horizon);
  const hasSchedule = payments.length > 0;
  const original = bnplOriginalPurchaseAmount(d.id, horizon);
  const paid = bnplPaidSoFar(d.id, horizon);
  const remaining = bnplRemainingBalance(d.id, horizon);
  const next = bnplNextPayment(d.id);
  const progress = original ? Math.round((paid / original) * 100) : 0;

  return `
    <div class="debt-metrics bnpl-metrics">
      <div class="card mini"><p class="eyebrow">Remaining balance</p><div class="value">${money(remaining)}</div><p class="sub">${hasSchedule ? "uncleared installments left" : "saved balance • schedule not entered"}</p></div>
      <div class="card mini"><p class="eyebrow">Original purchase</p><div class="value">${money(original)}</div><p class="sub">original installment amount</p></div>
      <div class="card mini"><p class="eyebrow">Paid so far</p><div class="value">${money(paid)}</div><p class="sub">${hasSchedule ? bnplProgressText(d.id) : "inferred from saved balance"}${original ? ` • ${progress}%` : ""}</p></div>
      <div class="card mini"><p class="eyebrow">Next due</p><div class="value">${next ? money(next.amount) : "—"}</div><p class="sub">${next ? next.date : (hasSchedule ? "No upcoming payment" : "Add installment schedule")}</p></div>
      ${debtEstimatedPayoffCardHTML(d)}
      <div class="card mini"><p class="eyebrow">Installment status</p><div class="debt-status-pill ${debtPaymentStatusClass(debtDisplayPaymentStatus(d))}">${debtPaymentStatusLabel(debtDisplayPaymentStatus(d))}</div><p class="sub">${next ? `Next: ${next.title}` : (hasSchedule ? "All planned payments cleared" : "No installment schedule entered")}</p></div>
    </div>`;
}
function debtDetailMetricsHTML(d, currentBal, util){
  if(isBNPLDebt(d)) return bnplDetailMetricsHTML(d);
  if(isMedicalDebt(d)) return medicalPaymentPlanMetricsHTML(d, currentBal);
  if(isLoanDebt(d)){
    const starting = debtStartingBalance(d);
    const paidPct = starting ? Math.round((Math.max(0, starting-currentBal)/starting)*100) : 0;
    return `
    <div class="debt-metrics">
      <div class="card mini"><p class="eyebrow">Current balance</p><div class="value">${money(currentBal)}</div><p class="sub">amount left now</p></div>
      <div class="card mini"><p class="eyebrow">Starting balance</p><div class="value">${money(starting)}</div><p class="sub">${starting ? `${paidPct}% paid` : "original balance"}</p></div>
      <div class="card mini"><p class="eyebrow">Monthly payment</p><div class="value">${debtMonthlyPaymentText(d)}</div><p class="sub">${debtMonthlyPaymentSubText(d)}</p></div>
      ${debtEstimatedPayoffCardHTML(d)}
      <div class="card mini"><p class="eyebrow">APR</p><div class="value">${Number(d.apr || 0).toFixed(2)}%</div><p class="sub">${Number(d.apr || 0) ? "interest-bearing loan" : "no interest set"}</p></div>
      <div class="card mini"><p class="eyebrow">Forecast split</p><div class="value">${loanForecastSettings(d) ? "On" : "Off"}</div><p class="sub">${loanForecastSummaryText(d)}</p></div>
      <div class="card mini"><p class="eyebrow">Payment status</p><div class="debt-status-pill ${debtPaymentStatusClass(d.paymentStatus)}">${debtPaymentStatusLabel(d.paymentStatus)}</div><p class="sub">Extra: ${money(Number(d.manualExtra || 0))}</p></div>
    </div>`;
  }

  return `
    <div class="debt-metrics">
      <div class="card mini"><p class="eyebrow">Current balance</p><div class="value">${money(currentBal)}</div></div>
      <div class="card mini"><p class="eyebrow">Statement balance</p><div class="value">${debtStatementBalanceText(d)}</div><p class="sub">${d.statementDate ? `Statement ${d.statementDate}` : "Statement date not set"}</p>${debtAfterPaymentText(d) ? `<p class="sub">${debtAfterPaymentText(d)}${debtUtilAfterPaymentText(d) ? ` • ${debtUtilAfterPaymentText(d)}` : ""}</p>` : ""}</div>
      <div class="card mini"><p class="eyebrow">Credit line</p><div class="value">${d.limit ? money(Number(d.limit)) : "—"}</div><p class="sub">${debtCreditLineSubText(d, currentBal, util)}</p></div>
      <div class="card mini"><p class="eyebrow">Monthly payment</p><div class="value">${debtMonthlyPaymentText(d)}</div><p class="sub">${debtMonthlyPaymentSubText(d)}</p></div>
      ${debtEstimatedPayoffCardHTML(d)}
      <div class="card mini"><p class="eyebrow">Payment status</p><div class="debt-status-pill ${debtPaymentStatusClass(debtDisplayPaymentStatus(d))}">${debtPaymentStatusLabel(debtDisplayPaymentStatus(d))}</div><p class="sub">Automatic from statement + payment schedule</p></div>
    </div>`;
}


function openLoanBalanceAdjustment(debtId){
  const d = debtById(debtId);
  if(!d || !isLoanDebt(d)){ alert("Balance adjustments are for loan accounts."); return; }
  const current = debtAmountLeftNow(d);
  simpleTitle.textContent = "Adjust loan balance";
  simpleFields.innerHTML = `
    <p class="hint">Use this when your lender shows a different balance because of interest, fees, or corrections. This creates a non-cash adjustment so your bank history stays clean.</p>
    <div class="two-col">
      <label>Lender balance now<input id="loanAdjustBalance" type="number" step="0.01" value="${current.toFixed(2)}" required></label>
      <label>Adjustment date<input id="loanAdjustDate" type="date" value="${todayISO()}"></label>
    </div>
    <label>Notes<textarea id="loanAdjustNotes" rows="3" placeholder="Statement balance, interest/fee correction, lender app balance, etc."></textarea></label>
    <p class="hint" id="loanAdjustPreview">Current app balance: ${money(current)}</p>
  `;
  setTimeout(()=>{
    const input = document.getElementById("loanAdjustBalance");
    const preview = document.getElementById("loanAdjustPreview");
    const update = ()=>{
      const target = Number(input?.value || current);
      const diff = target - current;
      if(preview) preview.textContent = `Current app balance: ${money(current)} • adjustment: ${diff >= 0 ? "+" : ""}${money(diff)} • new balance: ${money(target)}`;
    };
    input?.addEventListener("input", update);
    update();
  },0);
  simpleSubmit = ()=>{
    const target = Number(document.getElementById("loanAdjustBalance")?.value || current);
    const diff = Number((target - current).toFixed(2));
    if(Math.abs(diff) < 0.005){ alert("No adjustment needed — the balances already match."); return; }
    data.transactions.push({
      id: uid(),
      title: `Balance adjustment - ${d.name}`,
      amount: Math.abs(diff),
      date: document.getElementById("loanAdjustDate")?.value || todayISO(),
      type: "debt-adjustment",
      status: "cleared",
      accountId: "",
      debtAccountId: "",
      categoryId: "loan-payment",
      transferToAccountId: "",
      linkedDebtId: d.id,
      loanPrincipalAmount: "",
      loanInterestAmount: "",
      loanFeeAmount: "",
      loanBalanceAdjustment: diff,
      recurrence: {type:"none", interval:1, weekendHandling:"none"},
      repeat: false,
      notes: document.getElementById("loanAdjustNotes")?.value || `Adjusted to lender balance ${money(target)}.`,
      dateOverrides: {}
    });
  };
  simpleDelete = null;
  deleteSimpleBtn.style.display = "none";
  simpleModal.showModal();
}
window.openLoanBalanceAdjustment = openLoanBalanceAdjustment;

function renderDebtDetail(){
  const d = debtById(selectedDebtId);
  if(!d){ setView("accounts"); return; }
  const throughISO = ledgerProjectionEndISO();
  const txs = visibleTransactionsForDebt(d.id, throughISO).sort((a,b)=>b.date.localeCompare(a.date));
  const currentBal = debtAmountLeftNow(d);
  const util = debtUtilization(d);

  document.getElementById("debtDetailContent").innerHTML = `
    <div class="detail-head compact-detail-head">
      <div class="compact-account-context">
        <button class="ghost small" onclick="setView('accounts')">← Back</button>
        <div>
          <h3><span class="visual-dot" style="background:${d.color || "#8c6f4d"}"></span>${d.emoji || "💳"} ${d.company} • ${d.name}</h3>
          <p class="hint">${d.type} • ${d.owner} • ${debtFrozenText(d)}${d.apr ? ` • ${d.apr}% APR` : ""}${isDebtArchived(d) && d.archivedAt ? ` • archived ${String(d.archivedAt).slice(0,10)}` : ""}</p>
        </div>
      </div>
      <div class="detail-actions detail-actions-v245">
        ${isDebtArchived(d) ? `<button class="primary" onclick="restoreDebt('${d.id}')">Restore debt</button>` : `<button class="primary" onclick="openTransaction(null,{debtAccountId:'${d.id}', type:'expense'})">+ Card/Klarna spend</button><button class="ghost" onclick="openTransaction(null,{linkedDebtId:'${d.id}', type:'transfer'})">+ Payment</button>`}
        <details class="detail-more-actions">
          <summary class="ghost">More</summary>
          <div class="detail-more-menu">
            <button class="ghost" onclick="simpleDebt('${d.id}'); this.closest('details').removeAttribute('open')">Edit debt</button>
            ${isDebtArchived(d) ? `<button class="danger ghost" onclick="permanentlyDeleteDebt('${d.id}'); this.closest('details').removeAttribute('open')">Permanently delete…</button>` : `<button class="ghost" onclick="quickDebtDue('${d.id}'); this.closest('details').removeAttribute('open')">Update due/min</button>${isLoanDebt(d) ? `<button class="ghost" onclick="openLoanBalanceAdjustment('${d.id}'); this.closest('details').removeAttribute('open')">Adjust balance</button>` : ""}${Number(debtMonthlyPaymentAmount(d) || 0) && d.dueDate ? `<button class="ghost" onclick="createDebtMinPayment('${d.id}'); this.closest('details').removeAttribute('open')">Plan payment</button>` : ""}`}
          </div>
        </details>
      </div>
    </div>

    <section class="panel">
      ${isDebtArchived(d) ? `<p class="hint"><b>Archived debt history.</b> This account is excluded from active totals/reminders, but its saved transactions remain linked and visible below.</p>` : ""}
      ${debtDetailMetricsHTML(d, currentBal, util)}
      ${d.notes ? `<div class="notes debt-notes"><b>Notes:</b> ${d.notes}</div>` : ""}
    </section>

    <section class="panel ledger-panel">
      <div class="panel-head ledger-panel-head">
        <div><h3>Transactions</h3><span class="hint">${filteredLedgerTransactions(txs).length} shown of ${txs.length}</span></div>
        <button type="button" class="ghost small" onclick="toggleLedgerFilters()">${ledgerFiltersOpen ? "Hide filters" : "Filters"}</button>
      </div>
      ${ledgerFiltersOpen ? renderTransactionFilters({projectionEnd:throughISO}) : ""}
      ${ledgerDateRangeSummary(throughISO) ? `<p class="hint ledger-projection-hint">${ledgerDateRangeSummary(throughISO)}</p>` : ""}
      ${renderLedger(filteredLedgerTransactions(txs))}
    </section>`;
  attachTransactionContextMenus();
}


function templateKey(title){
  return String(title || "").trim().toLowerCase();
}
function txTypeLabel(type){
  return ({expense:"Expense", income:"Income", paycheck:"Paycheck", transfer:"Transfer / Payment"})[type] || String(type || "Transaction");
}
const DEFAULT_TEMPLATE_FIELDS = {
  title:true,
  categoryId:true,
  spendingBucketId:false,
  notes:true,
  type:false,
  status:false,
  accountId:false,
  debtAccountId:false,
  transferToAccountId:false,
  linkedDebtId:false
};
const AUTO_TEMPLATE_FIELDS = {
  ...DEFAULT_TEMPLATE_FIELDS,
  // The spending bucket is a per-transaction choice, not a new learned shortcut.
  spendingBucketId:false,
  notes:false
};
const TEMPLATE_FIELD_LABELS = {
  title:"title",
  categoryId:"category",
  spendingBucketId:"spending bucket",
  notes:"notes",
  type:"type",
  status:"status",
  accountId:"cash account",
  debtAccountId:"card/debt used",
  transferToAccountId:"cash transfer-to",
  linkedDebtId:"payment debt"
};
function normalizeTemplateFields(fields){
  return {...DEFAULT_TEMPLATE_FIELDS, ...(fields || {}), title:true};
}
function boolFromCSV(value, fallback=false){
  if(value === undefined || value === null || value === "") return fallback;
  const v = String(value).trim().toLowerCase();
  return ["1","true","yes","y","on","checked"].includes(v);
}
function templateSavedFieldNames(t){
  const fields = normalizeTemplateFields(t?.fields);
  return Object.keys(TEMPLATE_FIELD_LABELS).filter(key=>fields[key]).map(key=>TEMPLATE_FIELD_LABELS[key]);
}
function templateFieldSummary(t){
  // Category is the normal/core part of every shortcut and is already shown
  // by the generated option label, so only call out extra autofill behavior.
  const names = templateSavedFieldNames(t).filter(name=>!['title','category','spending bucket'].includes(name));
  return names.length ? `Applies ${names.join(", ")}` : "";
}
function templateGeneratedVariantLabel(t){
  const cat = categoryById(t.categoryId || "unassigned");
  const bits = [];
  if(normalizeTemplateFields(t.fields).categoryId) bits.push(`${cat.emoji} ${cat.name}`);
  if(normalizeTemplateFields(t.fields).spendingBucketId && t.spendingBucketId) bits.push(spendingBucketLabel(t.spendingBucketId, ""));
  if(normalizeTemplateFields(t.fields).type && t.type) bits.push(txTypeLabel(t.type));
  if(normalizeTemplateFields(t.fields).accountId && t.accountId) bits.push(accountById(t.accountId)?.name || "cash account");
  if(normalizeTemplateFields(t.fields).debtAccountId && t.debtAccountId) bits.push(debtById(t.debtAccountId)?.name || "card/debt");
  if(normalizeTemplateFields(t.fields).transferToAccountId && t.transferToAccountId) bits.push(`to ${accountById(t.transferToAccountId)?.name || "cash"}`);
  if(normalizeTemplateFields(t.fields).linkedDebtId && t.linkedDebtId) bits.push(`pay ${debtById(t.linkedDebtId)?.name || "debt"}`);
  return bits.join(" • ") || templateFieldSummary(t);
}
function templateVariantLabel(t){
  return String(t?.variantLabel || "").trim() || templateGeneratedVariantLabel(t);
}
function normalizeTransactionTemplate(t, {legacySafe=true}={}){
  const baseFields = legacySafe && !t?.fields
    ? {...DEFAULT_TEMPLATE_FIELDS}
    : normalizeTemplateFields(t?.fields);
  return {
    id: t?.id || uid(),
    title: String(t?.title || "").trim(),
    variantLabel: String(t?.variantLabel || "").trim(),
    type: t?.type || "expense",
    status: t?.status || "planned",
    categoryId: t?.categoryId || "unassigned",
    spendingBucketId: normalizedSpendingBucketId(t?.spendingBucketId),
    accountId: t?.accountId || "",
    debtAccountId: t?.debtAccountId || "",
    transferToAccountId: t?.transferToAccountId || "",
    linkedDebtId: t?.linkedDebtId || "",
    notes: t?.notes || "",
    fields: normalizeTemplateFields(baseFields),
    isDefault: !!t?.isDefault,
    archived: !!t?.archived,
    source: t?.source || (t?.autoCreated ? "auto" : "legacy"),
    createdAt: t?.createdAt || ""
  };
}
function templateSignature(t){
  const n = normalizeTransactionTemplate(t, {legacySafe:false});
  const f = normalizeTemplateFields(n.fields);
  return JSON.stringify({
    title: templateKey(n.title),
    categoryId: f.categoryId ? n.categoryId : "",
    spendingBucketId: f.spendingBucketId ? n.spendingBucketId : "",
    notes: f.notes ? n.notes : "",
    type: f.type ? n.type : "",
    status: f.status ? n.status : "",
    accountId: f.accountId ? n.accountId : "",
    debtAccountId: f.debtAccountId ? n.debtAccountId : "",
    transferToAccountId: f.transferToAccountId ? n.transferToAccountId : "",
    linkedDebtId: f.linkedDebtId ? n.linkedDebtId : "",
    fields: f
  });
}
// Treat legacy auto-learned variants that differ only by bucket as the same
// shortcut without deleting or rewriting the user's saved template library.
// Manual/legacy custom templates keep all of their explicitly selected fields.
function learnedTemplateSignature(t){
  if(t?.source !== "auto") return templateSignature(t);
  const fields = {...normalizeTemplateFields(t.fields), spendingBucketId:false};
  return templateSignature({...t, spendingBucketId:"", fields});
}
function templateMatchesTransaction(t, tx){
  if(!t || !tx || templateKey(t.title) !== templateKey(tx.title)) return false;
  const f = normalizeTemplateFields(t.fields);
  if(f.categoryId && String(t.categoryId || "") !== String(tx.categoryId || "")) return false;
  if(f.spendingBucketId && String(t.spendingBucketId || "") !== String(effectiveTransactionSpendingBucketId(tx) || "")) return false;
  if(f.notes && String(t.notes || "").trim() && String(t.notes || "").trim() !== String(tx.notes || "").trim()) return false;
  if(f.type && String(t.type || "") !== String(tx.type || "")) return false;
  if(f.status && String(t.status || "") !== String(tx.status || "")) return false;
  if(f.accountId && String(t.accountId || "") !== String(tx.accountId || "")) return false;
  if(f.debtAccountId && String(t.debtAccountId || "") !== String(tx.debtAccountId || "")) return false;
  if(f.transferToAccountId && String(t.transferToAccountId || "") !== String(tx.transferToAccountId || "")) return false;
  if(f.linkedDebtId && String(t.linkedDebtId || "") !== String(tx.linkedDebtId || "")) return false;
  return true;
}
function templateUsageStatsForTransactions(t, txs=[]){
  const matches = (txs || []).filter(tx=>templateMatchesTransaction(t, tx));
  const dates = matches.map(tx=>String(tx.date || "")).filter(Boolean).sort();
  return {
    count: matches.length,
    lastDate: dates.at(-1) || "",
    planned: matches.filter(tx=>tx.status === "planned").length,
    cleared: matches.filter(tx=>tx.status === "cleared").length
  };
}
function templateUsageStats(t){
  return templateUsageStatsForTransactions(t, data.transactions || []);
}
function templateLearnedState(t, txs=null){
  const normalized=normalizeTransactionTemplate(t,{legacySafe:false});
  const usage=txs ? templateUsageStatsForTransactions(normalized,txs) : templateUsageStats(normalized);
  if(normalized.source!=="auto") return {state:"custom",usage,suspicious:false};
  const title=String(normalized.title||"").trim();
  const suspicious=!title || /^\d{1,3}$/.test(title) || title.length<=2;
  if(suspicious) return {state:"junk",usage,suspicious:true};
  if(usage.count<=1) return {state:"dormant",usage,suspicious:false};
  return {state:"useful",usage,suspicious:false};
}
function templateLearnedStateLabel(t, txs=null){
  const info=templateLearnedState(t,txs);
  return ({useful:"Useful learned",dormant:"Dormant learned",junk:"Junk candidate",custom:"Custom"})[info.state] || "Template";
}
function templateSuggestionEligible(t, query){
  if(!t || t.archived) return false;
  const info=templateLearnedState(t);
  if(info.state==="custom" || info.state==="useful") return true;
  if(info.state==="junk") return false;
  // A one-use learned shortcut stays quiet during broad/partial autocomplete, but
  // appears once the user types that exact merchant/title again. Saving that
  // repeat promotes it naturally because its usage count becomes 2+.
  return templateKey(t.title)===templateKey(query);
}
function templateLibraryVisible(t){
  if(!t || t.archived) return false;
  const state=templateLearnedState(t).state;
  return state==="custom" || state==="useful";
}
function templateLastUsedLabel(date){
  if(!date) return "Never used";
  try{return `Last ${parseDate(date).toLocaleDateString(undefined,{month:"short",day:"numeric",year:"numeric"})}`;}
  catch(err){return `Last ${date}`;}
}
function normalizeTransactionTemplates(){
  data.settings ||= {};
  const seenIds = new Set();
  data.settings.transactionTemplates = (data.settings.transactionTemplates || [])
    .map(t=>normalizeTransactionTemplate(t))
    .filter(t=>{
      if(!t.title) return false;
      if(seenIds.has(t.id)) t.id = uid();
      seenIds.add(t.id);
      return true;
    });
  const families = new Map();
  data.settings.transactionTemplates.forEach(t=>{
    const key = templateKey(t.title);
    if(!families.has(key)) families.set(key, []);
    families.get(key).push(t);
  });
  families.forEach(items=>{
    const active = items.filter(t=>!t.archived);
    if(!active.length) return;
    const defaults = active.filter(t=>t.isDefault);
    if(defaults.length > 1) defaults.slice(1).forEach(t=>t.isDefault=false);
    if(!defaults.length){
      const best = [...active].sort((a,b)=>templateUsageStats(b).count-templateUsageStats(a).count || templateVariantLabel(a).localeCompare(templateVariantLabel(b)))[0];
      if(best) best.isDefault = true;
    }
  });
  data.settings.transactionTemplates.sort((a,b)=>String(a.title || "").localeCompare(String(b.title || "")) || Number(b.isDefault)-Number(a.isDefault) || templateVariantLabel(a).localeCompare(templateVariantLabel(b)));
  return data.settings.transactionTemplates;
}
function transactionTemplateFamilies({includeArchived=true, templates=null}={}){
  const source = (templates || normalizeTransactionTemplates()).filter(t=>includeArchived || !t.archived);
  const map = new Map();
  source.forEach(t=>{
    const key = templateKey(t.title);
    if(!map.has(key)) map.set(key,{key,title:t.title,templates:[]});
    map.get(key).templates.push(t);
  });
  return [...map.values()].sort((a,b)=>a.title.localeCompare(b.title));
}
function cleanTemplateFromTx(tx){
  // Auto-saved shortcuts remember title + category only. Spending buckets and
  // routing are always choices for the current transaction, not new variants.
  return normalizeTransactionTemplate({
    id: tx.templateId || uid(),
    title: String(tx.title || "").trim(),
    type: tx.type || "expense",
    status: tx.status || "planned",
    categoryId: tx.categoryId || "unassigned",
    spendingBucketId: "",
    accountId: tx.accountId || "",
    debtAccountId: tx.debtAccountId || "",
    transferToAccountId: tx.transferToAccountId || "",
    linkedDebtId: tx.linkedDebtId || "",
    notes: "",
    fields: {...AUTO_TEMPLATE_FIELDS},
    source:"auto",
    createdAt:new Date().toISOString()
  }, {legacySafe:false});
}
function transactionCanBecomeTemplate(tx){
  if(!tx || !tx.title || !String(tx.title).trim()) return false;
  // Recurring schedules belong to Bills. Their generated/edited occurrences
  // should not create another template variant every time they are saved.
  return !(isRecurring(tx) || tx.wasRecurringOccurrence || tx.recurringSourceId || tx.recurrenceSourceId);
}
function hasActiveTransactionTemplateFamily(title){
  const key = templateKey(title);
  if(!key) return false;
  data.settings ||= {};
  normalizeTransactionTemplates();
  return (data.settings.transactionTemplates || []).some(t=>!t.archived && templateKey(t.title) === key);
}
function rememberTransactionTemplate(tx){
  if(!transactionCanBecomeTemplate(tx)) return;
  data.settings ||= {};
  normalizeTransactionTemplates();

  const tpl = cleanTemplateFromTx(tx);
  const sig = templateSignature(tpl);
  const existing = data.settings.transactionTemplates.find(t =>
    templateSignature(t) === sig || (t.source === "auto" && learnedTemplateSignature(t) === sig)
  );
  if(existing){
    // Respect a deliberate archive. Auto-learning may refresh an active learned
    // shortcut, but it must not silently resurrect one the user archived.
    if(existing.source === "auto" && !existing.archived) Object.assign(existing, {...tpl, id:existing.id, isDefault:existing.isDefault, archived:false, createdAt:existing.createdAt || tpl.createdAt});
  } else {
    const familyExists = data.settings.transactionTemplates.some(t=>templateKey(t.title)===templateKey(tpl.title) && !t.archived);
    tpl.isDefault = !familyExists;
    data.settings.transactionTemplates.push(tpl);
  }
  normalizeTransactionTemplates();
}
function templateContextScore(t){
  let score = t.isDefault ? 100 : 0;
  const f = normalizeTemplateFields(t.fields);
  const current = {
    categoryId:document.getElementById("txCategory")?.value || "",
    spendingBucketId:document.getElementById("txSpendingBucket")?.value || "",
    type:document.getElementById("txType")?.value || "",
    status:document.getElementById("txStatus")?.value || "",
    accountId:document.getElementById("txAccount")?.value || "",
    debtAccountId:document.getElementById("txDebtAccount")?.value || "",
    transferToAccountId:document.getElementById("txTransferTo")?.value || "",
    linkedDebtId:document.getElementById("txDebt")?.value || ""
  };
  if(f.accountId && t.accountId && current.accountId === t.accountId) score += 45;
  if(f.debtAccountId && t.debtAccountId && current.debtAccountId === t.debtAccountId) score += 45;
  if(f.transferToAccountId && t.transferToAccountId && current.transferToAccountId === t.transferToAccountId) score += 35;
  if(f.linkedDebtId && t.linkedDebtId && current.linkedDebtId === t.linkedDebtId) score += 35;
  if(f.type && current.type === t.type) score += 20;
  if(f.categoryId && current.categoryId === t.categoryId) score += 10;
  if(f.spendingBucketId && current.spendingBucketId === t.spendingBucketId) score += 18;
  score += Math.min(20, templateUsageStats(t).count);
  return score;
}
function matchingTransactionTemplates(query){
  const q = templateKey(query);
  if(!q) return [];
  return normalizeTransactionTemplates()
    .filter(t => !t.archived && templateKey(t.title).includes(q) && templateSuggestionEligible(t,q))
    .sort((a,b)=>{
      const aKey=templateKey(a.title), bKey=templateKey(b.title);
      const aExact=aKey===q?2:aKey.startsWith(q)?1:0;
      const bExact=bKey===q?2:bKey.startsWith(q)?1:0;
      return bExact-aExact || templateContextScore(b)-templateContextScore(a) || a.title.localeCompare(b.title) || templateVariantLabel(a).localeCompare(templateVariantLabel(b));
    });
}
function matchingTransactionTemplateFamilies(query){
  const q = templateKey(query);
  if(!q) return [];
  const matches = matchingTransactionTemplates(query);
  // Prefer a manually authored shortcut over a redundant learned one. Legacy
  // learned bucket variants remain in backups/manager, but only one suggestion
  // is shown for the same merchant/category behavior.
  const seen = new Set();
  const uniqueMatches = [...matches].sort((a,b)=>Number(a.source === "auto")-Number(b.source === "auto") || Number(b.isDefault)-Number(a.isDefault)).filter(t=>{
    const sig = learnedTemplateSignature(t);
    if(seen.has(sig)) return false;
    seen.add(sig);
    return true;
  });
  const families = transactionTemplateFamilies({includeArchived:false,templates:uniqueMatches});
  families.forEach(family=>family.templates.sort((a,b)=>templateContextScore(b)-templateContextScore(a) || Number(b.isDefault)-Number(a.isDefault) || templateVariantLabel(a).localeCompare(templateVariantLabel(b))));
  return families.sort((a,b)=>{
    const aKey=templateKey(a.title), bKey=templateKey(b.title);
    const aExact=aKey===q?2:aKey.startsWith(q)?1:0;
    const bExact=bKey===q?2:bKey.startsWith(q)?1:0;
    return bExact-aExact || templateContextScore(b.templates[0])-templateContextScore(a.templates[0]) || a.title.localeCompare(b.title);
  }).slice(0,8);
}
function applyTransactionTemplate(templateId){
  const tpl = normalizeTransactionTemplate((data.settings?.transactionTemplates || []).find(t => t.id === templateId));
  if(!tpl || !tpl.title || tpl.archived) return;

  const fields = normalizeTemplateFields(tpl.fields);
  const txTitleEl = document.getElementById("txTitle");
  const txCategoryEl = document.getElementById("txCategory");
  const txSpendingBucketEl = document.getElementById("txSpendingBucket");
  const txNotesEl = document.getElementById("txNotes");

  if(fields.title && txTitleEl) txTitleEl.value = tpl.title || txTitleEl.value;
  if(fields.categoryId && txCategoryEl && tpl.categoryId) txCategoryEl.value = tpl.categoryId;
  if(fields.spendingBucketId && tpl.source !== "auto" && txSpendingBucketEl) txSpendingBucketEl.value = normalizedSpendingBucketId(tpl.spendingBucketId);
  if(fields.type && document.getElementById("txType")) txType.value = tpl.type || txType.value;
  if(fields.status && document.getElementById("txStatus")) txStatus.value = tpl.status || txStatus.value;

  updateTransactionFormUI();

  if(fields.accountId && document.getElementById("txAccount")) txAccount.value = tpl.accountId || "";
  if(fields.debtAccountId && document.getElementById("txDebtAccount")) txDebtAccount.value = tpl.debtAccountId || "";
  if(fields.transferToAccountId && document.getElementById("txTransferTo")) txTransferTo.value = tpl.transferToAccountId || "";
  if(fields.linkedDebtId && document.getElementById("txDebt")) txDebt.value = tpl.linkedDebtId || "";
  if(fields.notes && txNotesEl && tpl.notes && !txNotesEl.value) txNotesEl.value = tpl.notes;

  updateTransactionFormUI();
  hideTemplateSuggestions();
}
function renderTemplateSuggestions(){
  try{
    const box = document.getElementById("txTemplateSuggestions");
    const txTitleEl = document.getElementById("txTitle");
    if(!box || !txTitleEl) return;

    const families = matchingTransactionTemplateFamilies(txTitleEl.value);
    if(!families.length){
      hideTemplateSuggestions();
      return;
    }

    box.innerHTML = families.map(family=>{
      const best=family.templates[0];
      const others=family.templates.slice(1);
      const bestSummary = templateFieldSummary(best);
      const bestMeta = family.templates.length > 1
        ? [templateVariantLabel(best), bestSummary].filter(Boolean).join(" • ")
        : (bestSummary || templateVariantLabel(best));
      return `<div class="template-suggestion-family compact">
        <div class="template-suggestion-row compact">
          <button type="button" class="template-suggestion-main" data-template-id="${best.id}">
            <span><b>${escapeAttr(family.title)}</b>${bestMeta?`<small>${escapeAttr(bestMeta)}</small>`:""}</span>
          </button>
          ${others.length?`<button type="button" class="template-variants-toggle" aria-expanded="false" aria-label="Show ${family.templates.length} ${escapeAttr(family.title)} template options">${family.templates.length} options</button>`:""}
        </div>
        ${others.length?`<div class="template-suggestion-variant-menu" hidden>${family.templates.map(t=>{ const summary=templateFieldSummary(t); return `<button type="button" data-template-id="${t.id}"><b>${escapeAttr(templateVariantLabel(t))}${t.isDefault?' • Default':''}</b>${summary?`<small>${escapeAttr(summary)}</small>`:""}</button>`; }).join("")}</div>`:""}
      </div>`;
    }).join("");

    box.querySelectorAll("[data-template-id]").forEach(btn=>{ btn.onclick = () => applyTransactionTemplate(btn.dataset.templateId); });
    box.querySelectorAll(".template-variants-toggle").forEach(toggle=>{
      toggle.addEventListener("click",()=>{
        const family=toggle.closest(".template-suggestion-family");
        const menu=family?.querySelector(".template-suggestion-variant-menu");
        if(!menu) return;
        const willOpen = menu.hidden;
        box.querySelectorAll(".template-suggestion-variant-menu").forEach(other=>other.hidden=true);
        box.querySelectorAll(".template-variants-toggle").forEach(other=>other.setAttribute("aria-expanded","false"));
        menu.hidden = !willOpen;
        toggle.setAttribute("aria-expanded",String(willOpen));
        // The options are part of the suggestion list, not a detached fixed
        // overlay. A long family scrolls inside the suggestion panel on phones.
        if(willOpen) toggle.scrollIntoView({block:"nearest"});
      });
    });
    box.classList.add("open");
  } catch(err){ console.warn("Template suggestions could not render", err); }
}
function hideTemplateSuggestions(){
  const box = document.getElementById("txTemplateSuggestions");
  if(box){
    box.classList.remove("open", "variant-open");
    // Reset nested option state; a closed transaction may never leave an
    // expanded chooser floating over the next Add/Edit transaction.
    box.innerHTML = "";
  }
}
function templateFamilyUsageStats(family){
  const matching = (data.transactions || []).filter(tx=>templateKey(tx.title)===family.key);
  const dates = matching.map(tx=>String(tx.date||"")).filter(Boolean).sort();
  return {count:matching.length,lastDate:dates.at(-1)||""};
}
function renderTransactionTemplates(){
  const list = document.getElementById("transactionTemplateList");
  if(!list) return;
  const families = transactionTemplateFamilies({includeArchived:true});
  const allTemplates=normalizeTransactionTemplates();
  const quietLearned=allTemplates.filter(t=>!t.archived && t.source==="auto" && ["dormant","junk"].includes(templateLearnedState(t).state));
  const quietDormantCount=quietLearned.filter(t=>templateLearnedState(t).state==="dormant").length;
  const quietReviewFilter=quietDormantCount ? "dormant" : "junk";
  const activeFamilies = families.map(family=>({...family, active:family.templates.filter(templateLibraryVisible)})).filter(family=>family.active.length);
  if(!activeFamilies.length){
    const archivedCount = allTemplates.filter(t=>t.archived).length;
    const quietNote=quietLearned.length?` ${quietLearned.length} low-confidence learned shortcut${quietLearned.length===1?' is':'s are'} staying quiet until reviewed or repeated.`:"";
    list.innerHTML = `<div class="empty">No promoted/custom templates yet.${quietNote}${(archivedCount||quietLearned.length)?` <button type="button" class="ghost small" data-template-open-manager>Manage templates</button>`:""}</div>`;
    list.querySelector("[data-template-open-manager]")?.addEventListener("click",()=>openTemplateCleanup());
    return;
  }

  list.innerHTML = activeFamilies.map(family=>{
    const stats=templateFamilyUsageStats(family);
    const preferred=family.active.find(t=>t.isDefault) || [...family.active].sort((a,b)=>templateUsageStats(b).count-templateUsageStats(a).count)[0];
    const preview = preferred ? templateManagerAutofillSummary(preferred) : "Title only";
    return `<button type="button" class="template-library-row" data-template-manage-family="${escapeAttr(family.key)}">
      <span class="template-library-main"><b>${escapeAttr(family.title)}</b><small>${escapeAttr(preview)}</small></span>
      <span class="template-library-meta"><b>${family.active.length}</b><small>option${family.active.length===1?'':'s'} • ${stats.count} use${stats.count===1?'':'s'}</small></span>
      <span class="template-library-chevron">›</span>
    </button>`;
  }).join("") + (quietLearned.length?`<div class="empty template-library-quiet-note">${quietLearned.length} low-confidence learned shortcut${quietLearned.length===1?' is':'s are'} hidden from this quick library. <button type="button" class="ghost small" data-template-open-quiet>Review learned shortcuts</button></div>`:"");
  list.querySelectorAll("[data-template-manage-family]").forEach(btn=>btn.onclick=()=>openTemplateCleanup(btn.dataset.templateManageFamily || ""));
  list.querySelector("[data-template-open-quiet]")?.addEventListener("click",()=>{openTemplateCleanup();templateManagerState.filter=quietReviewFilter;renderTemplateCleanup();});
}
function deleteTemplate(id){
  if(!confirm("Delete this transaction template? This does not delete any transactions.")) return;
  data.settings ||= {};
  data.settings.transactionTemplates = (data.settings.transactionTemplates || []).filter(t=>t.id !== id);
  templateManagerState.selected.delete(id);
  normalizeTransactionTemplates();
  saveData();
  if(document.getElementById("templateCleanupModal")?.open) renderTemplateCleanup();
}
function simpleTemplate(id=null, familyTitle="", options={}){
  data.settings ||= {};
  normalizeTransactionTemplates();
  simpleAfterClose = options?.returnToTemplateManager ? reopenTemplateManagerPreservingState : null;
  const tpl = id ? normalizeTransactionTemplate(data.settings.transactionTemplates.find(t=>t.id===id)) : normalizeTransactionTemplate({title:familyTitle,source:"manual",createdAt:new Date().toISOString()}, {legacySafe:false});
  const fields = normalizeTemplateFields(id ? tpl.fields : AUTO_TEMPLATE_FIELDS);
  const ignore = "__ignore__";
  const option = (value,label,selectedValue)=>`<option value="${escapeAttr(value)}" ${String(value)===String(selectedValue)?"selected":""}>${escapeAttr(label)}</option>`;
  const optionalSelect = (selectedValue, options)=>option(ignore,"Don't change",selectedValue)+options;

  simpleTitle.textContent = id ? "Edit template" : (familyTitle ? `Add ${familyTitle} option` : "Add transaction template");
  simpleFields.innerHTML = `
    <div class="template-editor-fields">
    <div class="template-editor-intro">
      <b>Start simple.</b>
      <span>Title + category + spending bucket are the normal shortcut. Advanced autofill is only for fields you intentionally want this template to change.</span>
    </div>
    ${id && templateRecurringInfo(tpl) ? `<div class="template-recurring-note"><span class="template-badge recurring">Recurring match</span><span>Matches ${escapeAttr(templateRecurringInfo(tpl).description)} in Bills. This shortcut is separate from the recurring bill: editing or deleting this template never changes the bill's note, amount, schedule, account, or routing. Use Bills → Edit Series to change the recurring bill.</span></div>` : ""}
    <div class="two-col">
      <label>Transaction title<input id="sTplTitle" value="${escapeAttr(tpl?.title || familyTitle || "")}" placeholder="Gas" required></label>
      <label>Option label, optional<input id="sTplVariantLabel" value="${escapeAttr(tpl?.variantLabel || "")}" placeholder="Joint card, Mak debit…"></label>
    </div>
    <div class="two-col">
      <label>Category
        <select id="sTplCategory">
          ${option(ignore,"Don't change category",fields.categoryId ? "" : ignore)}
          ${sortedCategories().map(c=>option(c.id,`${c.emoji} ${c.name}`,fields.categoryId ? (tpl.categoryId || "unassigned") : "")).join("")}
        </select>
      </label>
      <label>Spending bucket
        <select id="sTplSpendingBucket">
          ${option(ignore,"Don't change bucket",fields.spendingBucketId ? "" : ignore)}
          ${option("","None / shared",fields.spendingBucketId ? (tpl.spendingBucketId || "") : "")}
          ${SPENDING_BUCKET_IDS.map(id=>option(id,spendingBucketLabel(id,id),fields.spendingBucketId ? (tpl.spendingBucketId || "") : "")).join("")}
        </select>
      </label>
    </div>
    <label class="checkbox-row"><input id="sTplDefault" type="checkbox" ${tpl.isDefault?"checked":""}> Use this option by default for this title</label>

    <details class="form-details template-advanced-details">
      <summary><span>Advanced autofill</span><small>Optional</small></summary>
      <div class="details-inner">
        <div class="two-col">
          <label>Type<select id="sTplType">${optionalSelect(fields.type ? tpl.type : ignore,
            option("expense","Expense",fields.type ? tpl.type : ignore)+option("income","Income",fields.type ? tpl.type : ignore)+option("paycheck","Paycheck",fields.type ? tpl.type : ignore)+option("transfer","Transfer / Payment",fields.type ? tpl.type : ignore))}</select></label>
          <label>Status<select id="sTplStatus">${optionalSelect(fields.status ? tpl.status : ignore,
            option("planned","Planned",fields.status ? tpl.status : ignore)+option("cleared","Cleared",fields.status ? tpl.status : ignore))}</select></label>
        </div>
        <label>Cash account<select id="sTplAccount">${optionalSelect(fields.accountId ? tpl.accountId : ignore,
          option("","None",fields.accountId ? tpl.accountId : ignore)+data.accounts.map(a=>option(a.id,a.name,fields.accountId ? tpl.accountId : ignore)).join(""))}</select></label>
        <label>Card/debt used for spending<select id="sTplDebtAccount">${optionalSelect(fields.debtAccountId ? tpl.debtAccountId : ignore,
          option("","None",fields.debtAccountId ? tpl.debtAccountId : ignore)+data.debts.map(d=>option(d.id,`${d.company} • ${d.name}`,fields.debtAccountId ? tpl.debtAccountId : ignore)).join(""))}</select></label>
        <label>Transfer to cash account<select id="sTplTransferTo">${optionalSelect(fields.transferToAccountId ? tpl.transferToAccountId : ignore,
          option("","None",fields.transferToAccountId ? tpl.transferToAccountId : ignore)+data.accounts.map(a=>option(a.id,a.name,fields.transferToAccountId ? tpl.transferToAccountId : ignore)).join(""))}</select></label>
        <label>Payment to debt<select id="sTplLinkedDebt">${optionalSelect(fields.linkedDebtId ? tpl.linkedDebtId : ignore,
          option("","None",fields.linkedDebtId ? tpl.linkedDebtId : ignore)+data.debts.map(d=>option(d.id,`${d.company} • ${d.name}`,fields.linkedDebtId ? tpl.linkedDebtId : ignore)).join(""))}</select></label>
        <label class="checkbox-row"><input id="sTplApplyNotes" type="checkbox" ${fields.notes?"checked":""}> Autofill a saved note</label>
        <label>Saved note<textarea id="sTplNotes" placeholder="Optional">${escapeAttr(tpl?.notes || "")}</textarea></label>
      </div>
    </details>
    <p class="hint">Tip: use Manage templates when the same change needs to be made to several shortcuts at once. Recurring schedules stay on the Bills page.</p>
    </div>`;

  const categorySelect=document.getElementById("sTplCategory");
  if(categorySelect) categorySelect.value = fields.categoryId ? (tpl.categoryId || "unassigned") : ignore;
  const bucketSelect=document.getElementById("sTplSpendingBucket");
  if(bucketSelect) bucketSelect.value = fields.spendingBucketId ? (tpl.spendingBucketId || "") : ignore;
  const setOptional=(elId,enabled,value)=>{const el=document.getElementById(elId);if(el)el.value=enabled?String(value??""):ignore;};
  setOptional("sTplType",fields.type,tpl.type||"expense");
  setOptional("sTplStatus",fields.status,tpl.status||"planned");
  setOptional("sTplAccount",fields.accountId,tpl.accountId||"");
  setOptional("sTplDebtAccount",fields.debtAccountId,tpl.debtAccountId||"");
  setOptional("sTplTransferTo",fields.transferToAccountId,tpl.transferToAccountId||"");
  setOptional("sTplLinkedDebt",fields.linkedDebtId,tpl.linkedDebtId||"");

  simpleSubmit = ()=>{
    const titleEl = document.getElementById("sTplTitle");
    if(!titleEl || !titleEl.value.trim()) return false;
    const readChoice=id=>document.getElementById(id)?.value ?? ignore;
    const categoryChoice=readChoice("sTplCategory"), bucketChoice=readChoice("sTplSpendingBucket"), typeChoice=readChoice("sTplType"), statusChoice=readChoice("sTplStatus");
    const accountChoice=readChoice("sTplAccount"), debtAccountChoice=readChoice("sTplDebtAccount"), transferChoice=readChoice("sTplTransferTo"), linkedDebtChoice=readChoice("sTplLinkedDebt");
    const savedNoteValue = document.getElementById("sTplNotes")?.value ?? "";
    const nextFields = normalizeTemplateFields({
      categoryId: categoryChoice !== ignore,
      spendingBucketId: bucketChoice !== ignore,
      // A blank saved note means “no note”. Do not keep the notes autofill flag
      // enabled with an empty value, and never fall back to the template's old note.
      notes: !!document.getElementById("sTplApplyNotes")?.checked && savedNoteValue.trim() !== "",
      type: typeChoice !== ignore,
      status: statusChoice !== ignore,
      accountId: accountChoice !== ignore,
      debtAccountId: debtAccountChoice !== ignore,
      transferToAccountId: transferChoice !== ignore,
      linkedDebtId: linkedDebtChoice !== ignore
    });
    const payload = normalizeTransactionTemplate({
      id:id || uid(), title:titleEl.value.trim(), variantLabel:document.getElementById("sTplVariantLabel")?.value || "",
      categoryId:categoryChoice!==ignore?categoryChoice:(tpl.categoryId||"unassigned"),
      spendingBucketId:bucketChoice!==ignore?normalizedSpendingBucketId(bucketChoice):(tpl.spendingBucketId||""),
      type:typeChoice!==ignore?typeChoice:(tpl.type||"expense"), status:statusChoice!==ignore?statusChoice:(tpl.status||"planned"),
      accountId:accountChoice!==ignore?accountChoice:(tpl.accountId||""), debtAccountId:debtAccountChoice!==ignore?debtAccountChoice:(tpl.debtAccountId||""),
      transferToAccountId:transferChoice!==ignore?transferChoice:(tpl.transferToAccountId||""), linkedDebtId:linkedDebtChoice!==ignore?linkedDebtChoice:(tpl.linkedDebtId||""),
      // Preserve an intentional blank. The old `value || tpl.notes` fallback made
      // it impossible to remove a saved note from an existing shortcut.
      notes:savedNoteValue, fields:nextFields,
      isDefault:!!document.getElementById("sTplDefault")?.checked, archived:false,
      source:"manual", createdAt:tpl.createdAt || new Date().toISOString()
    }, {legacySafe:false});
    if(id){
      const existing=data.settings.transactionTemplates.find(t=>t.id===id);
      if(existing) Object.assign(existing,payload,{id});
    } else data.settings.transactionTemplates.push(payload);
    if(payload.isDefault){
      data.settings.transactionTemplates.forEach(t=>{if(t.id!==payload.id&&templateKey(t.title)===templateKey(payload.title))t.isDefault=false;});
    }
    normalizeTransactionTemplates();
  };
  simpleDelete = id ? ()=>deleteTemplate(id) : null;
  deleteSimpleBtn.style.display = id ? "inline-block" : "none";
  simpleModal.showModal();
}
function exactTemplateDuplicateGroups(){
  const groups=new Map();
  normalizeTransactionTemplates().forEach(t=>{
    const sig=templateSignature(t);
    if(!groups.has(sig))groups.set(sig,[]);
    groups.get(sig).push(t);
  });
  return [...groups.values()].filter(items=>items.length>1);
}
const templateManagerState={query:"",filter:"active",fieldFilter:"any",familyKey:"",hideRecurring:false,selected:new Set(),scrollTop:0};
function templateRecurringMatches(t){
  const fields=normalizeTemplateFields(t?.fields);
  const titleKey=templateKey(t?.title);
  if(!titleKey) return [];
  return (data.transactions || []).filter(tx=>{
    if(!isRecurring(tx) || templateKey(tx.title)!==titleKey) return false;
    if(fields.categoryId && String(tx.categoryId||"unassigned")!==String(t.categoryId||"unassigned")) return false;
    if(fields.spendingBucketId && String(effectiveTransactionSpendingBucketId(tx)||"")!==String(t.spendingBucketId||"")) return false;
    if(fields.accountId && String(tx.accountId||"")!==String(t.accountId||"")) return false;
    if(fields.debtAccountId && String(tx.debtAccountId||"")!==String(t.debtAccountId||"")) return false;
    if(fields.transferToAccountId && String(tx.transferToAccountId||"")!==String(t.transferToAccountId||"")) return false;
    if(fields.linkedDebtId && String(tx.linkedDebtId||"")!==String(t.linkedDebtId||"")) return false;
    return true;
  });
}
function templateRecurringInfo(t){
  const matches=templateRecurringMatches(t);
  if(!matches.length) return null;
  const today=todayISO();
  const ranked=[...matches].sort((a,b)=>{
    const aActive=!a.billArchived && (!a.recurrenceUntil || a.recurrenceUntil>=today) ? 1 : 0;
    const bActive=!b.billArchived && (!b.recurrenceUntil || b.recurrenceUntil>=today) ? 1 : 0;
    if(aActive!==bActive) return bActive-aActive;
    return String(b.date||"").localeCompare(String(a.date||""));
  });
  const tx=ranked[0];
  const active=!tx.billArchived && (!tx.recurrenceUntil || tx.recurrenceUntil>=today);
  const state=active ? "Recurring" : (tx.billArchived ? "Recurring archived" : "Recurring ended");
  return {tx,state,active,count:matches.length,description:recurrenceDescription(tx)};
}
function templateUsesFilteredField(t, field){
  if(!field || field==="any") return true;
  const f=normalizeTemplateFields(t?.fields);
  if(field==="extra") return ["notes","type","status","accountId","debtAccountId","transferToAccountId","linkedDebtId"].some(key=>templateUsesFilteredField(t,key));
  if(!f[field]) return false;
  // Notes and cash accounts only count when they have an actual value to apply.
  // Routing fields can intentionally apply an empty value to clear that routing field.
  if(field==="notes") return !!String(t?.notes||"").trim();
  if(field==="accountId") return !!String(t?.accountId||"").trim();
  return true;
}
function templateManagerAutofillSummary(t){
  const f=normalizeTemplateFields(t?.fields);
  const bits=[];
  if(f.categoryId){const c=categoryById(t.categoryId||"unassigned");bits.push(`${c.emoji||""} ${c.name||"Unassigned"}`.trim());}
  if(f.spendingBucketId) bits.push(t.spendingBucketId ? spendingBucketLabel(t.spendingBucketId, "") : "No spending bucket");
  if(f.status) bits.push(t.status==="cleared"?"Cleared":"Planned");
  if(f.type) bits.push(txTypeLabel(t.type));
  if(f.accountId && t.accountId) bits.push(accountById(t.accountId)?.name || "Cash account");
  if(f.debtAccountId) bits.push(t.debtAccountId ? (debtById(t.debtAccountId)?.name || "Card/debt") : "Clear card/debt");
  if(f.transferToAccountId) bits.push(t.transferToAccountId ? `To ${accountById(t.transferToAccountId)?.name || "cash"}` : "Clear transfer destination");
  if(f.linkedDebtId) bits.push(t.linkedDebtId ? `Pay ${debtById(t.linkedDebtId)?.name || "debt"}` : "Clear payment debt");
  if(f.notes && t.notes) bits.push("Saved note");
  return bits.length ? bits.join(" • ") : "Title only";
}
function templateManagerVisibleTemplates(){
  const q=templateKey(templateManagerState.query);
  return normalizeTransactionTemplates().filter(t=>{
    if(templateManagerState.familyKey && templateKey(t.title)!==templateManagerState.familyKey) return false;
    const learned=templateLearnedState(t);
    if(templateManagerState.filter==="active" && t.archived) return false;
    if(templateManagerState.filter==="archived" && !t.archived) return false;
    if(templateManagerState.filter==="unused" && learned.usage.count!==0) return false;
    if(templateManagerState.filter==="useful" && (t.archived || learned.state!=="useful")) return false;
    if(templateManagerState.filter==="dormant" && (t.archived || learned.state!=="dormant")) return false;
    if(templateManagerState.filter==="junk" && (t.archived || learned.state!=="junk")) return false;
    if(!templateUsesFilteredField(t,templateManagerState.fieldFilter)) return false;
    const recurringInfo=templateRecurringInfo(t);
    if(templateManagerState.hideRecurring && recurringInfo) return false;
    if(q){
      const c=categoryById(t.categoryId||"unassigned");
      const hay=[t.title,templateVariantLabel(t),templateManagerAutofillSummary(t),c?.name,t.source,recurringInfo?.state,recurringInfo?.description].join(" ").toLowerCase();
      if(!hay.includes(q)) return false;
    }
    return true;
  }).sort((a,b)=>String(a.title||"").localeCompare(String(b.title||"")) || Number(b.isDefault)-Number(a.isDefault) || templateVariantLabel(a).localeCompare(templateVariantLabel(b)));
}
function templateBulkFieldChoices(field){
  const off={value:"__off__",label:"Don't autofill this field"};
  if(field==="status") return [off,{value:"planned",label:"Planned"},{value:"cleared",label:"Cleared"}];
  if(field==="type") return [off,{value:"expense",label:"Expense"},{value:"income",label:"Income"},{value:"paycheck",label:"Paycheck"},{value:"transfer",label:"Transfer / Payment"}];
  if(field==="categoryId") return [off,...sortedCategories().map(c=>({value:c.id,label:`${c.emoji||""} ${c.name}`.trim()}))];
  if(field==="spendingBucketId") return [off,{value:"",label:"None / shared"},...SPENDING_BUCKET_IDS.map(id=>({value:id,label:spendingBucketLabel(id,id)}))];
  if(field==="accountId") return [off,...orderedAccounts().map(a=>({value:a.id,label:`${a.emoji||"💵"} ${a.name}`}))];
  if(field==="debtAccountId") return [off,{value:"",label:"None / clear card or debt"},...data.debts.map(d=>({value:d.id,label:`${d.emoji||"💳"} ${d.company} • ${d.name}`}))];
  if(field==="transferToAccountId") return [off,{value:"",label:"None / clear destination"},...orderedAccounts().map(a=>({value:a.id,label:`${a.emoji||"💵"} ${a.name}`}))];
  if(field==="linkedDebtId") return [off,{value:"",label:"None / clear payment debt"},...data.debts.map(d=>({value:d.id,label:`${d.emoji||"💳"} ${d.company} • ${d.name}`}))];
  return [off];
}
function updateTemplateBulkValueOptions(){
  const field=document.getElementById("templateBulkField")?.value || "status";
  const valueEl=document.getElementById("templateBulkValue");
  if(!valueEl) return;
  const previous=valueEl.value;
  const choices=templateBulkFieldChoices(field);
  valueEl.innerHTML=choices.map(c=>`<option value="${escapeAttr(c.value)}">${escapeAttr(c.label)}</option>`).join("");
  if(choices.some(c=>String(c.value)===String(previous))) valueEl.value=previous;
}
function templateManagerSaveAndRefresh(){
  normalizeTransactionTemplates();
  const validIds=new Set(data.settings.transactionTemplates.map(t=>t.id));
  templateManagerState.selected=new Set([...templateManagerState.selected].filter(id=>validIds.has(id)));
  saveData();
  renderTemplateCleanup();
}
function selectedTemplateManagerItems(){
  const ids=templateManagerState.selected;
  return normalizeTransactionTemplates().filter(t=>ids.has(t.id));
}
function applyTemplateBulkEdit(){
  const selected=selectedTemplateManagerItems();
  if(!selected.length){alert("Select at least one template first.");return;}
  const field=document.getElementById("templateBulkField")?.value || "status";
  const value=document.getElementById("templateBulkValue")?.value ?? "__off__";
  selected.forEach(t=>{
    const fields=normalizeTemplateFields(t.fields);
    if(value==="__off__") fields[field]=false;
    else {fields[field]=true;t[field]=value;}
    t.fields=fields;
    t.source="manual";
  });
  templateManagerSaveAndRefresh();
}
function simplifySelectedTemplates(){
  const selected=selectedTemplateManagerItems();
  if(!selected.length){alert("Select at least one template first.");return;}
  selected.forEach(t=>{t.fields=normalizeTemplateFields({...AUTO_TEMPLATE_FIELDS});t.source="manual";});
  templateManagerSaveAndRefresh();
}
function mergeSelectedTemplates(){
  const selected=selectedTemplateManagerItems();
  if(selected.length<2){alert("Select at least two templates to merge.");return;}
  const keys=[...new Set(selected.map(t=>templateKey(t.title)))];
  if(keys.length!==1){alert("Only options with the same transaction title can be merged. Filter to one title, then select the versions you want to combine.");return;}
  const ranked=[...selected].sort((a,b)=>Number(b.isDefault)-Number(a.isDefault) || templateUsageStats(b).count-templateUsageStats(a).count || templateVariantLabel(a).localeCompare(templateVariantLabel(b)));
  const menu=ranked.map((t,i)=>`${i+1}. ${templateVariantLabel(t)}${t.isDefault?' (Default)':''}`).join("\n");
  const answer=prompt(`Which version should be kept?\n\n${menu}\n\nEnter a number from 1 to ${ranked.length}.`,"1");
  if(answer===null) return;
  const idx=Number(answer)-1;
  if(!Number.isInteger(idx)||idx<0||idx>=ranked.length){alert("Choose a valid version number.");return;}
  const target=ranked[idx];
  if(!confirm(`Merge ${selected.length} options into “${templateVariantLabel(target)}”? The kept option's autofill settings will win. Saved transactions are not changed.`)) return;
  const remove=new Set(selected.filter(t=>t.id!==target.id).map(t=>t.id));
  data.settings.transactionTemplates=data.settings.transactionTemplates.filter(t=>!remove.has(t.id));
  remove.forEach(id=>templateManagerState.selected.delete(id));
  target.archived=false;
  target.isDefault=true;
  target.source="manual";
  data.settings.transactionTemplates.forEach(t=>{if(t.id!==target.id&&templateKey(t.title)===keys[0])t.isDefault=false;});
  templateManagerState.selected=new Set([target.id]);
  templateManagerSaveAndRefresh();
}
function archiveSelectedTemplates(){
  const selected=selectedTemplateManagerItems();
  if(!selected.length){alert("Select at least one template first.");return;}
  selected.forEach(t=>{t.archived=true;t.isDefault=false;});
  templateManagerState.selected.clear();
  templateManagerSaveAndRefresh();
}
function restoreSelectedTemplates(){
  const selected=selectedTemplateManagerItems();
  if(!selected.length){alert("Select at least one template first.");return;}
  selected.forEach(t=>{t.archived=false;});
  templateManagerState.selected.clear();
  templateManagerSaveAndRefresh();
}
function deleteSelectedTemplates(){
  const selected=selectedTemplateManagerItems();
  if(!selected.length){alert("Select at least one template first.");return;}
  if(!confirm(`Delete ${selected.length} selected template${selected.length===1?'':'s'}? Saved transactions will not be changed.`)) return;
  const remove=new Set(selected.map(t=>t.id));
  data.settings.transactionTemplates=data.settings.transactionTemplates.filter(t=>!remove.has(t.id));
  remove.forEach(id=>templateManagerState.selected.delete(id));
  templateManagerSaveAndRefresh();
}
function mergeExactTemplateDuplicates(){
  const groups=exactTemplateDuplicateGroups();
  if(!groups.length){alert("No exact duplicate templates were found.");return;}
  groups.forEach(items=>{
    const keep=items.find(t=>t.isDefault&&!t.archived)||items.find(t=>!t.archived)||items[0];
    keep.archived=items.every(t=>t.archived);
    keep.isDefault=items.some(t=>t.isDefault)&&!keep.archived;
    const ids=new Set(items.filter(t=>t.id!==keep.id).map(t=>t.id));
    ids.forEach(id=>templateManagerState.selected.delete(id));
    data.settings.transactionTemplates=data.settings.transactionTemplates.filter(t=>!ids.has(t.id));
  });
  templateManagerSaveAndRefresh();
}
function templateManagerScrollElement(){
  return document.querySelector("#templateCleanupModal .template-manager-card");
}
function captureTemplateManagerContext(){
  const scroller=templateManagerScrollElement();
  templateManagerState.scrollTop=scroller ? scroller.scrollTop : 0;
}
function reopenTemplateManagerPreservingState(){
  renderTemplateCleanup();
  const modal=document.getElementById("templateCleanupModal");
  if(modal && !modal.open) modal.showModal();
  requestAnimationFrame(()=>{
    const scroller=templateManagerScrollElement();
    if(scroller) scroller.scrollTop=templateManagerState.scrollTop || 0;
  });
}
function renderTemplateCleanup(){
  const summary=document.getElementById("templateCleanupSummary");
  const content=document.getElementById("templateCleanupContent");
  if(!summary||!content)return;
  const templates=normalizeTransactionTemplates();
  const families=transactionTemplateFamilies({includeArchived:true});
  const exact=exactTemplateDuplicateGroups();
  const unused=templates.filter(t=>templateUsageStats(t).count===0).length;
  const duplicateCount=exact.reduce((n,g)=>n+g.length-1,0);
  const activeCount=templates.filter(t=>!t.archived).length;
  const usefulLearned=templates.filter(t=>!t.archived && templateLearnedState(t).state==="useful").length;
  const dormantLearned=templates.filter(t=>!t.archived && templateLearnedState(t).state==="dormant").length;
  const junkLearned=templates.filter(t=>!t.archived && templateLearnedState(t).state==="junk").length;
  summary.innerHTML=`<span><b>${families.length}</b> titles</span><span><b>${activeCount}</b> active</span><span><b>${usefulLearned}</b> useful learned</span><span><b>${dormantLearned}</b> dormant</span><span><b>${junkLearned}</b> junk candidates</span><span><b>${templates.length-activeCount}</b> archived</span><span><b>${unused}</b> unused</span><span><b>${duplicateCount}</b> exact duplicates</span>`;

  const familyFilter=document.getElementById("templateManagerFamilyFilter");
  if(familyFilter){
    if(templateManagerState.familyKey){
      const family=families.find(f=>f.key===templateManagerState.familyKey);
      familyFilter.hidden=false;
      familyFilter.innerHTML=`<span>Showing <b>${escapeAttr(family?.title||templateManagerState.familyKey)}</b></span><button type="button" class="ghost tiny" id="clearTemplateFamilyFilter">Show all templates</button>`;
      document.getElementById("clearTemplateFamilyFilter")?.addEventListener("click",()=>{templateManagerState.familyKey="";templateManagerState.selected.clear();renderTemplateCleanup();});
    } else {familyFilter.hidden=true;familyFilter.innerHTML="";}
  }

  const visible=templateManagerVisibleTemplates();
  const selectedCount=templateManagerState.selected.size;
  const exactIds=new Set(exact.flatMap(group=>group.map(t=>t.id)));
  content.innerHTML=visible.length ? visible.map(t=>{
    const usage=templateUsageStats(t);
    const learned=templateLearnedState(t);
    const optionLabel=String(t.variantLabel||"").trim();
    const recurringInfo=templateRecurringInfo(t);
    const learnedBadge=t.source==="auto" ? `<span class="template-badge ${learned.state}">${escapeAttr(templateLearnedStateLabel(t))}</span>` : "";
    return `<div class="template-manager-row ${t.archived?'archived':''} ${templateManagerState.selected.has(t.id)?'selected':''}">
      <label class="template-manager-check" aria-label="Select ${escapeAttr(t.title)}"><input type="checkbox" data-template-manager-select value="${t.id}" ${templateManagerState.selected.has(t.id)?'checked':''}></label>
      <div class="template-manager-main">
        <div class="template-manager-title"><b>${escapeAttr(t.title)}</b>${optionLabel?`<span>${escapeAttr(optionLabel)}</span>`:""}${t.isDefault&&!t.archived?'<span class="template-badge default">Default</span>':''}${t.archived?'<span class="template-badge archived">Archived</span>':''}${learnedBadge}${recurringInfo?`<span class="template-badge recurring" title="${escapeAttr(recurringInfo.description)}">Recurring</span>`:''}${exactIds.has(t.id)?'<span class="template-badge duplicate">Duplicate</span>':''}</div>
        <small>${escapeAttr(templateManagerAutofillSummary(t))}</small>
        ${recurringInfo?`<small class="template-manager-recurring">↻ ${escapeAttr(recurringInfo.description)} • Managed in Bills</small>`:""}
        <small class="template-manager-usage">${usage.count} use${usage.count===1?'':'s'} • ${templateLastUsedLabel(usage.lastDate)} • ${t.source==='auto'?'Learned automatically':'Custom'}</small>
      </div>
      <button type="button" class="ghost small" data-template-manager-edit="${t.id}">Edit</button>
    </div>`;
  }).join("") : `<div class="empty">No templates match this view.</div>`;


  const search=document.getElementById("templateManagerSearch");
  const filter=document.getElementById("templateManagerFilter");
  const fieldFilter=document.getElementById("templateManagerFieldFilter");
  const hideRecurring=document.getElementById("templateManagerHideRecurring");
  const selectAll=document.getElementById("templateManagerSelectAll");
  const bulkCount=document.getElementById("templateBulkCount");
  const bulkBar=document.getElementById("templateBulkBar");
  if(search){search.value=templateManagerState.query;search.oninput=()=>{templateManagerState.query=search.value;templateManagerState.selected.clear();renderTemplateCleanup();};}
  if(filter){filter.value=templateManagerState.filter;filter.onchange=()=>{templateManagerState.filter=filter.value;templateManagerState.selected.clear();renderTemplateCleanup();};}
  if(fieldFilter){fieldFilter.value=templateManagerState.fieldFilter;fieldFilter.onchange=()=>{templateManagerState.fieldFilter=fieldFilter.value;templateManagerState.selected.clear();renderTemplateCleanup();};}
  if(hideRecurring){hideRecurring.checked=!!templateManagerState.hideRecurring;hideRecurring.onchange=()=>{templateManagerState.hideRecurring=hideRecurring.checked;templateManagerState.selected.clear();renderTemplateCleanup();};}
  if(selectAll){
    selectAll.checked=!!visible.length && visible.every(t=>templateManagerState.selected.has(t.id));
    selectAll.indeterminate=visible.some(t=>templateManagerState.selected.has(t.id)) && !selectAll.checked;
    selectAll.onchange=()=>{visible.forEach(t=>selectAll.checked?templateManagerState.selected.add(t.id):templateManagerState.selected.delete(t.id));renderTemplateCleanup();};
  }
  if(bulkCount) bulkCount.textContent=`${selectedCount} selected`;
  if(bulkBar) bulkBar.classList.toggle("active",selectedCount>0);
  ["applyTemplateBulkEdit","simplifySelectedTemplates","mergeSelectedTemplates","archiveSelectedTemplates","restoreSelectedTemplates","deleteSelectedTemplates"].forEach(id=>{const el=document.getElementById(id);if(el)el.disabled=!selectedCount;});

  updateTemplateBulkValueOptions();
  const fieldEl=document.getElementById("templateBulkField");
  if(fieldEl) fieldEl.onchange=updateTemplateBulkValueOptions;
  const applyBtn=document.getElementById("applyTemplateBulkEdit"); if(applyBtn) applyBtn.onclick=applyTemplateBulkEdit;
  const simplifyBtn=document.getElementById("simplifySelectedTemplates"); if(simplifyBtn) simplifyBtn.onclick=simplifySelectedTemplates;
  const mergeSelectedBtn=document.getElementById("mergeSelectedTemplates"); if(mergeSelectedBtn) mergeSelectedBtn.onclick=mergeSelectedTemplates;
  const archiveBtn=document.getElementById("archiveSelectedTemplates"); if(archiveBtn) archiveBtn.onclick=archiveSelectedTemplates;
  const restoreBtn=document.getElementById("restoreSelectedTemplates"); if(restoreBtn) restoreBtn.onclick=restoreSelectedTemplates;
  const deleteBtn=document.getElementById("deleteSelectedTemplates"); if(deleteBtn) deleteBtn.onclick=deleteSelectedTemplates;
  const mergeBtn=document.getElementById("mergeExactTemplatesBtn"); if(mergeBtn){mergeBtn.disabled=!duplicateCount;mergeBtn.onclick=mergeExactTemplateDuplicates;}

  content.querySelectorAll("[data-template-manager-select]").forEach(input=>input.onchange=()=>{input.checked?templateManagerState.selected.add(input.value):templateManagerState.selected.delete(input.value);renderTemplateCleanup();});
  content.querySelectorAll("[data-template-manager-edit]").forEach(btn=>btn.onclick=()=>{
    captureTemplateManagerContext();
    document.getElementById("templateCleanupModal")?.close();
    simpleTemplate(btn.dataset.templateManagerEdit,"",{returnToTemplateManager:true});
  });
}
function openTemplateCleanup(familyKey=""){
  // Event handlers may pass a PointerEvent/MouseEvent as the first argument. Only
  // a real string is a valid family filter; otherwise open the normal full view.
  const requestedFamily = typeof familyKey === "string" ? familyKey : "";
  templateManagerState.query="";
  templateManagerState.filter="active";
  templateManagerState.fieldFilter="any";
  templateManagerState.familyKey=requestedFamily||"";
  templateManagerState.hideRecurring=false;
  templateManagerState.selected.clear();
  templateManagerState.scrollTop=0;
  renderTemplateCleanup();
  document.getElementById("templateCleanupModal")?.showModal();
}
window.openTemplateCleanup=openTemplateCleanup;
window.mergeExactTemplateDuplicates=mergeExactTemplateDuplicates;
window.applyTemplateBulkEdit=applyTemplateBulkEdit;
window.simplifySelectedTemplates=simplifySelectedTemplates;
window.mergeSelectedTemplates=mergeSelectedTemplates;
window.archiveSelectedTemplates=archiveSelectedTemplates;
window.restoreSelectedTemplates=restoreSelectedTemplates;
window.deleteSelectedTemplates=deleteSelectedTemplates;


function renderPaycheckSettings(){
  data.settings ||= {};
  data.settings.paycheckProfiles ||= {};
  const mak = data.settings.paycheckProfiles.Mak || {};
  const ty = data.settings.paycheckProfiles.Ty || {};

  const setVal = (id, val)=>{
    const el = document.getElementById(id);
    if(el) el.value = val ?? "";
  };

  setVal("makHourlyRate", mak.hourlyRate ?? 24);
  setVal("makHoursPerWorkday", mak.hoursPerWorkday ?? 8);
  setVal("makDeductionPercent", mak.deductionPercent ?? 18.51);
  setVal("makFixedDeduction", mak.fixedDeduction ?? 0);

  setVal("tyHourlyRate", ty.hourlyRate ?? 22);
  setVal("tyDefaultHours", ty.defaultHours ?? 38);
  setVal("tyDeductionPercent", ty.deductionPercent ?? 18.51);
  setVal("tyFixedDeduction", ty.fixedDeduction ?? 0);

  const count = document.getElementById("settingsPaycheckCount");
  if(count) count.textContent = "2";
}
function savePaycheckSettingsFromForm(){
  data.settings ||= {};
  data.settings.paycheckProfiles ||= {};
  data.settings.paycheckProfiles.Mak = {
    ...(data.settings.paycheckProfiles.Mak || {}),
    enabled:true,
    mode:"pay-period-weekdays",
    hourlyRate:Number(document.getElementById("makHourlyRate")?.value || 0),
    hoursPerWorkday:Number(document.getElementById("makHoursPerWorkday")?.value || 0),
    deductionPercent:Number(document.getElementById("makDeductionPercent")?.value || 0),
    fixedDeduction:Number(document.getElementById("makFixedDeduction")?.value || 0)
  };
  data.settings.paycheckProfiles.Ty = {
    ...(data.settings.paycheckProfiles.Ty || {}),
    enabled:true,
    mode:"fixed-hours",
    hourlyRate:Number(document.getElementById("tyHourlyRate")?.value || 0),
    defaultHours:Number(document.getElementById("tyDefaultHours")?.value || 0),
    deductionPercent:Number(document.getElementById("tyDeductionPercent")?.value || 0),
    fixedDeduction:Number(document.getElementById("tyFixedDeduction")?.value || 0)
  };
  saveData();
}
function attachPaycheckSettingsListeners(){
  ["makHourlyRate","makHoursPerWorkday","makDeductionPercent","makFixedDeduction","tyHourlyRate","tyDefaultHours","tyDeductionPercent","tyFixedDeduction"].forEach(id=>{
    const el = document.getElementById(id);
    if(el && !el.dataset.listenerAttached){
      el.dataset.listenerAttached = "true";
      el.addEventListener("change", savePaycheckSettingsFromForm);
    }
  });
}


function recentChangeTimeLabel(iso){
  try{
    return new Date(iso).toLocaleString([], {month:"short", day:"numeric", hour:"numeric", minute:"2-digit"});
  } catch(err){ return "recently"; }
}
function renderRecentChanges(){
  const list = document.getElementById("recentChangesList");
  if(!list) return;
  const history = loadChangeHistory();
  const undoBtn = document.getElementById("undoLastChangeBtn");
  const clearBtn = document.getElementById("clearChangeHistoryBtn");
  if(undoBtn) undoBtn.disabled = !history.length;
  if(clearBtn) clearBtn.disabled = !history.length;

  if(!history.length){
    list.innerHTML = `<div class="empty">No undoable changes recorded yet. New local edits will appear here. Cloud save/load dates can be newer because undo history stays on this browser only.</div>`;
    return;
  }

  list.innerHTML = history.slice(0,8).map((item, index)=>{
    const canUndo = !!item.before && !item.storageLimited;
    return `
    <details class="template-row change-row" ${index === 0 ? "open" : ""}>
      <summary>
        <span>
          <span class="row-title">${item.label || "Changed Money Nest data"}${item.storageLimited ? " · storage-limited" : ""}</span>
          <span class="row-sub">${recentChangeTimeLabel(item.at)} · local browser history</span>
        </span>
        ${index === 0 && canUndo ? `<button type="button" class="ghost small" onclick="event.preventDefault(); event.stopPropagation(); undoLastChange();">Undo</button>` : ""}
      </summary>
      <div class="change-detail">${changeDetailsHTML(item, index)}</div>
    </details>`;
  }).join("");
}
function undoLastChange(){
  const history = loadChangeHistory();
  const item = history.shift();
  if(!item){ alert("No recent change to undo."); return; }
  if(!item.before || item.storageLimited){ alert("That recent change does not have an undo snapshot saved. Browser storage may have been full."); return; }
  if(!confirm(`Undo: ${item.label || "last change"}?`)) return;
  try{
    suppressChangeHistory = true;
    const restored = normalizeData(JSON.parse(item.before));
    persistPrimaryDataRaw(JSON.stringify(restored));
    data = restored;
    rootData = data;
    invalidateExpandedTransactionsCache();
    calendarMode = "real";
    planningScenarioId = "";
    saveChangeHistory(history);
    touchLocalMoneyNestData();
    suppressChangeHistory = false;
    renderSelectors();
    render();
    alert("Last change undone.");
  } catch(err){
    suppressChangeHistory = false;
    console.error(err);
    alert("Could not undo that change. Try restoring a JSON backup if needed.");
  }
}
window.undoLastChange = undoLastChange;
function clearChangeHistory(){
  if(!confirm("Clear recent change history? This does not change your Money Nest data.")) return;
  saveChangeHistory([]);
  renderRecentChanges();
  try{ renderMaintenanceCenter(); }catch(err){}
}
window.clearChangeHistory = clearChangeHistory;
function compactRecentChangesStorage(){
  const before=moneyNestLocalStorageSnapshot().historyBytes;
  const saved=saveChangeHistory(loadChangeHistory());
  const after=moneyNestLocalStorageSnapshot().historyBytes;
  renderRecentChanges();
  try{ renderMaintenanceCenter(); }catch(err){}
  alert(`Recent Changes storage compacted from ${formatDataSize(before)} to ${formatDataSize(after)}. ${saved.filter(item=>item.before && !item.storageLimited).length ? "Your newest undo snapshot was preserved." : "No full undo snapshot fit inside the safety budget; visible history breadcrumbs were kept where possible."}`);
}
window.compactRecentChangesStorage=compactRecentChangesStorage;


function renderDropdownDefaultsSettings(){
  const target = document.getElementById("dropdownDefaultsList");
  if(!target) return;
  const d = {...defaultUiPrefs.transactionFilterDefaults, ...transactionFilterDefaults};
  target.innerHTML = `
    <p class="hint">Choose what account/debt transaction dropdowns reset to. Last-used filters still save while you work; use Reset filters in ledgers to return here.</p>
    <div class="settings-default-grid">
      <label>Status
        <select id="defaultTxStatus">
          <option value="all" ${d.status==="all"?"selected":""}>All statuses</option>
          <option value="planned" ${d.status==="planned"?"selected":""}>Planned</option>
          <option value="cleared" ${d.status==="cleared"?"selected":""}>Cleared</option>
        </select>
      </label>
      <label>Category
        <select id="defaultTxCategory">
          <option value="all" ${d.category==="all"?"selected":""}>All categories</option>
          ${data.categories.map(c=>`<option value="${c.id}" ${d.category===c.id?"selected":""}>${c.emoji} ${c.name}</option>`).join("")}
        </select>
      </label>
      <label>Type
        <select id="defaultTxType">
          <option value="all" ${d.type==="all"?"selected":""}>All types</option>
          <option value="expense" ${d.type==="expense"?"selected":""}>Expenses</option>
          <option value="income" ${d.type==="income"?"selected":""}>Income</option>
          <option value="paycheck" ${d.type==="paycheck"?"selected":""}>Paychecks</option>
          <option value="transfer" ${d.type==="transfer"?"selected":""}>Transfers / payments</option>
        </select>
      </label>
      <label>Date range
        <select id="defaultTxDateRange">
          <option value="upcoming-90" ${d.dateRange==="upcoming-90"?"selected":""}>Upcoming 90 days</option>
          <option value="next-12" ${d.dateRange==="next-12"?"selected":""}>Next 12 months</option>
          <option value="this-month" ${d.dateRange==="this-month"?"selected":""}>This month</option>
          <option value="past-90" ${d.dateRange==="past-90"?"selected":""}>Past 90 days</option>
          <option value="all" ${d.dateRange==="all"?"selected":""}>All available dates</option>
        </select>
      </label>
      <label>Sort
        <select id="defaultTxSort">
          <option value="date-asc" ${d.sort==="date-asc"?"selected":""}>Date: soonest first</option>
          <option value="date-desc" ${d.sort==="date-desc"?"selected":""}>Date: newest / farthest first</option>
          <option value="amount-desc" ${d.sort==="amount-desc"?"selected":""}>Amount: high to low</option>
          <option value="amount-asc" ${d.sort==="amount-asc"?"selected":""}>Amount: low to high</option>
          <option value="category" ${d.sort==="category"?"selected":""}>Category A-Z</option>
        </select>
      </label>
    </div>
    <div class="inline-actions">
      <button class="primary small" onclick="saveDropdownDefaultsFromSettings()">Save dropdown defaults</button>
      <button class="ghost small" onclick="resetDropdownDefaults()">Reset defaults</button>
      <button class="ghost small" onclick="resetTransactionFiltersToDefaults()">Apply defaults now</button>
    </div>`;
}
window.saveDropdownDefaultsFromSettings = ()=>{
  transactionFilterDefaults = {
    status:document.getElementById("defaultTxStatus")?.value || "all",
    category:document.getElementById("defaultTxCategory")?.value || "all",
    type:document.getElementById("defaultTxType")?.value || "all",
    dateRange:document.getElementById("defaultTxDateRange")?.value || "upcoming-90",
    sort:document.getElementById("defaultTxSort")?.value || "date-asc"
  };
  saveUiPrefs();
  renderDropdownDefaultsSettings();
};
window.resetDropdownDefaults = ()=>{
  transactionFilterDefaults = {...defaultUiPrefs.transactionFilterDefaults};
  saveUiPrefs();
  renderDropdownDefaultsSettings();
};

function renderSettings(){
  applyMoneyNestPalette();
  renderAppearanceSettings();
  const categoryList = document.getElementById("categoryList");
  if(categoryList){
    categoryList.innerHTML = sortedCategories().map(c=>`
      <div class="category-row">
        <span class="cat-preview" style="background:${hexToSoft(effectiveCategoryColor(c))}"><i class="cat-dot" style="background:${effectiveCategoryColor(c)}"></i>${c.emoji} ${c.name}<small>${c.customColorOverride?"Custom color":paletteRoleLabel(c.paletteRole)}${SPENDING_BUCKET_IDS.includes(c.id)?" • Spending bucket":""}${normalizedCategorySpendingType(c)!=="auto"?` • Budget: ${normalizedCategorySpendingType(c)==="bills"?"Bills":"Extra spending"}`:""}</small></span>
        <button class="ghost small" onclick="simpleCategory('${c.id}')">Edit</button>
      </div>`).join("");
  }

  const catCount = document.getElementById("settingsCategoryCount");
  if(catCount) catCount.textContent = `${data.categories.length}`;

  renderPaycheckSettings();
  attachPaycheckSettingsListeners();

  renderTransactionTemplates();
  renderDropdownDefaultsSettings();
  renderCloudSyncSettings();

  const templateCount = document.getElementById("settingsTemplateCount");
  if(templateCount){
    const families=transactionTemplateFamilies({includeArchived:false});
    templateCount.textContent = `${families.length}`;
    templateCount.title = "active template titles";
  }

  renderRecentChanges();
}

function renderSelectors(){
  const accOptions = [`<option value="">None</option>`].concat(data.accounts.map(a=>`<option value="${a.id}">${a.name}</option>`)).join("");
  const catOptions = sortedCategories().map(c=>`<option value="${c.id}">${c.emoji} ${c.name}</option>`).join("");
  const activeDebtOptions = activeDebts().map(d=>`<option value="${d.id}">${d.company} • ${d.name}</option>`).join("");
  const archivedDebtOptions = archivedDebts().map(d=>`<option value="${d.id}" disabled>${d.company} • ${d.name} (Archived)</option>`).join("");
  const debtOptions = `<option value="">None</option>` + activeDebtOptions + (archivedDebtOptions ? `<optgroup label="Archived — history only">${archivedDebtOptions}</optgroup>` : "");
  document.getElementById("txAccount").innerHTML = accOptions;
  document.getElementById("txCategory").innerHTML = catOptions;
  const bucketSelect = document.getElementById("txSpendingBucket");
  if(bucketSelect) bucketSelect.innerHTML = `<option value="">None / shared</option>` + SPENDING_BUCKET_IDS.map(id=>`<option value="${id}">${escapeAttr(spendingBucketLabel(id,id))}</option>`).join("");
  document.getElementById("txDebt").innerHTML = debtOptions;
  document.getElementById("txDebtAccount").innerHTML = debtOptions;
  document.getElementById("txTransferTo").innerHTML = accOptions;
}


function getRealTx(id){ return data.transactions.find(t => t.id === id); }
function occurrenceForAction(tx, meta={}){
  if(!tx) return null;
  if(isRecurring(tx) && (meta.originalDate || meta.occurrenceDate)){
    return transactionForOccurrenceForm(tx, meta.originalDate || tx.date, meta.occurrenceDate || meta.originalDate || tx.date);
  }
  return tx;
}

window.toggleCleared = (id, meta={})=>{
  const tx = getRealTx(id);
  if(!tx) return;

  const originalDate = meta.originalDate || tx.date;
  const occurrenceDate = meta.occurrenceDate || originalDate;
  const actionTx = occurrenceForAction(tx, {originalDate, occurrenceDate}) || tx;
  const nextStatus = actionTx.status === "cleared" ? "planned" : "cleared";

  // Recurring rows are templates, so toggling cleared/planned should always
  // affect only the clicked occurrence. This keeps weekly paychecks, loan
  // payments, and other repeating items from all changing at once.
  if(isRecurring(tx)){
    const formTx = {
      ...actionTx,
      status: nextStatus,
      date: actionTx.date || occurrenceDate
    };
    if(nextStatus === "cleared" && formTx.pendingReimbursement){
      formTx.pendingReimbursement = false;
      formTx.reimbursementToAccountId = formTx.transferToAccountId || formTx.reimbursementToAccountId || "";
    }
    saveRecurringOccurrenceOverride(tx, formTx, originalDate, occurrenceDate);
  } else {
    tx.status = nextStatus;

    // Pending reimbursements should clear through the normal status toggle.
    // When Mak marks the reimbursement cleared, it becomes a regular cleared transfer
    // and should no longer stay in the pending/expected reimbursement bucket.
    if(nextStatus === "cleared" && tx.pendingReimbursement){
      tx.pendingReimbursement = false;
      tx.reimbursementToAccountId = tx.transferToAccountId || tx.reimbursementToAccountId || "";
    }
  }

  saveData();
  render();
};
function statusButton(tx, mode="normal"){
  if(mode === "hidden") return "";
  const id = tx.originalId || tx.id;
  const actionTx = (tx.generated || tx.originalDate) ? tx : (getRealTx(id) || tx);
  const isCleared = actionTx.status === "cleared";
  const originalDate = tx.originalDate || tx.date || "";
  const occurrenceDate = tx.date || originalDate;
  return `<button class="status-toggle ${isCleared ? "cleared" : "planned"}" title="Mark ${isCleared ? "planned" : "cleared"}" onclick="event.stopPropagation(); toggleCleared('${id}',{originalDate:'${originalDate}', occurrenceDate:'${occurrenceDate}'})">${isCleared ? "✓ Cleared" : "○ Planned"}</button>`;
}
window.duplicateTransaction = (id)=>{
  const source = getRealTx(id);
  if(!source) return;
  const copy = JSON.parse(JSON.stringify(source));
  copy.id = uid();
  copy.title = `${source.title} copy`;
  copy.status = "planned";
  openTransaction(null, copy);
  modalTitle.textContent = "Duplicate transaction";
  deleteTxBtn.style.display = "none";
  duplicateTxBtn.style.display = "none";
};


function askRecurringScope(mode){
  return new Promise(resolve=>{
    const modal = document.getElementById("recurringScopeModal");
    if(!modal){
      const one = confirm(mode === "delete"
        ? "Delete only this occurrence?\n\nOK = this occurrence only\nCancel = this and future occurrences"
        : "Save only this occurrence?\n\nOK = this occurrence only\nCancel = this and future occurrences");
      resolve(one ? "one" : "future");
      return;
    }

    const title = document.getElementById("recurringScopeTitle");
    const hint = document.getElementById("recurringScopeHint");
    const one = document.getElementById("scopeChoiceOne");
    const series = document.getElementById("scopeChoiceSeries");
    const all = document.getElementById("scopeChoiceAll");
    if(all) all.remove();
    const oneTitle = document.getElementById("scopeChoiceOneTitle");
    const oneSub = document.getElementById("scopeChoiceOneSub");
    const seriesTitle = document.getElementById("scopeChoiceSeriesTitle");
    const seriesSub = document.getElementById("scopeChoiceSeriesSub");
    const cancel = document.getElementById("cancelRecurringScope");
    const close = document.getElementById("closeRecurringScope");

    if(mode === "delete"){
      if(title) title.textContent = "Delete recurring transaction";
      if(hint) hint.textContent = "Past/cleared history will be kept. Choose whether to remove just this date or stop the series from here forward.";
      if(oneTitle) oneTitle.textContent = "Delete this occurrence only";
      if(oneSub) oneSub.textContent = "Remove only this one date.";
      if(seriesTitle) seriesTitle.textContent = "Delete this and future occurrences";
      if(seriesSub) seriesSub.textContent = "Keep past/cleared history and stop future repeats from this date forward.";
      if(series) series.classList.add("danger-choice");
    } else {
      if(title) title.textContent = "Save recurring transaction";
      if(hint) hint.textContent = "Past/cleared history will be kept. Choose whether this edit is only for this date or starts from here forward.";
      if(oneTitle) oneTitle.textContent = "This occurrence only";
      if(oneSub) oneSub.textContent = "Create a one-time change for this date.";
      if(seriesTitle) seriesTitle.textContent = "This and future occurrences";
      if(seriesSub) seriesSub.textContent = "Start the edited version from this date forward without changing past history.";
      if(series) series.classList.remove("danger-choice");
    }

    const cleanup = (value)=>{
      one.onclick = null;
      series.onclick = null;
      cancel.onclick = null;
      close.onclick = null;
      modal.oncancel = null;
      modal.close();
      resolve(value);
    };

    one.onclick = ()=>cleanup("one");
    series.onclick = ()=>cleanup("future");
    cancel.onclick = ()=>cleanup("");
    close.onclick = ()=>cleanup("");
    modal.oncancel = (e)=>{ e.preventDefault(); cleanup(""); };
    modal.showModal();
  });
}



function recurringScheduleSignature(tx){
  const r = tx?.recurrence || (tx?.repeat ? {type:"monthly", interval:1} : {type:"none", interval:1});
  const type = String(r.type || "none");
  const interval = Math.max(1, Number(r.interval || (type === "biweekly" ? 2 : 1)));
  const weekend = String(r.weekendHandling || "none");
  let anchor = String(tx?.date || "");
  try{
    const start = parseDate(tx?.date || todayISO());
    if(type === "monthly") anchor = `day:${start.getDate()}`;
    else if(type === "last-day-month") anchor = "last-day";
    else if(type === "yearly") anchor = `month-day:${start.getMonth()+1}-${start.getDate()}`;
    else if(type === "weekly" || type === "biweekly") anchor = `weekday:${Number(r.weekday ?? start.getDay())}`;
    else if(type === "nth-weekday") anchor = `nth:${Number(r.ordinal || 1)}:${Number(r.weekday ?? start.getDay())}`;
    else if(type === "every-x-days") anchor = `anchor:${String(tx?.date || "")}`;
  } catch(err){}
  if(type === "monthly-due-offset") anchor = `due-day:${parseDate(tx.date).getDate()}:minus-${Math.max(1,Math.min(31,Number(r.daysBeforeDue || 5)))}`;
  return [type, interval, anchor, weekend].join("|");
}
function recurringSeriesCoreKey(tx){
  return [
    String(tx?.title || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim(),
    String(tx?.accountId || ""),
    String(tx?.debtAccountId || ""),
    String(tx?.transferToAccountId || ""),
    String(tx?.linkedDebtId || ""),
    String(tx?.categoryId || ""),
    String(tx?.type || ""),
    recurringScheduleSignature(tx)
  ].join("|");
}
function recurringSeriesExplicitlyLinked(a, b){
  if(!a || !b) return false;
  const aIds = new Set([a.id, a.originalId, a.recurringSourceId, a.recurrenceSourceId].filter(Boolean));
  const bIds = new Set([b.id, b.originalId, b.recurringSourceId, b.recurrenceSourceId].filter(Boolean));
  return [...aIds].some(id=>bIds.has(id));
}
function dayBeforeISO(dateISO){
  try{ return toISO(addDays(parseDate(dateISO), -1)); }
  catch(err){ return ""; }
}
function recurringSeriesLikelySame(previousTx, nextTx){
  if(recurringSeriesExplicitlyLinked(previousTx, nextTx)) return true;
  const sameTitle = String(previousTx?.title || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim() === String(nextTx?.title || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const sameType = String(previousTx?.type || "") === String(nextTx?.type || "");
  const sameSource = String(previousTx?.accountId || "") === String(nextTx?.accountId || "");
  const sameCashDestination = String(previousTx?.transferToAccountId || "") === String(nextTx?.transferToAccountId || "");
  const sameDebtTarget = String(previousTx?.linkedDebtId || "") === String(nextTx?.linkedDebtId || "");
  const sameDebtAccount = String(previousTx?.debtAccountId || "") === String(nextTx?.debtAccountId || "");
  const sameCategory = String(previousTx?.categoryId || "") === String(nextTx?.categoryId || "");
  const sameRoute = sameSource && sameCashDestination && sameDebtTarget && sameDebtAccount;
  const sameSchedule = recurringScheduleSignature(previousTx) === recurringScheduleSignature(nextTx);
  // A shared title/route is not a series identity. Only consider unlinked legacy
  // fragments the same when their recurrence schedules also match.
  return sameSchedule && sameType && ((sameTitle && sameSource) || (sameRoute && (sameTitle || sameCategory)));
}
function recurringSeriesIsSplitPredecessor(previousTx, nextTx){
  if(!previousTx || !nextTx || previousTx.id === nextTx.id) return false;
  if(!isRecurring(previousTx) || !isRecurring(nextTx)) return false;
  if(!recurringSeriesLikelySame(previousTx, nextTx)) return false;
  return !!previousTx.recurrenceUntil && previousTx.recurrenceUntil === dayBeforeISO(nextTx.date);
}
function recurringSeriesLineageIds(baseTx){
  const ids = new Set(baseTx?.id ? [baseTx.id] : []);
  if(!baseTx) return ids;
  const recurringRows = (data.transactions || []).filter(isRecurring);
  let changed = true;
  while(changed){
    changed = false;
    recurringRows.forEach(candidate=>{
      if(ids.has(candidate.id)) return;
      const touches = recurringRows.some(member => ids.has(member.id) && (
        recurringSeriesIsSplitPredecessor(candidate, member) ||
        recurringSeriesIsSplitPredecessor(member, candidate)
      ));
      if(touches){ ids.add(candidate.id); changed = true; }
    });
  }
  return ids;
}
function canonicalRecurringSeries(baseTx){
  if(!baseTx) return null;
  const ids = recurringSeriesLineageIds(baseTx);
  const rows = (data.transactions || []).filter(tx=>ids.has(tx.id) && isRecurring(tx));
  if(!rows.length) return baseTx;
  const today = todayISO();
  return rows.sort((a,b)=>{
    const aActive = !a.recurrenceUntil || a.recurrenceUntil >= today ? 1 : 0;
    const bActive = !b.recurrenceUntil || b.recurrenceUntil >= today ? 1 : 0;
    if(aActive !== bActive) return bActive - aActive;
    return String(b.date || "").localeCompare(String(a.date || ""));
  })[0];
}
function recurringLinkedSourceId(tx){
  return tx?.recurringSourceId || tx?.recurrenceSourceId || tx?.originalId || "";
}
function materializeClearedSeriesHistory(template, targetSeriesId=""){
  if(!template || !isRecurring(template)) return 0;
  const horizon = template.recurrenceUntil && template.recurrenceUntil > todayISO()
    ? template.recurrenceUntil
    : toISO(addMonths(parseDate(todayISO()), 24));
  const occurrences = expandedTransactions(horizon).filter(row=>{
    const generatedFromTemplate = row.id === template.id || row.originalId === template.id;
    return generatedFromTemplate && row.status === "cleared";
  });
  let added = 0;
  occurrences.forEach(row=>{
    const originalDate = row.originalDate || row.date;
    const exists = (data.transactions || []).some(saved =>
      saved.id !== template.id &&
      !isRecurring(saved) &&
      saved.status === "cleared" &&
      (saved.originalDate || saved.date) === originalDate &&
      saved.date === row.date &&
      [targetSeriesId, template.id].includes(recurringLinkedSourceId(saved)) &&
      String(saved.title || "") === String(row.title || "") &&
      Math.abs(Number(saved.amount || 0) - Number(row.amount || 0)) < 0.001
    );
    if(exists) return;
    data.transactions.push({
      ...row,
      id: uid(),
      recurrence: {type:"none", interval:1, weekendHandling:"none"},
      repeat:false,
      generated:false,
      originalId:"",
      originalDate,
      overrideFrom: row.overrideFrom || "",
      recurringSourceId: targetSeriesId || "",
      recurrenceSourceId: targetSeriesId || "",
      wasRecurringOccurrence:true,
      dateOverrides:{},
      occurrenceOverrides:{},
      billArchived:false,
      billArchivedAt:"",
      billArchivedPreviousRecurrenceUntil:""
    });
    added++;
  });
  return added;
}
function consolidateRecurringFragments(keeperTx, lineageIds){
  if(!keeperTx) return {removedSeries:0, removedPlanned:0, materialized:0};
  const ids = lineageIds instanceof Set ? lineageIds : recurringSeriesLineageIds(keeperTx);
  let materialized = 0;
  (data.transactions || []).filter(tx=>ids.has(tx.id) && tx.id !== keeperTx.id && isRecurring(tx)).forEach(fragment=>{
    materialized += materializeClearedSeriesHistory(fragment, keeperTx.id);
    keeperTx.linkedTransactionIds = [...new Set([...(keeperTx.linkedTransactionIds || []), ...(fragment.linkedTransactionIds || [])])];
  });
  let removedSeries = 0;
  let removedPlanned = 0;
  data.transactions = (data.transactions || []).filter(row=>{
    if(ids.has(row.id) && row.id !== keeperTx.id && isRecurring(row)){
      removedSeries++;
      return false;
    }
    const sourceId = recurringLinkedSourceId(row);
    if(sourceId && ids.has(sourceId) && sourceId !== keeperTx.id){
      if(row.status === "cleared"){
        row.recurringSourceId = keeperTx.id;
        row.recurrenceSourceId = keeperTx.id;
        row.originalId = "";
        row.wasRecurringOccurrence = true;
        return true;
      }
      removedPlanned++;
      return false;
    }
    return true;
  });
  return {removedSeries, removedPlanned, materialized};
}
function replaceBillSeriesInPlace(baseTx, formTx, editMeta={}){
  if(!baseTx) return;
  const canonical = canonicalRecurringSeries(baseTx) || baseTx;
  const lineageIds = recurringSeriesLineageIds(canonical);
  consolidateRecurringFragments(canonical, lineageIds);
  materializeClearedSeriesHistory(canonical, canonical.id);

  let removedPlanned = 0;
  data.transactions = (data.transactions || []).filter(row=>{
    if(row.id === canonical.id) return true;
    if(recurringLinkedSourceId(row) !== canonical.id) return true;
    if(row.status === "cleared") return true;
    removedPlanned++;
    return false;
  });

  const existingLinked = [...(canonical.linkedTransactionIds || [])];
  const displayedOccurrenceDate = (canonical.recurrence?.type === "monthly-due-offset")
    ? (editMeta.originalDate || "") : (editMeta.occurrenceDate || "");
  const dateWasEdited = !!formTx.date && !!displayedOccurrenceDate && formTx.date !== displayedOccurrenceDate;
  const startDate = dateWasEdited
    ? formTx.date
    : (editMeta.originalDate || formTx.date || displayedOccurrenceDate || canonical.date);
  Object.assign(canonical, {
    ...formTx,
    id: canonical.id,
    date: startDate,
    recurrence: formTx.recurrence || canonical.recurrence || {type:"none", interval:1, weekendHandling:"none"},
    repeat:false,
    recurrenceUntil:"",
    billArchived:false,
    billArchivedAt:"",
    billArchivedPreviousRecurrenceUntil:"",
    dateOverrides:{},
    occurrenceOverrides:{},
    originalId:"",
    originalDate:"",
    recurringSourceId:"",
    recurrenceSourceId:"",
    wasRecurringOccurrence:false,
    linkedTransactionIds:[...new Set([...existingLinked, ...(formTx.linkedTransactionIds || [])])]
  });
  return {removedPlanned};
}
function deleteBillSeriesKeepClearedHistory(baseTx){
  if(!baseTx) return {removedSeries:0, removedPlanned:0, materialized:0};
  const canonical = canonicalRecurringSeries(baseTx) || baseTx;
  const ids = recurringSeriesLineageIds(canonical);
  let materialized = 0;
  (data.transactions || []).filter(tx=>ids.has(tx.id) && isRecurring(tx)).forEach(template=>{
    materialized += materializeClearedSeriesHistory(template, "");
  });
  let removedSeries = 0;
  let removedPlanned = 0;
  data.transactions = (data.transactions || []).filter(row=>{
    if(ids.has(row.id) && isRecurring(row)){
      removedSeries++;
      return false;
    }
    const sourceId = recurringLinkedSourceId(row);
    if(sourceId && ids.has(sourceId)){
      if(row.status === "cleared"){
        row.recurringSourceId = "";
        row.recurrenceSourceId = "";
        row.originalId = "";
        row.wasRecurringOccurrence = true;
        return true;
      }
      removedPlanned++;
      return false;
    }
    return true;
  });
  return {removedSeries, removedPlanned, materialized};
}
function repairSplitRecurringSeriesData(){
  let merged = 0;
  let removedPlanned = 0;
  let materialized = 0;
  let found = true;
  while(found){
    found = false;
    const recurringRows = (data.transactions || []).filter(isRecurring);
    outer:
    for(const previousTx of recurringRows){
      for(const nextTx of recurringRows){
        if(!recurringSeriesIsSplitPredecessor(previousTx, nextTx)) continue;
        const result = consolidateRecurringFragments(nextTx, new Set([previousTx.id, nextTx.id]));
        merged += result.removedSeries;
        removedPlanned += result.removedPlanned;
        materialized += result.materialized;
        found = true;
        break outer;
      }
    }
  }
  return {merged, removedPlanned, materialized};
}
window.repairRecurringSeriesData = ()=>{
  const result = repairSplitRecurringSeriesData();
  if(!result.merged && !result.removedPlanned && !result.materialized){
    alert("No split recurring series were found.");
    return;
  }
  saveData();
  alert(`Recurring series repaired. Combined ${result.merged} old split series, removed ${result.removedPlanned} stale planned rows, and preserved ${result.materialized} cleared history row${result.materialized === 1 ? "" : "s"}.`);
};
function deleteRecurringSeriesAndOrphans(baseTx){
  if(!baseTx) return;
  const canonical = canonicalRecurringSeries(baseTx) || baseTx;
  const lineageIds = recurringSeriesLineageIds(canonical);
  data.transactions = data.transactions.filter(tx=>{
    if(lineageIds.has(tx.id)) return false;
    const sourceId = recurringLinkedSourceId(tx);
    if(sourceId && lineageIds.has(sourceId)) return false;
    return true;
  });
}

function deleteRecurringOccurrence(baseTx, occurrenceOriginalDate, occurrenceDate){
  if(!baseTx) return;
  baseTx.dateOverrides ||= {};
  baseTx.occurrenceOverrides ||= {};

  const targetOriginal = occurrenceOriginalDate || baseTx.date;
  const targetDisplay = occurrenceDate || occurrenceOriginalDate || baseTx.date;

  const markSkipped = (originalISO)=>{
    if(!originalISO) return;
    baseTx.dateOverrides[originalISO] = RECURRENCE_SKIP_DATE;
    baseTx.occurrenceOverrides[originalISO] = {deleted:true};
  };

  // Direct skip for the source date we were given.
  markSkipped(targetOriginal);

  // If the Bills page/calendar passed the displayed/moved date, find the matching
  // recurrence source date and skip that too. This keeps Bills and Calendar in sync.
  try{
    const start = parseDate(baseTx.date);
    const target = targetDisplay;
    const searchStart = addDays(parseDate(target), -7);
    const searchEnd = addDays(parseDate(target), 7);
    let cursor = parseDate(toISO(searchStart));

    while(cursor <= searchEnd){
      if(recurrenceOccursOn(baseTx, cursor, start)){
        const originalISO = toISO(cursor);
        const moved = occurrenceDateFor(baseTx, cursor);
        if(originalISO === target || moved === target){
          markSkipped(originalISO);
        }
      }
      cursor = addDays(cursor, 1);
    }
  } catch(err){
    console.warn("Could not map deleted recurring occurrence", err);
  }
}


function deleteRecurringFuture(baseTx, originalDate){
  if(!baseTx) return;
  const cutoffISO = originalDate || baseTx.date;
  const cutoff = parseDate(cutoffISO);
  const until = addDays(cutoff, -1);

  // Stop the repeating generator before the clicked occurrence, which removes
  // the clicked date and every future generated date while keeping past history.
  baseTx.recurrenceUntil = toISO(until);

  // If this recurring item starts on/after the cutoff and is still planned,
  // remove the template row itself. Otherwise a first future occurrence can stay
  // visible because base occurrences are rendered before recurrence expansion.
  if(baseTx.date >= cutoffISO && baseTx.status !== "cleared"){
    data.transactions = data.transactions.filter(t=>t.id !== baseTx.id);
    return;
  }

  // Clean up any one-off overrides on or after the cutoff so edited/skipped
  // future occurrences do not hang around after choosing delete future.
  if(baseTx.occurrenceOverrides){
    Object.keys(baseTx.occurrenceOverrides).forEach(date=>{
      if(date >= cutoffISO) delete baseTx.occurrenceOverrides[date];
    });
  }
  if(baseTx.dateOverrides){
    Object.keys(baseTx.dateOverrides).forEach(date=>{
      if(date >= cutoffISO) delete baseTx.dateOverrides[date];
    });
  }
}

function deleteTransactionWithScope(id, scope="all", meta={}){
  const tx = data.transactions.find(t=>t.id===id);
  if(!tx) return;

  if(isRecurring(tx) && scope === "one"){
    deleteRecurringOccurrence(tx, meta.originalDate || tx.date, meta.occurrenceDate || meta.originalDate || tx.date);
  } else if(isRecurring(tx) && scope === "future"){
    deleteRecurringFuture(tx, meta.originalDate || tx.date);
  } else if(isRecurring(tx) && scope === "all"){
    deleteRecurringSeriesAndOrphans(tx);
  } else {
    data.transactions = data.transactions.filter(t=>t.id!==id);
  }
}

function transactionDeleteMeta(tx, meta={}){
  return {
    originalDate: meta.originalDate || tx?.date || "",
    occurrenceDate: meta.occurrenceDate || meta.originalDate || tx?.date || ""
  };
}
window.deleteTransactionById = async (id, meta={})=>{
  if(!id) return;
  const tx = data.transactions.find(t=>t.id===id);
  if(!tx) return;
  // v2-310: Context-menu actions close the menu before the recurring-scope dialog
  // resolves. Preserve the clicked occurrence metadata in this local snapshot so
  // deleting one generated occurrence cannot fall back to the series anchor date.
  const deleteMeta = transactionDeleteMeta(tx, meta);

  let scope = "all";
  if(isRecurring(tx)){
    scope = await askRecurringScope("delete");
    if(!scope) return;
  } else if(!confirm("Delete this transaction?")){
    return;
  }

  deleteTransactionWithScope(id, scope, deleteMeta);
  hideTxContextMenu();
  saveData();
  render();
};
let contextTxId = null;
let contextTxMeta = {};
function showTxContextMenu(event, id, meta={}){
  event.preventDefault();
  event.stopPropagation();
  contextTxId = id;
  contextTxMeta = meta || {};
  const menu = document.getElementById("txContextMenu");
  const tx = data.transactions.find(t => t.id === id);
  const toggle = document.getElementById("ctxToggleCleared");
  if(toggle && tx){
    const actionTx = occurrenceForAction(tx, {
      originalDate: meta.originalDate || tx.date,
      occurrenceDate: meta.occurrenceDate || meta.originalDate || tx.date
    }) || tx;
    toggle.textContent = actionTx.status === "cleared" ? "○ Mark planned" : "✓ Mark cleared";
  }
  const useCard = document.getElementById("ctxUseCardInstead");
  if(useCard && tx){
    const canUseCard = tx.type === "expense" && !tx.debtAccountId && !!tx.accountId;
    useCard.style.display = canUseCard ? "block" : "none";
  }
  const createCardPayment = document.getElementById("ctxCreateCardPayment");
  if(createCardPayment && tx){
    const debt = debtById(tx.debtAccountId);
    const canCreatePayment = tx.type === "expense" && !!tx.debtAccountId && isCreditCardDebt(debt);
    createCardPayment.style.display = canCreatePayment ? "block" : "none";
  }
  const markReimbursed = document.getElementById("ctxMarkReimbursed");
  if(markReimbursed) markReimbursed.style.display = "none";
  const endRepeat = document.getElementById("ctxEndRepeat");
  if(endRepeat && tx){
    const canEndRepeat = isRecurring(tx) && !tx.billArchived;
    endRepeat.style.display = canEndRepeat ? "block" : "none";
    endRepeat.textContent = tx.recurrenceUntil ? "⏹ Change repeat end…" : "⏹ End repeat…";
  }
  const stopWhenMove=document.getElementById("ctxPlanStopAtMove");
  if(stopWhenMove){
    const canToggle=!!tx && isPlanningDataContext() && isRecurring(tx) && !tx.billArchived;
    stopWhenMove.style.display=canToggle ? "block" : "none";
    if(canToggle){
      const selected=(activePlanningScenario()?.endOnMoveSeriesIds || []).includes(tx.id);
      stopWhenMove.textContent=selected ? "🏠 Keep bill after move (undo)" : "🏠 Stop bill when we move";
    }
  }
  menu.classList.add("open");

  const menuWidth = 235;
  const menuHeight = Math.max(235, menu.offsetHeight || 0);
  const x = Math.min(event.clientX, window.innerWidth - menuWidth - 8);
  const y = Math.min(event.clientY, window.innerHeight - menuHeight - 8);
  menu.style.left = `${Math.max(8, x)}px`;
  menu.style.top = `${Math.max(8, y)}px`;
}
window.showTxActionsFromButton = (button)=>{
  const row = button?.closest?.("[data-tx]");
  if(!row) return;
  const rect = button.getBoundingClientRect();
  showTxContextMenu({
    preventDefault(){},
    stopPropagation(){},
    clientX:Math.min(rect.right, window.innerWidth - 8),
    clientY:Math.min(rect.bottom + 6, window.innerHeight - 8)
  }, row.dataset.tx, {
    originalDate:row.dataset.originalDate || "",
    occurrenceDate:row.dataset.occurrenceDate || ""
  });
};

function hideTxContextMenu(){
  const menu = document.getElementById("txContextMenu");
  if(menu) menu.classList.remove("open");
  contextTxId = null;
  contextTxMeta = {};
}
function attachTransactionContextMenus(){
  document.querySelectorAll("[data-tx]").forEach(el=>{
    el.oncontextmenu = (event)=>showTxContextMenu(event, el.dataset.tx, {
      originalDate: el.dataset.originalDate || "",
      occurrenceDate: el.dataset.occurrenceDate || ""
    });

    // v2-240: touch users can long-press a transaction for the same quick actions
    // as desktop right-click, without permanently consuming chip width with a dots button.
    if(MONEY_NEST_HAS_TOUCH && !el.dataset.longPressReady){
      el.dataset.longPressReady = "1";
      let pressTimer = null;
      let startX = 0;
      let startY = 0;
      const cancelPress = ()=>{ if(pressTimer){ clearTimeout(pressTimer); pressTimer = null; } };
      el.addEventListener("pointerdown", event=>{
        if(event.pointerType === "mouse") return;
        startX = event.clientX;
        startY = event.clientY;
        cancelPress();
        pressTimer = setTimeout(()=>{
          pressTimer = null;
          if(navigator.vibrate) navigator.vibrate(20);
          el.dataset.suppressNextClick = "1";
          showTxContextMenu({
            preventDefault(){},
            stopPropagation(){},
            clientX:event.clientX,
            clientY:event.clientY
          }, el.dataset.tx, {
            originalDate:el.dataset.originalDate || "",
            occurrenceDate:el.dataset.occurrenceDate || ""
          });
        }, 520);
      }, {passive:true});
      el.addEventListener("pointermove", event=>{
        if(Math.abs(event.clientX-startX)>10 || Math.abs(event.clientY-startY)>10) cancelPress();
      }, {passive:true});
      ["pointerup","pointercancel","pointerleave"].forEach(name=>el.addEventListener(name,cancelPress,{passive:true}));
      el.addEventListener("click", event=>{
        if(el.dataset.suppressNextClick === "1"){
          event.preventDefault();
          event.stopPropagation();
          delete el.dataset.suppressNextClick;
        }
      }, true);
    }
  });
}

function safeAmountExpressionValue(expression){
  const cleaned = String(expression || "")
    .replace(/[,$]/g, "")
    .replace(/[×x]/gi, "*")
    .replace(/[÷]/g, "/")
    .trim();
  if(!cleaned) throw new Error("Enter something to calculate first.");
  if(!/^[0-9+\-*/().\s]+$/.test(cleaned)){
    throw new Error("Use only numbers, +, -, ×, ÷, *, /, and parentheses.");
  }
  const result = Function(`"use strict"; return (${cleaned});`)();
  if(!Number.isFinite(result)) throw new Error("That calculation did not return a usable number.");
  return Math.round(result * 100) / 100;
}
window.toggleAmountCalculator = ()=>{
  const panel = document.getElementById("txAmountCalcPanel");
  if(!panel) return;
  panel.hidden = !panel.hidden;
  if(!panel.hidden) document.getElementById("txAmountCalcExpression")?.focus();
};
window.clearAmountCalculator = ()=>{
  const input = document.getElementById("txAmountCalcExpression");
  if(input) input.value = "";
};
window.calculateTransactionAmount = ()=>{
  try{
    const input = document.getElementById("txAmountCalcExpression");
    const panel = document.getElementById("txAmountCalcPanel");
    const result = safeAmountExpressionValue(input?.value || "");
    txAmount.value = result.toFixed(2);
    if(input) input.value = "";
    if(panel) panel.hidden = true;
    updateTransactionFormUI();
    txAmount.focus();
  } catch(err){
    alert(`Calculator error: ${err.message || err}`);
  }
};

function syncTransactionClearedControl(){
  const checkbox = document.getElementById("txCleared");
  const status = document.getElementById("txStatus");
  if(checkbox && status) checkbox.checked = status.value === "cleared";
}
function syncTransactionStatusFromCleared(){
  const checkbox = document.getElementById("txCleared");
  const status = document.getElementById("txStatus");
  if(!checkbox || !status) return;
  status.value = checkbox.checked ? "cleared" : "planned";
}

function updateTransactionDisclosureSummaries(){
  const routingSummary=document.getElementById("txRoutingSummary");
  const routingDetails=document.getElementById("txRoutingDetails");
  const type=document.getElementById("txType")?.value || "expense";
  if(routingDetails) routingDetails.style.display = ["expense","transfer"].includes(type) ? "block" : "none";
  if(routingSummary){
    if(type === "transfer"){
      const target = accountById(document.getElementById("txTransferTo")?.value)?.name || debtById(document.getElementById("txDebt")?.value)?.name || "Choose destination";
      routingSummary.textContent = target;
    } else {
      const card = debtById(document.getElementById("txDebtAccount")?.value);
      routingSummary.textContent = card ? (card.name || card.company || "Card selected") : "Optional card/debt";
    }
  }
  const notesSummary=document.getElementById("txNotesSummary");
  if(notesSummary) notesSummary.textContent = String(document.getElementById("txNotes")?.value || "").trim() ? "Added" : "Optional";
}

function updateTransactionFormUI(){
  syncTransactionClearedControl();
  const type = txType.value;

  if(type === "paycheck" && (!txCategory.value || txCategory.value === "unassigned")){
    txCategory.value = "income";
  }

  txDebtAccount.closest("label").style.display = type === "expense" ? "grid" : "none";
  txTransferTo.closest("label").style.display = type === "transfer" ? "grid" : "none";
  txDebt.closest("label").style.display = type === "transfer" ? "grid" : "none";

  if(type !== "expense") txDebtAccount.value = "";
  if(type !== "transfer"){
    txTransferTo.value = "";
    txDebt.value = "";
  }

  const routingDetails=document.getElementById("txRoutingDetails");
  if(routingDetails && type === "transfer") routingDetails.open = true;

  const loanDebt = debtById(txDebt.value);
  const showLoanBreakdown = type === "transfer" && !!txDebt.value && isLoanDebt(loanDebt);
  const loanWrap = document.getElementById("txLoanBreakdownWrap");
  if(loanWrap){
    loanWrap.style.display = showLoanBreakdown ? "block" : "none";
    if(showLoanBreakdown && txStatus.value === "cleared") loanWrap.open = true;
  }
  if(!showLoanBreakdown){
    ["txLoanPrincipal","txLoanInterest","txLoanFees"].forEach(id=>{ const el = document.getElementById(id); if(el) el.value = ""; });
  } else {
    const total = Number(txAmount.value || 0);
    const interestEl = document.getElementById("txLoanInterest");
    const feesEl = document.getElementById("txLoanFees");
    const principalInput = document.getElementById("txLoanPrincipal");
    const hasManualBreakdown = principalInput?.value !== "" || interestEl?.value !== "" || feesEl?.value !== "";
    const tempLoanTx = {
      amount: total,
      date: txDate.value || todayISO(),
      type: "transfer",
      status: txStatus.value || "planned",
      linkedDebtId: txDebt.value,
      recurrence: buildRecurrenceFromForm(),
      loanPrincipalAmount: principalInput?.value === "" ? "" : Number(principalInput?.value || 0),
      loanInterestAmount: interestEl?.value === "" ? "" : Number(interestEl?.value || 0),
      loanFeeAmount: feesEl?.value === "" ? "" : Number(feesEl?.value || 0)
    };
    const sameLoanPayments = expandedTransactions(toISO(addMonths(parseDate(txDate.value || todayISO()), 2)))
      .filter(p => p.linkedDebtId === txDebt.value && p.type === "transfer");
    const estimate = loanForecastBreakdownForPayment(loanDebt, tempLoanTx, {estimateFuture:!hasManualBreakdown, allPayments:[...sameLoanPayments, tempLoanTx]});
    const hint = document.getElementById("txLoanBreakdownHint");
    if(hint){
      const sourceText = estimate.estimated ? ` Estimated from ${estimate.source}.` : "";
      const detailText = estimate.estimated
        ? `Auto estimate: principal ${money(estimate.principal)}, interest ${money(estimate.interest)}, fees ${money(estimate.fees)}.`
        : `Manual split: principal ${money(estimate.principal)}, interest ${money(estimate.interest)}, fees ${money(estimate.fees)}.`;
      hint.textContent = `${detailText} This payment will lower the loan balance by ${money(estimate.principal)}.${sourceText}`;
    }
  }

  const autoLabel = document.getElementById("autoPaycheckLabel");
  const hoursWrap = document.getElementById("paycheckHoursWrap");
  const hoursInput = document.getElementById("txPaycheckHoursOverride");
  const autoHint = document.getElementById("autoPaycheckHint");
  const profilePack = paycheckProfileForAccount(txAccount.value);
  const isPaycheckCalc = type === "paycheck" && !!profilePack;

  if(autoLabel) autoLabel.style.display = isPaycheckCalc ? "flex" : "none";
  if(hoursWrap) hoursWrap.style.display = isPaycheckCalc ? "grid" : "none";

  if(autoHint){
    if(isPaycheckCalc){
      const tempTx = {
        type:"paycheck",
        accountId:txAccount.value,
        date:txDate.value || todayISO(),
        paycheckHoursOverride: hoursInput?.value || ""
      };
      const info = paycheckAmountForTransaction(tempTx, txDate.value || todayISO());
      const periodText = info.periodStart && info.periodEnd ? ` • ${info.periodStart} to ${info.periodEnd}` : "";
      autoHint.textContent = `Auto-calc available for ${profilePack.owner}: ${money(info.amount)} net estimate from ${info.hours} hours @ ${money(info.hourlyRate)}/hr, ${info.deductionPercent}% estimated deductions${periodText}.`;
      if(document.getElementById("txAutoPaycheck")?.checked){
        txAmount.value = info.amount;
      }
    } else {
      autoHint.textContent = "";
      if(document.getElementById("txAutoPaycheck")) txAutoPaycheck.checked = false;
      if(hoursWrap) hoursWrap.style.display = "none";
    }
  }
  updateTransactionDisclosureSummaries();
}

["txType","txStatus","txAccount","txDate","txDebtAccount","txTransferTo","txDebt","txAmount","txLoanPrincipal","txLoanInterest","txLoanFees","txPaycheckHoursOverride"].forEach(id=>{
  const el = document.getElementById(id);
  if(el) el.addEventListener("change", ()=>{
    updateTransactionFormUI();
  });
  if(el && ["txPaycheckHoursOverride","txAmount","txLoanPrincipal","txLoanInterest","txLoanFees"].includes(id)) el.addEventListener("input", updateTransactionFormUI);
});
const txTitleTemplateEl = document.getElementById("txTitle");
if(txTitleTemplateEl){
  txTitleTemplateEl.addEventListener("input", renderTemplateSuggestions);
  txTitleTemplateEl.addEventListener("focus", renderTemplateSuggestions);
  txTitleTemplateEl.addEventListener("blur", ()=>setTimeout(()=>{
    const box = document.getElementById("txTemplateSuggestions");
    // v2-254: moving focus from the title into the suggestion popover (for
    // example, opening a family's “options” disclosure) must not dismiss it.
    if(box && box.contains(document.activeElement)) return;
    hideTemplateSuggestions();
  }, 180));
}
document.getElementById("txNotes")?.addEventListener("input", updateTransactionDisclosureSummaries);
document.getElementById("txCleared")?.addEventListener("change", ()=>{
  syncTransactionStatusFromCleared();
  updateTransactionFormUI();
});
document.getElementById("txAmountCalcExpression")?.addEventListener("keydown", e=>{
  if(e.key === "Enter"){
    e.preventDefault();
    calculateTransactionAmount();
  } else if(e.key === "Escape"){
    e.preventDefault();
    const panel = document.getElementById("txAmountCalcPanel");
    if(panel) panel.hidden = true;
    txAmount.focus();
  }
});

if(document.getElementById("txAutoPaycheck")){
  txAutoPaycheck.addEventListener("change", ()=>{
    updateTransactionFormUI();
  });
}

let txEditMeta = { generated:false, originalDate:"", occurrenceDate:"" };
let billSeriesEditId = "";

function transactionPayloadFromForm(id){
  const autoPaycheck = !!document.getElementById("txAutoPaycheck")?.checked;
  const hoursOverride = document.getElementById("txPaycheckHoursOverride")?.value || "";
  const tempTx = {
    id,
    title: txTitle.value,
    amount: Number(txAmount.value || 0),
    date: txDate.value,
    type: txType.value,
    status: txStatus.value,
    accountId: txAccount.value,
    debtAccountId: txDebtAccount.value,
    categoryId: txCategory.value,
    spendingBucketId: normalizedSpendingBucketId(document.getElementById("txSpendingBucket")?.value),
    transferToAccountId: txTransferTo.value,
    linkedDebtId: txDebt.value,
    loanPrincipalAmount: document.getElementById("txLoanPrincipal")?.value === "" ? "" : Number(document.getElementById("txLoanPrincipal")?.value || 0),
    loanInterestAmount: document.getElementById("txLoanInterest")?.value === "" ? "" : Number(document.getElementById("txLoanInterest")?.value || 0),
    loanFeeAmount: document.getElementById("txLoanFees")?.value === "" ? "" : Number(document.getElementById("txLoanFees")?.value || 0),
    loanBalanceAdjustment: "",
    autoPaycheck,
    autoMakPaycheck: autoPaycheck && isMakAccountId(txAccount.value),
    paycheckHoursOverride: hoursOverride === "" ? "" : Number(hoursOverride),
    recurrence: buildRecurrenceFromForm(),
    recurrenceUntil: txRepeatRule.value === "none" ? "" : (document.getElementById("txRecurrenceUntil")?.value || ""),
    repeat: false,
    notes: txNotes.value,
    dateOverrides: {},
    linkedTransactionIds: [...txPreservedLinkedTransactionIds]
  };

  const calc = autoPaycheck && tempTx.type === "paycheck" ? paycheckAmountForTransaction(tempTx, tempTx.date) : null;

  return {
    ...tempTx,
    amount: calc ? calc.amount : tempTx.amount,
    categoryId: tempTx.categoryId || "income",
    autoPaycheckInfo: calc || undefined
  };
}


function updateSeriesFromDate(baseTx, formTx, occurrenceOriginalDate){
  const cutoffISO = occurrenceOriginalDate || baseTx.date;

  // First/base occurrence: update the recurring transaction directly. This is
  // safe for future-first templates, but the UI no longer offers a "whole past
  // series" option.
  if(!occurrenceOriginalDate || occurrenceOriginalDate === baseTx.date){
    Object.assign(baseTx, {...formTx, id:baseTx.id, dateOverrides: baseTx.dateOverrides || {}, occurrenceOverrides: baseTx.occurrenceOverrides || {}});
    return;
  }

  // Future generated occurrence: end the old series BEFORE this occurrence,
  // then start a new recurring series on the edited date. This makes "this and
  // future occurrences" actually stop all old future generated transactions.
  deleteRecurringFuture(baseTx, cutoffISO);

  data.transactions.push({
    ...formTx,
    id: uid(),
    date: formTx.date || cutoffISO,
    recurrence: formTx.recurrence || baseTx.recurrence || {type:"none", interval:1},
    repeat:false,
    dateOverrides:{},
    occurrenceOverrides:{}
  });
}

const txModal = document.getElementById("transactionModal");
document.getElementById("quickAddBtn").onclick = () => {
  const defaults = {};
  if(moneyNestIsPhone() && currentView === "calendar" && accountById(calendarFilter)) defaults.accountId = calendarFilter;
  openTransaction(null, defaults);
};
if(document.getElementById("clearRecentBtn")) clearRecentBtn.onclick = ()=>{
  recentPlaces = [];
  try{ localStorage.removeItem(`${STORAGE_KEY}.recentPlaces`); } catch(err){}
  renderRecentPlaces();
};
document.getElementById("closeModal").onclick = () => { billSeriesEditId = ""; txModal.close(); };
document.getElementById("cancelTxBtn").onclick = () => { billSeriesEditId = ""; txModal.close(); };
// v2-274: Search remains open behind a transaction editor. When the editor closes,
// refresh the same query in place so saving/editing never forces the user to restart Search.
txModal.addEventListener("close", ()=>{
  hideTemplateSuggestions();
  const searchModal = document.getElementById("globalSearchModal");
  if(!searchModal?.open) return;
  const searchInput = document.getElementById("globalSearchInput");
  renderGlobalSearch(searchInput?.value || "");
});
document.getElementById("transactionForm").onsubmit = async (e)=>{
  e.preventDefault();
  const id = document.getElementById("txId").value || uid();
  const existing = data.transactions.find(t=>t.id===id);
  if(txRepeatRule.value === "monthly-due-offset"){
    const offsetValue=Number(document.getElementById("txDaysBeforeDue")?.value);
    if(!Number.isInteger(offsetValue) || offsetValue < 1 || offsetValue > 31){
      alert("Choose a whole number between 1 and 31 days before the due date.");
      return;
    }
  }
  const formTx = transactionPayloadFromForm(id);
  if(existing?.pendingReimbursement){
    formTx.pendingReimbursement = formTx.status === "cleared" ? false : existing.pendingReimbursement;
    formTx.reimbursementToAccountId = existing.reimbursementToAccountId || existing.transferToAccountId || "";
  }
  if(existing?.type === "debt-adjustment"){
    formTx.type = "debt-adjustment";
    formTx.linkedDebtId = existing.linkedDebtId || formTx.linkedDebtId;
    formTx.accountId = "";
    formTx.debtAccountId = "";
    formTx.transferToAccountId = "";
    formTx.loanBalanceAdjustment = existing.loanBalanceAdjustment || 0;
  }

  // Existing template families may continue learning lightweight variants. A
  // brand-new title family is opt-in so one-off/temporary transactions do not
  // silently create template clutter. This never affects whether the transaction saves.
  const templateEligible = !isPlanningDataContext() && transactionCanBecomeTemplate(formTx);
  const templateFamilyExists = templateEligible && hasActiveTransactionTemplateFamily(formTx.title);
  let shouldRememberTemplate = templateEligible && templateFamilyExists;
  if(templateEligible && !templateFamilyExists){
    shouldRememberTemplate = confirm(`Save “${String(formTx.title || "").trim()}” as a transaction template for future use?\n\nCancel saves only this transaction.`);
  }

  const isRecurringEdit = !!existing && isRecurring(existing);
  const editingBillSeries = !!billSeriesEditId && existing?.id === billSeriesEditId;
  const scope = isRecurringEdit ? (editingBillSeries ? "future" : await askRecurringScope("save")) : "future";
  if(isRecurringEdit && !scope) return;

  if(existing && isRecurringEdit && scope === "one"){
    if(formTx.recurrence.type === "monthly-due-offset"){
      // The editor exposes the due date; one-off overrides must retain the
      // concrete posting date, or they would incorrectly land on the due day.
      formTx.date = occurrenceDateFor(formTx, parseDate(formTx.date));
    }
    saveRecurringOccurrenceOverride(existing, formTx, txEditMeta.originalDate || existing.date, txEditMeta.occurrenceDate || existing.date);
  } else if(existing && isRecurringEdit && scope === "future"){
    if(editingBillSeries) replaceBillSeriesInPlace(existing, formTx, txEditMeta);
    else updateSeriesFromDate(existing, formTx, txEditMeta.originalDate || existing.date);
  } else if(existing){
    Object.assign(existing, {...formTx, dateOverrides: existing.dateOverrides || {}});
  } else {
    data.transactions.push(formTx);
  }

  if(shouldRememberTemplate) rememberTransactionTemplate(formTx);
  billSeriesEditId = "";
  txModal.close();
  saveData();
  render();
  renderTransactionTemplates();
  renderDropdownDefaultsSettings();
};
document.getElementById("deleteTxBtn").onclick = async ()=>{
  const id = txId.value;
  if(!id) return;
  const tx = data.transactions.find(t=>t.id===id);
  if(!tx) return;

  const deletingBillSeries = !!billSeriesEditId && tx.id === billSeriesEditId;
  if(deletingBillSeries){
    if(!confirm(`Delete the entire ${tx.title} recurring series? Cleared history will stay as normal transactions, while the repeating rule and every uncleared occurrence will be removed.`)) return;
    deleteBillSeriesKeepClearedHistory(tx);
  } else {
    let scope = "all";
    if(isRecurring(tx)){
      scope = await askRecurringScope("delete");
      if(!scope) return;
    } else if(!confirm("Delete this transaction?")){
      return;
    }
    deleteTransactionWithScope(id, scope, txEditMeta);
  }

  billSeriesEditId = "";
  txModal.close();
  saveData();
  render();
};
document.getElementById("duplicateTxBtn").onclick = ()=>{
  const id = txId.value;
  if(id){ txModal.close(); duplicateTransaction(id); }
};
window.openTransaction = (id=null, defaults={})=>{
  hideTemplateSuggestions();
  const baseTx = data.transactions.find(t=>t.id===id);
  const occurrenceOriginalDate = defaults.occurrenceOriginalDate || baseTx?.date || defaults.date || todayISO();
  const occurrenceDate = defaults.occurrenceDate || defaults.date || baseTx?.date || todayISO();
  const tx = baseTx && isRecurring(baseTx) ? transactionForOccurrenceForm(baseTx, occurrenceOriginalDate, occurrenceDate) : baseTx;

  txEditMeta = {
    generated: !!defaults.generated,
    originalDate: occurrenceOriginalDate,
    occurrenceDate
  };

  const planningPrefix=isPlanningDataContext() ? "🧪 " : "";
  modalTitle.textContent = planningPrefix + (billSeriesEditId && baseTx?.id === billSeriesEditId ? "Edit bill series" : (tx ? "Edit transaction" : "Add transaction"));
  txId.value = tx?.id || "";
  txTitle.value = tx?.title || defaults.title || "";
  txAmount.value = tx?.amount || defaults.amount || "";
  if((tx?.autoPaycheck || tx?.autoMakPaycheck || defaults.autoPaycheck || defaults.autoMakPaycheck) && (tx?.type || defaults.type) === "paycheck"){
    const payDate = occurrenceDate;
    const tempTx = {...(tx || {}), ...(defaults || {}), date:payDate, accountId: tx?.accountId || defaults.accountId || ""};
    const info = paycheckAmountForTransaction(tempTx, payDate);
    if(info) txAmount.value = info.amount;
  }
  // Monthly offset rules are anchored to the due date, not the withdrawal.
  // Show the editable due date while keeping the clicked posting date in meta.
  txDate.value = tx && baseTx?.recurrence?.type === "monthly-due-offset"
    ? occurrenceOriginalDate : (tx ? occurrenceDate : (defaults.date || todayISO()));
  txType.value = tx?.type || defaults.type || "expense";
  txStatus.value = tx?.status || defaults.status || "planned";
  txAccount.value = tx?.accountId || defaults.accountId || "";
  txDebtAccount.value = tx?.debtAccountId || defaults.debtAccountId || "";
  txCategory.value = tx?.categoryId || defaults.categoryId || data.categories[0]?.id;
  if(document.getElementById("txSpendingBucket")) txSpendingBucket.value = normalizedSpendingBucketId(tx?.spendingBucketId || defaults.spendingBucketId || effectiveTransactionSpendingBucketId(tx));
  txTransferTo.value = tx?.transferToAccountId || defaults.transferToAccountId || "";
  txDebt.value = tx?.linkedDebtId || defaults.linkedDebtId || "";
  if(document.getElementById("txLoanPrincipal")) txLoanPrincipal.value = tx?.loanPrincipalAmount ?? defaults.loanPrincipalAmount ?? "";
  if(document.getElementById("txLoanInterest")) txLoanInterest.value = tx?.loanInterestAmount ?? defaults.loanInterestAmount ?? "";
  if(document.getElementById("txLoanFees")) txLoanFees.value = tx?.loanFeeAmount ?? defaults.loanFeeAmount ?? "";
  if(document.getElementById("txAutoPaycheck")) txAutoPaycheck.checked = !!(tx?.autoPaycheck || tx?.autoMakPaycheck || defaults.autoPaycheck || defaults.autoMakPaycheck);
  if(document.getElementById("txPaycheckHoursOverride")) txPaycheckHoursOverride.value = tx?.paycheckHoursOverride ?? defaults.paycheckHoursOverride ?? "";
  setRecurrenceForm(tx?.recurrence || (tx?.repeat ? {type:"monthly", interval:1} : defaults.recurrence) || {type:"none", interval:1}, occurrenceDate);
  const recurrenceUntilInput = document.getElementById("txRecurrenceUntil");
  if(recurrenceUntilInput) recurrenceUntilInput.value = tx?.recurrenceUntil || defaults.recurrenceUntil || "";
  updateRecurrenceUI();
  txNotes.value = tx?.notes || defaults.notes || "";
  txPreservedLinkedTransactionIds = Array.isArray(tx?.linkedTransactionIds) ? [...tx.linkedTransactionIds] : (Array.isArray(defaults.linkedTransactionIds) ? [...defaults.linkedTransactionIds] : []);
  const calcPanel = document.getElementById("txAmountCalcPanel");
  const calcInput = document.getElementById("txAmountCalcExpression");
  if(calcPanel) calcPanel.hidden = true;
  if(calcInput) calcInput.value = "";

  const isRecurringEdit = !!tx && isRecurring(tx);

  deleteTxBtn.style.display = tx ? "inline-block" : "none";
  duplicateTxBtn.style.display = tx ? "inline-block" : "none";
  const directCardPaymentBtn = document.getElementById("createCardPaymentTxBtn");
  if(directCardPaymentBtn){
    const debt = tx ? debtById(tx.debtAccountId) : null;
    const canCreateCardPayment = !!tx && tx.type === "expense" && !!tx.debtAccountId && isCreditCardDebt(debt);
    directCardPaymentBtn.style.display = canCreateCardPayment ? "inline-block" : "none";
    directCardPaymentBtn.onclick = canCreateCardPayment ? ()=>{
      const chargeId = baseTx?.id || tx?.id;
      const meta = {...txEditMeta};
      txModal.close();
      createCardPaymentForCharge(chargeId, meta);
    } : null;
  }
  updateTransactionFormUI();
  const routingDetails=document.getElementById("txRoutingDetails");
  if(routingDetails) routingDetails.open = txType.value === "transfer" || !!txDebtAccount.value || !!txTransferTo.value || !!txDebt.value;
  const repeatDetails=document.getElementById("txRepeatDetails");
  if(repeatDetails) repeatDetails.open = !!tx && isRecurringEdit;
  const notesDetails=document.getElementById("txNotesDetails");
  if(notesDetails) notesDetails.open = false;
  updateTransactionDisclosureSummaries();
  txModal.classList.toggle("mobile-quick-add", moneyNestIsPhone() && !tx);
  txModal.classList.toggle("mobile-transaction-edit", moneyNestIsPhone() && !!tx);
  txModal.showModal();
  if(moneyNestIsPhone() && !tx){
    setTimeout(()=>{
      const first = txTitle.value ? txAmount : txTitle;
      try{ first?.focus({preventScroll:true}); }catch(err){ first?.focus(); }
    },50);
  }
};

function setRecurringSeriesEndDate(tx, endDate){
  if(!tx || !isRecurring(tx) || !endDate || endDate < tx.date) return false;
  tx.recurrenceUntil = endDate;
  return true;
}

function openEndRecurringSeries(id, meta={}){
  const tx = data.transactions.find(item=>item.id===id);
  if(!tx || !isRecurring(tx)){
    alert("That transaction is not part of a recurring series.");
    return;
  }
  const clickedDate = meta.occurrenceDate || meta.originalDate || tx.recurrenceUntil || tx.date || todayISO();
  const currentEnd = tx.recurrenceUntil || "";
  simpleTitle.textContent = currentEnd ? "Change repeat end" : "End recurring series";
  simpleFields.innerHTML = `
    <p class="hint">This changes the recurring series itself, so it does not matter which occurrence you opened. The clicked occurrence is only used as the suggested date.</p>
    <label>Repeat through
      <input id="seriesEndDate" type="date" min="${tx.date}" value="${currentEnd || clickedDate}" required>
    </label>
    <p class="hint">The selected date is the last date the rule is allowed to generate. Saved/cleared history before it stays intact.</p>`;
  simpleSubmit = ()=>{
    const endDate = document.getElementById("seriesEndDate")?.value || "";
    if(!endDate) return false;
    if(!setRecurringSeriesEndDate(tx, endDate)){
      alert(`Choose ${tx.date} or later.`);
      return false;
    }
    return true;
  };
  simpleDelete = null;
  deleteSimpleBtn.style.display = "none";
  simpleModal.showModal();
}
window.openEndRecurringSeries = openEndRecurringSeries;

const simpleModal = document.getElementById("simpleModal");
let simpleSubmit = null, simpleDelete = null, simpleAfterClose = null;
function runSimpleAfterClose(){
  deleteSimpleBtn.textContent="Delete";
  const callback=simpleAfterClose;
  simpleAfterClose=null;
  if(callback) requestAnimationFrame(callback);
}
simpleModal.addEventListener("close",runSimpleAfterClose);
closeSimple.onclick = ()=>simpleModal.close();
cancelSimple.onclick = ()=>simpleModal.close();
simpleForm.onsubmit = e => {
  e.preventDefault();
  if(simpleSubmit && simpleSubmit() === false) return;
  simpleModal.close();
  saveData();
  renderSelectors();
  render();
};
deleteSimpleBtn.onclick = () => {
  if(simpleDelete) simpleDelete();
  normalizeCategories();
  simpleModal.close();
  saveData();
  renderSelectors();
  render();
};

addAccountBtn.onclick = () => simpleAccount();
// Account type controls whether the goal and paycheck-only fields are relevant.
window.updateAccountTypeFields=()=>{
  const kind=document.getElementById("sAccountKind")?.value || "cash";
  const savingsLike=kind === "savings" || kind === "hsa";
  const goalDetails=document.getElementById("sAccountGoalDetails");
  if(goalDetails){
    goalDetails.style.display=savingsLike ? "" : "none";
    if(savingsLike) goalDetails.open=true;
  }
  const paycheckLabel=document.getElementById("sPaycheckLabel");
  if(paycheckLabel) paycheckLabel.style.display=savingsLike ? "none" : "";
  const paycheckInput=document.getElementById("sPaycheck");
  if(savingsLike && paycheckInput) paycheckInput.checked=false;
};
window.simpleAccount = (id=null)=>{
  const acc = id ? accountById(id) : null;
  simpleTitle.textContent = acc ? "Edit account" : "Add account";
  simpleFields.innerHTML = `
    <div class="two-col">
      <label>Name<input id="sName" value="${acc?.name || ""}" required></label>
      <label>Emoji<input id="sEmoji" value="${acc?.emoji || "💵"}"></label>
    </div>
    <div class="two-col">
      <label>Color<input id="sColor" type="color" value="${acc?.color || "#8c6f4d"}"></label>
      <label>Owner<select id="sOwner"><option>Mak</option><option>Ty</option><option>Joint</option></select></label>
    </div>
    <div class="two-col">
      <label>Account type
        <select id="sAccountKind" onchange="updateAccountTypeFields()">
          <option value="cash" ${accountKind(acc)==="cash" ? "selected" : ""}>Checking / cash</option>
          <option value="savings" ${accountKind(acc)==="savings" ? "selected" : ""}>Savings</option>
          <option value="hsa" ${accountKind(acc)==="hsa" ? "selected" : ""}>Health Savings Account (HSA)</option>
        </select>
      </label>
      <label>Starting balance<input id="sBalance" type="number" step="0.01" value="${acc?.startingBalance ?? 0}"></label>
    </div>
    <p class="hint">Savings and HSAs stay separate from checking safe-to-spend. Fund them with a transfer from checking (Banking category if you don't want to count it in your other savings budget).</p>

    <details id="sAccountGoalDetails" class="form-details" ${acc && isSavingsAccount(acc) ? "open" : ""}>
      <summary>Savings / HSA goal, optional</summary>
      <div class="details-inner">
        <div class="two-col">
          <label>Goal name<input id="sGoalName" value="${acc?.goalName || ""}" placeholder="Emergency fund, moving, etc."></label>
          <label>Goal amount<input id="sGoalAmount" type="number" step="0.01" value="${acc?.goalAmount ?? 0}"></label>
        </div>
        <p class="hint">Savings and HSA accounts show “Left to Goal” in Accounts and on mobile Home. Planned transfers affect the forecast; cleared transfers affect current progress.</p>
      </div>
    </details>

    <label class="checkbox" id="sPaycheckLabel"><input id="sPaycheck" type="checkbox" ${acc?.paycheckAccount ? "checked" : ""}> Use next paycheck safe-to-spend logic</label>`;
  if(acc) sOwner.value=acc.owner;
  updateAccountTypeFields();
  simpleSubmit = ()=>{
    const payload = {
      name:sName.value,
      emoji:sEmoji.value || "💵",
      color:sColor.value || "#8c6f4d",
      type:document.getElementById("sAccountKind")?.value || "cash",
      owner:sOwner.value,
      startingBalance:Number(sBalance.value || 0),
      goalName:document.getElementById("sGoalName")?.value || "",
      goalAmount:Number(document.getElementById("sGoalAmount")?.value || 0),
      paycheckAccount:(document.getElementById("sAccountKind")?.value === "cash") && sPaycheck.checked
    };

    if(acc){
      Object.assign(acc, payload);
    } else {
      data.accounts.push({id:uid(), order:data.accounts.length, ...payload});
    }
  };
  simpleDelete = acc ? ()=>{ if(confirm("Delete this account?")) data.accounts = data.accounts.filter(a=>a.id!==acc.id); } : null;
  deleteSimpleBtn.style.display = acc ? "inline-block" : "none";
  simpleModal.showModal();
};


const editBudgetsBtn=document.getElementById("editBudgetsBtn");
const budgetManagerModal=document.getElementById("budgetManagerModal");
const closeBudgetManagerBtn=document.getElementById("closeBudgetManagerBtn");
const closeBudgetManagerFooterBtn=document.getElementById("closeBudgetManagerFooterBtn");
if(editBudgetsBtn) editBudgetsBtn.onclick = () => window.openBudgetManager();
if(closeBudgetManagerBtn) closeBudgetManagerBtn.onclick = () => budgetManagerModal?.close();
if(closeBudgetManagerFooterBtn) closeBudgetManagerFooterBtn.onclick = () => budgetManagerModal?.close();
if(addBudgetBtn) addBudgetBtn.onclick = () => simpleBudget(null, {}, {returnToBudgetManager:!!budgetManagerModal?.open});
addBillBtn.onclick = () => openTransaction(null, { recurrence:{type:"monthly", interval:1} });

function budgetCategoryPickerSummary(ids, emptyLabel="All categories"){
  const selected=[...new Set((ids || []).filter(Boolean))];
  if(!selected.length) return emptyLabel;
  const labels=selected.map(id=>categoryById(id)).filter(Boolean).map(c=>`${c.emoji || "🏷️"} ${c.name}`);
  if(!labels.length) return `${selected.length} selected`;
  if(labels.length <= 2) return labels.join(" • ");
  return `${labels.slice(0,2).join(" • ")} +${labels.length-2}`;
}
function budgetCategoryPickerHTML({id,name,label,selectedIds=[],emptyLabel="All categories",hint=""}){
  const selected=new Set(selectedIds || []);
  const options=sortedCategories().filter(c=>!isBudgetExcludedCategory(c.id)).map(c=>`<label class="budget-category-option"><input type="checkbox" name="${name}" value="${c.id}" ${selected.has(c.id)?"checked":""}> <span>${c.emoji || "🏷️"} ${escapeAttr(c.name)}</span></label>`).join("");
  return `<details class="budget-category-dropdown" id="${id}">
    <summary><span>${label}</span><span class="budget-category-dropdown-value" data-budget-picker-value>${escapeAttr(budgetCategoryPickerSummary(selectedIds,emptyLabel))}</span></summary>
    <div class="budget-category-dropdown-panel">${options}</div>
    ${hint ? `<p class="hint">${hint}</p>` : ""}
  </details>`;
}
function refreshBudgetCategoryPicker(detailsId, inputName, emptyLabel){
  const details=document.getElementById(detailsId);
  if(!details) return;
  const ids=[...details.querySelectorAll(`input[name="${inputName}"]:checked`)].map(input=>input.value);
  const value=details.querySelector("[data-budget-picker-value]");
  if(value) value.textContent=budgetCategoryPickerSummary(ids,emptyLabel);
}

window.simpleBudget = (id=null, preset={}, options={})=>{
  if(options?.returnToBudgetManager){
    simpleAfterClose=()=>{
      renderBudgetManager();
      if(budgetManagerModal && !budgetManagerModal.open) budgetManagerModal.showModal();
    };
  }

  const b = id ? data.budgets.find(x=>x.id===id) : null;
  const allAccountIds = orderedAccounts().map(a=>a.id);
  let initialIds = b ? budgetScopeAccountIds(b) : (preset.accountId && preset.accountId !== "all" ? [preset.accountId] : allAccountIds);
  if(b?.accountScope === "all" || (!b && preset.accountId === "all")) initialIds = allAccountIds;
  const initialCategoryIds = b ? budgetCategoryIds(b) : (preset.categoryId ? [preset.categoryId] : []);
  const initialExcludedCategoryIds = b ? budgetExcludedCategoryIds(b) : [];
  const initialMeasurement = normalizedBudgetMeasurement(b);
  const savingsAccounts = orderedAccounts().filter(isSavingsAccount);
  const initialSavingsAccountId = budgetSavingsAccountId(b) || savingsAccounts[0]?.id || "";
  simpleTitle.textContent = b ? "Edit budget" : "Add budget";
  simpleFields.innerHTML = `
    <div class="form-grid two">
      <label>Budget/group name <input id="sBudgetName" value="${escapeAttr(b?.name || "")}" placeholder="Optional — e.g. Necessary bills"></label>
      <label>Budget emoji <input id="sBudgetEmoji" value="${escapeAttr(b?.emoji || "")}" maxlength="12" placeholder="Optional — e.g. 🏠"></label>
    </div>
    <label>Measurement
      <select id="sBudgetMeasurement">
        <option value="activity" ${initialMeasurement==="activity"?"selected":""}>Matching transactions — normal budget</option>
        <option value="net-saved" ${initialMeasurement==="net-saved"?"selected":""}>Net saved — deposits minus withdrawals</option>
      </select>
      <span class="hint">Use Net saved for a household savings-growth goal. It measures the real change flowing through one savings account, regardless of which checking account contributed or received a withdrawal.</span>
    </label>
    <div id="sBudgetNetSavedFields" class="budget-measurement-fields">
      <label>Savings account
        <select id="sBudgetSavingsAccount">
          ${savingsAccounts.length ? savingsAccounts.map(a=>`<option value="${a.id}" ${initialSavingsAccountId===a.id?"selected":""}>${a.emoji || "🏦"} ${escapeAttr(a.name)}</option>`).join("") : `<option value="">No savings account found</option>`}
        </select>
        <span class="hint">Deposits increase the goal; withdrawals or spending from this account reduce it. Transfers within the same account have no effect.</span>
      </label>
    </div>
    <div id="sBudgetActivityFields" class="budget-measurement-fields">
      <div class="budget-account-picker">
        <span class="field-label">Include accounts</span>
        ${orderedAccounts().map(a=>`<label class="budget-account-check"><input type="checkbox" name="sBudgetAccountIds" value="${a.id}"> <span>${a.emoji || "💵"} ${a.name}</span></label>`).join("")}
        <p class="hint">Select one, several, or every account. Spending from unchecked accounts will be excluded.</p>
      </div>
      <label>Spending bucket
        <select id="sBudgetSpendingBucket">
          <option value="">Not bucket-specific</option>
          ${SPENDING_BUCKET_IDS.map(bucketId=>`<option value="${bucketId}" ${budgetSpendingBucketId(b)===bucketId?"selected":""}>${escapeAttr(spendingBucketLabel(bucketId,bucketId))}</option>`).join("")}
        </select>
        <span class="hint">Leave this as Not bucket-specific to count only transactions with no Mak/Ty Spending bucket. Choose a bucket for a personal allowance such as Mak Spending or Ty Spending; Category still records what the purchase actually was.</span>
      </label>
      ${budgetCategoryPickerHTML({id:"sBudgetIncludeCategoryPicker",name:"sBudgetCategoryIds",label:"Include categories",selectedIds:initialCategoryIds,emptyLabel:"All categories",hint:"Optional when a Spending bucket is selected. Leave all unchecked to include every category in that bucket; if both are set, transactions must match both."})}
      ${budgetCategoryPickerHTML({id:"sBudgetExcludeCategoryPicker",name:"sBudgetExcludedCategoryIds",label:"Exclude categories (optional)",selectedIds:initialExcludedCategoryIds,emptyLabel:"None",hint:"Matching transactions in these categories will not count toward this budget. Useful for rules like Ty Spending = Ty Spending bucket except Food."})}
      <label>Spending view
        <select id="sBudgetSpendingType">
          <option value="auto" ${(b?.spendingType || "auto")==="auto"?"selected":""}>Auto — recurring decides</option>
          <option value="bills" ${b?.spendingType==="bills"?"selected":""}>Bills</option>
          <option value="extra" ${b?.spendingType==="extra"?"selected":""}>Extra spending</option>
        </select>
        <span class="hint">Controls where matching transactions appear in Budget Quick Views only. It does not change the transaction, recurring series, or Bills page.</span>
      </label>
    </div>
    <label>Target behavior
      <select id="sBudgetTargetDirection">
        <option value="max" ${normalizedBudgetTargetDirection(b)==="max"?"selected":""}>Stay under — spending limit</option>
        <option value="min" ${normalizedBudgetTargetDirection(b)==="min"?"selected":""}>Reach at least — contribution / savings goal</option>
      </select>
      <span class="hint">Normal spending budgets turn red when you go over. Contribution goals turn red while you are short, then green once the target is reached or exceeded.</span>
    </label>
    <label>Amount method
      <select id="sBudgetAmountMethod">
        <option value="fixed" ${normalizedBudgetAmountMethod(b)==="fixed"?"selected":""}>Fixed monthly</option>
        <option value="occurrence" ${normalizedBudgetAmountMethod(b)==="occurrence"?"selected":""}>Per occurrence (weekly)</option>
        <option value="paycheck" ${normalizedBudgetAmountMethod(b)==="paycheck"?"selected":""}>Per paycheck</option>
      </select>
      <span class="hint">Choose whether this target stays fixed or scales with the number of weekly occurrences/paychecks in the selected month.</span>
    </label>
    <div id="sBudgetAmountRuleFields"></div>
    <div class="budget-month-override-editor">
      <label>${budgetMonthRange(budgetReviewMonth).label} override (optional)
        <input id="sBudgetMonthOverride" type="number" min="0" step="0.01" value="${budgetMonthOverrideAmount(b,budgetReviewMonth) ?? ""}" placeholder="Use calculated target">
      </label>
      <span class="hint">Only changes this month. Leave blank to use the normal amount rule.</span>
    </div>`;
  let budgetAmountDraft = b?.amount ?? "";
  let budgetOccurrenceWeekdayDraft = Math.min(6,Math.max(0,Number(b?.occurrenceWeekday ?? 3)));
  let budgetPaycheckOwnerDraft = ["Mak","Ty"].includes(b?.paycheckOwner) ? b.paycheckOwner : "Ty";
  let budgetTargetDirectionDraft = normalizedBudgetTargetDirection(b);
  const captureBudgetAmountRuleDraft = ()=>{
    if(document.getElementById("sAmount")) budgetAmountDraft=document.getElementById("sAmount").value;
    if(document.getElementById("sBudgetOccurrenceWeekday")) budgetOccurrenceWeekdayDraft=Math.min(6,Math.max(0,Number(document.getElementById("sBudgetOccurrenceWeekday").value)));
    if(document.getElementById("sBudgetPaycheckOwner")) budgetPaycheckOwnerDraft=document.getElementById("sBudgetPaycheckOwner").value;
  };
  const renderBudgetAmountRuleFields = ()=>{
    const host=document.getElementById("sBudgetAmountRuleFields");
    const method=normalizedBudgetAmountMethod({amountMethod:document.getElementById("sBudgetAmountMethod")?.value});
    if(!host) return;
    if(method === "occurrence"){
      host.innerHTML=`<div class="form-grid two"><label>Amount per occurrence<input id="sAmount" type="number" min="0" step="0.01" value="${escapeAttr(budgetAmountDraft)}" required></label><label>Every week on<select id="sBudgetOccurrenceWeekday">${[0,1,2,3,4,5,6].map(day=>`<option value="${day}" ${day===budgetOccurrenceWeekdayDraft?"selected":""}>${weekdayName(day)}</option>`).join("")}</select></label></div><p class="hint">The monthly target is amount × the number of that weekday in the month.</p>`;
    } else if(method === "paycheck"){
      host.innerHTML=`<div class="form-grid two"><label>Amount per paycheck<input id="sAmount" type="number" min="0" step="0.01" value="${escapeAttr(budgetAmountDraft)}" required></label><label>Paycheck schedule<select id="sBudgetPaycheckOwner"><option value="Mak" ${budgetPaycheckOwnerDraft==="Mak"?"selected":""}>Mak paychecks</option><option value="Ty" ${budgetPaycheckOwnerDraft==="Ty"?"selected":""}>Ty paychecks</option></select></label></div><p class="hint">Uses the paycheck occurrences Money Nest already has scheduled for that person in each month.</p>`;
    } else {
      host.innerHTML=`<label>Monthly amount<input id="sAmount" type="number" min="0" step="0.01" value="${escapeAttr(budgetAmountDraft)}" required></label>`;
    }
  };
  renderBudgetAmountRuleFields();
  document.getElementById("sBudgetAmountMethod")?.addEventListener("change",()=>{
    captureBudgetAmountRuleDraft();
    renderBudgetAmountRuleFields();
  });
  const updateBudgetMeasurementFields=()=>{
    const isNet=document.getElementById("sBudgetMeasurement")?.value === "net-saved";
    const activityFields=document.getElementById("sBudgetActivityFields");
    const netFields=document.getElementById("sBudgetNetSavedFields");
    const direction=document.getElementById("sBudgetTargetDirection");
    if(activityFields) activityFields.hidden=isNet;
    if(netFields) netFields.hidden=!isNet;
    if(direction){
      if(isNet){
        if(!direction.disabled) budgetTargetDirectionDraft=direction.value === "min" ? "min" : "max";
        direction.value="min";
        direction.disabled=true;
      } else {
        direction.disabled=false;
        direction.value=budgetTargetDirectionDraft;
      }
    }
  };
  document.getElementById("sBudgetTargetDirection")?.addEventListener("change",event=>{ budgetTargetDirectionDraft=event.target.value === "min" ? "min" : "max"; });
  document.getElementById("sBudgetMeasurement")?.addEventListener("change",updateBudgetMeasurementFields);
  updateBudgetMeasurementFields();
  setTimeout(()=>{
    document.querySelectorAll('input[name="sBudgetAccountIds"]').forEach(input=>{ input.checked = initialIds.includes(input.value); });
    document.querySelectorAll('input[name="sBudgetCategoryIds"]').forEach(input=>{
      input.addEventListener("change",()=>{
        if(input.checked){
          const counterpart=document.querySelector(`input[name="sBudgetExcludedCategoryIds"][value="${CSS.escape(input.value)}"]`);
          if(counterpart) counterpart.checked=false;
        }
        refreshBudgetCategoryPicker("sBudgetIncludeCategoryPicker","sBudgetCategoryIds","All categories");
        refreshBudgetCategoryPicker("sBudgetExcludeCategoryPicker","sBudgetExcludedCategoryIds","None");
      });
    });
    document.querySelectorAll('input[name="sBudgetExcludedCategoryIds"]').forEach(input=>{
      input.addEventListener("change",()=>{
        if(input.checked){
          const counterpart=document.querySelector(`input[name="sBudgetCategoryIds"][value="${CSS.escape(input.value)}"]`);
          if(counterpart) counterpart.checked=false;
        }
        refreshBudgetCategoryPicker("sBudgetIncludeCategoryPicker","sBudgetCategoryIds","All categories");
        refreshBudgetCategoryPicker("sBudgetExcludeCategoryPicker","sBudgetExcludedCategoryIds","None");
      });
    });
    refreshBudgetCategoryPicker("sBudgetIncludeCategoryPicker","sBudgetCategoryIds","All categories");
    refreshBudgetCategoryPicker("sBudgetExcludeCategoryPicker","sBudgetExcludedCategoryIds","None");
  },0);
  simpleSubmit = ()=>{
    const measurement = document.getElementById("sBudgetMeasurement")?.value === "net-saved" ? "net-saved" : "activity";
    const savingsAccountId = String(document.getElementById("sBudgetSavingsAccount")?.value || "");
    let accountIds = [...document.querySelectorAll('input[name="sBudgetAccountIds"]:checked')].map(input=>input.value);
    if(measurement === "activity" && !accountIds.length){
      alert("Choose at least one account for this budget.");
      return false;
    }
    if(measurement === "net-saved" && !savingsAccountId){
      alert("Choose a savings account for the Net saved goal.");
      return false;
    }
    const scope = accountIds.length === allAccountIds.length ? "all" : (accountIds.length === 1 ? "single" : "selected");
    const accountId = scope === "all" ? "" : accountIds[0];
    const excludedCategoryIds = [...document.querySelectorAll('input[name="sBudgetExcludedCategoryIds"]:checked')].map(input=>input.value).filter(id=>!isBudgetExcludedCategory(id));
    const excludedSet = new Set(excludedCategoryIds);
    const categoryIds = [...document.querySelectorAll('input[name="sBudgetCategoryIds"]:checked')].map(input=>input.value).filter(id=>!isBudgetExcludedCategory(id) && !excludedSet.has(id));
    const spendingBucketId = normalizedSpendingBucketId(document.getElementById("sBudgetSpendingBucket")?.value);
    if(measurement === "activity" && !categoryIds.length && !spendingBucketId){
      alert("Choose at least one category or a Spending bucket for this budget.");
      return false;
    }
    const target = b || {id:uid()};
    target.name = document.getElementById("sBudgetName")?.value.trim() || "";
    target.emoji = document.getElementById("sBudgetEmoji")?.value.trim() || "";
    target.accountScope = scope;
    target.accountId = accountId;
    target.accountIds = scope === "all" ? [] : accountIds;
    target.categoryIds = categoryIds;
    target.categoryId = categoryIds[0] || ""; // legacy fallback for older app versions
    target.excludedCategoryIds = excludedCategoryIds;
    target.spendingBucketId = spendingBucketId;
    target.spendingType = measurement === "net-saved" ? "auto" : (["bills","extra"].includes(document.getElementById("sBudgetSpendingType")?.value) ? document.getElementById("sBudgetSpendingType").value : "auto");
    target.measurement = measurement;
    target.savingsAccountId = measurement === "net-saved" ? savingsAccountId : "";
    target.targetDirection = measurement === "net-saved" ? "min" : (document.getElementById("sBudgetTargetDirection")?.value === "min" ? "min" : "max");
    target.amountMethod = normalizedBudgetAmountMethod({amountMethod:document.getElementById("sBudgetAmountMethod")?.value});
    captureBudgetAmountRuleDraft();
    target.amount = Math.max(0, Number(budgetAmountDraft || 0));
    target.occurrenceWeekday = budgetOccurrenceWeekdayDraft;
    target.paycheckOwner = ["Mak","Ty"].includes(budgetPaycheckOwnerDraft) ? budgetPaycheckOwnerDraft : "Ty";
    target.monthlyAmountOverrides = {...budgetMonthlyAmountOverrides(b)};
    const monthOverrideRaw = document.getElementById("sBudgetMonthOverride")?.value;
    if(monthOverrideRaw === "" || monthOverrideRaw === undefined) delete target.monthlyAmountOverrides[budgetReviewMonth];
    else target.monthlyAmountOverrides[budgetReviewMonth] = Math.max(0, Number(monthOverrideRaw || 0));
    target.period = target.period || "monthly";
    target.notes = target.notes || "";
    if(!b) data.budgets.push(target);
  };
  simpleDelete = b ? ()=>{ if(confirm("Delete this budget?")) data.budgets = data.budgets.filter(x=>x.id!==b.id); } : null;
  deleteSimpleBtn.style.display = b ? "inline-block" : "none";
  simpleModal.showModal();
};
window.addBudgetFromReview = (categoryId)=>{
  if(isBudgetExcludedCategory(categoryId)) return;
  if(!categoryId || categoryId === "other"){
    chooseOtherBudgetCategory();
    return;
  }
  simpleBudget(null, {categoryId, accountId:budgetReviewAccountIds.length===1 ? budgetReviewAccountIds[0] : "all"});
};
window.chooseOtherBudgetCategory = ()=>{
  const stats = budgetReviewStats();
  const otherItems = budgetReviewPieData(stats).grouped;
  if(!otherItems.length){
    alert("No smaller categories to review right now.");
    return;
  }
  const list = otherItems.map((item, i)=>`${i+1}. ${item.cat.emoji} ${item.cat.name} — ${money(item.amount)}`).join("\n");
  const answer = prompt(`Which smaller category do you want to review?\n${list}\n\nType a number:`);
  const index = Number(answer) - 1;
  if(Number.isFinite(index) && otherItems[index]){
    openCategoryBudgetDetail(otherItems[index].categoryId);
  }
};

addDebtBtn.onclick = () => simpleDebt();
addDebtBtn.onclick = () => simpleDebt();



function cardPayableDebts(){
  return orderedDebts(activeDebts()).filter(d => !isMedicalDebt(d) && !isLoanDebt(d));
}
function isCreditCardDebt(d){
  return d?.type === "Credit Card" || debtTypeLabel(d?.type) === "Credit Card";
}
function transactionOccurrenceSnapshot(id, meta={}){
  const tx = data.transactions.find(t=>t.id===id);
  if(!tx) return null;
  const occurrenceDate = meta.occurrenceDate || tx.date || todayISO();
  return {
    ...tx,
    date: occurrenceDate,
    originalDate: meta.originalDate || tx.date || occurrenceDate,
    generated: !!meta.originalDate && meta.originalDate !== tx.date
  };
}
function useCardInstead(id, meta={}){
  const baseTx = data.transactions.find(t=>t.id===id);
  const tx = transactionOccurrenceSnapshot(id, meta);
  if(!baseTx || !tx){ alert("Could not find that transaction."); return; }
  if(tx.type !== "expense" || tx.debtAccountId || !tx.accountId){
    alert("Use card instead is for cash-account expenses that you want to route through a credit/rewards card.");
    return;
  }
  const cards = cardPayableDebts();
  if(!cards.length){ alert("Add a credit card or BNPL debt account first."); return; }

  simpleTitle.textContent = "Use card instead";
  const defaultCard = cards.find(d => /one\s*pay|onepay/i.test(`${d.company || ""} ${d.name || ""}`)) || cards[0];
  const defaultPaymentDate = tx.date;
  simpleFields.innerHTML = `
    <p class="hint">This keeps the cash plan/category, adds the card charge on the purchase date, and schedules the card payment separately.</p>
    <div class="two-col">
      <label>Card used
        <select id="cardInsteadDebt">${cards.map(d=>`<option value="${d.id}" ${d.id===defaultCard.id ? "selected" : ""}>${d.emoji || "💳"} ${d.company} • ${d.name}</option>`).join("")}</select>
      </label>
      <label>Cash account paying it
        <select id="cardInsteadCash">${data.accounts.map(a=>`<option value="${a.id}" ${a.id===tx.accountId ? "selected" : ""}>${a.emoji || "💵"} ${a.name}</option>`).join("")}</select>
      </label>
    </div>
    <div class="two-col">
      <label>Purchase/card charge date<input id="cardInsteadPurchaseDate" type="date" value="${tx.date}"></label>
      <label>Payment date from cash<input id="cardInsteadPaymentDate" type="date" value="${defaultPaymentDate}"></label>
    </div>
    <div class="two-col">
      <label>Card charge status
        <select id="cardInsteadChargeStatus"><option value="planned">Planned</option><option value="cleared">Cleared</option></select>
      </label>
      <label>Cash payment status
        <select id="cardInsteadPaymentStatus"><option value="planned">Planned</option><option value="cleared">Cleared</option></select>
      </label>
    </div>
    <label class="checkbox"><input id="cardInsteadKeepTitle" type="checkbox" checked> Use the same title/category/amount for the card charge and cash payment</label>
    <p class="hint"><b>${tx.title || "Expense"}</b> • ${money(Number(tx.amount || 0))} • ${categoryById(tx.categoryId)?.emoji || ""} ${categoryById(tx.categoryId)?.name || "Uncategorized"}</p>
  `;
  setTimeout(()=>{
    const status = tx.status || "planned";
    const chargeStatus = document.getElementById("cardInsteadChargeStatus");
    const paymentStatus = document.getElementById("cardInsteadPaymentStatus");
    if(chargeStatus) chargeStatus.value = status;
    if(paymentStatus) paymentStatus.value = status;
  },0);

  simpleSubmit = ()=>{
    const cardId = document.getElementById("cardInsteadDebt")?.value || defaultCard.id;
    const cashId = document.getElementById("cardInsteadCash")?.value || tx.accountId;
    const purchaseDate = document.getElementById("cardInsteadPurchaseDate")?.value || tx.date;
    const paymentDate = document.getElementById("cardInsteadPaymentDate")?.value || tx.date;
    const chargeStatus = document.getElementById("cardInsteadChargeStatus")?.value || tx.status || "planned";
    const paymentStatus = document.getElementById("cardInsteadPaymentStatus")?.value || tx.status || "planned";
    const card = debtById(cardId);
    const amount = Number(tx.amount || 0);
    const noteSuffix = `Routed through ${card?.name || "card"} from planned cash expense ${tx.id || id}.`;

    const cardSpend = {
      id: uid(),
      title: tx.title || "Card purchase",
      amount,
      date: purchaseDate,
      type: "expense",
      status: chargeStatus,
      accountId: "",
      debtAccountId: cardId,
      categoryId: tx.categoryId,
      spendingBucketId: effectiveTransactionSpendingBucketId(tx),
      transferToAccountId: "",
      linkedDebtId: "",
      recurrence: {type:"none", interval:1, weekendHandling:"none"},
      repeat: false,
      notes: [tx.notes, noteSuffix].filter(Boolean).join("\n"),
      dateOverrides: {}
    };

    const paymentTx = {
      id: uid(),
      title: tx.title || `Payment to ${card?.name || "card"}`,
      amount,
      date: paymentDate,
      type: "transfer",
      status: paymentStatus,
      accountId: cashId,
      debtAccountId: "",
      categoryId: tx.categoryId,
      spendingBucketId: effectiveTransactionSpendingBucketId(tx),
      transferToAccountId: "",
      linkedDebtId: cardId,
      recurrence: {type:"none", interval:1, weekendHandling:"none"},
      repeat: false,
      notes: [tx.notes, `Card payment for ${card?.name || "card"}; category kept as ${categoryById(tx.categoryId)?.name || "original category"} for cash planning.`].filter(Boolean).join("\n"),
      dateOverrides: {}
    };

    if(isRecurring(baseTx)){
      deleteRecurringOccurrence(baseTx, meta.originalDate || tx.originalDate || baseTx.date, meta.occurrenceDate || tx.date);
      data.transactions.push(cardSpend, paymentTx);
    } else {
      Object.assign(baseTx, paymentTx, {id: baseTx.id});
      data.transactions.push(cardSpend);
    }
  };
  simpleDelete = null;
  deleteSimpleBtn.style.display = "none";
  simpleModal.showModal();
}
window.useCardInstead = useCardInstead;


function createCardPaymentForCharge(id, meta={}){
  const baseTx = data.transactions.find(t=>t.id===id);
  const tx = transactionOccurrenceSnapshot(id, meta);
  if(!baseTx || !tx){ alert("Could not find that transaction."); return; }
  const debt = debtById(tx.debtAccountId);
  if(tx.type !== "expense" || !tx.debtAccountId || !isCreditCardDebt(debt)){
    alert("Create card payment is for existing credit-card purchases.");
    return;
  }
  const cashAccounts = data.accounts.filter(a=>!isSavingsAccount(a));
  if(!cashAccounts.length){ alert("Add a cash/checking account first."); return; }

  const joint = cashAccounts.find(a=>/joint/i.test(`${a.owner || ""} ${a.name || ""}`)) || null;
  const ownerMatch = cashAccounts.find(a=>a.owner && debt?.owner && a.owner === debt.owner) || null;
  const defaultPaying = /one\s*pay|onepay/i.test(`${debt?.company || ""} ${debt?.name || ""}`) && joint ? joint : (ownerMatch || cashAccounts[0]);
  const reimbDefaults = defaultReimbursementAccounts(defaultPaying?.id || "");
  const amount = Number(tx.amount || 0);
  const category = categoryById(tx.categoryId);
  // Creating a card payment is usually a planning action; do not auto-clear it just because the card charge is cleared.
  const defaultPaymentStatus = "planned";

  simpleTitle.textContent = "Create card payment";
  simpleFields.innerHTML = `
    <p class="hint">Use this when the credit-card charge already exists. It creates the cash-account payment that pays this card charge down, without re-entering the purchase.</p>
    <p class="hint"><b>${tx.title || "Card purchase"}</b> • ${money(amount)} • ${category?.emoji || ""} ${category?.name || "Uncategorized"} • ${debt?.emoji || "💳"} ${debt?.name || "Credit card"}</p>
    <div class="two-col">
      <label>Account paying the card
        <select id="cardPayAccount">${cashAccounts.map(a=>`<option value="${a.id}" ${a.id===defaultPaying?.id ? "selected" : ""}>${a.emoji || "💵"} ${a.name}</option>`).join("")}</select>
      </label>
      <label>Payment date<input id="cardPayDate" type="date" value="${todayISO()}"></label>
    </div>
    <div class="two-col">
      <label>Payment amount<input id="cardPayAmount" type="number" step="0.01" value="${amount.toFixed(2)}" required></label>
      <label>Payment status
        <select id="cardPayStatus"><option value="planned">Planned</option><option value="cleared">Cleared</option></select>
      </label>
    </div>
    <label>Payment title<input id="cardPayTitle" value="${(tx.title || `Payment to ${debt?.name || "card"}`).replace(/"/g,'&quot;')}"></label>
    <label class="checkbox"><input id="cardPayCreateIou" type="checkbox"> Also create planned reimbursement / IOU to pay this cash account back later</label>
    <div id="cardPayIouFields" class="nested-card" style="display:none; margin-top:10px;">
      <div class="two-col">
        <label>From / paying later
          <select id="cardPayIouFrom">${cashAccounts.map(a=>`<option value="${a.id}" ${a.id===reimbDefaults.from ? "selected" : ""}>${a.emoji || "💵"} ${a.name}</option>`).join("")}</select>
        </label>
        <label>To / account being paid back
          <select id="cardPayIouTo">${cashAccounts.map(a=>`<option value="${a.id}" ${a.id===defaultPaying?.id ? "selected" : ""}>${a.emoji || "💵"} ${a.name}</option>`).join("")}</select>
        </label>
      </div>
      <div class="two-col">
        <label>Repayment date<input id="cardPayIouDate" type="date" value="${nextPaycheckDate(reimbDefaults.from || cashAccounts[0]?.id || "")}"></label>
        <label>IOU title<input id="cardPayIouTitle" value="Pay back ${defaultPaying?.name || "cash account"}"></label>
      </div>
      <p class="hint">This creates a normal planned transfer between cash accounts, labeled as an IOU so it is easier to track.</p>
    </div>
  `;
  setTimeout(()=>{
    const statusEl = document.getElementById("cardPayStatus");
    if(statusEl) statusEl.value = defaultPaymentStatus;
    const checkbox = document.getElementById("cardPayCreateIou");
    const fields = document.getElementById("cardPayIouFields");
    const payAccount = document.getElementById("cardPayAccount");
    const iouFrom = document.getElementById("cardPayIouFrom");
    const iouTo = document.getElementById("cardPayIouTo");
    const iouDate = document.getElementById("cardPayIouDate");
    const iouTitle = document.getElementById("cardPayIouTitle");
    const syncIouTo = ()=>{
      if(iouTo && payAccount) iouTo.value = payAccount.value;
      const acct = accountById(payAccount?.value || "");
      if(iouTitle) iouTitle.value = `Pay back ${acct?.name || "cash account"}`;
    };
    const syncIouRepaymentDate = ()=>{
      if(iouDate && iouFrom?.value) iouDate.value = nextPaycheckDate(iouFrom.value);
    };
    if(checkbox && fields){
      checkbox.onchange = ()=>{
        fields.style.display = checkbox.checked ? "block" : "none";
        if(checkbox.checked){
          syncIouTo();
          syncIouRepaymentDate();
        }
      };
    }
    if(payAccount) payAccount.onchange = syncIouTo;
    if(iouFrom) iouFrom.onchange = syncIouRepaymentDate;
  },0);

  simpleSubmit = ()=>{
    const payAccountId = document.getElementById("cardPayAccount")?.value || defaultPaying?.id || "";
    const payAmount = Number(document.getElementById("cardPayAmount")?.value || amount);
    const payDate = document.getElementById("cardPayDate")?.value || todayISO();
    const payStatus = document.getElementById("cardPayStatus")?.value || "planned";
    const payTitle = document.getElementById("cardPayTitle")?.value || tx.title || `Payment to ${debt?.name || "card"}`;
    if(!payAccountId){ alert("Choose the cash account paying the card."); return; }
    if(!payAmount){ alert("Enter a payment amount."); return; }

    const wantsIou = !!document.getElementById("cardPayCreateIou")?.checked;
    const iouFrom = document.getElementById("cardPayIouFrom")?.value || "";
    const iouTo = document.getElementById("cardPayIouTo")?.value || payAccountId;
    if(wantsIou && (!iouFrom || !iouTo || iouFrom === iouTo)){ alert("Choose two different IOU accounts."); return; }

    data.transactions.push({
      id: uid(),
      title: payTitle,
      amount: payAmount,
      date: payDate,
      type: "transfer",
      status: payStatus,
      accountId: payAccountId,
      debtAccountId: "",
      categoryId: tx.categoryId,
      spendingBucketId: effectiveTransactionSpendingBucketId(tx),
      transferToAccountId: "",
      linkedDebtId: debt.id,
      recurrence: {type:"none", interval:1, weekendHandling:"none"},
      repeat: false,
      notes: [
        `Card payment created from ${tx.title || "card purchase"} on ${tx.date}.`,
        `Pays ${debt?.name || "credit card"}; category kept as ${category?.name || "original category"} for cash planning.`
      ].join("\n"),
      dateOverrides: {}
    });

    if(wantsIou){
      const from = iouFrom;
      const to = iouTo;
      data.transactions.push({
        id: uid(),
        title: document.getElementById("cardPayIouTitle")?.value || `Pay back ${accountById(to)?.name || "cash account"}`,
        amount: payAmount,
        date: document.getElementById("cardPayIouDate")?.value || nextPaycheckDate(from),
        type: "transfer",
        status: "planned",
        accountId: from,
        debtAccountId: "",
        categoryId: tx.categoryId,
        spendingBucketId: effectiveTransactionSpendingBucketId(tx),
        transferToAccountId: to,
        linkedDebtId: "",
        pendingReimbursement: true,
        reimbursementToAccountId: to,
        recurrence: {type:"none", interval:1, weekendHandling:"none"},
        repeat: false,
        notes: `Planned IOU / reimbursement for ${tx.title || "card purchase"} paid from ${accountById(to)?.name || "cash account"}.`,
        dateOverrides: {}
      });
    }
  };
  simpleDelete = null;
  deleteSimpleBtn.style.display = "none";
  simpleModal.showModal();
}
window.createCardPaymentForCharge = createCardPaymentForCharge;

function defaultReimbursementAccounts(selectedId){
  const selected = accountById(selectedId);
  const joint = data.accounts.find(a=>/joint/i.test(`${a.owner || ""} ${a.name || ""}`) && !isSavingsAccount(a)) || data.accounts.find(a=>a.owner === "Joint" && !isSavingsAccount(a));
  const personal = data.accounts.find(a=>a.owner === "Mak" && !isSavingsAccount(a)) || data.accounts.find(a=>a.owner !== "Joint" && !isSavingsAccount(a)) || data.accounts[0];
  if(selected?.owner === "Joint" || /joint/i.test(selected?.name || "")){
    return {from: personal?.id || selectedId || "", to: selectedId || joint?.id || ""};
  }
  return {from: selectedId || personal?.id || "", to: joint?.id || data.accounts.find(a=>a.id !== selectedId)?.id || ""};
}
function openPendingReimbursement(selectedAccountId=""){
  if(data.accounts.length < 2){ alert("Add at least two cash accounts first."); return; }
  const defaults = defaultReimbursementAccounts(selectedAccountId);
  simpleTitle.textContent = "Plan reimbursement / IOU";
  simpleFields.innerHTML = `
    <p class="hint">Use this when one cash account fronts money and another account will pay it back later. This creates a normal planned transfer that counts in projected balances and Safe to Spend.</p>
    <div class="two-col">
      <label>From / paying later
        <select id="reimbFrom">${data.accounts.map(a=>`<option value="${a.id}" ${a.id===defaults.from ? "selected" : ""}>${a.emoji || "💵"} ${a.name}</option>`).join("")}</select>
      </label>
      <label>To / account being paid back
        <select id="reimbTo">${data.accounts.map(a=>`<option value="${a.id}" ${a.id===defaults.to ? "selected" : ""}>${a.emoji || "💵"} ${a.name}</option>`).join("")}</select>
      </label>
    </div>
    <div class="two-col">
      <label>Estimated / actual amount<input id="reimbAmount" type="number" step="0.01" placeholder="0.00" required></label>
      <label>Repayment date<input id="reimbDate" type="date" value="${todayISO()}"></label>
    </div>
    <div class="two-col">
      <label>Category<select id="reimbCategory">${sortedCategories().map(c=>`<option value="${c.id}" ${c.id==="gas" ? "selected" : ""}>${c.emoji} ${c.name}</option>`).join("")}</select></label>
      <label>Spending bucket<select id="reimbSpendingBucket"><option value="">None / shared</option>${SPENDING_BUCKET_IDS.map(id=>`<option value="${id}">${escapeAttr(spendingBucketLabel(id,id))}</option>`).join("")}</select></label>
    </div>
    <label>Title<input id="reimbTitle" value="Pay back Joint" required></label>
    <label>Notes<textarea id="reimbNotes" rows="3" placeholder="Gas reimbursement, OnePay payoff, etc."></textarea></label>
    <p class="hint">Tip: use an estimate while planning. Edit the amount once you know the exact total, then mark it cleared when you actually transfer the money.</p>
  `;
  simpleSubmit = ()=>{
    const from = document.getElementById("reimbFrom")?.value || defaults.from;
    const to = document.getElementById("reimbTo")?.value || defaults.to;
    const amount = Number(document.getElementById("reimbAmount")?.value || 0);
    if(!from || !to || from === to){ alert("Choose two different accounts."); return; }
    if(!amount){ alert("Enter an amount."); return; }
    data.transactions.push({
      id: uid(),
      title: document.getElementById("reimbTitle")?.value || "Planned reimbursement",
      amount,
      date: document.getElementById("reimbDate")?.value || todayISO(),
      type: "transfer",
      status: "planned",
      accountId: from,
      debtAccountId: "",
      categoryId: document.getElementById("reimbCategory")?.value || "unassigned",
      spendingBucketId: normalizedSpendingBucketId(document.getElementById("reimbSpendingBucket")?.value),
      transferToAccountId: to,
      linkedDebtId: "",
      pendingReimbursement: true,
      reimbursementToAccountId: to,
      recurrence: {type:"none", interval:1, weekendHandling:"none"},
      repeat: false,
      notes: document.getElementById("reimbNotes")?.value || "Planned IOU / reimbursement. Counts like a normal planned transfer.",
      dateOverrides: {}
    });
  };
  simpleDelete = null;
  deleteSimpleBtn.style.display = "none";
  simpleModal.showModal();
}
window.openPendingReimbursement = openPendingReimbursement;
function markPendingReimbursementCleared(id){
  const tx = data.transactions.find(t=>t.id === id);
  if(!tx){ alert("Could not find that transaction."); return; }
  if(!tx.pendingReimbursement || tx.type !== "transfer" || !tx.transferToAccountId){
    alert("That transaction is not a pending reimbursement.");
    return;
  }
  tx.status = "cleared";
  tx.pendingReimbursement = false;
  tx.reimbursementToAccountId = tx.transferToAccountId || tx.reimbursementToAccountId || "";
  saveData();
  render();
}
window.markPendingReimbursementCleared = markPendingReimbursementCleared;

window.createDebtMinPayment = (id)=>{
  const d = debtById(id);
  if(!d || !Number(debtMonthlyPaymentAmount(d) || 0)){
    alert("Monthly payment is not set for this debt.");
    return;
  }

  const suggestedAccount = data.accounts.find(a => a.owner === d.owner && !isSavingsAccount(a)) || data.accounts.find(a => !isSavingsAccount(a)) || data.accounts[0];
  const defaultAmount = debtMonthlyPaymentAmount(d);

  simpleTitle.textContent = "Plan debt payment";
  simpleFields.innerHTML = `
    <p class="hint">${d.emoji || "💳"} ${d.name}</p>
    <label>Pull from account
      <select id="sSourceAccount">
        ${data.accounts.filter(a=>!isSavingsAccount(a)).map(a=>`<option value="${a.id}">${a.emoji || "💵"} ${a.name}</option>`).join("")}
      </select>
    </label>
    <div class="two-col">
      <label>Payment date<input id="sPaymentDate" type="date" value="${d.dueDate || todayISO()}"></label>
      <label>Amount<input id="sPaymentAmount" type="number" step="0.01" value="${defaultAmount}"></label>
    </div>
    <label>Status
      <select id="sPaymentTxStatus">
        <option value="planned">Planned</option>
        <option value="cleared">Cleared</option>
      </select>
    </label>
    <p class="hint">This creates a transfer out of the selected checking account and links it to the debt, so both the account and debt balances update.</p>
  `;

  setTimeout(()=>{ if(suggestedAccount) sSourceAccount.value = suggestedAccount.id; },0);

  simpleSubmit = ()=>{
    data.transactions.push({
      id: uid(),
      title: `${d.name} payment`,
      amount: Number(sPaymentAmount.value || 0),
      date: sPaymentDate.value || d.dueDate || todayISO(),
      type: "transfer",
      status: sPaymentTxStatus.value || "planned",
      accountId: sSourceAccount.value || "",
      categoryId: debtPaymentCategoryId(d),
      linkedDebtId: d.id,
      recurrence: {type:"none", interval:1, weekendHandling:"none"},
      notes: "Created from debt monthly payment"
    });
    d.paymentStatus = sPaymentTxStatus.value === "cleared" ? "paid" : "scheduled";
  };
  simpleDelete = null;
  deleteSimpleBtn.style.display = "none";
  simpleModal.showModal();
};



window.addBNPLPurchase = ()=>{
  const accounts = data.accounts.filter(a=>!isSavingsAccount(a));
  const defaultAccount = accounts.find(a=>a.owner==="Mak") || accounts[0];

  simpleTitle.textContent = "Add BNPL purchase";
  simpleFields.innerHTML = `
    <p class="hint">Create a new BNPL debt account and planned payment transactions in one step.</p>

    <div class="two-col">
      <label>Provider / company
        <input id="bnplCompany" value="Klarna" placeholder="Klarna, Affirm, Afterpay">
      </label>
      <label>Merchant / purchase name
        <input id="bnplMerchant" placeholder="Amazon, Ulta, Ring..." required>
      </label>
    </div>

    <div class="two-col">
      <label>Owner
        <select id="bnplOwner">
          <option>Mak</option>
          <option>Ty</option>
          <option>Joint</option>
        </select>
      </label>
      <label>Pull payments from
        <select id="bnplSourceAccount">
          ${accounts.map(a=>`<option value="${a.id}">${a.emoji || "💵"} ${a.name}</option>`).join("")}
        </select>
      </label>
    </div>

    <div class="two-col">
      <label>Total purchase amount
        <input id="bnplTotal" type="number" step="0.01" value="0.00">
      </label>
      <label>Number of payments
        <input id="bnplCount" type="number" min="1" step="1" value="4">
      </label>
    </div>

    <div class="two-col">
      <label>First due date
        <input id="bnplFirstDate" type="date" value="${todayISO()}">
      </label>
      <label>Payment schedule
        <select id="bnplScheduleMode">
          <option value="days">Every N days</option>
          <option value="monthly-same-day">Monthly on same date</option>
        </select>
      </label>
    </div>

    <label id="bnplFrequencyWrap"><span id="bnplFrequencyLabel">Every how many days?</span>
      <input id="bnplFrequency" type="number" min="1" step="1" value="14">
    </label>

    <label class="checkbox"><input id="bnplCreatePayments" type="checkbox" checked> Add each payment as a planned transaction</label>

    <div class="bnpl-preview-head">
      <strong>Payment schedule</strong>
      <button type="button" class="ghost tiny" id="bnplRefreshSchedule">Refresh split</button>
    </div>
    <div id="bnplPayments"></div>

    <p class="hint">Tip: use Refresh split after changing total, payment count, first date, or frequency. You can still edit individual dates/amounts before saving.</p>
  `;

  setTimeout(()=>{
    if(defaultAccount) bnplSourceAccount.value = defaultAccount.id;

    const updateScheduleUI = ()=>{
      const monthly = bnplScheduleMode.value === "monthly-same-day";
      if(bnplFrequencyLabel) bnplFrequencyLabel.textContent = monthly ? "Every how many months?" : "Every how many days?";
      if(monthly && Number(bnplFrequency.value || 0) > 12) bnplFrequency.value = 1;
      if(monthly && !bnplFrequency.value) bnplFrequency.value = 1;
      if(!monthly && !bnplFrequency.value) bnplFrequency.value = 14;
    };
    const refresh = ()=>{
      updateScheduleUI();
      const total = Number(bnplTotal.value || 0);
      const count = Math.max(1, Number(bnplCount.value || 1));
      const first = bnplFirstDate.value || todayISO();
      const mode = bnplScheduleMode.value || "days";
      const fallbackFreq = mode === "monthly-same-day" ? 1 : 14;
      const freq = Math.max(1, Number(bnplFrequency.value || fallbackFreq));
      bnplPayments.innerHTML = bnplPaymentRowsHTML(total, count, first, freq, mode);
    };

    bnplRefreshSchedule.onclick = refresh;
    [bnplTotal, bnplCount, bnplFirstDate, bnplFrequency, bnplScheduleMode].forEach(el=>el.addEventListener("change", refresh));
    bnplScheduleMode.addEventListener("change", ()=>{
      if(bnplScheduleMode.value === "monthly-same-day") bnplFrequency.value = 1;
      refresh();
    });
    refresh();
  },0);

  simpleSubmit = ()=>{
    const company = bnplCompany.value || "Klarna";
    const merchant = bnplMerchant.value || company;
    const owner = bnplOwner.value || "Mak";
    const sourceAccountId = bnplSourceAccount.value || "";
    const total = Number(bnplTotal.value || 0);
    const paymentDates = Array.from(document.querySelectorAll(".bnpl-date")).map(x=>x.value || todayISO());
    const paymentAmounts = Array.from(document.querySelectorAll(".bnpl-amount")).map(x=>Number(x.value || 0));
    const firstDue = paymentDates[0] || "";
    const minDue = paymentAmounts[0] || 0;
    const scheduleMode = document.getElementById("bnplScheduleMode")?.value || "days";
    const scheduleFreq = Math.max(1, Number(document.getElementById("bnplFrequency")?.value || (scheduleMode === "monthly-same-day" ? 1 : 14)));
    const scheduleText = scheduleMode === "monthly-same-day"
      ? `monthly every ${scheduleFreq} month${scheduleFreq === 1 ? "" : "s"} on day ${parseDate(firstDue || todayISO()).getDate()}`
      : `every ${scheduleFreq} day${scheduleFreq === 1 ? "" : "s"}`;

    const debtId = uid();
    const debtName = `${merchant} ${company}`;

    data.debts.push({
      id: debtId,
      order: data.debts.length,
      type: "Buy Now, Pay Later",
      company,
      name: debtName,
      emoji: "💗",
      color: "#f3a6c8",
      owner,
      startingBalance: total,
      balance: total,
      limit: null,
      apr: 0,
      statementDate: "",
      dueDate: firstDue,
      statementBalance: total,
      minDue,
      manualExtra: 0,
      paymentStatus: bnplCreatePayments.checked ? "scheduled" : "not-set",
      frozenLocked: false,
      archived: false,
      archivedAt: "",
      notes: `BNPL purchase: ${merchant} • Schedule: ${scheduleText}`
    });

    if(bnplCreatePayments.checked){
      paymentDates.forEach((date, i)=>{
        const amount = Number(paymentAmounts[i] || 0);
        if(!amount) return;
        data.transactions.push({
          id: uid(),
          title: `${merchant} (${i+1}/${paymentDates.length})`,
          amount,
          date,
          type: "transfer",
          status: "planned",
          accountId: sourceAccountId,
          categoryId: "klarna",
          linkedDebtId: debtId,
          recurrence: {type:"none", interval:1, weekendHandling:"none"},
          notes: `BNPL payment ${i+1} of ${paymentDates.length} for ${debtName} • Original due date ${date}`
        });
      });
    }
  };

  simpleDelete = null;
  deleteSimpleBtn.style.display = "none";
  simpleModal.showModal();
};


window.quickDebtDue = (id)=>{
  const d = debtById(id);
  if(!d) return;
  const isBnpl = isBNPLDebt(d);
  const isMedical = isMedicalDebt(d);
  const isCreditCard = d.type === "Credit Card";
  const dueLabel = isBnpl || isMedical ? "Next payment due" : "Due date";
  const amountLabel = isBnpl ? "Next payment amount" : (isMedical ? "Monthly payment" : "Minimum due");
  simpleTitle.textContent = isBnpl || isMedical ? "Update payment plan" : "Update due date / minimum";
  simpleFields.innerHTML = `
    <p class="hint">${d.emoji || "💳"} ${d.name}</p>
    <div class="two-col">
      ${isBnpl ? `<p class="hint">BNPL due dates are set by the linked installment transactions. Edit/move those transactions directly; their notes preserve the original due date.</p>` : `<label>${dueLabel}<input id="sDueDate" type="date" value="${d.dueDate || ""}"></label>`}
      <label>${amountLabel}<input id="sMinDue" type="number" step="0.01" value="${d.minDue ?? 0}"></label>
    </div>
    ${isBnpl ? "" : `
    <div class="two-col">
      <label>Manual extra payment<input id="sManualExtra" type="number" step="0.01" value="${d.manualExtra ?? 0}"></label>
      <label>Monthly payment total<input id="sTotalMonthlyPayment" type="number" step="0.01" value="${debtMonthlyPaymentAmount(d) || 0}"></label>
    </div>`}
    ${isBnpl ? "" : `
    <div class="two-col">
      <label>Statement date<input id="sStatementDate" type="date" value="${d.statementDate || ""}"></label>
      <label>Statement balance<input id="sStatementBalance" type="number" step="0.01" value="${d.statementBalance ?? d.balance ?? 0}"></label>
    </div>
    <label class="checkbox"><input id="sResetTrackingToStatement" type="checkbox"> Reset tracking baseline to this statement balance/date</label>
    <p class="hint">Use this when you want Current Balance to start from the statement balance, then only count cleared debt activity after the statement date.</p>`}
    ${isCreditCard ? `<div class="subpanel"><p class="eyebrow">Automatic payment status</p><div class="debt-status-pill ${debtPaymentStatusClass(debtDisplayPaymentStatus(d))}">${debtPaymentStatusLabel(debtDisplayPaymentStatus(d))}</div><p class="hint">Money Nest derives this from the statement/minimum due plus linked planned or recurring card payments. Save changes to refresh it.</p></div>` : `<label>${isBnpl ? "Installment status" : "Payment status"}
      <select id="sPaymentStatus">
        <option value="not-set">Not set</option>
        <option value="planned">Planned</option>
        <option value="unpaid">Unpaid</option>
        <option value="scheduled">Scheduled</option>
        <option value="autopay">Autopay</option>
        <option value="paid">Paid</option>
        <option value="skip">Skip/Ignore</option>
      </select>
    </label>`}`;
  setTimeout(()=>{
    if(document.getElementById("sPaymentStatus")) sPaymentStatus.value = isBnpl ? debtDisplayPaymentStatus(d) : (d.paymentStatus || "not-set");
    let totalMonthlyTouched = false;
    const minInput = document.getElementById("sMinDue");
    const extraInput = document.getElementById("sManualExtra");
    const totalInput = document.getElementById("sTotalMonthlyPayment");
    totalInput?.addEventListener("input", ()=>{ totalMonthlyTouched = true; });
    const syncTotalMonthly = ()=>{
      if(totalMonthlyTouched || !totalInput) return;
      totalInput.value = (Number(minInput?.value || 0) + Number(extraInput?.value || 0)).toFixed(2);
    };
    minInput?.addEventListener("input", syncTotalMonthly);
    extraInput?.addEventListener("input", syncTotalMonthly);
  },0);
  simpleSubmit = ()=>{
    if(document.getElementById("sDueDate")) d.dueDate=sDueDate.value;
    d.minDue=Number(sMinDue.value || 0);
    if(!isBnpl){
      d.manualExtra = Number(document.getElementById("sManualExtra")?.value || 0);
      d.totalMonthlyPayment = Number(document.getElementById("sTotalMonthlyPayment")?.value || 0) || (Number(d.minDue || 0) + Number(d.manualExtra || 0));
    }
    if(!isBnpl){
      d.statementDate=sStatementDate.value;
      d.statementBalance=Number(sStatementBalance.value || 0);
      if(document.getElementById("sResetTrackingToStatement")?.checked){
        d.trackingStartDate = sStatementDate.value || todayISO();
        if(!isMedical && !isLoanDebt(d)){
          d.startingBalance = Number(sStatementBalance.value || 0);
          d.balance = d.startingBalance; // legacy/export compatibility only; live Current Balance is calculated.
        }
      }
    }
    if(document.getElementById("sPaymentStatus")) d.paymentStatus=sPaymentStatus.value;
  };
  simpleDelete = null;
  deleteSimpleBtn.style.display = "none";
  simpleModal.showModal();
};


window.simpleDebt = (id=null)=>{
  const d = id ? debtById(id) : null;
  simpleTitle.textContent = d ? "Edit debt" : "Add debt";
  simpleFields.innerHTML = `
    <div class="two-col">
      <label>Type<select id="sType"><option>Credit Card</option><option>Loan</option><option>Medical</option><option>Buy Now, Pay Later</option></select></label>
      <label>Owner<select id="sOwner"><option>Mak</option><option>Ty</option><option>Joint</option></select></label>
    </div>
    <div class="two-col">
      <label>Company<input id="sCompany" value="${d?.company || ""}" required></label>
      <label>Name<input id="sName" value="${d?.name || ""}" required></label>
    </div>
    <div class="two-col">
      <label>Emoji<input id="sEmoji" value="${d?.emoji || "💳"}"></label>
      <label>Color<input id="sColor" type="color" value="${d?.color || "#8c6f4d"}"></label>
    </div>

    <div class="two-col">
      <label id="sStartingBalanceLabel">Starting balance<input id="sStartingBalance" type="number" step="0.01" value="${d?.startingBalance ?? d?.statementBalance ?? d?.balance ?? ""}"></label>
      <label id="sBalanceLabel">Remaining balance<input id="sBalance" type="number" step="0.01" value="${d?.balance ?? ""}"></label>
    </div>
    <div class="two-col">
      <label id="sTrackingStartDateLabel">Count cleared transactions after<input id="sTrackingStartDate" type="date" value="${d?.trackingStartDate || ""}"></label>
      <label id="sLimitLabel">Credit line / limit<input id="sLimit" type="number" step="0.01" value="${d?.limit ?? ""}"></label>
    </div>

    <div class="two-col">
      <label id="sStatementDateLabel">Statement date<input id="sStatementDate" type="date" value="${d?.statementDate || ""}"></label>
      <label id="sDueDateLabel">Due date<input id="sDueDate" type="date" value="${d?.dueDate || ""}"></label>
    </div>

    <div class="two-col">
      <label id="sStatementBalanceLabel">Statement balance<input id="sStatementBalance" type="number" step="0.01" value="${d?.statementBalance ?? d?.balance ?? 0}"></label>
      <label id="sMinDueLabel">Minimum due<input id="sMinDue" type="number" step="0.01" value="${d?.minDue ?? 0}"></label>
    </div>

    <div class="two-col" id="sDebtExtraRow">
      <label id="sManualExtraLabel">Manual extra payment<input id="sManualExtra" type="number" step="0.01" value="${d?.manualExtra ?? 0}"></label>
      <label id="sAprLabel">APR<input id="sApr" type="number" step="0.01" value="${d?.apr ?? 0}"></label>
    </div>

    <label id="sTotalMonthlyPaymentLabel">Monthly payment total
      <input id="sTotalMonthlyPayment" type="number" step="0.01" value="${d ? debtMonthlyPaymentAmount(d) : 0}">
    </label>

    <label id="sPaymentStatusLabel">Payment status
      <select id="sPaymentStatus">
        <option value="not-set">Not set</option>
        <option value="planned">Planned</option>
        <option value="unpaid">Unpaid</option>
        <option value="scheduled">Scheduled</option>
        <option value="autopay">Autopay</option>
        <option value="paid">Paid</option>
        <option value="skip">Skip/Ignore</option>
      </select>
    </label>
    <div class="subpanel" id="sAutoPaymentStatusBlock" style="display:none"></div>
    <label class="checkbox" id="sFrozenLockedLabel"><input id="sFrozenLocked" type="checkbox" ${d?.frozenLocked ? "checked" : ""}> Frozen / locked</label>

    <div class="subpanel" id="sBnplScheduleBlock" style="display:none">
      <h4>Installment schedule</h4>
      <p class="hint" id="sBnplScheduleIntro">Create the finite payment schedule now. Each payment is saved as its own linked planned transaction, so the BNPL debt stops automatically after the last installment.</p>
      <div class="two-col">
        <label>Pull payments from
          <select id="sBnplSourceAccount">
            ${data.accounts.filter(a=>!isSavingsAccount(a)).map(a=>`<option value="${a.id}">${a.emoji || "💵"} ${a.name}</option>`).join("")}
          </select>
        </label>
        <label>Amount still to schedule
          <input id="sBnplScheduleTotal" type="number" step="0.01" value="${d && isBNPLDebt(d) ? Number(debtCurrentSeed(d) || 0).toFixed(2) : "0.00"}">
        </label>
      </div>
      <div class="two-col">
        <label>Number of payments
          <input id="sBnplCount" type="number" min="1" step="1" value="${d && isBNPLDebt(d) && Number(d.minDue || 0) > 0 ? Math.max(1, Math.ceil(Number(debtCurrentSeed(d) || 0) / Number(d.minDue || 1))) : 4}">
        </label>
        <label>First due date
          <input id="sBnplFirstDate" type="date" value="${d?.dueDate || todayISO()}">
        </label>
      </div>
      <div class="two-col">
        <label>Payment schedule
          <select id="sBnplScheduleMode">
            <option value="days">Every N days / weeks</option>
            <option value="monthly-same-day">Monthly on same date</option>
          </select>
        </label>
        <label><span id="sBnplFrequencyLabel">Every how many days?</span>
          <input id="sBnplFrequency" type="number" min="1" step="1" value="14">
        </label>
      </div>
      <label class="checkbox"><input id="sBnplCreatePayments" type="checkbox" checked> Add each installment as a planned transaction</label>
      <div class="bnpl-preview-head">
        <strong>Payment schedule</strong>
        <button type="button" class="ghost tiny" id="sBnplRefreshSchedule">Refresh split</button>
      </div>
      <div id="sBnplPayments"></div>
      <p class="hint">You can edit every due date and amount below before saving the debt.</p>
    </div>
    <div class="subpanel" id="sBnplExistingScheduleNote" style="display:none"></div>

    <div class="subpanel" id="sLoanForecastBlock">
      <h4>Loan payoff forecast</h4>
      <label>Future payment split
        <select id="sLoanForecastBreakdownMode">
          <option value="auto">Auto from cleared payment breakdowns</option>
          <option value="manual">Manual percentages</option>
          <option value="off">Off / full payment lowers balance</option>
        </select>
      </label>
      <label>Fee timing
        <select id="sLoanFeeTiming">
          <option value="auto">Auto</option>
          <option value="every-payment">Every payment</option>
          <option value="first-payment-month">First payment each month</option>
          <option value="monthly-only">Monthly payments only</option>
          <option value="none">No fees in forecast</option>
        </select>
      </label>
      <div class="three-col">
        <label>Principal %<input id="sLoanEstPrincipalPct" type="number" step="0.01" value="${d?.loanEstPrincipalPct ?? ""}" placeholder="auto"></label>
        <label>Interest %<input id="sLoanEstInterestPct" type="number" step="0.01" value="${d?.loanEstInterestPct ?? ""}" placeholder="auto"></label>
        <label>Fee %<input id="sLoanEstFeePct" type="number" step="0.01" value="${d?.loanEstFeePct ?? ""}" placeholder="auto"></label>
      </div>
      <p class="hint" id="sLoanForecastHint">Actual payment breakdowns still override estimates. Future recurring payments use this split for payoff dates.</p>
      <p class="hint" id="sLoanForecastHistoryHint">${d && isLoanDebt(d) ? loanForecastHistoryCountText(d) : ""}</p>
    </div>

    <p class="hint" id="sBnplHint"></p>
    <label>Notes<textarea id="sNotes" placeholder="Optional">${d?.notes || ""}</textarea></label>
    ${d ? `<div class="subpanel"><h4>Debt record</h4><p class="hint">${isDebtArchived(d) ? "This debt is archived. Restoring returns it to active totals and reminders." : "Archive is the safe way to remove an old/paid debt from active views while keeping its transaction history connected."}</p><button type="button" class="danger ghost small" onclick="permanentlyDeleteDebt(${jsString(d.id)})">Permanently delete debt…</button></div>` : ""}`;

  const existingBnplPayments = d && isBNPLDebt(d)
    ? bnplPaymentTransactions(d.id, "2999-12-31")
    : [];
  const canCreateBnplSchedule = !d || (isBNPLDebt(d) && existingBnplPayments.length === 0);
  let bnplScheduleTotalTouched = false;

  const refreshSimpleDebtBnplSchedule = ()=>{
    const block = document.getElementById("sBnplScheduleBlock");
    if(!block || block.style.display === "none") return;
    const totalEl = document.getElementById("sBnplScheduleTotal");
    const countEl = document.getElementById("sBnplCount");
    const firstEl = document.getElementById("sBnplFirstDate");
    const modeEl = document.getElementById("sBnplScheduleMode");
    const freqEl = document.getElementById("sBnplFrequency");
    const rowsEl = document.getElementById("sBnplPayments");
    const labelEl = document.getElementById("sBnplFrequencyLabel");
    if(!totalEl || !countEl || !firstEl || !modeEl || !freqEl || !rowsEl) return;
    const monthly = modeEl.value === "monthly-same-day";
    if(labelEl) labelEl.textContent = monthly ? "Every how many months?" : "Every how many days?";
    if(monthly && Number(freqEl.value || 0) > 12) freqEl.value = 1;
    if(monthly && !freqEl.value) freqEl.value = 1;
    if(!monthly && !freqEl.value) freqEl.value = 14;
    const total = Math.max(0, Number(totalEl.value || 0));
    const count = Math.max(1, Number(countEl.value || 1));
    const first = firstEl.value || todayISO();
    const freq = Math.max(1, Number(freqEl.value || (monthly ? 1 : 14)));
    rowsEl.innerHTML = bnplPaymentRowsHTML(total, count, first, freq, modeEl.value || "days");
  };

  const updateDebtFormLabels = ()=>{
    const type = document.getElementById("sType")?.value || "";
    const isBnpl = type === "Buy Now, Pay Later" || type === "Klarna";
    const isMedical = type === "Medical";
    const isLoan = type === "Loan";
    const isCreditCard = type === "Credit Card";

    const startingBalanceLabel = document.getElementById("sStartingBalanceLabel");
    const balanceLabel = document.getElementById("sBalanceLabel");
    const trackingStartDateLabel = document.getElementById("sTrackingStartDateLabel");
    const limitLabel = document.getElementById("sLimitLabel");
    const statementDateLabel = document.getElementById("sStatementDateLabel");
    const dueDateLabel = document.getElementById("sDueDateLabel");
    const statementBalanceLabel = document.getElementById("sStatementBalanceLabel");
    const minDueLabel = document.getElementById("sMinDueLabel");
    const extraRow = document.getElementById("sDebtExtraRow");
    const manualExtraLabel = document.getElementById("sManualExtraLabel");
    const aprLabel = document.getElementById("sAprLabel");
    const totalMonthlyLabel = document.getElementById("sTotalMonthlyPaymentLabel");
    const paymentStatusLabel = document.getElementById("sPaymentStatusLabel");
    const autoPaymentStatusBlock = document.getElementById("sAutoPaymentStatusBlock");
    const frozenLabel = document.getElementById("sFrozenLockedLabel");
    const loanForecastBlock = document.getElementById("sLoanForecastBlock");
    const loanForecastHint = document.getElementById("sLoanForecastHint");
    const hint = document.getElementById("sBnplHint");
    const bnplScheduleBlock = document.getElementById("sBnplScheduleBlock");
    const bnplExistingScheduleNote = document.getElementById("sBnplExistingScheduleNote");

    if(isBnpl){
      if(startingBalanceLabel) startingBalanceLabel.childNodes[0].textContent = "Original purchase / total";
      if(balanceLabel){ balanceLabel.style.display = ""; balanceLabel.childNodes[0].textContent = "Remaining balance"; }
      if(trackingStartDateLabel) trackingStartDateLabel.style.display = "none";
      if(limitLabel) limitLabel.style.display = "none";
      if(dueDateLabel) dueDateLabel.style.display = "none";
      if(minDueLabel) minDueLabel.childNodes[0].textContent = "Next payment amount";
      if(statementBalanceLabel) statementBalanceLabel.style.display = "none";
      if(statementDateLabel) statementDateLabel.style.display = "none";
      if(extraRow) extraRow.style.display = "none";
      if(totalMonthlyLabel) totalMonthlyLabel.style.display = "none";
      if(paymentStatusLabel){ paymentStatusLabel.style.display = ""; paymentStatusLabel.childNodes[0].textContent = "Installment status"; }
      if(autoPaymentStatusBlock) autoPaymentStatusBlock.style.display = "none";
      if(frozenLabel) frozenLabel.style.display = "none";
      if(loanForecastBlock) loanForecastBlock.style.display = "none";
      if(bnplScheduleBlock) bnplScheduleBlock.style.display = canCreateBnplSchedule ? "" : "none";
      if(bnplExistingScheduleNote){
        bnplExistingScheduleNote.style.display = !canCreateBnplSchedule && d ? "" : "none";
        if(!canCreateBnplSchedule && d) bnplExistingScheduleNote.innerHTML = `<b>Installment schedule already linked</b><p class="hint">${existingBnplPayments.length} payment${existingBnplPayments.length === 1 ? "" : "s"} found. Edit or move those payment transactions directly so cleared history stays intact.</p>`;
      }
      if(hint) hint.textContent = canCreateBnplSchedule
        ? "Set the saved balance, then build the finite installment schedule below."
        : "BNPL balances are calculated from the linked installment schedule; saved balance remains a fallback/reference value.";
      if(canCreateBnplSchedule) setTimeout(refreshSimpleDebtBnplSchedule, 0);
    } else if(isMedical){
      if(bnplScheduleBlock) bnplScheduleBlock.style.display = "none";
      if(bnplExistingScheduleNote) bnplExistingScheduleNote.style.display = "none";
      if(startingBalanceLabel) startingBalanceLabel.childNodes[0].textContent = "Starting balance";
      if(balanceLabel) balanceLabel.style.display = "none";
      if(trackingStartDateLabel) trackingStartDateLabel.style.display = "none";
      if(limitLabel) limitLabel.style.display = "none";
      if(dueDateLabel){ dueDateLabel.style.display = ""; dueDateLabel.childNodes[0].textContent = "Next payment due"; }
      if(minDueLabel) minDueLabel.childNodes[0].textContent = "Monthly payment";
      if(statementDateLabel){ statementDateLabel.style.display = ""; statementDateLabel.childNodes[0].textContent = "Statement / current date"; }
      if(statementBalanceLabel){ statementBalanceLabel.style.display = ""; statementBalanceLabel.childNodes[0].textContent = "Statement / current balance"; }
      if(extraRow) extraRow.style.display = "";
      if(manualExtraLabel) manualExtraLabel.style.display = "";
      if(aprLabel) aprLabel.style.display = "none";
      if(totalMonthlyLabel) totalMonthlyLabel.style.display = "";
      if(paymentStatusLabel){ paymentStatusLabel.style.display = ""; paymentStatusLabel.childNodes[0].textContent = "Payment status"; }
      if(autoPaymentStatusBlock) autoPaymentStatusBlock.style.display = "none";
      if(frozenLabel) frozenLabel.style.display = "none";
      if(loanForecastBlock) loanForecastBlock.style.display = "none";
      if(hint) hint.textContent = "Medical Current Balance uses Statement/Current Balance + Date as the live provider baseline when provided, then counts cleared payments after that date.";
    } else {
      if(bnplScheduleBlock) bnplScheduleBlock.style.display = "none";
      if(bnplExistingScheduleNote) bnplExistingScheduleNote.style.display = "none";
      if(startingBalanceLabel) startingBalanceLabel.childNodes[0].textContent = "Starting balance";
      if(balanceLabel) balanceLabel.style.display = "none";
      if(trackingStartDateLabel) trackingStartDateLabel.style.display = "";
      if(limitLabel){ limitLabel.style.display = isLoan ? "none" : ""; limitLabel.childNodes[0].textContent = "Credit line / limit"; }
      if(dueDateLabel){ dueDateLabel.style.display = ""; dueDateLabel.childNodes[0].textContent = "Due date"; }
      if(minDueLabel) minDueLabel.childNodes[0].textContent = "Minimum due";
      if(statementBalanceLabel) statementBalanceLabel.style.display = "";
      if(statementDateLabel) statementDateLabel.style.display = "";
      if(extraRow) extraRow.style.display = "";
      if(manualExtraLabel) manualExtraLabel.style.display = "";
      if(aprLabel) aprLabel.style.display = "";
      if(totalMonthlyLabel) totalMonthlyLabel.style.display = "";
      if(paymentStatusLabel){ paymentStatusLabel.style.display = isCreditCard ? "none" : ""; paymentStatusLabel.childNodes[0].textContent = "Payment status"; }
      if(autoPaymentStatusBlock){
        autoPaymentStatusBlock.style.display = isCreditCard ? "" : "none";
        if(isCreditCard){
          const autoStatus = d && d.type === "Credit Card" ? debtDisplayPaymentStatus(d) : "unpaid";
          autoPaymentStatusBlock.innerHTML = `<p class="eyebrow">Automatic payment status</p><div class="debt-status-pill ${debtPaymentStatusClass(autoStatus)}">${d ? debtPaymentStatusLabel(autoStatus) : "Automatic after save"}</div><p class="hint">Credit cards use linked payment data automatically: recurring series = Autopay, one planned payment = Scheduled, a cleared payment or $0 statement/$0 due = Paid, otherwise Unpaid.</p>`;
        }
      }
      if(frozenLabel) frozenLabel.style.display = "";
      if(loanForecastBlock) loanForecastBlock.style.display = isLoan ? "" : "none";
      if(loanForecastHint && isLoan){
        const tempDebt = d || {};
        loanForecastHint.textContent = loanForecastSummaryText({
          ...tempDebt,
          id: tempDebt.id || "",
          type:"Loan",
          loanForecastBreakdownMode:document.getElementById("sLoanForecastBreakdownMode")?.value || tempDebt.loanForecastBreakdownMode || "auto",
          loanFeeTiming:document.getElementById("sLoanFeeTiming")?.value || tempDebt.loanFeeTiming || "auto",
          loanEstPrincipalPct:document.getElementById("sLoanEstPrincipalPct")?.value ?? tempDebt.loanEstPrincipalPct ?? "",
          loanEstInterestPct:document.getElementById("sLoanEstInterestPct")?.value ?? tempDebt.loanEstInterestPct ?? "",
          loanEstFeePct:document.getElementById("sLoanEstFeePct")?.value ?? tempDebt.loanEstFeePct ?? "",
          loanForecastHistory:tempDebt.loanForecastHistory || []
        });
      }
      if(hint) hint.textContent = isLoan ? "Loan Current Balance uses Statement Balance/Date as the live lender baseline when provided, then counts cleared loan activity after that date. Planned/recurring payments can estimate principal/interest/fees from recent breakdowns." : "Current Balance is calculated from Starting Balance plus cleared card/debt transactions and payments. Planned future payments only affect forecasts.";
    }
  };

  setTimeout(()=>{
    if(d){
      sType.value = d.type === "Klarna" ? "Buy Now, Pay Later" : d.type;
      sOwner.value = d.owner;
      sPaymentStatus.value = isBNPLDebt(d) ? debtDisplayPaymentStatus(d) : (d.paymentStatus || "not-set");
      const forecastModeEl = document.getElementById("sLoanForecastBreakdownMode");
      const feeTimingEl = document.getElementById("sLoanFeeTiming");
      if(forecastModeEl) forecastModeEl.value = d.loanForecastBreakdownMode || "auto";
      if(feeTimingEl) feeTimingEl.value = d.loanFeeTiming || "auto";
    }
    updateDebtFormLabels();
    sType.addEventListener("change", updateDebtFormLabels);
    ["sLoanForecastBreakdownMode","sLoanFeeTiming","sLoanEstPrincipalPct","sLoanEstInterestPct","sLoanEstFeePct"].forEach(id=>{
      document.getElementById(id)?.addEventListener("input", updateDebtFormLabels);
      document.getElementById(id)?.addEventListener("change", updateDebtFormLabels);
    });

    let totalMonthlyTouched = false;
    const minInput = document.getElementById("sMinDue");
    const extraInput = document.getElementById("sManualExtra");
    const totalInput = document.getElementById("sTotalMonthlyPayment");
    totalInput?.addEventListener("input", ()=>{ totalMonthlyTouched = true; });
    const syncTotalMonthly = ()=>{
      if(totalMonthlyTouched || !totalInput) return;
      totalInput.value = (Number(minInput?.value || 0) + Number(extraInput?.value || 0)).toFixed(2);
    };
    minInput?.addEventListener("input", syncTotalMonthly);
    extraInput?.addEventListener("input", syncTotalMonthly);

    const sourceEl = document.getElementById("sBnplSourceAccount");
    const scheduleTotalEl = document.getElementById("sBnplScheduleTotal");
    const startingEl = document.getElementById("sStartingBalance");
    const remainingEl = document.getElementById("sBalance");
    const countEl = document.getElementById("sBnplCount");
    const firstEl = document.getElementById("sBnplFirstDate");
    const modeEl = document.getElementById("sBnplScheduleMode");
    const freqEl = document.getElementById("sBnplFrequency");
    const refreshBtn = document.getElementById("sBnplRefreshSchedule");
    const defaultSource = data.accounts.find(a=>!isSavingsAccount(a) && a.owner === (d?.owner || sOwner.value || "Mak")) || data.accounts.find(a=>!isSavingsAccount(a));
    if(sourceEl && defaultSource) sourceEl.value = defaultSource.id;
    if(scheduleTotalEl && !Number(scheduleTotalEl.value || 0)){
      const seed = d && isBNPLDebt(d) ? Number(debtCurrentSeed(d) || 0) : Number(remainingEl?.value || startingEl?.value || 0);
      if(seed) scheduleTotalEl.value = seed.toFixed(2);
    }
    scheduleTotalEl?.addEventListener("input", ()=>{ bnplScheduleTotalTouched = true; });
    const syncBnplScheduleTotal = ()=>{
      if(bnplScheduleTotalTouched || !scheduleTotalEl || sType.value !== "Buy Now, Pay Later") return;
      const seed = Number((d && isBNPLDebt(d) ? remainingEl?.value : (remainingEl?.value || startingEl?.value)) || 0);
      scheduleTotalEl.value = seed ? seed.toFixed(2) : "0.00";
      refreshSimpleDebtBnplSchedule();
    };
    startingEl?.addEventListener("input", syncBnplScheduleTotal);
    remainingEl?.addEventListener("input", syncBnplScheduleTotal);
    refreshBtn?.addEventListener("click", refreshSimpleDebtBnplSchedule);
    [countEl, firstEl, freqEl].forEach(el=>el?.addEventListener("change", refreshSimpleDebtBnplSchedule));
    modeEl?.addEventListener("change", ()=>{
      if(modeEl.value === "monthly-same-day" && freqEl) freqEl.value = 1;
      refreshSimpleDebtBnplSchedule();
    });
    sOwner?.addEventListener("change", ()=>{
      if(!sourceEl) return;
      const ownerDefault = data.accounts.find(a=>!isSavingsAccount(a) && a.owner === sOwner.value);
      if(ownerDefault) sourceEl.value = ownerDefault.id;
    });
    refreshSimpleDebtBnplSchedule();
  },0);

  simpleSubmit = ()=>{
    const isBnpl = sType.value === "Buy Now, Pay Later" || sType.value === "Klarna";
    const isMedical = sType.value === "Medical";
    const isLoan = sType.value === "Loan";
    const targetDebtId = d?.id || uid();
    const scheduleBlock = document.getElementById("sBnplScheduleBlock");
    const creatingBnplSchedule = isBnpl && canCreateBnplSchedule && scheduleBlock && scheduleBlock.style.display !== "none" && !!document.getElementById("sBnplCreatePayments")?.checked;
    const scheduleDates = creatingBnplSchedule ? Array.from(scheduleBlock.querySelectorAll(".bnpl-date")).map(x=>x.value || todayISO()) : [];
    const scheduleAmounts = creatingBnplSchedule ? Array.from(scheduleBlock.querySelectorAll(".bnpl-amount")).map(x=>Math.max(0, Number(x.value || 0))) : [];
    const scheduleTotal = scheduleAmounts.reduce((sum,amount)=>sum+amount,0);
    const firstScheduledAmount = scheduleAmounts.find(amount=>amount > 0) || 0;
    const firstScheduledDate = scheduleDates[0] || "";
    const payload = {
      type:sType.value === "Klarna" ? "Buy Now, Pay Later" : sType.value,
      company:sCompany.value,
      name:sName.value,
      owner:sOwner.value,
      emoji:sEmoji.value || "💳",
      color:sColor.value || "#8c6f4d",
      startingBalance:Number(document.getElementById("sStartingBalance")?.value || document.getElementById("sBalance")?.value || (creatingBnplSchedule ? scheduleTotal : 0)),
      // Preserve legacy balance/currentBalance export field. Non-BNPL debts calculate live Current Balance from the selected baseline + cleared transactions.
      balance:isBnpl ? Number(document.getElementById("sBalance")?.value || (creatingBnplSchedule ? scheduleTotal : 0)) : (isMedical ? Number(sStatementBalance?.value || document.getElementById("sStartingBalance")?.value || 0) : Number(document.getElementById("sStartingBalance")?.value || 0)),
      trackingStartDate:(isBnpl || isMedical) ? "" : (document.getElementById("sTrackingStartDate")?.value || ""),
      limit:(isBnpl || isMedical || isLoan) ? null : (sLimit.value === "" ? null : Number(sLimit.value)),
      statementDate:isBnpl ? "" : sStatementDate.value,
      dueDate:isBnpl && firstScheduledDate ? firstScheduledDate : sDueDate.value,
      statementBalance:isBnpl ? Number(document.getElementById("sStartingBalance")?.value || document.getElementById("sBalance")?.value || (creatingBnplSchedule ? scheduleTotal : 0)) : Number(sStatementBalance.value || 0),
      minDue:isBnpl && firstScheduledAmount ? firstScheduledAmount : Number(sMinDue.value || 0),
      manualExtra:isBnpl ? 0 : Number(sManualExtra.value || 0),
      totalMonthlyPayment:isBnpl ? (firstScheduledAmount || Number(sMinDue.value || 0)) : (Number(document.getElementById("sTotalMonthlyPayment")?.value || 0) || (Number(sMinDue.value || 0) + Number(sManualExtra.value || 0))),
      apr:(isBnpl || isMedical) ? 0 : Number(sApr.value || 0),
      paymentStatus:(sType.value === "Credit Card" ? (d?.paymentStatus || "not-set") : (creatingBnplSchedule ? "scheduled" : sPaymentStatus.value)),
      loanForecastBreakdownMode:isLoan ? (document.getElementById("sLoanForecastBreakdownMode")?.value || "auto") : "auto",
      loanFeeTiming:isLoan ? (document.getElementById("sLoanFeeTiming")?.value || "auto") : "auto",
      loanEstPrincipalPct:isLoan ? (document.getElementById("sLoanEstPrincipalPct")?.value || "") : "",
      loanEstInterestPct:isLoan ? (document.getElementById("sLoanEstInterestPct")?.value || "") : "",
      loanEstFeePct:isLoan ? (document.getElementById("sLoanEstFeePct")?.value || "") : "",
      loanForecastHistory:isLoan ? normalizeLoanForecastHistory(d?.loanForecastHistory || defaultLoanForecastHistoryForDebt({owner:sOwner.value, company:sCompany.value, name:sName.value, type:"Loan"})) : [],
      frozenLocked:(isBnpl || isMedical) ? false : sFrozenLocked.checked,
      archived:!!d?.archived,
      archivedAt:d?.archivedAt || "",
      notes:sNotes.value || ""
    };
    if(d){
      Object.assign(d, payload);
    } else {
      data.debts.push({id:targetDebtId, order:data.debts.length, ...payload});
    }

    if(creatingBnplSchedule){
      const sourceAccountId = document.getElementById("sBnplSourceAccount")?.value || "";
      const totalPayments = scheduleDates.length;
      scheduleDates.forEach((date, i)=>{
        const amount = Number(scheduleAmounts[i] || 0);
        if(!amount || !date) return;
        data.transactions.push({
          id:uid(),
          title:`${sName.value || sCompany.value || "BNPL"} (${i+1}/${totalPayments})`,
          amount,
          date,
          type:"transfer",
          status:"planned",
          accountId:sourceAccountId,
          categoryId:"klarna",
          linkedDebtId:targetDebtId,
          recurrence:{type:"none", interval:1, weekendHandling:"none"},
          recurrenceUntil:"",
          repeat:false,
          notes:`BNPL payment ${i+1} of ${totalPayments} for ${sName.value || sCompany.value || "BNPL"} • Original due date ${date}`,
          dateOverrides:{},
          occurrenceOverrides:{},
          linkedTransactionIds:[]
        });
      });
    }
  };
  simpleDelete = d ? ()=>{
    if(isDebtArchived(d)){
      setDebtArchivedState(d.id,false);
      return;
    }
    const linked=debtLinkedTransactionCount(d.id);
    const message=`Archive ${d.name || "this debt"}?\n\nIt will leave active totals, reminders, utilization, and new-payment pickers. ${linked ? `${linked} linked saved transaction${linked===1?"":"s"} will stay connected.` : "Its history will stay intact."} Existing transactions and recurring bills are not deleted or changed.`;
    if(confirm(message)) setDebtArchivedState(d.id,true);
  } : null;
  deleteSimpleBtn.textContent = d ? (isDebtArchived(d) ? "Restore debt" : "Archive debt") : "Delete";
  deleteSimpleBtn.style.display = d ? "inline-block" : "none";
  simpleModal.showModal();
};

if(document.getElementById("addCategoryBtn")) addCategoryBtn.onclick = () => simpleCategory();
const bulkEditCategoriesBtnEl = document.getElementById("bulkEditCategoriesBtn");
const categoryCleanupBtnEl = document.getElementById("categoryCleanupBtn");
const addTemplateBtnEl = document.getElementById("addTemplateBtn");
const templateCleanupBtnEl = document.getElementById("templateCleanupBtn");
if(addTemplateBtnEl) addTemplateBtnEl.onclick = () => simpleTemplate();
if(templateCleanupBtnEl) templateCleanupBtnEl.onclick = () => openTemplateCleanup();
if(categoryCleanupBtnEl) categoryCleanupBtnEl.onclick = openCategoryCleanup;
const undoLastChangeBtnEl = document.getElementById("undoLastChangeBtn");
if(undoLastChangeBtnEl) undoLastChangeBtnEl.onclick = undoLastChange;
const clearChangeHistoryBtnEl = document.getElementById("clearChangeHistoryBtn");
if(clearChangeHistoryBtnEl) clearChangeHistoryBtnEl.onclick = clearChangeHistory;
window.bulkEditCategoryColors = ()=>{
  const cats = sortedCategories();
  simpleTitle.textContent = "Bulk edit category colors";
  simpleFields.innerHTML = `
    <p class="hint">Select categories, then apply one palette role or one custom color to all of them. Names, emojis, and transaction assignments will not change.</p>
    <div class="inline-actions bulk-category-actions">
      <button type="button" class="ghost small" id="bulkCategorySelectAll">Select all</button>
      <button type="button" class="ghost small" id="bulkCategorySelectNone">Clear selection</button>
      <span class="summary-pill" id="bulkCategorySelectedCount">0 selected</span>
    </div>
    <div class="bulk-category-list">
      ${cats.map(c=>`<label class="bulk-category-option"><input type="checkbox" data-bulk-category-id="${escapeAttr(c.id)}"><span class="cat-dot" style="background:${effectiveCategoryColor(c)}"></span><span>${c.emoji||""} ${c.name}</span><small>${c.customColorOverride?"Custom color":paletteRoleLabel(c.paletteRole)}</small></label>`).join("")}
    </div>
    <label>Apply
      <select id="bulkCategoryColorAction">
        <option value="role">Palette role</option>
        <option value="custom">Custom color override</option>
        <option value="clear">Remove custom overrides</option>
      </select>
    </label>
    <label id="bulkCategoryRoleWrap">Palette role
      <select id="bulkCategoryPaletteRole">${CATEGORY_PALETTE_ROLES.map(r=>`<option value="${r}">${paletteRoleLabel(r)}</option>`).join("")}</select>
    </label>
    <label id="bulkCategoryColorWrap" style="display:none">Custom color
      <input id="bulkCategoryCustomColor" type="color" value="#d56b9a">
    </label>`;

  const checks = [...simpleFields.querySelectorAll("[data-bulk-category-id]")];
  const countEl = document.getElementById("bulkCategorySelectedCount");
  const updateCount = ()=>{ if(countEl) countEl.textContent = `${checks.filter(x=>x.checked).length} selected`; };
  checks.forEach(x=>x.addEventListener("change", updateCount));
  document.getElementById("bulkCategorySelectAll")?.addEventListener("click",()=>{checks.forEach(x=>x.checked=true);updateCount();});
  document.getElementById("bulkCategorySelectNone")?.addEventListener("click",()=>{checks.forEach(x=>x.checked=false);updateCount();});
  document.getElementById("bulkCategoryColorAction")?.addEventListener("change",e=>{
    const action=e.target.value;
    const roleWrap=document.getElementById("bulkCategoryRoleWrap");
    const colorWrap=document.getElementById("bulkCategoryColorWrap");
    if(roleWrap) roleWrap.style.display=action==="role"?"":"none";
    if(colorWrap) colorWrap.style.display=action==="custom"?"":"none";
  });

  simpleSubmit = ()=>{
    const ids = checks.filter(x=>x.checked).map(x=>x.dataset.bulkCategoryId);
    if(!ids.length){ alert("Select at least one category."); return false; }
    const action = document.getElementById("bulkCategoryColorAction")?.value || "role";
    const role = document.getElementById("bulkCategoryPaletteRole")?.value || "medium1";
    const customColor = document.getElementById("bulkCategoryCustomColor")?.value || "#d56b9a";
    data.categories.filter(c=>ids.includes(c.id)).forEach(c=>{
      c.legacyColor ||= c.color || effectiveCategoryColor(c);
      if(action === "role"){
        c.paletteRole = role;
        c.customColorOverride = false;
        c.customColor = "";
      } else if(action === "custom"){
        c.customColorOverride = true;
        c.customColor = customColor;
      } else {
        c.customColorOverride = false;
        c.customColor = "";
      }
      c.color = effectiveCategoryColor(c);
    });
    normalizeCategories();
  };
  simpleDelete = null;
  deleteSimpleBtn.style.display = "none";
  simpleModal.showModal();
};
if(bulkEditCategoriesBtnEl) bulkEditCategoriesBtnEl.onclick = window.bulkEditCategoryColors;

window.simpleCategory = (id=null)=>{
  const c = id ? categoryById(id) : null;
  simpleTitle.textContent = id ? "Edit category" : "Add category";
  const isSpendingBucketCategory = !!id && SPENDING_BUCKET_IDS.includes(id);
  simpleFields.innerHTML = `
    <label>Name<input id="sName" value="${id ? c.name : ""}" required></label>
    <label>${isSpendingBucketCategory ? "Emoji (bucket marker)" : "Emoji"}<input id="sEmoji" value="${id ? c.emoji : ""}" placeholder="🍔"></label>
    ${isSpendingBucketCategory ? `<p class="hint">This emoji is the compact marker shown on transactions assigned to this spending bucket.</p>` : ""}
    <label>Spending view <span class="hint-inline">Budget overview</span><select id="sCategorySpendingType">
      <option value="auto" ${normalizedCategorySpendingType(c)==="auto"?"selected":""}>Auto — recurring decides</option>
      <option value="bills" ${normalizedCategorySpendingType(c)==="bills"?"selected":""}>Bills</option>
      <option value="extra" ${normalizedCategorySpendingType(c)==="extra"?"selected":""}>Extra spending</option>
    </select></label>
    <p class="hint">Controls Bills vs Extra spending in Budget Quick Views, including categories with no budget target. A matching budget's explicit Spending view still takes priority.</p>
    <label>Palette role<select id="sPaletteRole">${CATEGORY_PALETTE_ROLES.map(r=>`<option value="${r}" ${(id?c.paletteRole:defaultCategoryPaletteRole({id:slug(c?.name||"")}))===r?"selected":""}>${paletteRoleLabel(r)}</option>`).join("")}</select></label>
    <label class="checkbox-row"><input id="sCustomColorOverride" type="checkbox" ${id&&c.customColorOverride?"checked":""}> Keep a custom color instead of following the palette</label>
    <label>Custom color<input id="sColor" type="color" value="${id ? (c.customColor||c.color) : "#8c6f4d"}"></label>`;
  simpleSubmit = ()=>{
    const nameEl = document.getElementById("sName");
    const emojiEl = document.getElementById("sEmoji");
    const colorEl = document.getElementById("sColor");
    const roleEl = document.getElementById("sPaletteRole");
    const spendingTypeEl = document.getElementById("sCategorySpendingType");
    const overrideEl = document.getElementById("sCustomColorOverride");
    const nextName = (nameEl?.value || "").trim();
    const nextEmoji = emojiEl?.value || "";
    const nextColor = colorEl?.value || "#8c6f4d";
    const nextRole = roleEl?.value || "medium1";
    const nextSpendingType = ["bills","extra"].includes(spendingTypeEl?.value) ? spendingTypeEl.value : "auto";
    const nextOverride = !!overrideEl?.checked;

    if(!nextName) return;

    if(id){
      const target = data.categories.find(x=>x.id===id) || c;
      target.name = nextName;
      target.emoji = nextEmoji;
      target.paletteRole = nextRole;
      target.spendingType = nextSpendingType;
      target.customColorOverride = nextOverride;
      target.customColor = nextOverride ? nextColor : "";
      target.legacyColor ||= target.color || nextColor;
      target.color = effectiveCategoryColor(target);
    } else {
      const nextId = slug(nextName);
      const existing = data.categories.find(x=>x.id===nextId);
      if(existing){
        existing.name = nextName;
        existing.emoji = nextEmoji;
        existing.paletteRole = nextRole;
        existing.spendingType = nextSpendingType;
        existing.customColorOverride = nextOverride;
        existing.customColor = nextOverride ? nextColor : "";
        existing.legacyColor ||= existing.color || nextColor;
        existing.color = effectiveCategoryColor(existing);
      } else {
        const created={id:nextId,name:nextName,emoji:nextEmoji,color:nextColor,legacyColor:nextColor,paletteRole:nextRole,spendingType:nextSpendingType,customColorOverride:nextOverride,customColor:nextOverride?nextColor:""};
        created.color=effectiveCategoryColor(created); data.categories.push(created);
      }
    }

    normalizeCategories();
  };
  simpleDelete = id ? ()=>{
    if(CORE_CATEGORY_IDS.has(id)){ alert("This category is reserved by Money Nest and cannot be deleted. You can still edit its name, emoji, color, or spending view."); return; }
    if(confirm("Delete this category? Existing transactions will become unassigned.")){
      data.transactions.forEach(tx=>{ if(tx.categoryId === id) tx.categoryId = "unassigned"; });
      (data.settings?.transactionTemplates || []).forEach(t=>{ if(t.categoryId === id) t.categoryId = "unassigned"; });
      (data.budgets || []).forEach(b=>{
        b.categoryIds = budgetCategoryIds(b).filter(categoryId=>categoryId!==id);
        b.categoryId = b.categoryIds[0] || "";
        b.excludedCategoryIds = budgetExcludedCategoryIds(b).filter(categoryId=>categoryId!==id);
      });
      data.categories = data.categories.filter(x=>x.id!==id);
    }
  } : null;
  deleteSimpleBtn.style.display = id ? "inline-block" : "none";
  simpleModal.showModal();
};


const CORE_CATEGORY_IDS = new Set(["income","paycheck","transfer","unassigned","banking","credit-card-payment","loan-payment","klarna","savings","medical","mak-spending","ty-spending"]);
function categoryUsageStats(category){
  const id=category.id;
  const txs=(data.transactions||[]).filter(tx=>tx.categoryId===id);
  const templates=(data.settings?.transactionTemplates||[]).filter(t=>t.categoryId===id);
  const budgets=(data.budgets||[]).filter(b=>budgetCategoryIds(b).includes(id) || budgetExcludedCategoryIds(b).includes(id));
  const bucketTxs=(data.transactions||[]).filter(tx=>normalizedSpendingBucketId(tx.spendingBucketId)===id);
  const bucketTemplates=(data.settings?.transactionTemplates||[]).filter(t=>normalizedSpendingBucketId(t.spendingBucketId)===id);
  const bucketBudgets=(data.budgets||[]).filter(b=>budgetSpendingBucketId(b)===id);
  const bucketRefs=new Set([...bucketTxs.map(tx=>`tx:${tx.id}`),...bucketTemplates.map(t=>`tpl:${t.id}`),...bucketBudgets.map(b=>`budget:${b.id}`)]).size;
  const recurring=txs.filter(tx=>isRecurring(tx)).length;
  const dates=txs.map(tx=>String(tx.date||"")).filter(Boolean).sort();
  const lastDate=dates.at(-1)||"";
  const configured=templates.length+budgets.length+recurring+bucketRefs;
  let status="Keep";
  let reason="Used regularly";
  if(CORE_CATEGORY_IDS.has(id)){status="Core";reason="Reserved for Money Nest calculations or routing";}
  else if(!txs.length&&!configured){status="Unused";reason="No transactions, templates, budgets, recurring rules, or spending-bucket references";}
  else if(configured){status="Configured";reason=[budgets.length?`${budgets.length} budget${budgets.length===1?'':'s'}`:'',templates.length?`${templates.length} template${templates.length===1?'':'s'}`:'',recurring?`${recurring} recurring rule${recurring===1?'':'s'}`:'',bucketRefs?`${bucketRefs} spending-bucket reference${bucketRefs===1?'':'s'}`:''].filter(Boolean).join(" • ");}
  else if(txs.length<=2){status="Review";reason=`Only ${txs.length} saved transaction${txs.length===1?'':'s'}`;}
  else if(lastDate){
    try{if(daysBetween(parseDate(lastDate),new Date())>365){status="Historical";reason="No use in the last year";}}catch(err){}
  }
  return {txCount:txs.length,cleared:txs.filter(t=>t.status==='cleared').length,planned:txs.filter(t=>t.status==='planned').length,templates:templates.length,budgets:budgets.length,recurring,bucketRefs,lastDate,configured,status,reason};
}
function categoryCleanupRows(filter="all"){
  return sortedCategories().map(c=>({category:c,stats:categoryUsageStats(c)})).filter(item=>{
    if(filter==="unused")return item.stats.status==="Unused";
    if(filter==="review")return ["Review","Historical"].includes(item.stats.status);
    if(filter==="configured")return item.stats.status==="Configured";
    return true;
  }).sort((a,b)=>{
    const priority={Unused:0,Review:1,Historical:2,Configured:3,Keep:4,Core:5};
    return (priority[a.stats.status]??9)-(priority[b.stats.status]??9)||a.category.name.localeCompare(b.category.name);
  });
}
function mergeCategoryInto(sourceId,targetId){
  if(!sourceId||!targetId||sourceId===targetId)return;
  if(CORE_CATEGORY_IDS.has(sourceId)){alert("This is a core Money Nest category and cannot be merged away. You can still edit its name, emoji, or color.");return;}
  const source=categoryById(sourceId),target=categoryById(targetId);
  if(!source||!target)return;
  const s=categoryUsageStats(source);
  if(!confirm(`Merge “${source.name}” into “${target.name}”? This will update ${s.txCount} transactions, ${s.templates} templates, and ${s.budgets} budgets, then remove the old category.`))return;
  (data.transactions||[]).forEach(tx=>{if(tx.categoryId===sourceId)tx.categoryId=targetId;});
  (data.settings?.transactionTemplates||[]).forEach(t=>{if(t.categoryId===sourceId)t.categoryId=targetId;});
  (data.budgets||[]).forEach(b=>{
    let ids=budgetCategoryIds(b);
    ids=[...new Set(ids.map(id=>id===sourceId?targetId:id))];
    b.excludedCategoryIds=[...new Set(budgetExcludedCategoryIds(b).map(id=>id===sourceId?targetId:id))];
    const excludedSet=new Set(b.excludedCategoryIds);
    ids=ids.filter(id=>!excludedSet.has(id));
    b.categoryIds=ids;b.categoryId=ids[0]||"";
  });
  data.categories=data.categories.filter(c=>c.id!==sourceId);
  if(Array.isArray(calendarHighlightCategories))calendarHighlightCategories=calendarHighlightCategories.map(id=>id===sourceId?targetId:id);
  normalizeCategories();normalizeTransactionTemplates();saveData();renderCategoryCleanup();
}
function deleteUnusedCategory(id){
  const c=categoryById(id);if(!c)return;
  const s=categoryUsageStats(c);
  if(s.txCount||s.configured){alert("This category still has references. Merge it into another category instead of deleting it.");return;}
  if(CORE_CATEGORY_IDS.has(id)){alert("This is a core Money Nest category and cannot be deleted.");return;}
  if(!confirm(`Delete unused category “${c.name}”?`))return;
  data.categories=data.categories.filter(x=>x.id!==id);normalizeCategories();saveData();renderCategoryCleanup();
}
function renderCategoryCleanup(){
  const summary=document.getElementById("categoryCleanupSummary"),content=document.getElementById("categoryCleanupContent");
  if(!summary||!content)return;
  const all=sortedCategories().map(c=>({category:c,stats:categoryUsageStats(c)}));
  const filter=document.getElementById("categoryCleanupFilter")?.value||"all";
  const rows=categoryCleanupRows(filter);
  summary.innerHTML=`<article><b>${all.length}</b><span>categories</span></article><article><b>${all.filter(x=>x.stats.status==='Unused').length}</b><span>unused</span></article><article><b>${all.filter(x=>['Review','Historical'].includes(x.stats.status)).length}</b><span>worth reviewing</span></article><article><b>${all.reduce((n,x)=>n+x.stats.txCount,0)}</b><span>categorized records</span></article>`;
  content.innerHTML=rows.map(({category:c,stats:s})=>`<article class="category-cleanup-row">
    <div class="category-cleanup-name"><span class="cat-dot" style="background:${effectiveCategoryColor(c)}"></span><div><b>${c.emoji||''} ${escapeAttr(c.name)}</b><small>${escapeAttr(s.status)} — ${escapeAttr(s.reason)}</small></div></div>
    <div class="category-cleanup-stats"><span><b>${s.txCount}</b> transactions</span><span>${s.cleared} cleared • ${s.planned} planned</span><span>${s.lastDate?templateLastUsedLabel(s.lastDate):'Never used'}</span></div>
    <div class="category-cleanup-links"><span>${s.budgets} budgets</span><span>${s.templates} templates</span><span>${s.recurring} recurring</span>${s.bucketRefs?`<span>${s.bucketRefs} bucket refs</span>`:""}</div>
    <div class="category-cleanup-actions" data-category-cleanup-id="${c.id}"><button type="button" class="ghost small" data-category-cleanup-edit>Edit</button>${CORE_CATEGORY_IDS.has(c.id)?`<span class="template-badge default">Protected core category</span>`:`<label>Merge into<select data-category-merge-target><option value="">Choose…</option>${sortedCategories().filter(x=>x.id!==c.id).map(x=>`<option value="${x.id}">${x.emoji||''} ${escapeAttr(x.name)}</option>`).join('')}</select></label><button type="button" class="ghost small" data-category-cleanup-merge>Merge</button>${s.status==='Unused'?`<button type="button" class="danger ghost small" data-category-cleanup-delete>Delete unused</button>`:''}`}</div>
  </article>`).join('')||`<div class="empty">No categories match this filter.</div>`;
  content.querySelectorAll("[data-category-cleanup-edit]").forEach(btn=>btn.onclick=()=>{
    const id=btn.closest("[data-category-cleanup-id]")?.dataset.categoryCleanupId || "";
    document.getElementById("categoryCleanupModal")?.close();
    simpleCategory(id);
  });
  content.querySelectorAll("[data-category-cleanup-merge]").forEach(btn=>btn.onclick=()=>{
    const wrap=btn.closest("[data-category-cleanup-id]");
    mergeCategoryInto(wrap?.dataset.categoryCleanupId || "",wrap?.querySelector("[data-category-merge-target]")?.value || "");
  });
  content.querySelectorAll("[data-category-cleanup-delete]").forEach(btn=>btn.onclick=()=>{
    deleteUnusedCategory(btn.closest("[data-category-cleanup-id]")?.dataset.categoryCleanupId || "");
  });
}
function openCategoryCleanup(){renderCategoryCleanup();document.getElementById("categoryCleanupModal")?.showModal();}
window.openCategoryCleanup=openCategoryCleanup;
window.renderCategoryCleanup=renderCategoryCleanup;
window.mergeCategoryInto=mergeCategoryInto;
window.deleteUnusedCategory=deleteUnusedCategory;





function billLooseTitle(value){
  return String(value || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}
function billLooseTitleMatch(a, b){
  const aa = billLooseTitle(a);
  const bb = billLooseTitle(b);
  if(!aa || !bb) return false;
  return aa === bb || aa.includes(bb) || bb.includes(aa);
}
function billRouteMatches(template, other){
  if(!template || !other) return false;
  const sameType = String(template.type || "") === String(other.type || "");
  if(!sameType) return false;

  const sameSource = String(template.accountId || "") === String(other.accountId || "");
  const sameCashDestination = String(template.transferToAccountId || "") === String(other.transferToAccountId || "");
  const sameDebtTarget = String(template.linkedDebtId || "") === String(other.linkedDebtId || "");
  const sameDebtAccount = String(template.debtAccountId || "") === String(other.debtAccountId || "");
  const sameCategory = String(template.categoryId || "") === String(other.categoryId || "");
  const amountClose = Math.abs(Number(template.amount || 0) - Number(other.amount || 0)) < 0.01;
  const titleMatch = billLooseTitleMatch(template.title, other.title) || billLooseTitleMatch(template.notes, other.notes);

  const exactRoute = sameSource && sameCashDestination && sameDebtTarget && sameDebtAccount;
  const linkedDebtStrong = !!template.linkedDebtId && sameDebtTarget;
  const cashTransferStrong = !!template.transferToAccountId && sameSource && sameCashDestination;
  const debtAccountStrong = !!template.debtAccountId && sameSource && sameDebtAccount;

  // Prefer stable routing/category/amount matches, but allow a looser match for
  // moved/early card, loan, and BNPL payments whose title changed slightly.
  if(exactRoute && (amountClose || sameCategory || titleMatch)) return true;
  if((linkedDebtStrong || cashTransferStrong || debtAccountStrong) && (amountClose || sameCategory || titleMatch)) return true;
  return false;
}
function findLooseBillPaymentMatch(template, originalISO, occurrenceISO, excludedIds=new Set()){
  try{
    const anchor = parseDate(originalISO || occurrenceISO || template.date || todayISO());
    const start = toISO(addDays(anchor, -21));
    const end = toISO(addDays(anchor, 45));
    const templateLineage = recurringSeriesLineageIds(template);
    const candidates = data.transactions
      .filter(other => other && other.id !== template.id && other.originalId !== template.id)
      .filter(other => !excludedIds.has(other.id))
      .filter(other => !isRecurring(other))
      .filter(other => {
        const sourceId = recurringLinkedSourceId(other);
        return !sourceId || templateLineage.has(sourceId);
      })
      .filter(other => other.date >= start && other.date <= end)
      .filter(other => billRouteMatches(template, other));

    if(!candidates.length) return null;
    candidates.sort((a,b)=>{
      const aCleared = a.status === "cleared" ? 0 : 1;
      const bCleared = b.status === "cleared" ? 0 : 1;
      if(aCleared !== bCleared) return aCleared - bCleared;
      const aDist = Math.abs(daysBetween(anchor, parseDate(a.date)));
      const bDist = Math.abs(daysBetween(anchor, parseDate(b.date)));
      if(aDist !== bDist) return aDist - bDist;
      return String(a.date || "").localeCompare(String(b.date || ""));
    });
    return candidates[0] || null;
  } catch(err){
    console.warn("Could not match loose bill payment for", template?.title, err);
    return null;
  }
}
function billOccurrenceInfo(tx){
  try{
    const todayISOValue = todayISO();
    const today = parseDate(todayISOValue);
    const start = parseDate(tx.date);
    const horizon = parseDate(toISO(addMonths(new Date(), 24)));
    const lookbackISO = toISO(addDays(today, -75));

    let cursor = parseDate(toISO(start));
    let firstFuture = null;
    let firstPastDue = null;
    let latestHandled = null;
    const usedLooseMatchIds = new Set();

    while(cursor <= horizon){
      if(recurrenceOccursOn(tx, cursor, start)){
        const originalISO = toISO(cursor);
        if(!recurrenceOriginalDateAllowed(tx, originalISO)){
          cursor = addDays(cursor, 1);
          continue;
        }

        const occurrence = materializeRecurrenceOccurrence(tx, originalISO, {routeSource:tx});
        if(occurrence){
          const looseMatch = occurrence.status === "cleared"
            ? null
            : findLooseBillPaymentMatch(tx, originalISO, occurrence.date, usedLooseMatchIds);
          if(looseMatch?.id) usedLooseMatchIds.add(looseMatch.id);
          const matchedDate = looseMatch?.date || "";
          const displayDate = matchedDate || occurrence.date;
          const cleared = occurrence.status === "cleared" || looseMatch?.status === "cleared";
          // A saved planned occurrence is still the next upcoming bill. Only a
          // cleared match should mark the recurring date as handled and advance
          // the header/card to the following occurrence.
          const handled = cleared;
          const info = {
            date: displayDate,
            originalDate: originalISO,
            status: cleared ? "cleared" : "planned",
            matched: looseMatch || null,
            handled
          };

          if(displayDate >= todayISOValue){
            if(handled){
              latestHandled = {...info, status: cleared ? "cleared" : "planned"};
            } else {
              firstFuture = info;
              break;
            }
          } else if(handled){
            latestHandled = {...info, status: cleared ? "cleared" : "planned"};
          } else if(displayDate >= lookbackISO && !firstPastDue){
            firstPastDue = {...info, status:"due"};
          }
        }
      }
      cursor = addDays(cursor, 1);
    }

    // If something old is truly unresolved, keep surfacing it; otherwise show the
    // next scheduled occurrence. This avoids stale June cards when a payment was
    // dragged, moved, or handled by a matching one-off payment.
    if(firstPastDue) return firstPastDue;
    if(firstFuture) return firstFuture;

    // A series whose recurrenceUntil is already past is ended once every
    // occurrence through that cutoff has been handled. Previously latestHandled
    // won first, which left old cleared series masquerading as active "Next"
    // bills forever. Keep unresolved past occurrences above as Due, but move a
    // fully handled ended series into Ended / Archived.
    const latest = latestBillOccurrenceDate(tx) || latestHandled?.date || tx?.date || todayISOValue;
    if(tx.recurrenceUntil && tx.recurrenceUntil < todayISOValue){
      return {date: latest, originalDate: tx.recurrenceUntil || latest, status:"ended", handled:true};
    }
    if(latestHandled) return latestHandled;
    return {date: latest, originalDate: latest, status: tx.status === "cleared" ? "cleared" : "due", handled: tx.status === "cleared"};
  } catch(err){
    console.warn("Could not calculate bill occurrence info for", tx?.title, err);
    return {date: tx?.date || todayISO(), originalDate: tx?.date || todayISO(), status: tx?.status === "cleared" ? "cleared" : "due", handled: tx?.status === "cleared"};
  }
}
function latestBillOccurrenceDate(tx){
  try{
    const todayISOValue = todayISO();
    const today = parseDate(todayISOValue);
    const start = parseDate(tx.date);
    let cursor = parseDate(toISO(start));
    let latest = "";

    while(cursor <= today){
      if(recurrenceOccursOn(tx, cursor, start)){
        const originalISO = toISO(cursor);
        const occurrence = materializeRecurrenceOccurrence(tx, originalISO, {routeSource:tx});
        if(occurrence && occurrence.date <= todayISOValue){
          latest = occurrence.date;
        }
      }
      cursor = addDays(cursor, 1);
    }

    return latest;
  } catch(err){
    console.warn("Could not calculate latest bill occurrence for", tx?.title, err);
    return tx?.date || "";
  }
}


function billOccurrenceStatus(tx){
  return tx.billInfo?.status || billOccurrenceInfo(tx).status || "planned";
}
function billStatusBadge(tx){
  const status = billOccurrenceStatus(tx);
  const label = status === "cleared" ? "✓ Cleared" : status === "due" ? "⚠ Due" : status === "ended" ? "✓ Ended" : "○ Planned";
  const cssStatus = status === "ended" ? "cleared ended" : status;
  const title = status === "due" ? "Due or overdue and not matched to a moved/early payment" : status === "ended" ? "Recurring series ended" : "Next occurrence status";
  return `<span class="status-toggle ${cssStatus} bill-status-badge" title="${title}">${label}</span>`;
}


function billAccountLabel(tx){
  if(tx.accountId) return accountById(tx.accountId)?.name || "Unknown account";
  if(tx.debtAccountId) return debtById(tx.debtAccountId)?.name || "Unknown debt";
  return "No account";
}


function normalizeBillCategoriesFilter(){
  if(!Array.isArray(billFilters.categories)){
    billFilters.categories = billFilters.category ? [billFilters.category] : ["all"];
  }
  if(!billFilters.categories.length || billFilters.categories.includes("all")){
    billFilters.categories = ["all"];
  }
}
function billCategoryFilterIsAll(){
  normalizeBillCategoriesFilter();
  return billFilters.categories.includes("all");
}
function billCategoryFilterLabel(){
  normalizeBillCategoriesFilter();
  if(billCategoryFilterIsAll()) return "All categories";
  if(billFilters.categories.length === 1) return categoryById(billFilters.categories[0]).name;
  return `${billFilters.categories.length} categories`;
}

function billMatchesFilters(tx){
  const account = accountById(tx.accountId);
  const owner = account?.owner;
  const accountMatch =
    billFilters.account === "all" ||
    tx.accountId === billFilters.account ||
    tx.debtAccountId === billFilters.account ||
    tx.linkedDebtId === billFilters.account ||
    owner === billFilters.account;

  normalizeBillCategoriesFilter();
  const categoryMatch = billCategoryFilterIsAll() || transactionMatchesCategorySelection(tx, billFilters.categories);
  const typeMatch = billFilters.type === "all" || tx.type === billFilters.type;
  const recurrenceType = billRecurrenceType(tx);
  const recurrenceMatch = billFilters.recurrence === "all" || recurrenceType === billFilters.recurrence;

  return accountMatch && categoryMatch && typeMatch && recurrenceMatch;
}

function billRecurrenceType(tx){
  return tx?.recurrence?.type || (tx?.repeat ? "monthly" : "none");
}
function billIsMonthlySeries(tx){
  return ["monthly", "monthly-due-offset", "last-day-month", "nth-weekday"].includes(billRecurrenceType(tx));
}
function billScheduleSortKey(tx){
  const type = billRecurrenceType(tx);
  let start;
  try{ start = parseDate(tx?.date || todayISO()); } catch(err){ start = parseDate(todayISO()); }

  // "Schedule date" is intentionally independent from whether the current
  // occurrence has already cleared. Monthly bills stay in day-of-month order
  // instead of jumping to next month as soon as they are paid.
  if(type === "monthly" || type === "monthly-due-offset") return `1-${String(start.getDate()).padStart(2,"0")}`;
  if(type === "last-day-month") return "1-32";
  if(type === "nth-weekday") {
    const r = tx?.recurrence || {};
    const probe = parseDate(todayISO());
    const nth = nthWeekdayOfMonth(probe.getFullYear(), probe.getMonth(), r.weekday ?? start.getDay(), r.ordinal || 1);
    const day = nth ? nth.getDate() : start.getDate();
    return `1-${String(day).padStart(2,"0")}`;
  }
  if(type === "weekly" || type === "biweekly") {
    const weekday = Number(tx?.recurrence?.weekday ?? start.getDay());
    const mondayFirst = (weekday + 6) % 7;
    return `2-${mondayFirst}`;
  }
  if(type === "yearly") return `3-${String(start.getMonth()+1).padStart(2,"0")}-${String(start.getDate()).padStart(2,"0")}`;
  // Every-X-days has no stable calendar slot, so use its anchor date as the
  // schedule key. This is still distinct from the computed next occurrence.
  return `4-${tx?.date || "9999-12-31"}`;
}

function renderBillFilters(){
  const accountSelect = document.getElementById("billAccountFilter");
  const categorySelect = document.getElementById("billCategoryFilter");
  const typeSelect = document.getElementById("billTypeFilter");
  const recurrenceSelect = document.getElementById("billRecurrenceFilter");
  const sortSelect = document.getElementById("billSort");

  const accountOptions = [
    `<option value="all">All accounts/owners</option>`,
    `<option value="Mak">Mak only</option>`,
    `<option value="Ty">Ty only</option>`,
    `<option value="Joint">Joint only</option>`,
    ...data.accounts.map(a=>`<option value="${a.id}">${a.name}</option>`),
    ...data.debts.map(d=>`<option value="${d.id}">${d.company || "Debt"} • ${d.name}</option>`)
  ].join("");

  if(accountSelect){
    accountSelect.innerHTML = accountOptions;
    accountSelect.value = billFilters.account || "all";
  }

  const categoryBtn = document.getElementById("billCategoryDropdownBtn");
  const categoryMenu = document.getElementById("billCategoryDropdownMenu");
  if(categoryBtn && categoryMenu){
    normalizeBillCategoriesFilter();
    const validIds = data.categories.map(c=>c.id);
    const normalizedBillCategories = billFilters.categories.filter(id => id === "all" || validIds.includes(id));
    if(normalizedBillCategories.join("|") !== billFilters.categories.join("|")){
      billFilters.categories = normalizedBillCategories.length ? normalizedBillCategories : ["all"];
      saveUiPrefs();
    }
    if(!billFilters.categories.length) billFilters.categories = ["all"];

    categoryBtn.textContent = billCategoryFilterLabel();
    categoryBtn.title = billCategoryFilterLabel();

    const rows = [
      `<label class="check-row"><input type="checkbox" value="all" ${billCategoryFilterIsAll() ? "checked" : ""}> <span>All categories</span></label>`,
      ...data.categories.map(c=>`<label class="check-row"><input type="checkbox" value="${c.id}" ${billFilters.categories.includes(c.id) ? "checked" : ""}> <span>${c.emoji} ${c.name}</span></label>`)
    ];
    categoryMenu.innerHTML = rows.join("");

    categoryMenu.querySelectorAll("input[type='checkbox']").forEach(input=>{
      input.onchange = ()=>{
        let selected = [...categoryMenu.querySelectorAll("input[type='checkbox']:checked")].map(i=>i.value);

        if(input.value === "all" && input.checked){
          selected = ["all"];
        } else {
          selected = selected.filter(v=>v !== "all");
        }

        billFilters.categories = selected.length ? selected : ["all"];
        billFilters.category = billFilters.categories[0] || "all";
        saveUiPrefs();
        renderBills();
      };
    });
  }

  if(typeSelect) typeSelect.value = billFilters.type || "all";
  if(recurrenceSelect) recurrenceSelect.value = billFilters.recurrence || "all";
  if(sortSelect) sortSelect.value = billFilters.sort || "date";
}

function dedupeRecurringBillRows(rows){
  const grouped = new Map();
  rows.forEach(tx => {
    // A recurring template's ID is its identity. Titles, routes, amounts, and
    // schedules are display/content fields and may intentionally match another
    // independent series. Only collapse rows that resolve to the same explicit
    // canonical lineage; never hide a separate template because its name matches.
    // Keep the rendered row rather than replacing it with the raw canonical
    // transaction so derived display fields such as nextDate/billInfo survive.
    const canonical = canonicalRecurringSeries(tx) || tx;
    const key = String(canonical.id || tx.id || "");
    if(!grouped.has(key)) grouped.set(key, tx);
  });
  return [...grouped.values()];
}


function archiveRecurringBill(txId){
  const tx = data.transactions.find(t=>t.id === txId);
  if(!tx || !isRecurring(tx)) return false;
  if(!confirm(`Archive ${tx.title}? Future and non-cleared occurrences will be removed, while cleared history and the recurring rule stay available.`)) return false;

  const today = todayISO();
  tx.billArchived = true;
  tx.billArchivedAt = today;
  tx.billArchivedPreviousRecurrenceUntil = tx.recurrenceUntil || "";
  tx.recurrenceUntil = toISO(addDays(parseDate(today), -1));

  // Remove saved one-off/replacement rows tied to this series when they are
  // future or not cleared. Cleared history remains untouched.
  data.transactions = data.transactions.filter(row=>{
    if(row.id === tx.id) return true;
    const sourceId = row.recurringSourceId || row.originalId || row.recurrenceSourceId || "";
    if(sourceId !== tx.id) return true;
    return row.status === "cleared" && String(row.date || "") < today;
  });

  // Remove non-cleared and future occurrence overrides. Restoring the rule will
  // regenerate its schedule from the recurring template.
  if(tx.occurrenceOverrides && typeof tx.occurrenceOverrides === "object"){
    Object.keys(tx.occurrenceOverrides).forEach(originalDate=>{
      const override = tx.occurrenceOverrides[originalDate] || {};
      const effectiveDate = override.date || originalDate;
      if(override.status !== "cleared" || effectiveDate >= today) delete tx.occurrenceOverrides[originalDate];
    });
  }
  if(tx.dateOverrides && typeof tx.dateOverrides === "object"){
    Object.keys(tx.dateOverrides).forEach(originalDate=>{
      const movedDate = tx.dateOverrides[originalDate];
      if(originalDate >= today || (movedDate && movedDate !== RECURRENCE_SKIP_DATE && movedDate >= today)) delete tx.dateOverrides[originalDate];
    });
  }

  saveData();
  renderBills();
  return true;
}

function restoreArchivedBill(txId){
  const tx = data.transactions.find(t=>t.id === txId);
  if(!tx || !isRecurring(tx)) return false;
  const label = tx.billArchived ? "Restore" : "Reactivate";
  if(!confirm(`${label} ${tx.title} as an active recurring bill?`)) return false;

  if(tx.billArchived){
    tx.recurrenceUntil = tx.billArchivedPreviousRecurrenceUntil || "";
  } else {
    tx.recurrenceUntil = "";
  }
  tx.billArchived = false;
  tx.billArchivedAt = "";
  tx.billArchivedPreviousRecurrenceUntil = "";
  saveData();
  renderBills();
  return true;
}


function billLinkedTransactions(baseTx, expandedRows=null){
  if(!baseTx) return [];
  const canonical = canonicalRecurringSeries(baseTx) || baseTx;
  const lineageIds = recurringSeriesLineageIds(canonical);
  const today = todayISO();
  const horizon = canonical.recurrenceUntil && canonical.recurrenceUntil > today
    ? canonical.recurrenceUntil
    : toISO(addMonths(parseDate(today), 12));
  const sourceRows = Array.isArray(expandedRows) ? expandedRows : expandedTransactions(horizon);
  const linked = sourceRows.filter(tx => {
    const sourceId = tx.originalId || tx.recurringSourceId || tx.recurrenceSourceId || tx.id;
    return lineageIds.has(sourceId) || lineageIds.has(tx.id);
  });
  const extraSaved = data.transactions.filter(tx =>
    !lineageIds.has(tx.id) && lineageIds.has(recurringLinkedSourceId(tx))
  );
  const byKey = new Map();
  [...linked, ...extraSaved].forEach(tx => {
    const key = [tx.originalId || tx.recurringSourceId || tx.id, tx.originalDate || tx.date, tx.date, tx.title, Number(tx.amount || 0).toFixed(2), tx.status].join("|");
    if(!byKey.has(key)) byKey.set(key, tx);
  });
  return [...byKey.values()].sort((a,b)=>String(a.date || "").localeCompare(String(b.date || "")));
}

function billDisplayedNextDate(baseTx, fallbackDate="", expandedRows=null){
  if(!baseTx) return fallbackDate || "";
  const today = todayISO();
  const nextLinked = billLinkedTransactions(baseTx, expandedRows).find(row =>
    row.status !== "cleared" && String(row.date || "") >= today
  );
  return nextLinked?.date || fallbackDate || billOccurrenceInfo(baseTx).date || baseTx.date || "";
}

// Resolve the occurrence that the bill-series editor should start from. Series
// edits apply to the earliest uncleared occurrence and everything after it;
// cleared history remains materialized and unchanged.
function billSeriesEditOccurrence(baseTx){
  const canonical = canonicalRecurringSeries(baseTx) || baseTx;
  if(!canonical) return {generated:true, occurrenceOriginalDate:"", occurrenceDate:""};
  const nextUncleared = billLinkedTransactions(canonical).find(row =>
    row.status !== "cleared" && !!String(row.date || "")
  );
  if(nextUncleared){
    const sourceId = recurringLinkedSourceId(nextUncleared);
    return {
      generated: !!nextUncleared.generated || !!nextUncleared.originalId || sourceId === canonical.id || nextUncleared.id !== canonical.id,
      occurrenceOriginalDate: nextUncleared.originalDate || nextUncleared.overrideFrom || nextUncleared.date,
      occurrenceDate: nextUncleared.date
    };
  }
  const info = billOccurrenceInfo(canonical);
  return {
    generated:true,
    occurrenceOriginalDate: info.originalDate || canonical.date,
    occurrenceDate: info.date || canonical.date
  };
}


// v2-283: detect likely monthly charges that are not already represented by a
// recurring series. Detection is intentionally conservative: two-month signals
// require an exact amount match; repeated everyday purchases should not be
// promoted just because the same merchant was visited a few times.
function possibleRecurringDismissals(){
  try{ return new Set(JSON.parse(localStorage.getItem(POSSIBLE_RECURRING_DISMISSALS_KEY) || "[]")); }
  catch(err){ return new Set(); }
}
function possibleRecurringRouteKey(tx){
  return [
    String(tx?.type || ""),
    String(tx?.accountId || ""),
    String(tx?.debtAccountId || ""),
    String(tx?.linkedDebtId || ""),
    String(tx?.transferToAccountId || ""),
    String(tx?.categoryId || "")
  ].join("|");
}
function transactionHasRecurringLineage(tx){
  if(!tx) return false;
  try{ if(isRecurring(tx)) return true; }catch(err){}
  if(tx.wasRecurringOccurrence || tx.fromRecurringBill) return true;
  const sourceId = recurringLinkedSourceId(tx) || tx.originalId || tx.recurrenceSourceId || "";
  if(!sourceId) return false;
  const source = data.transactions.find(row => row?.id === sourceId);
  try{ return !!(source && isRecurring(source)); }catch(err){ return false; }
}
function possibleRecurringAmountClose(a, b, exact=false){
  const aa = Math.abs(Number(a || 0));
  const bb = Math.abs(Number(b || 0));
  const diff = Math.abs(aa - bb);
  if(exact) return diff < 0.01;
  return diff <= Math.max(0.50, Math.max(aa, bb) * 0.03);
}
function possibleRecurringSameMonthlyPosition(a, b){
  const da = parseDate(a);
  const db = parseDate(b);
  if(monthDiff(da, db) !== 1) return false;
  const dayClose = Math.abs(da.getDate() - db.getDate()) <= 3;
  const aEnd = endOfMonth(da).getDate() - da.getDate();
  const bEnd = endOfMonth(db).getDate() - db.getDate();
  return dayClose || (aEnd <= 2 && bEnd <= 2);
}
function possibleRecurringActiveSeriesMatches(sample, amount){
  return (data.transactions || []).some(series => {
    try{
      if(!series || !isRecurring(series) || series.billArchived || billOccurrenceStatus(series) === "ended") return false;
    }catch(err){ return false; }
    return billLooseTitle(series.title) === billLooseTitle(sample.title)
      && possibleRecurringRouteKey(series) === possibleRecurringRouteKey(sample)
      && possibleRecurringAmountClose(series.amount, amount, false);
  });
}
function possibleRecurringNextMonthlyDate(latestISO, recurrenceType){
  const latest = parseDate(latestISO);
  const today = todayISO();
  for(let offset=1; offset<=24; offset++){
    const target = new Date(latest.getFullYear(), latest.getMonth() + offset, 1, 12);
    const candidate = recurrenceType === "last-day-month"
      ? endOfMonth(target)
      : new Date(target.getFullYear(), target.getMonth(), monthlyTargetDay(latest, target), 12);
    const iso = toISO(candidate);
    if(iso >= today) return iso;
  }
  return latestISO;
}
function possibleRecurringCandidateKey(sample, latest, amount){
  return [billLooseTitle(sample.title), possibleRecurringRouteKey(sample), Number(amount || 0).toFixed(2), latest.id || latest.date || ""].join("|");
}
function detectPossibleRecurringCharges(){
  const today = parseDate(todayISO());
  const groups = new Map();
  (data.transactions || []).forEach(tx => {
    if(!tx || tx.deleted || tx.status !== "cleared" || tx.type !== "expense") return;
    if(transactionHasRecurringLineage(tx)) return;
    if(tx.pendingReimbursement) return;
    const title = billLooseTitle(tx.title);
    if(!title) return;
    const key = `${title}|${possibleRecurringRouteKey(tx)}`;
    const rows = groups.get(key) || [];
    rows.push(tx);
    groups.set(key, rows);
  });

  const dismissed = possibleRecurringDismissals();
  const out = [];
  groups.forEach(rows => {
    if(rows.length < 2) return;
    const sorted = [...rows].sort((a,b)=>String(a.date || "").localeCompare(String(b.date || "")));
    // Work backward from the newest transaction so an old historic pattern does
    // not keep producing a warning after it has clearly stopped.
    const latest = sorted[sorted.length - 1];
    if(!latest?.date) return;
    const daysSinceLatest = daysBetween(parseDate(latest.date), today);
    if(daysSinceLatest < 0 || daysSinceLatest > 45) return;

    let sequence = [latest];
    for(let i=sorted.length - 2; i>=0; i--){
      const newer = sequence[0];
      const older = sorted[i];
      if(!possibleRecurringSameMonthlyPosition(older.date, newer.date)) break;
      const exactNeeded = sequence.length < 2;
      if(!possibleRecurringAmountClose(older.amount, latest.amount, exactNeeded)) break;
      sequence.unshift(older);
    }
    if(sequence.length < 2) return;

    // Two sightings are enough only when the amount is identical to the cent.
    // With 3+ sightings a small amount drift is allowed.
    if(sequence.length === 2 && !possibleRecurringAmountClose(sequence[0].amount, sequence[1].amount, true)) return;
    if(sequence.length >= 3){
      const amounts = sequence.map(row=>Math.abs(Number(row.amount || 0)));
      const spread = Math.max(...amounts) - Math.min(...amounts);
      const avg = amounts.reduce((sum,n)=>sum+n,0) / amounts.length;
      if(spread > Math.max(0.50, avg * 0.03)) return;
    }

    const allNearMonthEnd = sequence.every(row => {
      const d = parseDate(row.date);
      return endOfMonth(d).getDate() - d.getDate() <= 1;
    });
    const recurrenceType = allNearMonthEnd ? "last-day-month" : "monthly";
    const amount = sequence.reduce((sum,row)=>sum+Math.abs(Number(row.amount || 0)),0) / sequence.length;
    if(possibleRecurringActiveSeriesMatches(latest, amount)) return;

    const nextDate = possibleRecurringNextMonthlyDate(latest.date, recurrenceType);
    const dismissKey = possibleRecurringCandidateKey(latest, latest, amount);
    if(dismissed.has(dismissKey)) return;
    out.push({
      id: latest.id,
      latest,
      rows: sequence,
      amount,
      recurrenceType,
      nextDate,
      dismissKey,
      pseudoTx:{...latest, amount, recurrence:{type:recurrenceType, interval:1}}
    });
  });
  return out.sort((a,b)=>String(b.latest?.date || "").localeCompare(String(a.latest?.date || "")));
}
function dismissPossibleRecurringCharge(txId){
  const candidate = detectPossibleRecurringCharges().find(row => row.id === txId);
  if(!candidate) return;
  const dismissed = possibleRecurringDismissals();
  dismissed.add(candidate.dismissKey);
  try{ localStorage.setItem(POSSIBLE_RECURRING_DISMISSALS_KEY, JSON.stringify([...dismissed])); }catch(err){}
  renderBills();
}
function restorePossibleRecurringCharges(){
  try{ localStorage.removeItem(POSSIBLE_RECURRING_DISMISSALS_KEY); }catch(err){}
  renderBills();
}
function schedulePossibleRecurringCharge(txId){
  const candidate = detectPossibleRecurringCharges().find(row => row.id === txId);
  if(!candidate?.latest) return;
  const tx = candidate.latest;
  openTransaction(null,{
    title:tx.title || "",
    amount:Number(candidate.amount || tx.amount || 0).toFixed(2),
    date:candidate.nextDate,
    type:tx.type || "expense",
    status:"planned",
    accountId:tx.accountId || "",
    debtAccountId:tx.debtAccountId || "",
    categoryId:tx.categoryId || "",
    transferToAccountId:tx.transferToAccountId || "",
    linkedDebtId:tx.linkedDebtId || "",
    notes:tx.notes || "",
    recurrence:{type:candidate.recurrenceType, interval:1}
  });
  setTimeout(()=>{ const details=document.getElementById("txRepeatDetails"); if(details) details.open=true; updateTransactionDisclosureSummaries(); },0);
}
window.dismissPossibleRecurringCharge = dismissPossibleRecurringCharge;
window.restorePossibleRecurringCharges = restorePossibleRecurringCharges;
window.schedulePossibleRecurringCharge = schedulePossibleRecurringCharge;

function possibleRecurringChargeCardHTML(candidate){
  const tx = candidate.latest;
  const cat = categoryById(tx.categoryId);
  const account = billAccountLabel(tx);
  const dates = candidate.rows.map(row=>row.date).join(" · ");
  const cadence = candidate.recurrenceType === "last-day-month" ? "Looks monthly · month-end" : "Looks monthly";
  return `<div class="possible-recurring-card" style="--bill-category:${escapeAttr(cat.color)}">
    <div class="possible-recurring-main"><div class="row-title">${cat.emoji || "🔁"} ${escapeAttr(tx.title || "Untitled")}</div><div class="row-sub">${escapeAttr(account)} • ${escapeAttr(cat.name || "Unassigned")} • ${money(candidate.amount)}</div><small>${candidate.rows.length} cleared charges: ${escapeAttr(dates)}</small></div>
    <div class="possible-recurring-schedule"><b>${cadence}</b><span>Expected next around ${candidate.nextDate}</span></div>
    <div class="possible-recurring-actions"><button type="button" class="ghost small" onclick="openTransaction('${tx.id}')">Review</button><button type="button" class="primary small" onclick="schedulePossibleRecurringCharge('${tx.id}')">Schedule</button><button type="button" class="ghost small" onclick="dismissPossibleRecurringCharge('${tx.id}')">Dismiss</button></div>
  </div>`;
}
function renderPossibleRecurringCharges(candidates){
  const el = document.getElementById("possibleRecurringCharges");
  if(!el) return;
  const dismissedCount = possibleRecurringDismissals().size;
  if(!candidates.length){
    el.innerHTML = dismissedCount
      ? `<div class="possible-recurring-dismissed"><span><b>Possible recurring charges</b><small>No active findings in these filters. ${dismissedCount} finding${dismissedCount===1?" is":"s are"} dismissed.</small></span><button type="button" class="ghost small" onclick="restorePossibleRecurringCharges()">Restore dismissed</button></div>`
      : "";
    return;
  }
  el.innerHTML = `<section class="possible-recurring-section"><div class="possible-recurring-head"><span><b>Possible recurring charges</b><small>Cleared charges repeating monthly that are not scheduled yet. Schedule expected ones; dismiss anything intentional or cancelled.</small></span><div><span class="pill">${candidates.length}</span>${dismissedCount ? `<button type="button" class="ghost small" onclick="restorePossibleRecurringCharges()">Restore dismissed</button>` : ""}</div></div><div class="possible-recurring-list">${candidates.map(possibleRecurringChargeCardHTML).join("")}</div></section>`;
}

// v2-259: Recurring Health is computed from existing recurring/payment history.
// It never changes a series automatically; it only surfaces conservative review signals.
// v2-284: amount-change findings can be marked reviewed. The acknowledged observed
// amount becomes the comparison baseline for health only; it does not rewrite the
// scheduled series amount or any transaction.
function recurringHealthReviewsStore(){
  data.settings ||= {};
  if(!data.settings.recurringHealthReviews || typeof data.settings.recurringHealthReviews !== "object" || Array.isArray(data.settings.recurringHealthReviews)){
    data.settings.recurringHealthReviews = {};
  }
  return data.settings.recurringHealthReviews;
}
function recurringHealthSeriesReviews(txOrId){
  const tx = typeof txOrId === "string" ? data.transactions.find(row=>row.id === txOrId) : txOrId;
  const canonical = canonicalRecurringSeries(tx) || tx;
  if(!canonical?.id) return {};
  return recurringHealthReviewsStore()[canonical.id] || {};
}
function recurringHealthReviewedCount(rows=[]){
  const ids = new Set((rows || []).map(tx=>(canonicalRecurringSeries(tx)||tx)?.id).filter(Boolean));
  const store = recurringHealthReviewsStore();
  return [...ids].reduce((sum,id)=>sum + Object.keys(store[id] || {}).length, 0);
}
function recurringAmountDriftSnapshot(baseTx, expandedRows=null){
  const canonical = canonicalRecurringSeries(baseTx) || baseTx;
  if(!canonical || canonical.type === "paycheck") return null;
  const baseAmount = Math.abs(Number(canonical.amount || 0));
  if(!(baseAmount > 0)) return null;
  const rows = billLinkedTransactions(canonical, expandedRows);
  const clearedAmounts = rows
    .filter(row => row.status === "cleared" && Number.isFinite(Number(row.amount)))
    .sort((a,b)=>String(b.date || "").localeCompare(String(a.date || "")))
    .slice(0,2)
    .map(row => ({amount:Math.abs(Number(row.amount || 0)), date:String(row.date || "")}));
  if(clearedAmounts.length < 2) return null;
  const latest = clearedAmounts[0].amount;
  const previous = clearedAmounts[1].amount;
  const material = Math.max(2, baseAmount * 0.08);
  const recentTolerance = Math.max(1, Math.max(latest, previous) * 0.03);
  const recentAgree = Math.abs(latest - previous) <= recentTolerance;
  const bothDiffer = Math.abs(latest - baseAmount) >= material && Math.abs(previous - baseAmount) >= material;
  const suggested = (latest + previous) / 2;
  return {canonical, baseAmount, latest, previous, suggested, recentTolerance, recentAgree, bothDiffer, rows:clearedAmounts};
}
function recurringAmountDriftWasReviewed(canonical, snapshot){
  const review = recurringHealthSeriesReviews(canonical)?.["amount-drift"];
  if(!review || !Number.isFinite(Number(review.acceptedAmount))) return false;
  const accepted = Math.abs(Number(review.acceptedAmount));
  const tolerance = Math.max(1, Math.max(accepted, snapshot.suggested) * 0.03);
  return Math.abs(snapshot.suggested - accepted) <= tolerance;
}
function markRecurringHealthReviewed(txId, kind="amount-drift"){
  const selected = data.transactions.find(tx=>tx.id === txId);
  const canonical = canonicalRecurringSeries(selected) || selected;
  if(!canonical?.id) return;
  const store = recurringHealthReviewsStore();
  store[canonical.id] ||= {};
  if(kind === "amount-drift"){
    const snapshot = recurringAmountDriftSnapshot(canonical);
    if(!snapshot || !snapshot.recentAgree || !snapshot.bothDiffer) return;
    store[canonical.id][kind] = {
      acceptedAmount:Number(snapshot.suggested.toFixed(2)),
      reviewedAt:new Date().toISOString()
    };
  } else {
    store[canonical.id][kind] = {reviewedAt:new Date().toISOString()};
  }
  const detailModal = document.getElementById("billDetailModal");
  const reopenDetail = !!detailModal?.open;
  if(reopenDetail) detailModal.close();
  saveData();
  if(reopenDetail) setTimeout(()=>openBillDetails(canonical.id), 0);
}
function restoreRecurringHealthReviews(txId=""){
  const store = recurringHealthReviewsStore();
  let canonical = null;
  if(txId){
    const selected = data.transactions.find(tx=>tx.id === txId);
    canonical = canonicalRecurringSeries(selected) || selected;
    if(canonical?.id) delete store[canonical.id];
  } else {
    data.settings.recurringHealthReviews = {};
  }
  const detailModal = document.getElementById("billDetailModal");
  const reopenDetail = !!(txId && canonical?.id && detailModal?.open);
  if(reopenDetail) detailModal.close();
  saveData();
  if(reopenDetail) setTimeout(()=>openBillDetails(canonical.id), 0);
}
window.markRecurringHealthReviewed = markRecurringHealthReviewed;
window.restoreRecurringHealthReviews = restoreRecurringHealthReviews;

function recurringBillHealth(baseTx, allSeries=[], expandedRows=null){
  const canonical = canonicalRecurringSeries(baseTx) || baseTx;
  const findings = [];
  if(!canonical || canonical.billArchived || billOccurrenceStatus(canonical) === "ended") return {needsReview:false, findings, overdueCount:0};

  const today = todayISO();
  const overdueCutoff = toISO(addDays(parseDate(today), -7));
  const rows = billLinkedTransactions(canonical, expandedRows);
  const overdue = rows
    .filter(row => row.status !== "cleared" && String(row.date || "") < overdueCutoff)
    .sort((a,b)=>String(a.date || "").localeCompare(String(b.date || "")));
  if(overdue.length){
    findings.push({
      kind:"past-planned",
      label:"Past planned",
      detail:`${overdue.length} occurrence${overdue.length===1?" is":"s are"} more than 7 days past planned${overdue[0]?.date ? `; oldest ${overdue[0].date}` : ""}.`,
      fix:"If paid, mark each occurrence Cleared with the actual date and amount. If it wasn't due, correct the date or edit/end the recurring rule; don't mark an unpaid charge cleared."
    });
  }

  // Only flag an amount estimate when the two newest cleared payments agree with
  // each other but both differ materially from the saved series amount. A reviewed
  // observed amount suppresses the same drift, but a later materially different
  // repeated amount will surface again.
  const drift = recurringAmountDriftSnapshot(canonical, expandedRows);
  if(drift?.recentAgree && drift?.bothDiffer && !recurringAmountDriftWasReviewed(canonical, drift)){
    findings.push({
      kind:"amount-drift",
      label:"Amount changed",
      detail:`Recent cleared payments are about ${money(drift.suggested)} while the series estimate is ${money(drift.baseAmount)}.`,
      reviewValue:Number(drift.suggested.toFixed(2)),
      fix:"If the amount really changed, edit the recurring series estimate. If the change was temporary or you already accounted for it, choose Mark reviewed to acknowledge the current amount without rewriting the schedule."
    });
  }

  const duplicate = (allSeries || []).find(other => {
    if(!other || other.id === canonical.id || other.billArchived || billOccurrenceStatus(other) === "ended") return false;
    const otherCanonical = canonicalRecurringSeries(other) || other;
    if(otherCanonical.id === canonical.id) return false;
    return recurringSeriesCoreKey(otherCanonical) === recurringSeriesCoreKey(canonical)
      && Math.abs(Number(otherCanonical.amount || 0) - Number(canonical.amount || 0)) < 0.01;
  });
  if(duplicate){
    findings.push({
      kind:"possible-duplicate",
      label:"Possible duplicate",
      detail:`Another active series has the same title, route, schedule, category, and amount.`,
      fix:"Check both series and their cleared histories first. If they're truly duplicated, archive or delete only the redundant series; if both are intentional, leave them."
    });
  }

  return {needsReview:findings.length > 0, findings, overdueCount:overdue.length};
}

function recurringHealthReasonText(health){
  if(!health?.findings?.length) return "";
  const first = health.findings[0].label;
  return health.findings.length > 1 ? `${first} +${health.findings.length-1}` : first;
}

function renderBillHealthSummary(rows, possibleRecurring=[]){
  const el = document.getElementById("billHealthSummary");
  if(!el) return;
  const active = rows.filter(tx => !tx.billArchived && billOccurrenceStatus(tx) !== "ended");
  const review = active.filter(tx => tx.recurringHealth?.needsReview);
  const possibleCount = possibleRecurring.length;
  const reviewTotal = review.length + possibleCount;
  const healthy = Math.max(0, active.length - review.length);
  const counts = {"past-planned":0,"amount-drift":0,"possible-duplicate":0};
  review.forEach(tx => tx.recurringHealth?.findings?.forEach(f => { if(f.kind in counts) counts[f.kind] += 1; }));
  const reviewedCount = recurringHealthReviewedCount(active);
  const chips = [
    counts["past-planned"] ? `<span class="bill-health-chip warn">${counts["past-planned"]} past planned</span>` : "",
    counts["amount-drift"] ? `<span class="bill-health-chip">${counts["amount-drift"]} amount changed</span>` : "",
    counts["possible-duplicate"] ? `<span class="bill-health-chip">${counts["possible-duplicate"]} duplicate match${counts["possible-duplicate"]===1?"":"es"}</span>` : "",
    possibleCount ? `<span class="bill-health-chip warn">${possibleCount} possible recurring charge${possibleCount===1?"":"s"}</span>` : ""
  ].filter(Boolean).join("");
  // Previously acknowledged warnings are history, not outstanding problems. Keep
  // their original suppression metadata but hide the lifetime count from health.
  const historyTools = document.getElementById("billReviewedHistoryTools");
  if(historyTools) historyTools.innerHTML = reviewedCount
    ? `<span><b>Acknowledged warning history</b><small>${reviewedCount} previously reviewed amount-change warning${reviewedCount===1?" is":"s are"} being kept quiet. These aren't current findings; restoring them may make the same warning appear again.</small></span><div class="inline-actions"><button type="button" class="ghost small" onclick="restoreRecurringHealthReviews()">Restore reviewed warnings</button></div>`
    : "";
  el.innerHTML = `<div class="bill-health-main"><span class="bill-health-icon" aria-hidden="true">${reviewTotal ? "⚠" : "✓"}</span><span><b>Recurring health</b><small>${reviewTotal ? `${reviewTotal} need review · ${healthy} active series look good` : `${healthy} active series checked · no obvious issues`}</small></span></div><div class="bill-health-actions"><div class="bill-health-chips">${chips}</div>${reviewTotal ? `<button type="button" class="ghost small" onclick="toggleBillHealthReviewOnly()">${billHealthReviewOnly ? "Show all" : "Show review only"}</button>` : ""}</div>`;
}

function toggleBillHealthReviewOnly(){
  billHealthReviewOnly = !billHealthReviewOnly;
  renderBills();
}
window.toggleBillHealthReviewOnly = toggleBillHealthReviewOnly;

function billGroupHTML(title, rows, className=""){
  if(!rows.length) return "";
  return `<section class="bill-group ${className}"><div class="bill-group-head"><b>${title}</b><span>${rows.length}</span></div><div class="bill-active-list">${rows.map(tx=>billCardHTML(tx,false)).join("")}</div></section>`;
}

function billTransactionRowHTML(tx){
  const account = accountById(tx.accountId);
  const cat = categoryById(tx.categoryId);
  const editId = tx.originalId || tx.recurringSourceId || tx.id;
  const originalDate = tx.originalDate || tx.date;
  const generated = !!tx.generated || editId !== tx.id;
  const sign = (tx.type === "income" || tx.type === "paycheck") ? "+" : "-";
  return `<button type="button" class="bill-detail-row" onclick="document.getElementById('billDetailModal').close();openTransaction('${editId}',{generated:${generated},occurrenceOriginalDate:'${originalDate}',occurrenceDate:'${tx.date}'})">
    <span class="bill-detail-row-main"><b>${escapeAttr(tx.title || "Untitled")}</b><small>${tx.date} • ${account?.name || billAccountLabel(tx) || "Unknown account"} • ${cat?.emoji || ""} ${cat?.name || "Unassigned"}</small></span>
    <span class="bill-detail-row-side"><strong>${sign}${money(tx.amount)}</strong><small class="status-pill ${tx.status === "cleared" ? "cleared" : "planned"}">${tx.status === "cleared" ? "✓ Cleared" : "○ Planned"}</small></span>
  </button>`;
}

function openBillSeriesEditor(txId){
  const selected = data.transactions.find(t=>t.id === txId);
  const tx = canonicalRecurringSeries(selected) || selected;
  if(!tx || !isRecurring(tx)) return;
  const editOccurrence = billSeriesEditOccurrence(tx);
  billSeriesEditId = tx.id;
  document.getElementById("billDetailModal")?.close();
  openTransaction(tx.id, editOccurrence);
}

function openBillDetails(txId){
  const selected = data.transactions.find(t=>t.id === txId);
  const tx = canonicalRecurringSeries(selected) || selected;
  if(!tx) return;
  const modal = document.getElementById("billDetailModal");
  const title = document.getElementById("billDetailTitle");
  const sub = document.getElementById("billDetailSub");
  const summary = document.getElementById("billDetailSummary");
  const healthEl = document.getElementById("billDetailHealth");
  const list = document.getElementById("billDetailTransactions");
  const editBtn = document.getElementById("editBillSeriesBtn");
  const manageBtn = document.getElementById("billArchiveSeriesBtn");
  const deleteBtn = document.getElementById("deleteBillSeriesBtn");
  const rows = billLinkedTransactions(tx);
  const cleared = rows.filter(row=>row.status === "cleared");
  const planned = rows.filter(row=>row.status !== "cleared");
  const info = billOccurrenceInfo(tx);
  const nextLinked = planned.find(row=>String(row.date || "") >= todayISO()) || null;
  const displayedNextDate = nextLinked?.date || info.date;
  title.textContent = `${categoryById(tx.categoryId).emoji} ${tx.title}`;
  sub.textContent = `${recurrenceDescription(tx)} • ${tx.billArchived ? "Archived" : (info.status === "ended" ? "Ended" : `Next ${displayedNextDate}`)}`;
  summary.innerHTML = `<div class="bill-detail-stat"><span>Cleared history</span><strong>${cleared.length}</strong></div><div class="bill-detail-stat"><span>Upcoming / planned</span><strong>${planned.length}</strong></div><div class="bill-detail-stat"><span>Typical amount</span><strong>${money(tx.amount)}</strong></div>`;
  if(healthEl){
    const activeSeries = dedupeRecurringBillRows((data.transactions || []).filter(isRecurring));
    const health = recurringBillHealth(tx, activeSeries);
    const reviewedKinds = Object.keys(recurringHealthSeriesReviews(tx));
    const findingHTML = health.findings.map(f=>`<div class="bill-health-finding"><span>⚠</span><div><b>${escapeAttr(f.label)}</b><small>${escapeAttr(f.detail)}</small>${f.fix ? `<small class="bill-health-next"><b>What to do:</b> ${escapeAttr(f.fix)}</small>` : ""}</div>${f.kind === "amount-drift" ? `<button type="button" class="ghost small bill-health-finding-action" onclick="markRecurringHealthReviewed('${tx.id}','amount-drift')">Mark reviewed</button>` : ""}</div>`).join("");
    const restoreHTML = reviewedKinds.length ? `<div class="bill-health-reviewed-note"><small>${reviewedKinds.length} reviewed warning${reviewedKinds.length===1?" is":"s are"} currently hidden.</small><button type="button" class="ghost small" onclick="restoreRecurringHealthReviews('${tx.id}')">Restore reviewed</button></div>` : "";
    healthEl.innerHTML = health.findings.length
      ? `<div class="bill-detail-health-head"><b>Recurring health</b><span>${health.findings.length} to review</span></div>${findingHTML}${restoreHTML}`
      : `<div class="bill-detail-health-ok"><span>✓</span><div><b>Recurring health looks good</b><small>${reviewedKinds.length ? "The reviewed amount change is acknowledged; Money Nest will flag a materially different repeated amount later." : "No obvious missed occurrences, stale amount estimate, or duplicate series found."}</small></div></div>${restoreHTML}`;
  }
  list.innerHTML = rows.length
    ? `<div class="bill-detail-list-head"><h4>Transactions associated with this bill</h4><span>${rows.length} shown</span></div><div class="bill-detail-list">${rows.map(billTransactionRowHTML).join("")}</div><p class="hint bill-detail-horizon">Includes saved history and generated occurrences through the next 12 months.</p>`
    : `<div class="empty">No linked transactions were found for this bill.</div>`;
  editBtn.textContent = tx.billArchived ? "Restore before editing" : "Edit series";
  editBtn.disabled = !!tx.billArchived;
  editBtn.onclick = ()=>openBillSeriesEditor(tx.id);
  if(manageBtn){
    const inactive = tx.billArchived || info.status === "ended";
    manageBtn.textContent = tx.billArchived ? "Restore series" : (info.status === "ended" ? "Reactivate series" : "Archive series");
    manageBtn.onclick = ()=>{
      const changed = inactive ? restoreArchivedBill(tx.id) : archiveRecurringBill(tx.id);
      if(changed) modal.close();
    };
  }
  if(deleteBtn){
    deleteBtn.onclick = ()=>{
      if(!confirm(`Delete the entire ${tx.title} recurring series? Cleared history will stay as normal transactions, while the repeating rule and every uncleared occurrence will be removed.`)) return;
      deleteBillSeriesKeepClearedHistory(tx);
      modal.close();
      saveData();
    };
  }
  modal.showModal();
}
window.openBillDetails = openBillDetails;
window.openBillSeriesEditor = openBillSeriesEditor;

function billCardHTML(tx, archivedSection=false){
  const cat = categoryById(tx.categoryId);
  const account = billAccountLabel(tx);
  const route = tx.type === "transfer" ? transactionTransferLabel(tx) : `${account}${tx.linkedDebtId ? ` → ${debtById(tx.linkedDebtId)?.name || "debt"}` : ""}`;
  const displayDate = tx.nextDate || tx.billInfo?.date || billOccurrenceInfo(tx).date || tx.date || "—";
  const occurrenceStatus = billOccurrenceStatus(tx);
  const dateLabel = archivedSection
    ? (tx.billArchivedAt ? `Archived ${tx.billArchivedAt}` : `Ended ${displayDate}`)
    : occurrenceStatus === "due" ? `Due ${displayDate}` : `Next ${displayDate}`;
  return `<div class="bill-card ${archivedSection ? "bill-card-archived" : ""}" style="--bill-category:${escapeAttr(cat.color)}" data-tx="${tx.id}" data-original-date="${tx.billInfo?.originalDate || displayDate}" data-occurrence-date="${displayDate}" onclick="openBillDetails('${tx.id}')">
    <div class="bill-card-main">
      <div class="row-title">${cat.emoji} ${tx.title}</div>
      <div class="row-sub">${route} • ${cat.name}</div>
    </div>
    <div class="bill-card-schedule">
      <b>${dateLabel}</b>
      <span>${recurrenceDescription(tx)}${tx.recurringHealth?.needsReview ? ` • ⚠ ${escapeAttr(recurringHealthReasonText(tx.recurringHealth))}` : ""}</span>
      ${tx.recurringHealth?.findings?.some(f=>f.kind === "amount-drift") ? `<button type="button" class="ghost small bill-inline-health-review" onclick="event.stopPropagation();markRecurringHealthReviewed('${tx.id}','amount-drift')">Mark reviewed</button>` : ""}
    </div>
    <div class="bill-card-status">${billStatusBadge(tx)}</div>
    <div class="amount bill-amount ${(tx.type==='income'||tx.type==='paycheck')?'good':'bad'}">${(tx.type==='income'||tx.type==='paycheck')?'+':'-'}${money(tx.amount)}</div>
    <span class="bill-row-chevron" aria-hidden="true">›</span>
  </div>`;
}

function renderBills(){
  const list = document.getElementById("billsList");
  try{
    renderBillFilters();

    const sharedExpandedBillRows = expandedTransactions(toISO(addMonths(parseDate(todayISO()), 12)));
    let recurring = data.transactions
      .filter(tx => {
        try{ return isRecurring(tx); } catch(err){ return false; }
      })
      .filter(tx => !(data.transactions || []).some(nextTx => recurringSeriesIsSplitPredecessor(tx, nextTx)))
      .filter(tx => {
        try{ return billMatchesFilters(tx); } catch(err){ return false; }
      })
      .map(tx => {
        const info = billOccurrenceInfo(tx);
        const nextDate = (!tx.billArchived && info.status !== "ended")
          ? billDisplayedNextDate(tx, info.date, sharedExpandedBillRows)
          : info.date;
        return {...tx, nextDate, billInfo:{...info, date:nextDate}};
      })
      .filter(tx => tx.nextDate);

    recurring = dedupeRecurringBillRows(recurring);
    const allHealthSeries = dedupeRecurringBillRows((data.transactions || []).filter(tx => {
      try{ return isRecurring(tx); } catch(err){ return false; }
    }).filter(tx => !(data.transactions || []).some(nextTx => recurringSeriesIsSplitPredecessor(tx, nextTx))));
    recurring = recurring.map(tx => ({...tx, recurringHealth:recurringBillHealth(tx, allHealthSeries, sharedExpandedBillRows)}));
    const possibleRecurring = detectPossibleRecurringCharges().filter(candidate => {
      try{ return billMatchesFilters(candidate.pseudoTx); }catch(err){ return true; }
    });
    renderBillHealthSummary(recurring, possibleRecurring);
    renderPossibleRecurringCharges(possibleRecurring);

    const sortBills = rows => rows.sort((a,b)=>{
      const sort = billFilters.sort || "date";
      let cmp = 0;
      if(sort === "amount-desc") cmp = Number(b.amount || 0) - Number(a.amount || 0);
      else if(sort === "amount-asc") cmp = Number(a.amount || 0) - Number(b.amount || 0);
      else if(sort === "category") cmp = categoryById(a.categoryId).name.localeCompare(categoryById(b.categoryId).name);
      else if(sort === "account") cmp = billAccountLabel(a).localeCompare(billAccountLabel(b));
      else if(sort === "next-date") cmp = String(a.nextDate || "").localeCompare(String(b.nextDate || ""));
      else cmp = billScheduleSortKey(a).localeCompare(billScheduleSortKey(b));
      if(cmp) return cmp;
      // Stable, useful tie-breakers keep same-day bills predictable.
      const nextCmp = String(a.nextDate || "").localeCompare(String(b.nextDate || ""));
      if(nextCmp) return nextCmp;
      return String(a.title || "").localeCompare(String(b.title || ""));
    });

    const archived = sortBills(recurring.filter(tx => tx.billArchived || billOccurrenceStatus(tx) === "ended"));
    const allActive = sortBills(recurring.filter(tx => !tx.billArchived && billOccurrenceStatus(tx) !== "ended"));
    const active = billHealthReviewOnly ? allActive.filter(tx => tx.recurringHealth?.needsReview) : allActive;

    if(!list) return;
    if(!active.length && !archived.length){
      list.innerHTML = billHealthReviewOnly
        ? (possibleRecurring.length ? `<div class="empty compact">No existing recurring series need review; possible recurring charges are shown above.</div>` : `<div class="empty">Nothing in the current filters needs recurring-health review. <button type="button" class="ghost small" onclick="toggleBillHealthReviewOnly()">Show all</button></div>`)
        : (possibleRecurring.length ? `<div class="empty compact">No scheduled recurring transactions match those filters; possible recurring charges are shown above.</div>` : `<div class="empty">No recurring transactions match those filters.</div>`);
      return;
    }

    let activeHTML = "";
    if(active.length){
      const monthlyRows = active.filter(billIsMonthlySeries);
      const nonMonthlyRows = active.filter(tx => !billIsMonthlySeries(tx));
      activeHTML = `<div class="bill-list-summary"><span><b>${active.length}</b> ${billHealthReviewOnly ? "recurring item" : "active recurring item"}${active.length===1?"":"s"}${billHealthReviewOnly ? " needing review" : ""}</span><small>Monthly schedules first, then everything that repeats on another cadence. Tap a row for history, health details, and series actions.</small></div>`
        + billGroupHTML("Monthly bills", monthlyRows, "bill-group-monthly")
        + billGroupHTML("Non-monthly bills", nonMonthlyRows, "bill-group-nonmonthly");
    } else {
      activeHTML = `<div class="empty compact">No active recurring bills match these filters.</div>`;
    }
    const archivedHTML = (!billHealthReviewOnly && archived.length)
      ? `<details class="archived-bills-section"><summary><span>Ended / Archived bills</span><span class="pill">${archived.length}</span></summary><div class="archived-bills-list">${archived.map(tx=>billCardHTML(tx,true)).join("")}</div></details>`
      : "";

    list.innerHTML = activeHTML + archivedHTML;
    attachTransactionContextMenus();
  } catch(err){
    console.error("Bills page crashed while rendering:", err);
    if(list) list.innerHTML = `<div class="empty"><b>Bills could not load.</b><br>${err.message || err}</div>`;
  }
}

function buildRecurrenceFromForm(){
  const type = txRepeatRule.value;
  if(type === "none") return { type:"none", interval:1, weekendHandling: txWeekendHandling?.value || "none" };
  if(type === "monthly-due-offset") return {
    type, interval:1, weekendHandling:txWeekendHandling?.value || "none",
    daysBeforeDue:Math.max(1, Math.min(31, Number(document.getElementById("txDaysBeforeDue")?.value || 5)))
  };
  const interval = Math.max(1, Number(txRepeatInterval.value || 1));
  const base = { type, interval, weekendHandling: txWeekendHandling?.value || "none" };
  if(type === "weekly") base.weekday = Number(txRepeatWeekday.value);
  if(type === "nth-weekday"){
    base.weekday = Number(txRepeatWeekday.value);
    base.ordinal = Number(txRepeatOrdinal.value);
  }
  return base;
}

function setRecurrenceForm(recurrence, dateISO){
  const r = recurrence || { type:"none", interval:1 };
  txRepeatRule.value = r.type || "none";
  if(document.getElementById("txDaysBeforeDue")) document.getElementById("txDaysBeforeDue").value = r.daysBeforeDue || 5;
  if(document.getElementById("txWeekendHandling")) txWeekendHandling.value = r.weekendHandling || "none";
  txRepeatInterval.value = r.interval || (r.type === "biweekly" ? 2 : 1);
  const dateWeekday = parseDate(dateISO).getDay();
  txRepeatWeekday.value = String(r.weekday ?? dateWeekday);
  txRepeatOrdinal.value = String(r.ordinal ?? 1);
  updateRecurrenceUI();
}

function updateRecurrenceUI(){
  const type = txRepeatRule.value;
  if(document.getElementById("txWeekendHandling")) txWeekendHandling.closest("label").style.display = type === "none" ? "none" : "grid";
  recurrenceDetails.classList.toggle("active", type !== "none" && type !== "biweekly" && type !== "monthly" && type !== "monthly-due-offset" && type !== "last-day-month" && type !== "yearly");
  const relativeLabel=document.getElementById("txDueOffsetLabel");
  if(relativeLabel) relativeLabel.style.display=type === "monthly-due-offset" ? "grid" : "none";
  const relativeHint=document.getElementById("txDueOffsetPreview");
  const dateLabel=document.getElementById("txDateLabelText");
  if(dateLabel) dateLabel.textContent=type === "monthly-due-offset" ? "First due date" : "Date";
  if(relativeHint){
    if(type === "monthly-due-offset" && /^\d{4}-\d{2}-\d{2}$/.test(txDate.value)){
      const d=Number(document.getElementById("txDaysBeforeDue")?.value || 5);
      const valid=Number.isInteger(d) && d >= 1 && d <= 31;
      const withdrawal=valid ? toISO(moveWeekendDate(addDays(parseDate(txDate.value),-d),txWeekendHandling.value || "none")) : "";
      relativeHint.textContent=valid ? `First withdrawal: ${withdrawal}. Future withdrawals follow each monthly due date, even when the withdrawal falls in the previous month.` : "Enter 1–31 days before the due date.";
    } else relativeHint.textContent="";
  }

  if(type === "weekly"){
    repeatIntervalUnitLabel.style.display = "grid";
    txRepeatInterval.closest("label").style.display = "grid";
    txRepeatWeekday.closest("label").style.display = "grid";
    txRepeatOrdinal.closest("label").style.display = "none";
    txRepeatIntervalUnit.value = "week(s)";
  } else if(type === "every-x-days"){
    repeatIntervalUnitLabel.style.display = "grid";
    txRepeatInterval.closest("label").style.display = "grid";
    txRepeatWeekday.closest("label").style.display = "none";
    txRepeatOrdinal.closest("label").style.display = "none";
    txRepeatIntervalUnit.value = "day(s)";
  } else if(type === "nth-weekday"){
    repeatIntervalUnitLabel.style.display = "grid";
    txRepeatInterval.closest("label").style.display = "grid";
    txRepeatWeekday.closest("label").style.display = "grid";
    txRepeatOrdinal.closest("label").style.display = "grid";
    txRepeatIntervalUnit.value = "month(s)";
  }
  const recurrenceUntilLabel = document.getElementById("txRecurrenceUntilLabel");
  if(recurrenceUntilLabel) recurrenceUntilLabel.style.display = type === "none" ? "none" : "grid";
  const repeatSummary=document.getElementById("txRepeatSummary");
  if(repeatSummary){
    const labels={none:"Does not repeat",weekly:"Weekly",biweekly:"Every 2 weeks",monthly:"Monthly","monthly-due-offset":`${document.getElementById("txDaysBeforeDue")?.value || 5} days before due`,"last-day-month":"Last day monthly",yearly:"Yearly","every-x-days":`Every ${Math.max(1,Number(txRepeatInterval.value||1))} days`,"nth-weekday":"Monthly pattern"};
    repeatSummary.textContent=labels[type] || "Custom repeat";
  }

}


window.openTransferFromAccount = (fromAccountId)=>{
  openTransaction(null, {
    accountId: fromAccountId,
    type: "transfer",
    categoryId: "banking"
  });
};

function openDayModal(dayISO){
  selectedDayISO = dayISO;
  const modal = document.getElementById("dayModal");
  const dayTitle = document.getElementById("dayModalTitle");
  const daySub = document.getElementById("dayModalSub");
  const list = document.getElementById("dayModalTransactions");

  const scenarioStart = planningScenarioSnapshotStartDate();
  const accountsInView=new Set(calendarAccountIdsForFilter());
  const rawDayTx = expandedTransactions(dayISO).filter(tx => {
    const accountMatches=accountsInView.has(tx.accountId) || accountsInView.has(tx.transferToAccountId);
    return (!scenarioStart || tx.date >= scenarioStart) && tx.date === dayISO && accountMatches;
  });
  const dayTx = calendarDisplayEntries(rawDayTx);

  const viewName = calendarViewLabel();
  dayTitle.textContent = new Date(dayISO + "T12:00:00").toLocaleDateString(undefined, {weekday:"long", month:"long", day:"numeric", year:"numeric"});
  daySub.textContent = `${viewName} • ${dayTx.length} transaction${dayTx.length === 1 ? "" : "s"}`;

  list.innerHTML = dayTx.length ? dayTx.map(tx => {
    const cat = categoryById(tx.categoryId);
    const acctText = tx.calendarAccountId ? accountById(tx.calendarAccountId)?.name || transactionAccountText(tx) : transactionAccountText(tx);
    const isPositive = calendarEntryIsPositive(tx);
    return `<div class="day-modal-row" data-tx="${tx.originalId || tx.id}" data-generated="${!!tx.generated}" data-original-date="${tx.originalDate || tx.date}" data-occurrence-date="${tx.date}" onclick="closeDayModalNow(); openTransaction('${tx.originalId || tx.id}',{generated:${!!tx.generated}, occurrenceOriginalDate:'${tx.originalDate || tx.date}', occurrenceDate:'${tx.date}'});">
      <div class="day-modal-main">
        <div class="row-title">${cat.emoji} ${spendingBucketMarkerForTransaction(tx,"day-bucket-marker")}${calendarEntryLabel(tx)}</div>
        <div class="row-sub">${acctText} • ${cat.name} • ${tx.status}</div>
      </div>
      <div class="amount ${isPositive?'good':'bad'}">${isPositive?'+':'-'}${money(tx.amount)}</div>
    </div>`;
  }).join("") : `<div class="empty">No transactions for this day in this calendar view.</div>`;

  modal.showModal();
  attachTransactionContextMenus();
}

window.closeDayModalNow = function(){
  var modal = document.getElementById("dayModal");
  if(modal) modal.close();
};


setupContextMenuEvents();
document.querySelectorAll(".nav-btn").forEach(btn=>btn.addEventListener("click",()=>{ if(btn.dataset.view) setView(btn.dataset.view); }));
const reviewNavBadge=document.getElementById("reviewNavBadge");
if(reviewNavBadge) reviewNavBadge.addEventListener("click",e=>{e.preventDefault();e.stopPropagation();openNeedsReview();});
const closeMobileNeedsReviewBtn=document.getElementById("closeMobileNeedsReviewBtn");
if(closeMobileNeedsReviewBtn) closeMobileNeedsReviewBtn.addEventListener("click",closeMobileNeedsReview);
const mobileMoreNavBtn=document.getElementById("mobileMoreNavBtn");
if(mobileMoreNavBtn) mobileMoreNavBtn.addEventListener("click",openMobileMore);
const closeMobileMoreBtn=document.getElementById("closeMobileMoreBtn");
if(closeMobileMoreBtn) closeMobileMoreBtn.addEventListener("click",closeMobileMore);
prevMonth.onclick = ()=>{ calendarDate = addMonths(calendarDate,-1); renderCalendar(); };
nextMonth.onclick = ()=>{ calendarDate = addMonths(calendarDate,1); renderCalendar(); };
function scrollCalendarToToday(){
  const todayEl = document.querySelector(`#calendarGrid .day[data-day="${todayISO()}"]`);
  if(todayEl) todayEl.scrollIntoView({behavior:"smooth", block:"center"});
}
function scrollCalendarToTodaySoon(){
  setTimeout(scrollCalendarToToday, 60);
  setTimeout(scrollCalendarToToday, 180);
}
todayBtn.onclick = ()=>{ calendarDate = new Date(); renderCalendar(); scrollCalendarToTodaySoon(); };
const calendarModeRealBtn=document.getElementById("calendarModeRealBtn");
if(calendarModeRealBtn) calendarModeRealBtn.onclick=()=>setCalendarMode("real");
const calendarModePlanningBtn=document.getElementById("calendarModePlanningBtn");
if(calendarModePlanningBtn) calendarModePlanningBtn.onclick=()=>setCalendarMode("planning");
const planningScenarioSelectEl=document.getElementById("planningScenarioSelect");
if(planningScenarioSelectEl) planningScenarioSelectEl.onchange=e=>setPlanningScenario(e.target.value);
const planningScenarioSettingsBtn=document.getElementById("planningScenarioSettingsBtn");
if(planningScenarioSettingsBtn) planningScenarioSettingsBtn.onclick=()=>openPlanningScenarioSettings();
if(document.getElementById("calendarAccountFilter")) calendarAccountFilter.onchange = e=>{ calendarFilter = e.target.value; saveUiPrefs(); renderCalendar(); };
const calendarCategoryHighlightBtnEl = document.getElementById("calendarCategoryHighlightBtn");
if(calendarCategoryHighlightBtnEl) calendarCategoryHighlightBtnEl.onclick = (e)=>{
  e.stopPropagation();
  document.getElementById("calendarCategoryHighlightDropdown")?.classList.toggle("open");
};
document.addEventListener("click", (e)=>{
  const dropdown = document.getElementById("calendarCategoryHighlightDropdown");
  if(dropdown && !dropdown.contains(e.target)) dropdown.classList.remove("open");
});
if(document.getElementById("calendarCategoryHighlight")) calendarCategoryHighlight.onchange = e=>{
  const selected = [...e.target.selectedOptions].map(o=>o.value);
  calendarHighlightCategories = selected.includes("all") || !selected.length ? ["all"] : selected.filter(v=>v !== "all");
  saveUiPrefs();
  renderCalendar();
};
txRepeatRule.onchange = updateRecurrenceUI;
document.getElementById("txDaysBeforeDue")?.addEventListener("input",updateRecurrenceUI);
txDate.addEventListener("change",updateRecurrenceUI);
txWeekendHandling.addEventListener("change",updateRecurrenceUI);
txType.onchange = updateTransactionFormUI;
if(document.getElementById("billAccountFilter")) if(document.getElementById("billAccountFilter")) billAccountFilter.onchange = e=>{ billFilters.account = e.target.value; saveUiPrefs(); renderBills(); };
const billCategoryDropdownBtnEl = document.getElementById("billCategoryDropdownBtn");
if(billCategoryDropdownBtnEl) billCategoryDropdownBtnEl.onclick = (e)=>{
  e.stopPropagation();
  document.getElementById("billCategoryDropdown")?.classList.toggle("open");
};
document.addEventListener("click", (e)=>{
  const dropdown = document.getElementById("billCategoryDropdown");
  if(dropdown && !dropdown.contains(e.target)) dropdown.classList.remove("open");
});
if(document.getElementById("billTypeFilter")) if(document.getElementById("billTypeFilter")) billTypeFilter.onchange = e=>{ billFilters.type = e.target.value; saveUiPrefs(); renderBills(); };
if(document.getElementById("billRecurrenceFilter")) if(document.getElementById("billRecurrenceFilter")) billRecurrenceFilter.onchange = e=>{ billFilters.recurrence = e.target.value; saveUiPrefs(); renderBills(); };
if(document.getElementById("billSort")) if(document.getElementById("billSort")) billSort.onchange = e=>{ billFilters.sort = e.target.value; saveUiPrefs(); renderBills(); };

addDayTransactionBtn.onclick = ()=>{
  const defaults = { date: selectedDayISO };
  if(accountById(calendarFilter)) defaults.accountId = calendarFilter;
  document.getElementById('dayModal').close();
  openTransaction(null, defaults);
};


document.getElementById("closeDayModal").onclick = function(){ document.getElementById("dayModal").close(); };
document.getElementById("cancelDayModal").onclick = function(){ document.getElementById("dayModal").close(); };
document.getElementById("dayModal").addEventListener("click", (e)=>{
  if(e.target.id === "dayModal") document.getElementById("dayModal").close();
});
document.getElementById("addDayTransactionBtn").onclick = ()=>{
  const defaults = { date: selectedDayISO };
  if(accountById(calendarFilter)) defaults.accountId = calendarFilter;
  document.getElementById('dayModal').close();
  openTransaction(null, defaults);
};


function csvEscape(value){
  const s = value === null || value === undefined ? "" : String(value);
  return `"${s.replaceAll('"','""')}"`;
}
function makeCSV(rows, headers){
  return headers.join(",") + "\n" + rows.map(row => headers.map(h=>csvEscape(row[h])).join(",")).join("\n");
}
function parseCSV(text){
  const rows = [];
  let row = [];
  let value = "";
  let quoted = false;

  for(let i=0; i<text.length; i++){
    const char = text[i];
    const next = text[i+1];

    if(quoted){
      if(char === '"' && next === '"'){
        value += '"';
        i++;
      } else if(char === '"'){
        quoted = false;
      } else {
        value += char;
      }
    } else {
      if(char === '"'){
        quoted = true;
      } else if(char === ","){
        row.push(value);
        value = "";
      } else if(char === "\n"){
        row.push(value);
        rows.push(row);
        row = [];
        value = "";
      } else if(char !== "\r"){
        value += char;
      }
    }
  }
  row.push(value);
  rows.push(row);

  const headers = rows.shift().map(h=>h.trim());
  return rows
    .filter(r => r.some(cell => String(cell).trim() !== ""))
    .map(r => Object.fromEntries(headers.map((h,i)=>[h, r[i] ?? ""])));
}
function downloadText(filename, text, type="text/plain"){
  const blob = new Blob([text], {type});
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
}

function exportReportEscape(value){
  return String(value ?? "").replace(/[&<>"']/g, ch => ({"&":"&amp;","<":"&lt;",">":"&gt;","\"":"&quot;","'":"&#39;"}[ch] || ch));
}
function exportReportMoney(value){ return exportReportEscape(money(Number(value || 0))); }
function exportReportDate(value){ return value ? exportReportEscape(value) : "—"; }
function exportReportRow(cells){
  return `<tr>${cells.map(cell=>`<td>${cell}</td>`).join("")}</tr>`;
}
function exportReportTable(headers, rows, emptyText="No items."){
  if(!rows.length) return `<p class="empty">${exportReportEscape(emptyText)}</p>`;
  return `<table><thead><tr>${headers.map(h=>`<th>${exportReportEscape(h)}</th>`).join("")}</tr></thead><tbody>${rows.join("")}</tbody></table>`;
}
function transactionReportAmount(tx, perspective="cash"){
  const amount = Number(tx.amount || 0);
  if(perspective === "debt"){
    if(tx.linkedDebtId && tx.type === "transfer") return money(amount);
    if(tx.debtAccountId && tx.type === "expense") return "-" + money(amount);
  }
  if(tx.type === "income" || tx.type === "paycheck") return "+" + money(amount);
  return "-" + money(amount);
}
function transactionReportAccount(tx){
  const from = tx.accountId ? accountById(tx.accountId)?.name : tx.debtAccountId ? debtById(tx.debtAccountId)?.name : "No account";
  const to = tx.transferToAccountId ? accountById(tx.transferToAccountId)?.name : tx.linkedDebtId ? debtById(tx.linkedDebtId)?.name : "";
  return to ? `${from || "Account"} → ${to}` : (from || "No account");
}
function financialPictureData(options={}){
  const horizonDays = Number(options.horizonDays || 90);
  const dueDays = Number(options.dueDays || Math.min(Math.max(horizonDays, 45), 365));
  const statementDays = Number(options.statementDays || Math.min(Math.max(horizonDays, 14), 365));
  const rowLimit = Number(options.rowLimit || (horizonDays > 120 ? 1200 : 300));
  const today = todayISO();
  const next30 = toISO(addDays(parseDate(today), 30));
  const horizonDate = toISO(addDays(parseDate(today), horizonDays));
  const cashAccounts = [...(data.accounts || [])].sort((a,b)=>String(a.owner || "").localeCompare(String(b.owner || "")) || String(a.name || "").localeCompare(String(b.name || "")));
  const debts = orderedDebts(activeDebts(data.debts || []));
  const recurringBills = (data.transactions || [])
    .filter(tx => isRecurring(tx))
    .map(tx => {
        const info = billOccurrenceInfo(tx);
        return {...tx, nextDate: info.date, billInfo: info};
      })
    .filter(tx => tx.nextDate)
    .sort((a,b)=>String(a.nextDate || "").localeCompare(String(b.nextDate || "")) || String(a.title || "").localeCompare(String(b.title || "")));
  const upcomingTransactions = expandedTransactions(horizonDate)
    .filter(tx => tx.date >= today && tx.date <= horizonDate)
    .filter(tx => tx.status !== "cleared")
    .sort((a,b)=>String(a.date || "").localeCompare(String(b.date || "")) || String(a.title || "").localeCompare(String(b.title || "")));
  const plannedByCategory = upcomingTransactions.reduce((map, tx)=>{
    const key = tx.categoryId || "unassigned";
    if(!map[key]) map[key] = {category: categoryById(key), inflow:0, outflow:0, count:0};
    const amount = Number(tx.amount || 0);
    if(tx.type === "income" || tx.type === "paycheck") map[key].inflow += amount;
    else map[key].outflow += amount;
    map[key].count += 1;
    return map;
  }, {});
  const debtDue = debtPaymentsDueSoon(dueDays);
  const statements = creditCardStatementsToCheck(statementDays);
  return {today, next30, horizonDate, horizonDays, dueDays, statementDays, rowLimit, cashAccounts, debts, recurringBills, upcomingTransactions, plannedByCategory:Object.values(plannedByCategory), debtDue, statements};
}
function buildFinancialPictureHTML(options={}){
  const pic = financialPictureData(options);
  const currentCashTotal = pic.cashAccounts.reduce((sum,a)=>sum + accountBalance(a.id, false, pic.today), 0);
  const projectedCashTotal = pic.cashAccounts.reduce((sum,a)=>sum + accountBalance(a.id, true, pic.next30), 0);
  const projectedHorizonCashTotal = pic.cashAccounts.reduce((sum,a)=>sum + accountBalance(a.id, true, pic.horizonDate), 0);
  const debtTotal = pic.debts.reduce((sum,d)=>sum + debtAmountLeftNow(d), 0);
  const safeSpendTotal = pic.cashAccounts.reduce((sum,a)=>{
    const safe = safeToSpend(a);
    return sum + (safe.amount === null ? 0 : Number(safe.amount || 0));
  }, 0);

  const accountRows = pic.cashAccounts.map(a=>{
    const safe = safeToSpend(a);
    return exportReportRow([
      exportReportEscape(`${a.emoji || ""} ${a.name || "Account"}`),
      exportReportEscape(a.owner || "—"),
      exportReportMoney(accountBalance(a.id, false, pic.today)),
      exportReportMoney(accountBalance(a.id, true, pic.next30)),
      safe.amount === null ? exportReportEscape(safe.label) : `${exportReportMoney(safe.amount)}<br><span>${exportReportEscape(safe.label)}</span>`,
      exportReportEscape(a.notes || "")
    ]);
  });

  const debtRows = pic.debts.map(d=>{
    const payoff = debtEstimatedPayoff(d);
    return exportReportRow([
      exportReportEscape(`${d.emoji || ""} ${d.name || "Debt"}`),
      exportReportEscape(d.type || "—"),
      exportReportEscape(d.owner || "—"),
      exportReportMoney(debtAmountLeftNow(d)),
      exportReportEscape(debtMonthlyPaymentText(d)),
      exportReportDate(nextDebtDueDate(d)),
      exportReportEscape(debtPaymentStatusLabel(debtDisplayPaymentStatus(d))),
      `${exportReportEscape(payoff.value)}<br><span>${exportReportEscape(payoff.sub || "")}</span>`
    ]);
  });

  const billRows = pic.recurringBills.map(tx=>exportReportRow([
    exportReportDate(tx.nextDate),
    exportReportEscape(tx.title || "Untitled"),
    exportReportEscape(transactionReportAccount(tx)),
    exportReportEscape(categoryById(tx.categoryId).name),
    exportReportEscape(tx.type || "—"),
    exportReportEscape(recurrenceDescription(tx)),
    exportReportEscape(billOccurrenceStatus(tx)),
    exportReportEscape(transactionReportAmount(tx))
  ]));

  const upcomingRows = pic.upcomingTransactions.slice(0,pic.rowLimit).map(tx=>exportReportRow([
    exportReportDate(tx.date),
    exportReportEscape(tx.title || "Untitled"),
    exportReportEscape(transactionReportAccount(tx)),
    exportReportEscape(categoryById(tx.categoryId).name),
    exportReportEscape(tx.type || "—"),
    exportReportEscape(tx.status || "planned"),
    exportReportEscape(transactionReportAmount(tx)),
    exportReportEscape(tx.notes || "")
  ]));

  const categoryRows = pic.plannedByCategory
    .sort((a,b)=>Number(b.outflow || 0) - Number(a.outflow || 0))
    .map(item=>exportReportRow([
      exportReportEscape(`${item.category.emoji || ""} ${item.category.name || "Unassigned"}`),
      exportReportMoney(item.outflow),
      exportReportMoney(item.inflow),
      exportReportEscape(item.count)
    ]));

  const dueRows = pic.debtDue.map(d=>exportReportRow([
    exportReportDate(d.nextDue),
    exportReportEscape(`${d.emoji || ""} ${d.name || "Debt"}`),
    exportReportEscape(d.type || "—"),
    exportReportEscape(debtMinimumDueText(d)),
    exportReportEscape(debtPaymentStatusLabel(debtDisplayPaymentStatus(d))),
    hasPlannedDebtPayment(d, d.nextDue) ? "Yes" : "No"
  ]));

  const statementRows = pic.statements.map(d=>exportReportRow([
    exportReportDate(d.nextStatementDate),
    exportReportEscape(`${d.emoji || ""} ${d.name || "Card"}`),
    exportReportDate(d.statementDate),
    exportReportMoney(d.statementBalance || 0),
    exportReportMoney(debtAmountLeftNow(d))
  ]));

  return `<!doctype html>
<html><head><meta charset="utf-8"><title>Money Nest Financial Picture ${pic.today}</title>
<style>
  :root{--ink:#1f2428;--muted:#6f6256;--line:#decab4;--soft:#fff8ef;--card:#fffdf9;--accent:#9b7650;}
  body{font-family:Inter,system-ui,-apple-system,Segoe UI,sans-serif;margin:0;background:#f4eadc;color:var(--ink);line-height:1.35;}
  .wrap{max-width:1180px;margin:0 auto;padding:28px;}
  h1{font-size:34px;margin:0 0 4px;} h2{font-size:22px;margin:28px 0 10px;} p{margin:0 0 12px;color:var(--muted);} 
  .summary{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:12px;margin:18px 0 26px;}
  .stat{background:var(--card);border:1px solid var(--line);border-radius:18px;padding:16px;box-shadow:0 8px 24px rgba(58,43,25,.05);} .stat .label{font-size:12px;text-transform:uppercase;letter-spacing:.09em;font-weight:800;color:var(--muted);} .stat .value{font-size:24px;font-weight:900;margin-top:8px;}
  section{background:rgba(255,253,249,.72);border:1px solid var(--line);border-radius:22px;padding:18px;margin:16px 0;overflow:auto;}
  table{border-collapse:collapse;width:100%;font-size:13px;background:var(--card);border-radius:14px;overflow:hidden;} th,td{border-bottom:1px solid #ead9c8;padding:10px;text-align:left;vertical-align:top;} th{font-size:11px;text-transform:uppercase;letter-spacing:.08em;color:var(--muted);background:#fbf1e5;} td span{color:var(--muted);font-size:12px;} tr:last-child td{border-bottom:0;} .empty{padding:10px 0;color:var(--muted);} .note{font-size:12px;color:var(--muted);margin-top:10px;}
</style></head>
<body><div class="wrap">
  <h1>Money Nest Financial Picture</h1>
  <p>Generated ${exportReportEscape(new Date().toLocaleString())}. This is a readable snapshot/export, not a restore backup.</p>
  <div class="summary">
    <div class="stat"><div class="label">Cash today</div><div class="value">${exportReportMoney(currentCashTotal)}</div></div>
    <div class="stat"><div class="label">Cash projected 30 days</div><div class="value">${exportReportMoney(projectedCashTotal)}</div></div>
    <div class="stat"><div class="label">Cash projected ${pic.horizonDays} days</div><div class="value">${exportReportMoney(projectedHorizonCashTotal)}</div></div>
    <div class="stat"><div class="label">Total debt</div><div class="value">${exportReportMoney(debtTotal)}</div></div>
    <div class="stat"><div class="label">Safe to spend total</div><div class="value">${exportReportMoney(safeSpendTotal)}</div></div>
  </div>
  <section><h2>Accounts</h2>${exportReportTable(["Account","Owner","Cleared balance","Projected 30 days","Safe to spend","Notes"], accountRows)}</section>
  <section><h2>Debts</h2>${exportReportTable(["Debt","Type","Owner","Current balance","Monthly/payment","Next due","Status","Estimated payoff"], debtRows)}</section>
  <section><h2>Debt payments due soon</h2><p>Next ${pic.dueDays} days.</p>${exportReportTable(["Due","Debt","Type","Amount","Status","Payment planned"], dueRows)}</section>
  <section><h2>Credit card statements to check</h2><p>Past due or expected in the next ${pic.statementDays} days.</p>${exportReportTable(["Expected","Card","Previous statement","Statement balance","Current balance"], statementRows, "No credit card statements need checking soon.")}</section>
  <section><h2>Recurring bills and planned recurring transactions</h2>${exportReportTable(["Next date","Title","Account / route","Category","Type","Repeats","Status","Amount"], billRows)}</section>
  <section><h2>Upcoming planned transactions</h2><p>Next ${pic.horizonDays} days. Limited to first ${pic.rowLimit} rows to keep the report readable.</p>${exportReportTable(["Date","Title","Account / route","Category","Type","Status","Amount","Notes"], upcomingRows)}</section>
  <section><h2>Upcoming planned cashflow by category</h2><p>Next ${pic.horizonDays} days, based on planned/un-cleared transactions.</p>${exportReportTable(["Category","Planned outflow","Planned inflow","Count"], categoryRows)}</section>
  <p class="note">Privacy note: this report is human-readable and may contain sensitive financial details. Keep it wherever you would keep a detailed budget spreadsheet.</p>
</div></body></html>`;
}
function exportFinancialPicture(){
  const html = buildFinancialPictureHTML({horizonDays:90, dueDays:45, statementDays:14, rowLimit:300});
  downloadText(`money-nest-financial-picture-${todayISO()}.html`, html, "text/html");
  alert("Exported a readable financial picture report. Keep it private like a detailed budget spreadsheet.");
}
function exportExtendedFinancialPicture(){
  const html = buildFinancialPictureHTML({horizonDays:365, dueDays:365, statementDays:365, rowLimit:1200});
  downloadText(`money-nest-financial-picture-12-months-${todayISO()}.html`, html, "text/html");
  alert("Exported a readable 12-month financial picture report. Keep it private like a detailed budget spreadsheet.");
}
function exportEditableCSVs(){
  const dateStamp = todayISO();

  const categoryHeaders = ["id","name","emoji","color","paletteRole","spendingType","customColorOverride","customColor","legacyColor"];
  const categoryRows = data.categories.map(c=>({id:c.id,name:c.name,emoji:c.emoji||"",color:effectiveCategoryColor(c),paletteRole:c.paletteRole||"",spendingType:normalizedCategorySpendingType(c),customColorOverride:!!c.customColorOverride,customColor:c.customColor||"",legacyColor:c.legacyColor||c.color||""}));

  const accountHeaders = ["id","order","name","emoji","color","owner","type","startingBalance","goalName","goalAmount","paycheckAccount"];
  const accountRows = orderedAccounts().map(a=>({
    id:a.id, order:a.order ?? "", name:a.name, emoji:a.emoji || "", color:a.color || "", owner:a.owner, type:accountKind(a),
    startingBalance:a.startingBalance ?? 0, goalName:a.goalName || "", goalAmount:a.goalAmount ?? 0, paycheckAccount:!!a.paycheckAccount
  }));

  const debtHeaders = ["id","order","type","company","name","emoji","color","owner","startingBalance","balance","trackingStartDate","limit","apr","statementDate","dueDate","statementBalance","minDue","manualExtra","totalMonthlyPayment","loanForecastBreakdownMode","loanFeeTiming","loanEstPrincipalPct","loanEstInterestPct","loanEstFeePct","loanForecastHistoryJSON","monthsToPayoffStarting","monthsToPayoffCurrent","payoffDate","paymentStatus","frozenLocked","archived","archivedAt","notes"];
  const debtRows = orderedDebts().map(d=>({
    id:d.id, order:d.order ?? "", type:d.type, company:d.company, name:d.name, emoji:d.emoji || "", color:d.color || "", owner:d.owner,
    startingBalance:d.startingBalance ?? "", balance:d.balance ?? 0, trackingStartDate:d.trackingStartDate || "", limit:d.limit ?? "", apr:d.apr ?? 0,
    statementDate:d.statementDate || "", dueDate:d.dueDate || "", statementBalance:d.statementBalance ?? "",
    minDue:d.minDue ?? "", manualExtra:d.manualExtra ?? "", totalMonthlyPayment:d.totalMonthlyPayment ?? "",
    loanForecastBreakdownMode:d.loanForecastBreakdownMode || "auto", loanFeeTiming:d.loanFeeTiming || "auto",
    loanEstPrincipalPct:d.loanEstPrincipalPct ?? "", loanEstInterestPct:d.loanEstInterestPct ?? "", loanEstFeePct:d.loanEstFeePct ?? "",
    loanForecastHistoryJSON: JSON.stringify(normalizeLoanForecastHistory(d.loanForecastHistory || [])),
    monthsToPayoffStarting:d.monthsToPayoffStarting ?? "", monthsToPayoffCurrent:d.monthsToPayoffCurrent ?? "",
    payoffDate:d.payoffDate || "", paymentStatus:d.paymentStatus || "not-set",
    frozenLocked:!!d.frozenLocked, archived:!!d.archived, archivedAt:d.archivedAt || "", notes:d.notes || ""
  }));

  const budgetHeaders = ["id","name","emoji","accountScope","accountId","accountIdsJSON","categoryId","categoryIdsJSON","excludedCategoryIdsJSON","spendingBucketId","spendingType","targetDirection","measurement","savingsAccountId","amount","amountMethod","occurrenceWeekday","paycheckOwner","monthlyAmountOverridesJSON","period","notes"];
  const budgetRows = (data.budgets || []).map(b=>({
    id:b.id, name:b.name || "", emoji:b.emoji || "", accountScope:b.accountScope || (b.accountId ? "single" : "all"), accountId:b.accountId || "",
    accountIdsJSON:JSON.stringify(budgetScopeAccountIds(b)), categoryId:budgetCategoryIds(b)[0] || b.categoryId || "", categoryIdsJSON:JSON.stringify(budgetCategoryIds(b)), excludedCategoryIdsJSON:JSON.stringify(budgetExcludedCategoryIds(b)), spendingBucketId:budgetSpendingBucketId(b), spendingType:normalizedBudgetSpendingType(b), targetDirection:normalizedBudgetTargetDirection(b), measurement:normalizedBudgetMeasurement(b), savingsAccountId:budgetSavingsAccountId(b), amount:b.amount ?? "", amountMethod:normalizedBudgetAmountMethod(b), occurrenceWeekday:b.occurrenceWeekday ?? 3, paycheckOwner:b.paycheckOwner || "Ty", monthlyAmountOverridesJSON:JSON.stringify(budgetMonthlyAmountOverrides(b)),
    period:b.period || "monthly", notes:b.notes || ""
  }));

  const txHeaders = [
    "id","date","title","amount","type","status","accountId","debtAccountId","categoryId","spendingBucketId","transferToAccountId","linkedDebtId","legacyDebtRefsJSON",
    "pendingReimbursement","reimbursementToAccountId",
    "loanPrincipalAmount","loanInterestAmount","loanFeeAmount","loanBalanceAdjustment",
    "autoPaycheck","autoMakPaycheck","paycheckHoursOverride","autoPaycheckInfoJSON",
    "repeatType","repeatInterval","repeatWeekday","repeatOrdinal","weekendHandling","daysBeforeDue","recurrenceUntil","billArchived","billArchivedAt","billArchivedPreviousRecurrenceUntil","recurringSourceId","recurrenceSourceId","originalDate","wasRecurringOccurrence","dateOverridesJSON","occurrenceOverridesJSON","linkedTransactionIdsJSON","notes"
  ];
  const txRows = data.transactions.map(tx=>({
    id:tx.id, date:tx.date, title:tx.title, amount:tx.amount, type:tx.type, status:tx.status,
    accountId:tx.accountId || "", debtAccountId:tx.debtAccountId || "", categoryId:tx.categoryId || "", spendingBucketId:effectiveTransactionSpendingBucketId(tx),
    transferToAccountId:tx.transferToAccountId || "", linkedDebtId:tx.linkedDebtId || "", legacyDebtRefsJSON:JSON.stringify(normalizeLegacyDebtRefs(tx.legacyDebtRefs)),
    pendingReimbursement:!!tx.pendingReimbursement, reimbursementToAccountId:tx.reimbursementToAccountId || "",
    loanPrincipalAmount:tx.loanPrincipalAmount ?? "", loanInterestAmount:tx.loanInterestAmount ?? "", loanFeeAmount:tx.loanFeeAmount ?? "", loanBalanceAdjustment:tx.loanBalanceAdjustment ?? "",
    autoPaycheck:!!tx.autoPaycheck, autoMakPaycheck:!!tx.autoMakPaycheck, paycheckHoursOverride:tx.paycheckHoursOverride ?? "", autoPaycheckInfoJSON: JSON.stringify(tx.autoPaycheckInfo || {}),
    repeatType:tx.recurrence?.type || "none", repeatInterval:tx.recurrence?.interval || 1,
    repeatWeekday:tx.recurrence?.weekday ?? "", repeatOrdinal:tx.recurrence?.ordinal ?? "",
    weekendHandling:tx.recurrence?.weekendHandling || "none",
    daysBeforeDue:tx.recurrence?.type === "monthly-due-offset" ? (tx.recurrence?.daysBeforeDue || 5) : "",
    recurrenceUntil: tx.recurrenceUntil || "",
    billArchived: !!tx.billArchived,
    billArchivedAt: tx.billArchivedAt || "",
    billArchivedPreviousRecurrenceUntil: tx.billArchivedPreviousRecurrenceUntil || "",
    recurringSourceId: tx.recurringSourceId || "",
    recurrenceSourceId: tx.recurrenceSourceId || "",
    originalDate: tx.originalDate || "",
    wasRecurringOccurrence: !!tx.wasRecurringOccurrence,
    dateOverridesJSON: JSON.stringify(tx.dateOverrides || {}),
    occurrenceOverridesJSON: JSON.stringify(tx.occurrenceOverrides || {}),
    linkedTransactionIdsJSON: JSON.stringify(tx.linkedTransactionIds || []),
    notes:tx.notes || ""
  }));

  const templateHeaders = [
    "id","title","variantLabel","isDefault","archived","source","createdAt","type","status","categoryId","spendingBucketId","accountId","debtAccountId","transferToAccountId","linkedDebtId","notes",
    "saveTitle","saveCategory","saveSpendingBucket","saveNotes","saveType","saveStatus","saveAccount","saveDebtSpendingAccount","saveTransferToAccount","savePaymentDebt"
  ];
  const templateRows = (data.settings?.transactionTemplates || []).map(raw=>{
    const t = normalizeTransactionTemplate(raw);
    const f = normalizeTemplateFields(t.fields);
    return {
      id:t.id, title:t.title || "", variantLabel:t.variantLabel || "", isDefault:!!t.isDefault, archived:!!t.archived, source:t.source || "legacy", createdAt:t.createdAt || "", type:t.type || "expense", status:t.status || "planned", categoryId:t.categoryId || "unassigned", spendingBucketId:t.spendingBucketId || "",
      accountId:t.accountId || "", debtAccountId:t.debtAccountId || "",
      transferToAccountId:t.transferToAccountId || "", linkedDebtId:t.linkedDebtId || "",
      notes:t.notes || "",
      saveTitle:!!f.title, saveCategory:!!f.categoryId, saveSpendingBucket:!!f.spendingBucketId, saveNotes:!!f.notes, saveType:!!f.type, saveStatus:!!f.status,
      saveAccount:!!f.accountId, saveDebtSpendingAccount:!!f.debtAccountId, saveTransferToAccount:!!f.transferToAccountId, savePaymentDebt:!!f.linkedDebtId
    };
  });

  downloadText(`money-nest-categories-${dateStamp}.csv`, makeCSV(categoryRows, categoryHeaders), "text/csv");
  downloadText(`money-nest-accounts-${dateStamp}.csv`, makeCSV(accountRows, accountHeaders), "text/csv");
  downloadText(`money-nest-debts-${dateStamp}.csv`, makeCSV(debtRows, debtHeaders), "text/csv");
  downloadText(`money-nest-budgets-${dateStamp}.csv`, makeCSV(budgetRows, budgetHeaders), "text/csv");
  downloadText(`money-nest-transactions-${dateStamp}.csv`, makeCSV(txRows, txHeaders), "text/csv");
  downloadText(`money-nest-transaction-templates-${dateStamp}.csv`, makeCSV(templateRows, templateHeaders), "text/csv");
  alert("Exported editable CSVs. JSON is still best for full restore; CSVs are best for batch editing.");
}

function importEditedCSV(file){
  const reader = new FileReader();
  reader.onload = ()=>{
    const rows = parseCSV(reader.result);
    if(!rows.length){ alert("No rows found in CSV."); return; }

    const headers = Object.keys(rows[0]);
    if(headers.includes("name") && headers.includes("emoji") && headers.includes("color") && !headers.includes("owner") && !headers.includes("company")){
      rows.forEach(row=>{
        let c = data.categories.find(x=>x.id === row.id);
        if(!c){
          c = {id:row.id||slug(row.name),name:row.name||"New Category",emoji:row.emoji||"",color:row.color||"#8c6f4d",legacyColor:row.legacyColor||row.color||"#8c6f4d",paletteRole:row.paletteRole||defaultCategoryPaletteRole({id:row.id||slug(row.name)}),spendingType:["bills","extra"].includes(row.spendingType)?row.spendingType:"auto",customColorOverride:String(row.customColorOverride).toLowerCase()==="true",customColor:row.customColor||""};
          data.categories.push(c);
        } else {
          c.name = row.name || c.name;
          c.emoji = row.emoji || c.emoji;
          c.legacyColor = row.legacyColor || c.legacyColor || row.color || c.color;
          c.paletteRole = row.paletteRole || c.paletteRole || defaultCategoryPaletteRole(c);
          c.spendingType = row.spendingType === undefined ? normalizedCategorySpendingType(c) : (["bills","extra"].includes(row.spendingType) ? row.spendingType : "auto");
          c.customColorOverride = row.customColorOverride === undefined ? !!c.customColorOverride : String(row.customColorOverride).toLowerCase()==="true";
          c.customColor = row.customColor === undefined ? (c.customColor||"") : (row.customColor||"");
          c.color = c.customColorOverride ? (c.customColor||row.color||c.color) : effectiveCategoryColor(c);
        }
      });
      saveData();
      alert("Categories CSV imported.");
      return;
    }

    if(headers.includes("accountId") && headers.includes("categoryId") && headers.includes("period") && !headers.includes("title")){
      data.budgets = rows.map(row=>{
        let accountIds = [];
        try{ accountIds = JSON.parse(row.accountIdsJSON || "[]"); }catch(e){ accountIds = String(row.accountIds || "").split(/[|;]/).map(v=>v.trim()).filter(Boolean); }
        const accountId = row.accountId || accountIds[0] || "";
        let accountScope = ["single","all","selected"].includes(row.accountScope) ? row.accountScope : (accountId ? "single" : "all");
        if(accountScope === "single") accountIds = accountId ? [accountId] : [];
        if(accountScope === "all") accountIds = [];
        if(accountScope === "selected" && !accountIds.length && accountId) accountIds = [accountId];
        let categoryIds = [];
        try{ categoryIds = JSON.parse(row.categoryIdsJSON || "[]"); }catch(e){ categoryIds = String(row.categoryIds || "").split(/[|;]/).map(v=>v.trim()).filter(Boolean); }
        if(!categoryIds.length && row.categoryId) categoryIds = [row.categoryId];
        categoryIds = [...new Set(categoryIds.filter(id=>id && !isBudgetExcludedCategory(id)))];
        let excludedCategoryIds = [];
        try{ excludedCategoryIds = JSON.parse(row.excludedCategoryIdsJSON || "[]"); }catch(e){ excludedCategoryIds = String(row.excludedCategoryIds || "").split(/[|;]/).map(v=>v.trim()).filter(Boolean); }
        excludedCategoryIds = [...new Set((Array.isArray(excludedCategoryIds) ? excludedCategoryIds : []).filter(id=>id && !isBudgetExcludedCategory(id)))];
        const excludedSet = new Set(excludedCategoryIds);
        categoryIds = categoryIds.filter(id=>!excludedSet.has(id));
        return {
          id: row.id || uid(), name: row.name || "", emoji: row.emoji || "", accountScope, accountId: accountScope === "all" ? "" : (accountId || accountIds[0] || ""), accountIds,
          categoryId: categoryIds[0] || "", categoryIds, excludedCategoryIds, spendingBucketId:normalizedSpendingBucketId(row.spendingBucketId), spendingType:["bills","extra"].includes(row.spendingType) ? row.spendingType : "auto", targetDirection:row.targetDirection === "min" ? "min" : "max", measurement:row.measurement === "net-saved" ? "net-saved" : "activity", savingsAccountId:String(row.savingsAccountId || ""), amount: Number(row.amount || 0), amountMethod:["occurrence","paycheck"].includes(row.amountMethod) ? row.amountMethod : "fixed", occurrenceWeekday:Math.min(6,Math.max(0,Number(row.occurrenceWeekday ?? 3))), paycheckOwner:["Mak","Ty"].includes(row.paycheckOwner) ? row.paycheckOwner : "Ty", monthlyAmountOverrides:(()=>{try{const parsed=JSON.parse(row.monthlyAmountOverridesJSON || "{}");return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? Object.fromEntries(Object.entries(parsed).filter(([month,value])=>/^\d{4}-\d{2}$/.test(month) && Number.isFinite(Number(value)) && Number(value)>=0).map(([month,value])=>[month,Number(value)])) : {};}catch(e){return {};}})(), period: row.period || "monthly", notes: row.notes || ""
        };
      });
      saveData();
      alert("Budgets CSV imported.");
      return;
    }

    if(headers.includes("company") && headers.includes("dueDate") && headers.includes("minDue")){
      rows.forEach(row=>{
        const d = data.debts.find(x=>x.id === row.id);
        if(!d) return;
        d.order = row.order === "" ? d.order : Number(row.order);
        d.type = row.type === "Klarna" ? "Buy Now, Pay Later" : (row.type || d.type);
        if(isMedicalDebtLike(d)) d.type = "Medical";
        d.company = row.company || d.company;
        d.name = row.name || d.name;
        d.emoji = row.emoji || d.emoji;
        d.color = row.color || d.color;
        d.owner = row.owner || d.owner;
        d.startingBalance = row.startingBalance === undefined || row.startingBalance === "" ? d.startingBalance : Number(row.startingBalance);
        d.balance = row.balance === "" ? d.balance : Number(row.balance);
        d.trackingStartDate = row.trackingStartDate === undefined ? (d.trackingStartDate || "") : (row.trackingStartDate || "");
        d.limit = row.limit === "" ? null : Number(row.limit);
        d.apr = row.apr === "" ? 0 : Number(row.apr);
        d.statementDate = row.statementDate || "";
        d.dueDate = row.dueDate || "";
        d.statementBalance = row.statementBalance === "" ? 0 : Number(row.statementBalance);
        d.minDue = row.minDue === "" ? 0 : Number(row.minDue);
        d.manualExtra = row.manualExtra === "" ? 0 : Number(row.manualExtra);
        d.totalMonthlyPayment = row.totalMonthlyPayment === undefined || row.totalMonthlyPayment === "" ? d.totalMonthlyPayment : Number(row.totalMonthlyPayment);
        d.loanForecastBreakdownMode = row.loanForecastBreakdownMode === undefined || row.loanForecastBreakdownMode === "" ? (d.loanForecastBreakdownMode || "auto") : row.loanForecastBreakdownMode;
        d.loanFeeTiming = row.loanFeeTiming === undefined || row.loanFeeTiming === "" ? (d.loanFeeTiming || "auto") : row.loanFeeTiming;
        d.loanEstPrincipalPct = row.loanEstPrincipalPct === undefined ? (d.loanEstPrincipalPct ?? "") : row.loanEstPrincipalPct;
        d.loanEstInterestPct = row.loanEstInterestPct === undefined ? (d.loanEstInterestPct ?? "") : row.loanEstInterestPct;
        d.loanEstFeePct = row.loanEstFeePct === undefined ? (d.loanEstFeePct ?? "") : row.loanEstFeePct;
        if(row.loanForecastHistoryJSON !== undefined){
          try{ d.loanForecastHistory = normalizeLoanForecastHistory(JSON.parse(row.loanForecastHistoryJSON || "[]")); }
          catch(err){ d.loanForecastHistory = normalizeLoanForecastHistory(d.loanForecastHistory || []); }
        }
        d.monthsToPayoffStarting = row.monthsToPayoffStarting === undefined || row.monthsToPayoffStarting === "" ? d.monthsToPayoffStarting : Number(row.monthsToPayoffStarting);
        d.monthsToPayoffCurrent = row.monthsToPayoffCurrent === undefined || row.monthsToPayoffCurrent === "" ? d.monthsToPayoffCurrent : Number(row.monthsToPayoffCurrent);
        d.payoffDate = row.payoffDate === undefined ? (d.payoffDate || "") : (row.payoffDate || "");
        d.paymentStatus = row.paymentStatus || "not-set";
        d.frozenLocked = String(row.frozenLocked).toLowerCase() === "true";
        d.archived = row.archived === undefined ? !!d.archived : String(row.archived).toLowerCase() === "true";
        d.archivedAt = row.archivedAt === undefined ? (d.archivedAt || "") : (row.archivedAt || "");
        d.notes = row.notes || "";
      });
      saveData();
      alert("Debt CSV imported.");
      return;
    }

    if(headers.includes("startingBalance") && headers.includes("paycheckAccount")){
      rows.forEach(row=>{
        const a = data.accounts.find(x=>x.id === row.id);
        if(!a) return;
        a.order = row.order === "" ? a.order : Number(row.order);
        a.name = row.name || a.name;
        a.emoji = row.emoji || a.emoji;
        a.color = row.color || a.color;
        a.owner = row.owner || a.owner;
        if(headers.includes("type") && ["cash","savings","hsa"].includes(String(row.type || "").toLowerCase())) a.type = String(row.type).toLowerCase();
        a.startingBalance = row.startingBalance === "" ? a.startingBalance : Number(row.startingBalance);
        a.goalName = row.goalName || "";
        a.goalAmount = row.goalAmount === "" ? 0 : Number(row.goalAmount || 0);
        a.paycheckAccount = !isSavingsAccount(a) && String(row.paycheckAccount).toLowerCase() === "true";
      });
      saveData();
      alert("Accounts CSV imported.");
      return;
    }

    if(headers.includes("title") && headers.includes("categoryId") && headers.includes("type") && !headers.includes("amount") && !headers.includes("date")){
      data.settings ||= {};
      data.settings.transactionTemplates ||= [];
      rows.forEach(row=>{
        const id = row.id || uid();
        const hasNewFieldColumns = headers.some(h=>h.startsWith("save"));
        const fields = hasNewFieldColumns ? normalizeTemplateFields({
          title: boolFromCSV(row.saveTitle, true),
          categoryId: boolFromCSV(row.saveCategory, true),
          spendingBucketId: boolFromCSV(row.saveSpendingBucket, false),
          notes: boolFromCSV(row.saveNotes, true),
          type: boolFromCSV(row.saveType, false),
          status: boolFromCSV(row.saveStatus, false),
          accountId: boolFromCSV(row.saveAccount, false),
          debtAccountId: boolFromCSV(row.saveDebtSpendingAccount, false),
          transferToAccountId: boolFromCSV(row.saveTransferToAccount, false),
          linkedDebtId: boolFromCSV(row.savePaymentDebt, false)
        }) : {...DEFAULT_TEMPLATE_FIELDS};
        const payload = normalizeTransactionTemplate({
          id,
          title: row.title || "",
          variantLabel: row.variantLabel || "",
          isDefault: boolFromCSV(row.isDefault, false),
          archived: boolFromCSV(row.archived, false),
          source: row.source || "csv",
          createdAt: row.createdAt || "",
          type: row.type || "expense",
          status: row.status || "planned",
          categoryId: row.categoryId || "unassigned",
          spendingBucketId: normalizedSpendingBucketId(row.spendingBucketId),
          accountId: row.accountId || "",
          debtAccountId: row.debtAccountId || "",
          transferToAccountId: row.transferToAccountId || "",
          linkedDebtId: row.linkedDebtId || "",
          notes: row.notes || "",
          fields
        }, {legacySafe:false});
        if(!payload.title) return;
        const existing = data.settings.transactionTemplates.find(t => t.id === id);
        if(existing) Object.assign(existing, {...payload, id: existing.id});
        else data.settings.transactionTemplates.push(payload);
      });
      normalizeTransactionTemplates();
      saveData();
      alert("Transaction templates CSV imported.");
      return;
    }

    if(headers.includes("title") && headers.includes("amount") && headers.includes("date")){
      rows.forEach(row=>{
        const tx = data.transactions.find(x=>x.id === row.id);
        if(!tx) return;
        tx.date = row.date || tx.date;
        tx.title = row.title || tx.title;
        tx.amount = row.amount === "" ? tx.amount : Number(row.amount);
        tx.type = row.type || tx.type;
        tx.status = row.status || tx.status;
        tx.accountId = row.accountId || "";
        tx.debtAccountId = row.debtAccountId || "";
        tx.categoryId = row.categoryId || tx.categoryId;
        tx.spendingBucketId = row.spendingBucketId === undefined ? normalizedSpendingBucketId(tx.spendingBucketId) : normalizedSpendingBucketId(row.spendingBucketId);
        tx.transferToAccountId = row.transferToAccountId || "";
        tx.linkedDebtId = row.linkedDebtId || "";
        if(row.legacyDebtRefsJSON !== undefined){
          try{ tx.legacyDebtRefs = normalizeLegacyDebtRefs(JSON.parse(row.legacyDebtRefsJSON || "[]")); }
          catch(err){ tx.legacyDebtRefs = normalizeLegacyDebtRefs(tx.legacyDebtRefs); }
        }
        tx.pendingReimbursement = row.pendingReimbursement === undefined ? !!tx.pendingReimbursement : String(row.pendingReimbursement).toLowerCase() === "true";
        tx.reimbursementToAccountId = row.reimbursementToAccountId === undefined ? (tx.reimbursementToAccountId || "") : (row.reimbursementToAccountId || "");
        tx.loanPrincipalAmount = row.loanPrincipalAmount === undefined || row.loanPrincipalAmount === "" ? (tx.loanPrincipalAmount ?? "") : Number(row.loanPrincipalAmount);
        tx.loanInterestAmount = row.loanInterestAmount === undefined || row.loanInterestAmount === "" ? (tx.loanInterestAmount ?? "") : Number(row.loanInterestAmount);
        tx.loanFeeAmount = row.loanFeeAmount === undefined || row.loanFeeAmount === "" ? (tx.loanFeeAmount ?? "") : Number(row.loanFeeAmount);
        tx.loanBalanceAdjustment = row.loanBalanceAdjustment === undefined || row.loanBalanceAdjustment === "" ? (tx.loanBalanceAdjustment ?? "") : Number(row.loanBalanceAdjustment);
        tx.autoPaycheck = row.autoPaycheck === undefined ? !!tx.autoPaycheck : String(row.autoPaycheck).toLowerCase() === "true";
        tx.autoMakPaycheck = row.autoMakPaycheck === undefined ? !!tx.autoMakPaycheck : String(row.autoMakPaycheck).toLowerCase() === "true";
        tx.paycheckHoursOverride = row.paycheckHoursOverride === undefined || row.paycheckHoursOverride === "" ? "" : Number(row.paycheckHoursOverride);
        if(row.autoPaycheckInfoJSON){
          try{ tx.autoPaycheckInfo = JSON.parse(row.autoPaycheckInfoJSON); } catch(err){ console.warn("Bad autoPaycheckInfoJSON", err); }
        }
        tx.recurrence = {
          ...(tx.recurrence || {}),
          type: row.repeatType || tx.recurrence?.type || "none",
          interval: row.repeatInterval === "" ? (tx.recurrence?.interval || 1) : Number(row.repeatInterval),
          weekday: row.repeatWeekday === "" ? tx.recurrence?.weekday : Number(row.repeatWeekday),
          ordinal: row.repeatOrdinal === "" ? tx.recurrence?.ordinal : Number(row.repeatOrdinal),
          weekendHandling: row.weekendHandling || tx.recurrence?.weekendHandling || "none",
          daysBeforeDue: row.daysBeforeDue === undefined || row.daysBeforeDue === ""
            ? tx.recurrence?.daysBeforeDue : Number(row.daysBeforeDue)
        };
        tx.recurrenceUntil = row.recurrenceUntil === undefined ? (tx.recurrenceUntil || "") : (row.recurrenceUntil || "");
        tx.billArchived = row.billArchived === undefined ? !!tx.billArchived : String(row.billArchived).toLowerCase() === "true";
        tx.billArchivedAt = row.billArchivedAt === undefined ? (tx.billArchivedAt || "") : (row.billArchivedAt || "");
        tx.billArchivedPreviousRecurrenceUntil = row.billArchivedPreviousRecurrenceUntil === undefined ? (tx.billArchivedPreviousRecurrenceUntil || "") : (row.billArchivedPreviousRecurrenceUntil || "");
        tx.recurringSourceId = row.recurringSourceId === undefined ? (tx.recurringSourceId || "") : (row.recurringSourceId || "");
        tx.recurrenceSourceId = row.recurrenceSourceId === undefined ? (tx.recurrenceSourceId || "") : (row.recurrenceSourceId || "");
        tx.originalDate = row.originalDate === undefined ? (tx.originalDate || "") : (row.originalDate || "");
        tx.wasRecurringOccurrence = row.wasRecurringOccurrence === undefined ? !!tx.wasRecurringOccurrence : String(row.wasRecurringOccurrence).toLowerCase() === "true";
        if(row.dateOverridesJSON){
          try{ tx.dateOverrides = JSON.parse(row.dateOverridesJSON); } catch(err){ console.warn("Bad dateOverridesJSON", err); }
        }
        if(row.occurrenceOverridesJSON){
          try{ tx.occurrenceOverrides = JSON.parse(row.occurrenceOverridesJSON); } catch(err){ console.warn("Bad occurrenceOverridesJSON", err); }
        }
        if(row.linkedTransactionIdsJSON){
          try{ tx.linkedTransactionIds = JSON.parse(row.linkedTransactionIdsJSON); } catch(err){ console.warn("Bad linkedTransactionIdsJSON", err); }
        }
        tx.notes = row.notes || "";
      });
      saveData();
      alert("Transactions CSV imported.");
      return;
    }

    alert("I couldn't tell whether this is an Accounts, Debts, or Transactions CSV.");
  };
  reader.readAsText(file);
}



function clearEverything(){
  const step1 = confirm("This will delete ALL Money Nest data in this browser. Export a JSON backup first. Continue?");
  if(!step1) return;
  const step2 = confirm("Seriously: accounts, debts, transactions, budgets, categories, everything. Continue?");
  if(!step2) return;
  const typed = prompt('Type DELETE MONEY NEST to clear everything.');
  if(typed !== "DELETE MONEY NEST"){
    alert("Clear cancelled.");
    return;
  }

  const cleared = normalizeData({
    settings:{buffer:50},
    categories:[
    {id:"income", name:"Income", emoji:"💰", color:"#31d136"},
    {id:"paycheck", name:"Paycheck", emoji:"💵", color:"#19b51f"},
    {id:"transfer", name:"Transfer", emoji:"↔️", color:"#b28d4a"},
    {id:"unassigned", name:"Unassigned", emoji:"▫️", color:"#111111"},
    {id:"banking", name:"Banking", emoji:"🏦", color:"#9b9b9b"},
    {id:"car", name:"Car", emoji:"🚗", color:"#5469b8"},
    {id:"credit-card-payment", name:"Credit Card Payment", emoji:"💳", color:"#ff1717"},
    {id:"entertainment", name:"Entertainment", emoji:"🎬", color:"#f0bc12"},
    {id:"food", name:"Food", emoji:"🍔", color:"#fff86a"},
    {id:"gas", name:"Gas", emoji:"⛽", color:"#6f99e8"},
    {id:"gifts", name:"Gifts", emoji:"🎁", color:"#b59b3b"},
    {id:"groceries", name:"Groceries", emoji:"🛒", color:"#e4f227"},
    {id:"household", name:"Household", emoji:"🏠", color:"#efe6a8"},
    {id:"insurance", name:"Insurance", emoji:"🛡️", color:"#12a9e6"},
    {id:"klarna", name:"Klarna", emoji:"💗", color:"#f6a7b8"},
    {id:"loan-payment", name:"Loan Payment", emoji:"📄", color:"#ee6d6d"},
    {id:"mak-spending", name:"Mak Spending", emoji:"🛍️", color:"#ffa94d"},
    {id:"medical", name:"Medical", emoji:"🩺", color:"#8936ff"},
    {id:"new-house", name:"New House", emoji:"🏡", color:"#ec14d4"},
    {id:"phone", name:"Phone", emoji:"📱", color:"#1246ff"},
    {id:"rent", name:"Rent", emoji:"🏘️", color:"#2d21ef"},
    {id:"savings", name:"Savings", emoji:"🌱", color:"#218f50"},
    {id:"shopping", name:"Shopping", emoji:"🛒", color:"#ffd1a1"},
    {id:"subscription", name:"Subscription", emoji:"🔁", color:"#f2de83"},
    {id:"ty-spending", name:"Ty Spending", emoji:"🧢", color:"#c59427"},
    {id:"utilities", name:"Utilities", emoji:"💡", color:"#4f77c8"}
  ],
    accounts:[],
    debts:[],
    budgets:[],
    transactions:[]
  });
  try{
    persistPrimaryDataRaw(JSON.stringify(cleared));
  }catch(err){
    alert(`Money Nest could not verify the clear operation in browser storage, so it left the current in-memory data alone.\n\n${err.message || err}`);
    return;
  }
  data = cleared;
  rootData = data;
  invalidateExpandedTransactionsCache();
  calendarMode = "real";
  planningScenarioId = "";
  try{ localStorage.removeItem(UI_PREFS_KEY); }catch(err){}
  try{ localStorage.removeItem(CHANGE_HISTORY_KEY); }catch(err){}
  touchLocalMoneyNestData();
  currentView = moneyNestDefaultView();
  setView(currentView);
  alert("Money Nest has been cleared.");
}

if(document.getElementById("backupBtn")) backupBtn.onclick = ()=>{ const blob = new Blob([JSON.stringify(moneyNestRootData(),null,2)],{type:"application/json"}); const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "money-nest-backup.json"; a.click(); saveLocalMeta({lastJsonBackup:new Date().toISOString()}); renderBackupHealthIndicator(); };
if(document.getElementById("financialPictureBtn")) financialPictureBtn.onclick = exportFinancialPicture;
if(document.getElementById("extendedFinancialPictureBtn")) extendedFinancialPictureBtn.onclick = exportExtendedFinancialPicture;
if(document.getElementById("csvExportBtn")) csvExportBtn.onclick = exportEditableCSVs;
if(document.getElementById("settingsClearAllBtn")) settingsClearAllBtn.onclick = clearEverything;
if(document.getElementById("csvImportInput")) csvImportInput.onchange = (e)=>{ const file = e.target.files[0]; if(!file) return; importEditedCSV(file); e.target.value = ""; };

function backupImportCandidate(parsed){
  if(parsed && typeof parsed === "object"){
    if(parsed.moneyNest && typeof parsed.moneyNest === "object") return parsed.moneyNest;
    if(parsed.data && typeof parsed.data === "object") return parsed.data;
    if(parsed.backup && typeof parsed.backup === "object") return parsed.backup;
  }
  return parsed;
}
function validateBackupShape(candidate){
  if(!candidate || typeof candidate !== "object" || Array.isArray(candidate)){
    throw new Error("This file is not a Money Nest JSON backup.");
  }
  const hasMoneyNestData = ["accounts","transactions","debts","categories","settings","budgets"].some(key => Object.prototype.hasOwnProperty.call(candidate, key));
  if(!hasMoneyNestData){
    throw new Error("This JSON does not look like a Money Nest backup. Make sure you chose the JSON backup, not the financial-picture HTML report or a CSV file.");
  }
}
function saveImportedBackupData(normalized){
  const raw = JSON.stringify(normalized);
  // Import replaces the primary blob directly. If storage is tight, sacrificing
  // local undo history is safer than accepting an unverified/partial import save.
  return persistPrimaryDataRaw(raw);
}
function importBackupJSON(file){
  const reader = new FileReader();
  reader.onload = ()=>{
    const previous={data,rootData,calendarMode,planningScenarioId,startupLocalLoadIssue,currentView};
    let replacedLocal=false;
    try{
      const parsed = JSON.parse(reader.result);
      const candidate = backupImportCandidate(parsed);
      validateBackupShape(candidate);
      const normalized = normalizeData(candidate);
      suppressChangeHistory = true;
      data = normalized;
      rootData = data;
      replacedLocal=true;
      invalidateExpandedTransactionsCache();
      calendarMode = "real";
      planningScenarioId = "";
      startupLocalLoadIssue = "";
      repairSplitRecurringSeriesData();
      saveImportedBackupData(data);
      touchLocalMoneyNestData();
      suppressChangeHistory = false;
      try{ currentView = moneyNestDefaultView(); setView(currentView); }
      catch(renderErr){ console.warn("Backup imported, but dashboard render needed fallback", renderErr); render(); }
      alert("Backup imported.");
    } catch(err){
      suppressChangeHistory = false;
      if(replacedLocal){
        data=previous.data; rootData=previous.rootData; calendarMode=previous.calendarMode; planningScenarioId=previous.planningScenarioId; startupLocalLoadIssue=previous.startupLocalLoadIssue; currentView=previous.currentView;
        invalidateExpandedTransactionsCache();
      }
      console.error("Backup import failed", err);
      alert(`Backup import failed: ${err.message || err}`);
    }
  };
  reader.onerror = ()=> alert("Backup import failed: Money Nest could not read that file.");
  reader.readAsText(file);
}
if(document.getElementById("importInput")) importInput.onchange = (e)=>{ const file = e.target.files[0]; if(!file) return; importBackupJSON(file); e.target.value = ""; };


function bootMoneyNest(){
  try{
    if(moneyNestIsPhone() && currentView === "dashboard") currentView = "calendar";
    setView(currentView || moneyNestDefaultView());
  } catch(err){
    console.error("Startup render failed", err);
    try{
      currentView = moneyNestDefaultView();
      document.querySelectorAll(".view").forEach(v=>v.classList.toggle("active", v.id === currentView));
      document.querySelectorAll(".nav-btn").forEach(b=>b.classList.toggle("active", b.dataset.view === currentView));
      const title = document.getElementById("viewTitle");
      if(title) title.textContent = currentView === "calendar" ? "Calendar" : "Dashboard";
      if(currentView === "calendar") renderCalendar(); else renderDashboard();
    } catch(innerErr){
      console.error("Fallback dashboard render failed", innerErr);
    }
  }
}

if(document.readyState === "loading"){
  document.addEventListener("DOMContentLoaded", bootMoneyNest);
} else {
  bootMoneyNest();
}


// v2-211: combinable Budget Review quick filters replace separate account/recurring controls.
// v2-205: search modal polish, selected budget presets, and recurring bill deduping.
// v2-341: Search every matching occurrence before pagination. The previous
// .slice(0,80) happened on the oldest-first recurrence expansion, hiding newer
// saved transactions. Keep recent activity at the top; put *future* forecasts
// after actual/past dates (nearest upcoming first) so 2028 rules cannot bury
// last week's gas payment. The inclusive date fields also work without a term.
const GLOBAL_SEARCH_BATCH_SIZE=80;
let globalSearchVisibleCount=GLOBAL_SEARCH_BATCH_SIZE;
// Credit-card purchases have no checking account: their payment source is
// debtAccountId. Do not call them "Unknown account" in search or drill-downs.
function transactionFundingLabel(tx){
  const cash = accountById(tx?.accountId);
  if(cash) return `${cash.emoji || "💵"} ${cash.name}`;
  const debt = debtById(tx?.debtAccountId || tx?.accountId);
  if(debt) return `${debt.emoji || "💳"} ${debt.name}`;
  return tx?.accountId ? "Unknown account" : tx?.debtAccountId ? "Unknown card/debt" : "No account";
}
function globalSearchMatchingRows(rows, query, fromDate, throughDate, asOf=todayISO()){
  const q=String(query||"").trim().toLowerCase();
  return (rows||[]).filter(tx=>{
    if(fromDate && String(tx.date||"")<fromDate) return false;
    if(throughDate && String(tx.date||"")>throughDate) return false;
    if(!q) return true;
    const a=accountById(tx.accountId), debt=debtById(tx.debtAccountId), c=categoryById(tx.categoryId);
    const bucket=spendingBucketLabel(effectiveTransactionSpendingBucketId(tx),"");
    return [tx.title,tx.notes,tx.date,tx.amount,a?.name,debt?.name,debt?.owner,c?.name,bucket,tx.status,tx.type]
      .some(v=>String(v??"").toLowerCase().includes(q));
  }).sort((a,b)=>{
    const aFuture=String(a.date||"")>asOf, bFuture=String(b.date||"")>asOf;
    if(aFuture!==bFuture) return aFuture?1:-1;
    return aFuture ? String(a.date).localeCompare(String(b.date))
                   : String(b.date).localeCompare(String(a.date));
  });
}
function openGlobalSearch(){
  const m=document.getElementById('globalSearchModal'); if(!m)return;
  if(!m.open)m.showModal();
  const i=document.getElementById('globalSearchInput');
  if(i)i.value='';
  for(const id of ['globalSearchFrom','globalSearchThrough']){
    const field=document.getElementById(id); if(field)field.value='';
  }
  globalSearchVisibleCount=GLOBAL_SEARCH_BATCH_SIZE;
  renderGlobalSearch('');
  setTimeout(()=>i?.focus(),30);
}
window.openGlobalSearch=openGlobalSearch;
function updateGlobalSearch(){
  globalSearchVisibleCount=GLOBAL_SEARCH_BATCH_SIZE;
  renderGlobalSearch(document.getElementById('globalSearchInput')?.value||'');
  const list=document.getElementById('globalSearchResults'); if(list)list.scrollTop=0;
}
window.updateGlobalSearch=updateGlobalSearch;
function clearGlobalSearchDates(){
  for(const id of ['globalSearchFrom','globalSearchThrough']){
    const field=document.getElementById(id); if(field)field.value='';
  }
  updateGlobalSearch();
}
window.clearGlobalSearchDates=clearGlobalSearchDates;
function showMoreGlobalSearch(){
  const list=document.getElementById('globalSearchResults');
  const scroll=list?.scrollTop||0;
  globalSearchVisibleCount+=GLOBAL_SEARCH_BATCH_SIZE;
  renderGlobalSearch(document.getElementById('globalSearchInput')?.value||'');
  if(list)list.scrollTop=scroll;
}
window.showMoreGlobalSearch=showMoreGlobalSearch;
function renderGlobalSearch(query=''){
  const el=document.getElementById('globalSearchResults'); if(!el)return;
  const summary=document.getElementById('globalSearchSummary');
  const q=String(query||'').trim();
  const from=document.getElementById('globalSearchFrom')?.value||'';
  const through=document.getElementById('globalSearchThrough')?.value||'';
  if(!q && !from && !through){
    if(summary) summary.textContent='';
    el.innerHTML='<div class="empty-state">Enter a search term or select a date range to find transactions.</div>';
    return;
  }
  if(from && through && from>through){
    if(summary) summary.textContent='Choose a start date on or before the end date.';
    el.innerHTML='<div class="empty-state">The date range is reversed. Adjust the dates to search.</div>';
    return;
  }
  // Keep the original two-year look-ahead, but allow users to search further
  // into the future by explicitly setting an end date.
  const defaultHorizon=toISO(addMonths(new Date(),24));
  const horizon=through>defaultHorizon?through:defaultHorizon;
  const rows=globalSearchMatchingRows(expandedTransactions(horizon),q,from,through);
  const shown=Math.min(rows.length,globalSearchVisibleCount);
  if(summary) summary.textContent=rows.length
    ? `Showing ${shown.toLocaleString()} of ${rows.length.toLocaleString()} matches · Recent first, upcoming after`
    : '0 matches';
  if(!rows.length){el.innerHTML='<div class="empty-state">No matches for those search filters.</div>';return;}
  el.innerHTML=rows.slice(0,shown).map(tx=>{
    const c=categoryById(tx.categoryId);
    return `<button class="global-search-row" onclick="openTransaction('${tx.originalId||tx.id}',{generated:${!!tx.generated},occurrenceOriginalDate:'${tx.originalDate||tx.date}',occurrenceDate:'${tx.date}'})"><span><b>${spendingBucketMarkerForTransaction(tx,"search-bucket-marker")}${escapeAttr(tx.title||'Untitled')}</b><small>${escapeAttr(tx.date)} • ${escapeAttr(transactionFundingLabel(tx))} • ${escapeAttr(c?.name||'Unassigned')} • ${escapeAttr(tx.status)}</small></span><strong>${money(tx.amount)}</strong></button>`;
  }).join('')+(shown<rows.length?`<button type="button" class="ghost global-search-more" onclick="showMoreGlobalSearch()">Show ${Math.min(GLOBAL_SEARCH_BATCH_SIZE,rows.length-shown).toLocaleString()} more (${(rows.length-shown).toLocaleString()} remaining)</button>`:'');
}
window.renderGlobalSearch=renderGlobalSearch;
function healthScan(){
 const issues=[]; const txIds=new Set();
 data.transactions.forEach(tx=>{if(txIds.has(tx.id))issues.push({kind:'duplicate',label:`Duplicate transaction ID: ${tx.title||tx.id}`});txIds.add(tx.id);if(tx.accountId&&!accountById(tx.accountId)&&!debtById(tx.accountId))issues.push({kind:'account',label:`${tx.title||'Transaction'} references a missing account`});if(tx.categoryId&&!categoryById(tx.categoryId))issues.push({kind:'category',label:`${tx.title||'Transaction'} references a missing category`});});
 const recurring=data.transactions.filter(isRecurring); const likely=[];
 data.transactions.filter(t=>!isRecurring(t)&&!t.recurringSourceId&&!t.originalId&&!t.wasRecurringOccurrence&&t.status==='cleared').forEach(tx=>{const match=recurring.find(r=>String(r.title||'').trim().toLowerCase()===String(tx.title||'').trim().toLowerCase()&&r.categoryId===tx.categoryId&&r.accountId===tx.accountId&&Math.abs(Number(r.amount||0)-Number(tx.amount||0))<0.01);if(match)likely.push({tx,match});});
 // Stale means an ACTIVE rule has had no CLEARED matching occurrence in >120 days.
 // Ended/archived series are history (not stale), and future-only rules aren't due yet.
 const today=todayISO(), cutoff=toISO(addDays(parseDate(today),-120));
 const lastClearedBySeries=new Map();
 expandedTransactions(today).forEach(row=>{
   if(row.status!=="cleared" || String(row.date||"")>today) return;
   const id=row.originalId||row.id, previous=lastClearedBySeries.get(id);
   if(!previous || String(row.date)>previous) lastClearedBySeries.set(id,String(row.date));
 });
 const stale=recurring.filter(r=>{
   if(r.billArchived || billOccurrenceStatus(r)==="ended" || !r.date || r.date>cutoff) return false;
   const lastCleared=lastClearedBySeries.get(r.id)||"";
   return !lastCleared || lastCleared<cutoff;
 }).map(r=>({...r, lastClearedDate:lastClearedBySeries.get(r.id)||""}));
 return {issues,likely,stale,duplicates:findLikelyDuplicateTransactions()};
}
function findLikelyDuplicateTransactions(){const map=new Map(),out=[];data.transactions.filter(t=>!isRecurring(t)).forEach(t=>{const key=[t.date,String(t.title||'').trim().toLowerCase(),Number(t.amount||0).toFixed(2),t.accountId].join('|');if(map.has(key))out.push([map.get(key),t]);else map.set(key,t)});return out;}
function linkLikelyRecurring(txId,sourceId){const tx=data.transactions.find(t=>t.id===txId),src=data.transactions.find(t=>t.id===sourceId);if(!tx||!src)return;tx.recurringSourceId=src.id;tx.originalId=src.id;tx.wasRecurringOccurrence=true;tx.originalDate=tx.originalDate||tx.date;saveData();alert('Linked to the recurring bill.');}
window.linkLikelyRecurring=linkLikelyRecurring;
function renderMoneyNestHealthCenter(){
  const el=document.getElementById('moneyNestHealthCenter'); if(!el)return;
  const s=healthScan(); const total=s.issues.length+s.likely.length+s.stale.length+s.duplicates.length;
  const badge=document.getElementById('healthIssueCount'); if(badge)badge.textContent=total?`${total} found`:'healthy';
  let out=`<div class="health-summary-grid"><article><b>${s.issues.length}</b><span>Broken references</span></article><article><b>${s.likely.length}</b><span>Possible unlinked bills</span></article><article><b>${s.duplicates.length}</b><span>Possible duplicates</span></article><article><b>${s.stale.length}</b><span>Stale recurring rules</span></article></div>`;
  if(s.likely.length) out += `<h4>Smart recurring matches</h4>` + s.likely.slice(0,12).map(x=>`<div class="health-row"><span><b>${escapeAttr(x.tx.title)}</b><small>${x.tx.date} looks like ${escapeAttr(x.match.title)}</small></span><button class="ghost small" onclick="linkLikelyRecurring('${x.tx.id}','${x.match.id}')">Link</button></div>`).join('');
  if(s.issues.length) out += `<h4>Data health</h4>` + s.issues.slice(0,12).map(x=>`<div class="health-row"><span>${escapeAttr(x.label)}</span></div>`).join('');
  if(s.duplicates.length) out += `<h4>Possible duplicates</h4>` + s.duplicates.slice(0,10).map(([a,b])=>`<div class="health-row"><span><b>${escapeAttr(a.title)}</b><small>${a.date} • ${money(a.amount)} • review before deleting</small></span></div>`).join('');
  if(s.stale.length) out += `<h4>Recurring rules to review</h4>` + s.stale.slice(0,10).map(x=>`<div class="health-row"><span><b>${escapeAttr(x.title)}</b><small>${x.lastClearedDate ? `Last cleared on ${escapeAttr(x.lastClearedDate)}; no cleared matching occurrence in 120+ days.` : `No cleared matching occurrence recorded in 120+ days.`} Check the series in Bills: catch up missing cleared payments or archive/end it if cancelled.</small></span><button class="ghost small" onclick="openTransaction('${x.id}')">Review</button></div>`).join('');
  if(!total) out += '<div class="empty-state">No obvious data-health problems found.</div>';
  el.innerHTML=out;
}
const _renderSettings204=renderSettings; renderSettings=function(){_renderSettings204();renderMoneyNestHealthCenter();};

// v2-206: actionable, dismissible duplicate cleanup findings.
const HEALTH_DISMISSALS_KEY = 'moneyNestHealthDismissalsV1';
function getHealthDismissals(){
  try{ return new Set(JSON.parse(localStorage.getItem(HEALTH_DISMISSALS_KEY) || '[]')); }
  catch(err){ return new Set(); }
}
function saveHealthDismissals(set){
  try{ localStorage.setItem(HEALTH_DISMISSALS_KEY, JSON.stringify([...set])); }catch(err){}
}
function duplicatePairKey(a,b){
  return [String(a?.id||''),String(b?.id||'')].sort().join('::');
}
function dismissHealthFinding(key){
  const set=getHealthDismissals(); set.add(String(key)); saveHealthDismissals(set); renderMoneyNestHealthCenter();
}
window.dismissHealthFinding=dismissHealthFinding;
function clearHealthDismissals(){
  try{ localStorage.removeItem(HEALTH_DISMISSALS_KEY); }catch(err){}
  renderMoneyNestHealthCenter();
}
window.clearHealthDismissals=clearHealthDismissals;

findLikelyDuplicateTransactions=function(){
  const groups=new Map(), out=[], dismissed=getHealthDismissals();
  data.transactions.filter(t=>t && !isRecurring(t) && !t.deleted).forEach(t=>{
    const key=[
      t.date,
      String(t.title||'').trim().toLowerCase(),
      Number(t.amount||0).toFixed(2),
      t.accountId||'',
      t.categoryId||'',
      t.type||'',
      t.status||'',
      t.transferToAccountId||t.transferTo||'',
      t.debtId||t.debtAccountId||''
    ].join('|');
    const arr=groups.get(key)||[]; arr.push(t); groups.set(key,arr);
  });
  groups.forEach(arr=>{
    if(arr.length<2)return;
    for(let i=0;i<arr.length;i++) for(let j=i+1;j<arr.length;j++){
      const a=arr[i], b=arr[j];
      if(!a.id || !b.id || a.id===b.id) continue;
      const pairKey=duplicatePairKey(a,b);
      if(!dismissed.has(pairKey)) out.push([a,b,pairKey]);
    }
  });
  return out;
};

renderMoneyNestHealthCenter=function(){
  const el=document.getElementById('moneyNestHealthCenter'); if(!el)return;
  const s=healthScan(); const total=s.issues.length+s.likely.length+s.stale.length+s.duplicates.length;
  const badge=document.getElementById('healthIssueCount'); if(badge)badge.textContent=total?`${total} found`:'healthy';
  let out=`<div class="health-summary-grid"><article><b>${s.issues.length}</b><span>Broken references</span></article><article><b>${s.likely.length}</b><span>Possible unlinked bills</span></article><article><b>${s.duplicates.length}</b><span>Possible duplicates</span></article><article><b>${s.stale.length}</b><span>Stale recurring rules</span></article></div>`;
  if(s.likely.length) out += `<h4>Smart recurring matches</h4>` + s.likely.slice(0,12).map(x=>`<div class="health-row"><span><b>${escapeAttr(x.tx.title)}</b><small>${x.tx.date} looks like ${escapeAttr(x.match.title)}</small></span><button class="ghost small" onclick="linkLikelyRecurring('${x.tx.id}','${x.match.id}')">Link</button></div>`).join('');
  if(s.issues.length) out += `<h4>Data health</h4>` + s.issues.slice(0,12).map(x=>`<div class="health-row"><span>${escapeAttr(x.label)}</span></div>`).join('');
  if(s.duplicates.length){
    out += `<div class="health-section-heading"><h4>Possible duplicates</h4><button class="ghost small" onclick="clearHealthDismissals()">Restore dismissed</button></div>`;
    out += s.duplicates.slice(0,10).map(([a,b,key])=>{
      const accountA=accountById(a.accountId)?.name||'Unknown account';
      const accountB=accountById(b.accountId)?.name||'Unknown account';
      return `<div class="health-row health-duplicate-row"><span><b>${escapeAttr(a.title||'Untitled')}</b><small>Two saved records match: ${a.date} • ${money(a.amount)}</small><small>1. ${escapeAttr(accountA)} • ${escapeAttr(a.categoryId?categoryById(a.categoryId)?.name||'Unassigned':'Unassigned')}</small><small>2. ${escapeAttr(accountB)} • ${escapeAttr(b.categoryId?categoryById(b.categoryId)?.name||'Unassigned':'Unassigned')}</small></span><div class="health-actions"><button class="ghost small" onclick="openTransaction('${a.id}')">Review 1</button><button class="ghost small" onclick="openTransaction('${b.id}')">Review 2</button><button class="ghost small" onclick="dismissHealthFinding('${key}')">Dismiss</button></div></div>`;
    }).join('');
  }
  if(s.stale.length) out += `<h4>Recurring rules to review</h4>` + s.stale.slice(0,10).map(x=>`<div class="health-row"><span><b>${escapeAttr(x.title)}</b><small>${x.lastClearedDate ? `Last cleared on ${escapeAttr(x.lastClearedDate)}; no cleared matching occurrence in 120+ days.` : `No cleared matching occurrence recorded in 120+ days.`} Check the series in Bills: catch up missing cleared payments or archive/end it if cancelled.</small></span><button class="ghost small" onclick="openTransaction('${x.id}')">Review</button></div>`).join('');
  if(!total) out += '<div class="empty-state">No obvious data-health problems found.</div>';
  el.innerHTML=out;
};

// v2-207: archived bills section with archive/restore workflow.
// v2-208: reserve a dedicated Bills amount column so archive controls cannot squeeze totals.


// v2-213: Simplified Budget Review with a compact summary strip and collapsed secondary insights; Smart Cleanup now starts collapsed.
// v2-212: Combined Cash Accounts and Debts into one Accounts page while preserving all existing data models and detail views.


// v2-214 legacy area: Needs Review inbox and backup health remain; transaction linking/density were retired in v2-275.
// Legacy transaction-to-transaction links are no longer editable in the UI.
// Keep any IDs from older backups/CSVs intact when a transaction is edited.
let txPreservedLinkedTransactionIds = [];

const REVIEW_DISMISSALS_KEY=`${STORAGE_KEY}.reviewDismissals`;
function getReviewDismissals(){try{return new Set(JSON.parse(localStorage.getItem(REVIEW_DISMISSALS_KEY)||'[]'));}catch(e){return new Set();}}
function reviewKey(kind,id){return `${kind}:${id}`;}
window.dismissReviewItem=(key)=>{const s=getReviewDismissals();s.add(key);localStorage.setItem(REVIEW_DISMISSALS_KEY,JSON.stringify([...s]));renderNeedsReview();};
window.restoreReviewDismissals=()=>{localStorage.removeItem(REVIEW_DISMISSALS_KEY);renderNeedsReview();};
function collectNeedsReview(){
  const dismissed=getReviewDismissals(), out=[];
  const today=todayISO();
  (data.transactions||[]).forEach(tx=>{
    const id=tx.id||uid();
    if(!isRecurring(tx) && pastPlannedNeedsAttention(tx,7)) out.push({kind:'past',id,key:reviewKey('past',id),title:`Past planned: ${tx.title||'Untitled'}`,sub:`${tx.date} • ${money(tx.amount||0)} • ${transactionAccountText(tx)}`,next:"Check whether this transaction actually happened; update its status/date, or cancel a plan that won't happen.",why:"The planned date passed by more than 7 days, but it was never cleared. Money Nest cannot tell whether the real payment happened.",action:`openTransaction('${id}')`});
    if(tx.accountId && !accountById(tx.accountId) && !debtById(tx.accountId)) out.push({kind:'account',id,key:reviewKey('account',id),title:`Unknown account: ${tx.title||'Untitled'}`,sub:`${tx.date||''} • ${money(tx.amount||0)}`,next:"Open the transaction and choose the correct existing account. Do not delete it just to clear the warning.",why:"This record points to an account ID that doesn't exist in the current data. It may affect the account ledger or balance.",action:`openTransaction('${id}')`});
    if(tx.transferToAccountId && !accountById(tx.transferToAccountId)) out.push({kind:'route',id,key:reviewKey('route',id),title:`Unknown transfer destination: ${tx.title||'Untitled'}`,sub:`${tx.date||''} • ${money(tx.amount||0)} • destination ${tx.transferToAccountId}`,next:"Update the transfer destination to the intended account, or check whether the old account was removed.",why:"Money Nest cannot find the receiving account, so one side of the transfer may not be reflected properly.",action:`openTransaction('${id}')`});
    if(tx.reimbursementToAccountId && !accountById(tx.reimbursementToAccountId)) out.push({kind:'route',id,key:reviewKey('reimbursementRoute',id),title:`Unknown reimbursement destination: ${tx.title||'Untitled'}`,sub:`${tx.date||''} • ${money(tx.amount||0)} • destination ${tx.reimbursementToAccountId}`,next:"Open the reimbursement and choose the actual destination account.",why:"The reimbursement is routed to an account ID that is missing, which can make the account balances inaccurate.",action:`openTransaction('${id}')`});
    if(tx.categoryId && !(data.categories||[]).some(c=>c.id===tx.categoryId)) out.push({kind:'category',id,key:reviewKey('category',id),title:`Unknown category: ${tx.title||'Untitled'}`,sub:`${tx.date||''} • ${money(tx.amount||0)}`,next:"Choose the appropriate existing category (or recreate it first if needed).",why:"This transaction references a category that's no longer defined. Spending/budget classification could be incomplete.",action:`openTransaction('${id}')`});
  });
  clearedLoanPaymentsMissingBreakdown().forEach(tx=>{
    const debt=debtById(tx.linkedDebtId);
    const baseId=tx.originalId || tx.id;
    const occurrenceKey=tx.originalDate || tx.date || "";
    const missing=loanPaymentMissingBreakdownFields(tx);
    out.push({
      kind:'loanBreakdown',
      id:`${baseId}-${occurrenceKey}`,
      key:reviewKey('loanBreakdown',`${baseId}-${occurrenceKey}`),
      title:`Loan breakdown missing: ${tx.title || debt?.name || 'Loan payment'}`,
      sub:`${tx.date || ''} • ${debt?.name || 'Loan'} • ${money(tx.amount || 0)} • missing ${missing.join(', ')}`,
      next:"Use your lender statement to enter the missing principal, interest, or fee amounts; keep the payment total unchanged.",
      why:"This cleared loan payment doesn't have a complete breakdown. Cash movement can still be right, but principal/payoff projections may be incomplete.",
      action:loanPaymentReviewAction(tx)
    });
  });
  const h=healthScan();
  h.likely.forEach(x=>out.push({kind:'bill',id:x.tx.id,key:reviewKey('bill',x.tx.id),title:`Possible unlinked bill: ${x.tx.title}`,sub:`${x.tx.date} looks like ${x.match.title}`,next:"If this payment belongs to that recurring bill, choose Link bill. Otherwise keep both and dismiss the suggestion.",why:"The merchant, account, category and amount match a recurring rule, but this cleared payment isn't linked to its series. It isn't necessarily an error.",action:`openTransaction('${x.tx.id}')`,secondary:`linkLikelyRecurring('${x.tx.id}','${x.match.id}')`,secondaryLabel:'Link bill'}));
  h.duplicates.forEach(([a,b])=>out.push({kind:'duplicate',id:`${a.id}-${b.id}`,key:reviewKey('duplicate',duplicatePairKey(a,b)),title:`Possible duplicate: ${a.title}`,sub:`${a.date} • ${money(a.amount)} • two matching saved records`,next:"Compare both records with your statement. Delete only a confirmed duplicate; dismiss if they're separate real charges.",why:"The two records share a date, merchant, amount and source account. Matching details alone don't prove one is a duplicate.",action:`openTransaction('${a.id}')`,secondary:`openTransaction('${b.id}')`,secondaryLabel:'Review second'}));
  h.stale.forEach(x=>out.push({kind:'stale',id:x.id,key:reviewKey('stale',x.id),title:`Recurring rule may be stale: ${x.title}`,sub:x.lastClearedDate ? `Last cleared on ${x.lastClearedDate} · no recent cleared payments` : 'No cleared matching payment recorded in 120+ days',next:"Open the bill's history. If it's active, update/clear missing payments; if cancelled, end or archive its series.",why:"This active recurring rule has no recorded cleared occurrence within 120 days. It may be a forgotten bill, missed tracking, or a legitimately paused charge; planned occurrences alone don't confirm payment.",action:`openBillDetails('${x.id}')`}));
  return out.filter(x=>!dismissed.has(x.key));
}
function reviewFindingExplanationHTML(x){
  const next = x.next ? `<div class="review-next"><strong>Suggested next step:</strong> ${escapeAttr(x.next)}</div>` : "";
  const why = x.why ? `<details class="review-why"><summary>Why did Money Nest flag this?</summary><p>${escapeAttr(x.why)}</p></details>` : "";
  return next + why;
}
window.renderNeedsReview=function(){
  const list=document.getElementById('needsReviewList'),summary=document.getElementById('needsReviewSummary');
  const items=collectNeedsReview(); const groups={past:0,account:0,route:0,category:0,bill:0,duplicate:0,stale:0,loanBreakdown:0};items.forEach(x=>groups[x.kind]=(groups[x.kind]||0)+1);
  const badge=document.getElementById('reviewNavBadge');if(badge){badge.textContent=items.length;badge.hidden=!items.length;}
  const dashboardCount=document.getElementById('dashboardReviewCount');if(dashboardCount)dashboardCount.textContent=items.length?`${items.length} found`:'clear';
  if(summary)summary.innerHTML=`<article><b>${items.length}</b><span>Total findings</span></article><article><b>${groups.past||0}</b><span>Past planned</span></article><article><b>${groups.loanBreakdown||0}</b><span>Loan breakdowns</span></article><article><b>${(groups.account||0)+(groups.route||0)+(groups.category||0)}</b><span>Broken references</span></article><article><b>${(groups.bill||0)+(groups.duplicate||0)+(groups.stale||0)}</b><span>Cleanup suggestions</span></article>`;
  if(list)list.innerHTML=items.length?items.map(x=>`<div class="review-item"><span><b>${escapeAttr(x.title)}</b><small>${escapeAttr(x.sub)}</small>${reviewFindingExplanationHTML(x)}</span><div class="review-actions"><button class="ghost small" onclick="${x.action}">Review</button>${x.secondary?`<button class="ghost small" onclick="${x.secondary}">${x.secondaryLabel}</button>`:''}<button class="ghost small" title="Hide this suggestion without changing financial records" onclick="dismissReviewItem('${escapeAttr(x.key)}')">Dismiss</button></div></div>`).join(''):`<div class="empty-state">Nothing needs review right now. 🎉 <button class="ghost small" onclick="restoreReviewDismissals()">Restore dismissed</button></div>`;
  renderMobileNeedsReview(items);
};
const _render214=render; render=function(){_render214();renderNeedsReview();};



// v2-304: Stabilization diagnostics. Maintenance scans are read-only and regression
// checks run against temporary synthetic data, restoring the user's live dataset
// before returning. Nothing here saves or mutates financial records automatically.
function formatDataSize(bytes){
  const n=Math.max(0,Number(bytes||0));
  if(n < 1024) return `${n} B`;
  if(n < 1024*1024) return `${(n/1024).toFixed(1)} KB`;
  return `${(n/(1024*1024)).toFixed(2)} MB`;
}
function templateUsageStatsAgainstData(rawTemplate, txs){
  const t=normalizeTransactionTemplate(rawTemplate,{legacySafe:false});
  return templateUsageStatsForTransactions(t,txs||[]);
}
function resolveHistoricalDebtLinksInDataset(dataset){
  const target=dataset && typeof dataset === "object" ? dataset : {};
  const debts=new Set((target.debts || []).map(d=>String(d?.id || "")).filter(Boolean));
  const debtIds=new Set();
  let links=0;
  let transactions=0;
  (target.transactions || []).forEach(tx=>{
    let touched=false;
    const refs=normalizeLegacyDebtRefs(tx?.legacyDebtRefs);
    ["linkedDebtId","debtAccountId"].forEach(field=>{
      const debtId=String(tx?.[field] || "");
      if(!debtId || debts.has(debtId)) return;
      if(!refs.some(ref=>ref.field===field && ref.debtId===debtId)){
        refs.push({field,debtId,resolvedAt:new Date().toISOString()});
      }
      tx[field]="";
      debtIds.add(debtId);
      links+=1;
      touched=true;
    });
    if(touched){
      tx.legacyDebtRefs=normalizeLegacyDebtRefs(refs);
      transactions+=1;
    }
  });
  return {links,transactions,debtIds:[...debtIds]};
}
window.resolveHistoricalDebtLinksInDataset=resolveHistoricalDebtLinksInDataset;
function resolveHistoricalDebtLinks(){
  const scan=maintenanceDataScan();
  if(!scan.historicalDebtLinks.length){ alert("There are no unresolved historical debt links to clean up."); return; }
  const uniqueDebtIds=[...new Set(scan.historicalDebtLinks.map(item=>item.debtId))];
  if(!confirm(`Resolve ${scan.historicalDebtLinks.length} old debt link${scan.historicalDebtLinks.length===1?"":"s"} across ${uniqueDebtIds.length} removed debt record${uniqueDebtIds.length===1?"":"s"}?\n\nMoney Nest will clear only the dead active debt pointer and preserve the original removed debt ID as legacy history metadata. Transaction dates, amounts, titles, categories, cash-account effects, and notes will not change.`)) return;
  const root=moneyNestRootData();
  const before=JSON.stringify(root.transactions || []);
  const result=resolveHistoricalDebtLinksInDataset(root);
  if(!result.links) return;
  if(!saveData()){
    root.transactions=JSON.parse(before);
    if(rootData===root) rootData=root;
    if(data===root) data=root;
    invalidateExpandedTransactionsCache();
    alert("The cleanup could not be saved, so Money Nest restored the transactions in this tab.");
    return;
  }
  renderMaintenanceCenter();
  alert(`Resolved ${result.links} historical debt link${result.links===1?"":"s"} across ${result.transactions} transaction${result.transactions===1?"":"s"}. The original removed-debt IDs are still preserved inside the JSON as legacy history metadata.`);
}
window.resolveHistoricalDebtLinks=resolveHistoricalDebtLinks;

function maintenanceDataScan(){
  const root=moneyNestRootData();
  const transactions=Array.isArray(root.transactions)?root.transactions:[];
  const templates=Array.isArray(root.settings?.transactionTemplates)?root.settings.transactionTemplates:[];
  const accounts=new Set((root.accounts||[]).map(a=>String(a.id||"")).filter(Boolean));
  const debtRecords=Array.isArray(root.debts)?root.debts:[];
  const debts=new Set(debtRecords.map(d=>String(d.id||"")).filter(Boolean));
  const archivedDebtRecords=debtRecords.filter(d=>!!d.archived);
  const categories=new Set((root.categories||[]).map(c=>String(c.id||"")).filter(Boolean));
  const brokenReferences=[];
  const historicalDebtLinks=[];
  const seenIds=new Map();

  transactions.forEach(tx=>{
    const id=String(tx?.id||"");
    if(id){
      if(seenIds.has(id)) brokenReferences.push({kind:"duplicate-id",tx,label:`Duplicate transaction ID: ${id}`});
      else seenIds.set(id,tx);
    }
    if(tx?.accountId && !accounts.has(String(tx.accountId)) && !debts.has(String(tx.accountId))){
      brokenReferences.push({kind:"account",tx,label:`${tx.title||"Transaction"} references missing account ${tx.accountId}`});
    }
    if(tx?.transferToAccountId && !accounts.has(String(tx.transferToAccountId))){
      brokenReferences.push({kind:"route",tx,label:`${tx.title||"Transfer"} points to missing destination ${tx.transferToAccountId}`});
    }
    if(tx?.reimbursementToAccountId && !accounts.has(String(tx.reimbursementToAccountId))){
      brokenReferences.push({kind:"route",tx,label:`${tx.title||"Reimbursement"} points to missing destination ${tx.reimbursementToAccountId}`});
    }
    if(tx?.categoryId && !categories.has(String(tx.categoryId))){
      brokenReferences.push({kind:"category",tx,label:`${tx.title||"Transaction"} references missing category ${tx.categoryId}`});
    }
    ["linkedDebtId","debtAccountId"].forEach(field=>{
      const value=String(tx?.[field]||"");
      if(value && !debts.has(value)){
        historicalDebtLinks.push({tx,field,debtId:value});
      }
    });
  });

  const templateDetails=templates.map(raw=>{
    const normalized=normalizeTransactionTemplate(raw,{legacySafe:false});
    const usage=templateUsageStatsAgainstData(normalized,transactions);
    return {raw,normalized,usage};
  });
  const activeAuto=templateDetails.filter(x=>!x.normalized.archived && x.normalized.source==="auto");
  activeAuto.forEach(x=>{x.learnedState=templateLearnedState(x.normalized,transactions).state;});
  const usefulAuto=activeAuto.filter(x=>x.learnedState==="useful");
  const dormantAuto=activeAuto.filter(x=>x.learnedState==="dormant");
  const junkAuto=activeAuto.filter(x=>x.learnedState==="junk");
  const lowUseAuto=activeAuto.filter(x=>x.usage.count<=1);
  const unusedAuto=activeAuto.filter(x=>x.usage.count===0);
  const suspiciousAuto=junkAuto;

  const signatureGroups=new Map();
  templateDetails.forEach(x=>{
    const key=templateSignature(x.normalized);
    const arr=signatureGroups.get(key)||[];
    arr.push(x.normalized);
    signatureGroups.set(key,arr);
  });
  const exactTemplateDuplicates=[...signatureGroups.values()].filter(group=>group.length>1);
  const exactTemplateDuplicateCount=exactTemplateDuplicates.reduce((sum,group)=>sum+group.length-1,0);

  const rootJson=JSON.stringify(root);
  const storageBytes=storageTextBytes(rootJson);
  const localStorageSnapshot=moneyNestLocalStorageSnapshot();
  const totalLocalStorageBytes=Math.max(storageBytes,Number(localStorageSnapshot.totalBytes||0));
  const historyBytes=Number(localStorageSnapshot.historyBytes||0);
  const conservativeLocalStorageBytes=5*1024*1024;
  const storageRatio=totalLocalStorageBytes/conservativeLocalStorageBytes;
  const planningScenarios=Array.isArray(root.settings?.planningScenarios)?root.settings.planningScenarios:[];
  const planningBytes=planningScenarios.reduce((sum,scenario)=>{
    const raw=JSON.stringify(scenario||{});
    return sum+(typeof Blob==="function"?new Blob([raw]).size:raw.length);
  },0);

  return {
    transactions,templates,planningScenarios,storageBytes,totalLocalStorageBytes,historyBytes,localStorageSnapshot,planningBytes,storageRatio,archivedDebtRecords,
    brokenReferences,historicalDebtLinks,lowUseAuto,unusedAuto,suspiciousAuto,usefulAuto,dormantAuto,junkAuto,
    exactTemplateDuplicates,exactTemplateDuplicateCount,localSaveError:lastLocalSaveError
  };
}
window.maintenanceDataScan=maintenanceDataScan;

function maintenanceStatusLabel(scan){
  if(scan.localSaveError) return "save failed";
  if(scan.brokenReferences.length) return `${scan.brokenReferences.length} fix`;
  if(scan.storageRatio>=0.75) return "storage high";
  const cleanup=scan.dormantAuto.length+scan.junkAuto.length+scan.exactTemplateDuplicateCount;
  return cleanup ? `${cleanup} cleanup` : "healthy";
}
function maintenanceTxReviewButton(tx,label="Review"){
  if(!tx?.id) return "";
  return `<button type="button" class="ghost small" onclick="openTransaction('${escapeAttr(tx.id)}')">${label}</button>`;
}
function renderMaintenanceCenter(){
  const overview=document.getElementById("maintenanceOverview");
  const findings=document.getElementById("maintenanceFindings");
  const pill=document.getElementById("maintenanceSummaryPill");
  if(!overview || !findings) return;
  const s=maintenanceDataScan();
  if(pill) pill.textContent=maintenanceStatusLabel(s);

  const storagePct=Math.min(999,Math.round(s.storageRatio*100));
  const storageTone=s.storageRatio>=0.75?"bad":s.storageRatio>=0.5?"warn":"good";
  overview.innerHTML=`
    <div class="maintenance-stat-grid">
      <article><b>${formatDataSize(s.storageBytes)}</b><span>Primary saved data</span><small class="${storageTone}">${formatDataSize(s.totalLocalStorageBytes)} total local • ~${storagePct}% of a conservative 5 MB budget</small></article>
      <article><b>${s.transactions.length}</b><span>Transactions</span><small>${s.planningScenarios.length} planning scenario${s.planningScenarios.length===1?"":"s"}</small></article>
      <article><b>${s.templates.length}</b><span>Templates</span><small>${s.usefulAuto.length} useful learned • ${s.dormantAuto.length} dormant • ${s.junkAuto.length} junk candidate${s.junkAuto.length===1?"":"s"}</small></article>
      <article><b>${formatDataSize(s.planningBytes)}</b><span>Planning data</span><small>Included in JSON/cloud backup</small></article>
    </div>`;

  const sections=[];
  if(s.localSaveError){
    sections.push(`<div class="maintenance-section warning"><div class="maintenance-section-head"><div><b>Local save needs attention</b><small>Last primary-data write was not verified</small></div></div><p class="hint">Money Nest is deliberately not calling this state backed up and will not queue an automatic cloud save from the failed local write. Export JSON before reloading if this tab contains changes you need to keep.</p><small class="maintenance-more">${escapeAttr(s.localSaveError)}</small></div>`);
  }
  if(s.brokenReferences.length){
    const rows=s.brokenReferences.slice(0,8).map(item=>`<div class="maintenance-row"><span><b>${escapeAttr(item.label)}</b><small>This is a live reference problem and is worth reviewing.</small></span>${maintenanceTxReviewButton(item.tx)}</div>`).join("");
    sections.push(`<div class="maintenance-section"><div class="maintenance-section-head"><div><b>Broken references</b><small>${s.brokenReferences.length} finding${s.brokenReferences.length===1?"":"s"}</small></div><button class="ghost small" type="button" onclick="setView('dashboard')">Open Needs Review</button></div>${rows}${s.brokenReferences.length>8?`<small class="maintenance-more">+ ${s.brokenReferences.length-8} more</small>`:""}</div>`);
  }
  if(s.historicalDebtLinks.length){
    const uniqueDebtIds=[...new Set(s.historicalDebtLinks.map(x=>x.debtId))];
    const examples=s.historicalDebtLinks.slice(0,6).map(item=>`<div class="maintenance-row"><span><b>${escapeAttr(item.tx?.title||"Historical transaction")}</b><small>${escapeAttr(item.tx?.date||"")} • points to removed debt ${escapeAttr(item.debtId)}</small></span>${maintenanceTxReviewButton(item.tx)}</div>`).join("");
    sections.push(`<div class="maintenance-section informational"><div class="maintenance-section-head"><div><b>Historical debt links</b><small>${s.historicalDebtLinks.length} transaction link${s.historicalDebtLinks.length===1?"":"s"} across ${uniqueDebtIds.length} permanently removed debt record${uniqueDebtIds.length===1?"":"s"}</small></div><button class="ghost small" type="button" onclick="resolveHistoricalDebtLinks()">Resolve old links</button></div><p class="hint">These are dead pointers to debt records that were deleted before archiving existed. Resolve converts the dead pointer into hidden legacy-history metadata, preserving the original removed-debt ID without changing the transaction amount, date, category, notes, or cash effect.</p>${examples}${s.historicalDebtLinks.length>6?`<small class="maintenance-more">+ ${s.historicalDebtLinks.length-6} more historical links</small>`:""}</div>`);
  }
  if(s.archivedDebtRecords.length){
    sections.push(`<div class="maintenance-section informational"><div class="maintenance-section-head"><div><b>Archived debts</b><small>${s.archivedDebtRecords.length} debt record${s.archivedDebtRecords.length===1?"":"s"} preserved outside active totals</small></div><button class="ghost small" type="button" onclick="setView('accounts')">Open Accounts</button></div><p class="hint">Archived records stay available to historical transactions and can be restored from the collapsed Archived debts section.</p></div>`);
  }
  if(s.dormantAuto.length || s.junkAuto.length || s.exactTemplateDuplicateCount){
    sections.push(`<div class="maintenance-section"><div class="maintenance-section-head"><div><b>Template cleanup</b><small>${s.usefulAuto.length} useful learned • ${s.dormantAuto.length} dormant learned • ${s.junkAuto.length} junk candidate${s.junkAuto.length===1?"":"s"} • ${s.exactTemplateDuplicateCount} exact duplicate${s.exactTemplateDuplicateCount===1?"":"s"}</small></div><button class="ghost small" type="button" onclick="openTemplateMaintenance()">Manage templates</button></div><p class="hint">Learned shortcuts are now confidence-aware: useful repeated ones stay prominent, one-use learned shortcuts stay quiet during partial autocomplete, and suspicious short/numeric titles are excluded from normal suggestions. Nothing is deleted automatically.</p></div>`);
  }
  if(s.storageRatio>=0.5){
    sections.push(`<div class="maintenance-section ${s.storageRatio>=0.75?"warning":""}"><div class="maintenance-section-head"><div><b>Storage growth</b><small>${formatDataSize(s.totalLocalStorageBytes)} total Money Nest local storage • ${formatDataSize(s.historyBytes)} Recent Changes history</small></div><div class="review-actions">${s.historyBytes?`<button class="ghost small" type="button" onclick="compactRecentChangesStorage()">Compact Recent Changes</button><button class="ghost small" type="button" onclick="clearChangeHistory()">Clear Recent Changes</button>`:""}</div></div><p class="hint">The primary finance blob is ${formatDataSize(s.storageBytes)}. Recent Changes is now capped at about ${formatDataSize(CHANGE_HISTORY_MAX_BYTES)} so older full-data undo snapshots cannot multiply your storage footprint. Compact preserves the newest undo snapshot when it fits; Clear removes browser-only undo history entirely and does not touch financial data or cloud/JSON backups.</p></div>`);
  }
  if(!sections.length){
    sections.push(`<div class="maintenance-section healthy"><b>✓ No obvious maintenance problems</b><p class="hint">No broken references, template clutter, or storage-pressure signals were found by this scan.</p></div>`);
  }
  findings.innerHTML=sections.join("");
}
window.renderMaintenanceCenter=renderMaintenanceCenter;
window.refreshMaintenanceCenter=()=>{renderMaintenanceCenter();renderNeedsReview();};
window.openTemplateMaintenance=()=>{
  openTemplateCleanup("");
  const scan=maintenanceDataScan();
  templateManagerState.filter=scan.dormantAuto.length ? "dormant" : (scan.junkAuto.length ? "junk" : "active");
  templateManagerState.familyKey="";
  templateManagerState.query="";
  templateManagerState.selected.clear();
  renderTemplateCleanup();
};

function regressionResult(name,fn){
  try{
    const detail=fn();
    return {name,pass:true,detail:typeof detail==="string"?detail:"Passed"};
  }catch(err){
    return {name,pass:false,detail:err?.message||String(err)};
  }
}
function regressionAssert(condition,message){
  if(!condition) throw new Error(message);
}
function regressionApprox(actual,expected,tolerance=0.005,message="Values differ"){
  if(Math.abs(Number(actual)-Number(expected))>tolerance) throw new Error(`${message}: expected ${expected}, got ${actual}`);
}
function regressionDataset({planning=false,accounts=[],debts=[],transactions=[],paycheckProfiles={}}={}){
  return {
    schemaVersion:CURRENT_SCHEMA_VERSION,
    settings:{
      buffer:50,
      paycheckProfiles,
      transactionTemplates:[],
      ...(planning?{planningScenarioMeta:{id:"self-test",name:"Self test",snapshotDate:"2027-01-01"}}:{})
    },
    accounts,
    debts,
    budgets:[],
    categories:[
      {id:"banking",name:"Banking",emoji:"↔️",color:"#888"},
      {id:"income",name:"Income",emoji:"💰",color:"#888"},
      {id:"utilities",name:"Utilities",emoji:"🔌",color:"#888"},
      {id:"klarna",name:"Klarna",emoji:"🩷",color:"#888"}
    ],
    transactions
  };
}
function runMoneyNestRegressionTests(options={}){
  const saved={data,rootData,calendarMode,planningScenarioId,calendarFilter,transactionFilters:{...transactionFilters},archivedDebtsOpen:debtOpenState.archivedDebtsOpen};
  const results=[];
  const setSynthetic=(dataset,planning=false)=>{
    invalidateExpandedTransactionsCache();
    if(planning){
      rootData=regressionDataset();
      data=dataset;
      calendarMode="planning";
      planningScenarioId="self-test";
    }else{
      rootData=dataset;
      data=dataset;
      calendarMode="real";
      planningScenarioId="";
    }
    calendarFilter="all";
  };

  try{
    results.push(regressionResult("Smart contribution split uses actual pay periods and never copies an approved month",()=>{
      const mak={id:"mak",name:"Mak Checking",owner:"Mak",type:"cash",startingBalance:0,paycheckAccount:true};
      const joint={id:"joint",name:"Joint Checking",owner:"Joint",type:"cash",startingBalance:0};
      const monthly=(id,date,title,amount,type,accountId,to="")=>({id,date,title,amount,type,accountId,transferToAccountId:to,status:"planned",categoryId:type==="paycheck"?"income":"utilities",recurrence:{type:"monthly",interval:1,weekendHandling:"none"},occurrenceOverrides:{}});
      const ds=regressionDataset({accounts:[mak,joint],transactions:[
        monthly("pay-7","2026-12-07","Mak Paycheck",1000,"paycheck","mak"),
        monthly("pay-22","2026-12-22","Mak Paycheck",1000,"paycheck","mak"),
        monthly("joint-7","2026-12-07","Mak to Joint",350,"transfer","mak","joint"),
        monthly("joint-22","2026-12-22","Mak to Joint",350,"transfer","mak","joint"),
        {id:"dec-bill",date:"2026-12-09",title:"Car bill",amount:100,type:"expense",accountId:"mak",status:"planned",categoryId:"utilities",recurrence:{type:"none"}},
        {id:"jan-bill",date:"2027-01-03",title:"Next-month bill",amount:300,type:"expense",accountId:"mak",status:"planned",categoryId:"utilities",recurrence:{type:"none"}},
        {id:"card-only",date:"2026-12-24",title:"Card purchase",amount:900,type:"expense",accountId:"",debtAccountId:"c1",status:"planned",categoryId:"utilities",recurrence:{type:"none"}}
      ]});
      setSynthetic(ds,false);
      const draft={owner:"Mak",month:"2026-12",target:"800",rounding:0,seriesIds:["joint-7","joint-22"],excludedSourceIds:[],...SMART_SPLIT_DEFAULTS};
      const preview=smartSplitPreview(draft);
      regressionAssert(preview.valid && preview.rows.length===2,`December pay periods not found: ${preview.warnings.join(";")}`);
      regressionAssert(preview.rows[0].bills===10000 && preview.rows[1].bills===30000,"Bills were not assigned payday-to-next-payday across months, or card charges were double-counted");
      regressionAssert(preview.rows[0].proposed===50000&&preview.rows[1].proposed===30000,"Contributions did not equalize leftovers");
      regressionAssert(preview.rows.every(row=>row.available-row.proposed===40000),"Leftovers not equal");
      smartSplitCommit(draft,preview,true);
      const dec=expandedTransactions("2026-12-31").filter(tx=>tx.title==="Mak to Joint" && tx.date.startsWith("2026-12"));
      regressionAssert(dec.some(tx=>tx.amount===500)&&dec.some(tx=>tx.amount===300),"December approvals were not applied to recurring occurrences");
      const jan=expandedTransactions("2027-01-31").filter(tx=>tx.title==="Mak to Joint" && tx.date.startsWith("2027-01"));
      regressionAssert(jan.length===2 && jan.every(tx=>tx.amount===350),"December's approved amounts leaked into January");
      const later=smartSplitPreview({...draft,month:"2027-01"});
      regressionAssert(later.rows[0].bills===0 && later.rows[1].bills===0,"December's cross-month bill leaked into January allocation");
      regressionAssert(later.valid && !later.approved && later.proposedTotal===80000,"January did not get its own independent proposal");
      regressionAssert(smartSplitPreview(draft).approvedAmountsMatch,"Approved values weren't recognized on revisit");
      const normalized=normalizeData(JSON.parse(JSON.stringify(ds)));
      regressionAssert(normalized.settings.smartContributionSplits.Mak.approvedMonths["2026-12"].target===80000,"Approval record lost in JSON round trip");
      ds.transactions.find(tx=>tx.id==="dec-bill").amount=150;
      invalidateExpandedTransactionsCache();
      regressionAssert(smartSplitPreview(draft).approved.fingerprint!==smartSplitPreview(draft).signature,"A changed bill failed to trigger recalculation available");
      return "Cross-month bills, equal leftovers, occurrence-only approval and JSON backup verified";
    }));

    results.push(regressionResult("Smart split protects cleared payments, rounding and insufficient funds",()=>{
      const precise=smartSplitAllocate([90000,150000],80000,0);
      regressionAssert(precise.amounts.join(",")==="10000,70000","Water-fill didn't equalize two uneven paychecks");
      const rounded=smartSplitAllocate([100000,100000,100000],100505,500);
      regressionAssert(rounded.amounts.reduce((a,b)=>a+b,0)===100505,"$5 rounding lost cents from the monthly target");
      regressionAssert(rounded.amounts.filter(v=>v%500!==0).length<=1,"More than one balancing row broke $5 rounding");
      const under=smartSplitAllocate([5000,6000],12000,0);
      regressionAssert(under.unfunded===1000&&under.amounts.every(v=>v>=0),"Unfunded amount or no-negative-contribution constraint incorrect");
      const ds=regressionDataset({accounts:[{id:"mak",name:"Mak Checking",type:"cash",owner:"Mak",paycheckAccount:true},{id:"joint",name:"Joint Checking",type:"cash",owner:"Joint"}],transactions:[
        {id:"pay",date:"2027-01-01",title:"Mak Paycheck",amount:1000,type:"paycheck",status:"planned",accountId:"mak",recurrence:{type:"weekly",weekday:5,interval:1}},
        {id:"to-joint",date:"2027-01-01",title:"Mak to Joint",amount:100,type:"transfer",status:"cleared",accountId:"mak",transferToAccountId:"joint",recurrence:{type:"weekly",weekday:5,interval:1}},
      ]});
      setSynthetic(ds,false);
      const draft={owner:"Mak",month:"2027-01",target:"300",rounding:0,seriesIds:["to-joint"],excludedSourceIds:[],...SMART_SPLIT_DEFAULTS};
      const preview=smartSplitPreview(draft);
      regressionAssert(preview.rows.length>1 && preview.rows[0].locked && preview.rows[0].proposed===10000,"Cleared contribution not locked at actual paid amount");
      smartSplitCommit(draft,preview,true);
      regressionAssert(ds.transactions.find(tx=>tx.id==="to-joint").amount===100,"Cleared source occurrence was rewritten");
      return "Negative/funding bounds, rounded sum, and cleared occurrence lock verified";
    }));

    results.push(regressionResult("App theme Adjusted label compares colors with reset baseline",()=>{
      const ds=regressionDataset();
      ds.settings.appearance={paletteId:"rose",paletteOverrides:{},paletteResetDefaults:{}};
      setSynthetic(ds,false);
      normalizePaletteSettings(ds);
      const a=ds.settings.appearance, base=MONEY_NEST_PALETTES.rose;
      regressionAssert(!appPaletteIsAdjusted("rose"),"Untouched built-in preset is labeled Adjusted");
      a.paletteOverrides.rose=paletteSnapshot({...base,roles:{...base.roles,light1:"#223344"}},base.name);
      regressionAssert(!appPaletteIsAdjusted("rose"),"Category-only override is labeled app Adjusted");
      a.paletteOverrides.rose.app.bg="#eedddd";
      regressionAssert(appPaletteIsAdjusted("rose"),"Changed app background was not labeled Adjusted");
      // Reset app colors while deliberately keeping customized category roles.
      a.paletteOverrides.rose=paletteSnapshot({...a.paletteOverrides.rose,app:{...paletteResetDefaultForId("rose").app}},base.name);
      regressionAssert(!appPaletteIsAdjusted("rose"),"Reset app preset is still labeled Adjusted");
      regressionAssert(a.paletteOverrides.rose.roles.light1==="#223344","App reset lost category colors");
      // An explicitly saved reset default is also a reset target, even if it differs from built-in.
      a.paletteResetDefaults.rose=paletteSnapshot({...base,app:{...base.app,bg:"#ffdeee"}},base.name);
      a.paletteOverrides.rose.app.bg="#ffdeee";
      regressionAssert(!appPaletteIsAdjusted("rose"),"User-saved reset baseline is labeled Adjusted");
      a.paletteOverrides.rose.app.bg="#ffeefe";
      regressionAssert(appPaletteIsAdjusted("rose"),"Deviations from user-saved reset baseline are not labeled Adjusted");
      return "Only app color differences from reset baseline show Adjusted, not preserved category roles";
    }));

    results.push(regressionResult("Built-in app palettes match Custom shading without replacing saved colors",()=>{
      const keys=Object.keys(MONEY_NEST_CUSTOM_SHADE_REFERENCE);
      for(const [id,preset] of Object.entries(MONEY_NEST_PALETTES)){
        if(id==="legacy")continue;
        for(const key of keys){
          const target=paletteHexToHsl(MONEY_NEST_CUSTOM_SHADE_REFERENCE[key]);
          const current=paletteHexToHsl(preset.app[key]);
          const original=paletteHexToHsl(MONEY_NEST_ORIGINAL_THEME_APP_DEFAULTS[id][key]);
          regressionApprox(current[2],target[2],.5,`${id} ${key} lightness mismatch`);
          regressionApprox(current[1],target[1],1,`${id} ${key} saturation mismatch`);
          if(original[1]>.01) regressionApprox(current[0],original[0],7,`${id} ${key} hue was replaced`);
        }
        regressionAssert(JSON.stringify(paletteResetDefaultForId(id).app)===JSON.stringify(preset.app) || !!data.settings.appearance?.paletteResetDefaults?.[id],`Reset baseline changed unexpectedly: ${id}`);
      }
      const ds=regressionDataset();
      ds.settings.appearance={paletteId:"rose",paletteOverrides:{rose:{app:{bg:"#123456"},roles:{light1:"#abcdef"}}},paletteResetDefaults:{rose:{app:{bg:"#654321"}}},categoryPalette:{mode:"independent",roles:{light1:"#aa55bb"}}};
      setSynthetic(ds,false);normalizePaletteSettings(ds);
      regressionAssert(paletteForId("rose").app.bg==="#123456","Saved app override was overwritten by new defaults");
      regressionAssert(paletteResetDefaultForId("rose").app.bg==="#654321","User-defined reset default changed");
      regressionAssert(categoryPaletteRoleColors().light1==="#aa55bb","Independent category colors changed");
      regressionAssert(paletteForId("rose").roles.light1==="#abcdef","Theme transaction role changed");
      regressionAssert(paletteForId("blue").app.bg===MONEY_NEST_PALETTES.blue.app.bg,"Other theme defaults failed");
      const again=normalizeData(JSON.parse(JSON.stringify(ds)));
      regressionAssert(again.settings.appearance.paletteOverrides.rose.app.bg==="#123456","Saved app override lost in backup");
      return "All six built-in themes retain hue and share Custom app-role shades; saved overrides, reset defaults and category roles remain independent";
    }));

    results.push(regressionResult("Rainbow palette hue family changes preview shades without mutation",()=>{
      const app={bg:"#fff1f7",panel:"#fff9fc",panel2:"#f5dceb",accent:"#a84f7e",ink:"#3b2534"};
      const categories={light1:"#2932ae",light2:"#6584e2",dark1:"#8fa7cf"};
      const appBefore=JSON.stringify(app),categoryBefore=JSON.stringify(categories);
      const change=75;
      const movedApp=paletteHueRotateGroup(app,change),movedRoles=paletteHueRotateGroup(categories,change);
      Object.entries(app).forEach(([key,color])=>{
        regressionApprox(paletteHexToHsl(movedApp[key])[2],paletteHexToHsl(color)[2],.3,`App ${key} lightness changed`);
        regressionApprox(paletteHexToHsl(movedApp[key])[1],paletteHexToHsl(color)[1],1,`App ${key} saturation changed`);
      });
      Object.entries(categories).forEach(([key,color])=>{
        regressionApprox(paletteHexToHsl(movedRoles[key])[2],paletteHexToHsl(color)[2],.3,`Category ${key} lightness changed`);
        regressionApprox(paletteHexToHsl(movedRoles[key])[1],paletteHexToHsl(color)[1],1,`Category ${key} saturation changed`);
      });
      regressionAssert(paletteHueRotateGroup(app,0).accent===app.accent,"Zero hue rotation changed the app palette");
      regressionAssert(paletteHueRotateGroup(categories,0).light1===categories.light1,"Zero hue rotation changed category palette");
      regressionAssert(paletteHueName(285)==="Purple" && paletteHueName(225)==="Blue","Rainbow labels incorrect");
      regressionAssert(JSON.stringify(app)===appBefore && JSON.stringify(categories)===categoryBefore,"Hue preview mutated the saved source colors");
      return "Whole-theme rainbow rotation preserves all role shades and remains a preview until saved";
    }));
    results.push(regressionResult("Independent category palette can be saved to one theme",()=>{
      const ds=regressionDataset();
      ds.settings.appearance={paletteId:"rose",paletteOverrides:{},paletteResetDefaults:{},paletteRoleLabels:{}};
      ds.categories=[{id:"core",name:"Core",paletteRole:"light1",color:"#223344"},{id:"custom",name:"Personal",paletteRole:"light1",color:"#abcdef",customColor:"#abcdef",customColorOverride:true}];
      setSynthetic(ds,false);normalizePaletteSettings(ds);
      const a=ds.settings.appearance,base=paletteSnapshot(MONEY_NEST_PALETTES.rose),appBefore=JSON.stringify(activePalette().app);
      const purpleRole="#7642ad",greenBefore=MONEY_NEST_PALETTES.green.roles.light1;
      a.categoryPalette={mode:"independent",roles:{...base.roles,light1:purpleRole},labels:{light1:"Critical bills"},resetRoles:{...base.roles}};
      const independentBefore=JSON.stringify(a.categoryPalette);
      storeCategoryPaletteOnSelectedTheme(a.categoryPalette.roles,a.categoryPalette.labels);
      regressionAssert(a.paletteOverrides.rose.roles.light1===purpleRole,"Category role was not copied to the selected theme");
      regressionAssert(a.paletteRoleLabels.rose.light1==="Critical bills","Role label was not copied to the theme");
      regressionAssert(JSON.stringify(activePalette().app)===appBefore,"Theme app colors changed during category copy");
      regressionAssert(JSON.stringify(a.categoryPalette)===independentBefore,"Independent palette was changed during copy");
      regressionAssert(ds.categories[1].customColor==="#abcdef","Per-category color override changed");
      a.categoryPalette.mode="follow";
      regressionAssert(effectiveCategoryColor(ds.categories[0])===purpleRole,"Follow did not load selected theme's saved colors");
      a.paletteId="green";
      regressionAssert(effectiveCategoryColor(ds.categories[0])===greenBefore,"Another theme inherited the copied role colors");
      a.paletteId="rose";
      regressionAssert(effectiveCategoryColor(ds.categories[0])===purpleRole,"Saved theme role colors were lost on switching back");
      a.categoryPalette.mode="independent";
      regressionAssert(effectiveCategoryColor(ds.categories[0])===purpleRole,"Returning to Independent changed the saved palette");
      const roundTrip=normalizeData(JSON.parse(JSON.stringify(ds)));
      regressionAssert(roundTrip.settings.appearance.paletteOverrides.rose.roles.light1===purpleRole,"Theme role colors failed a JSON round-trip");
      regressionAssert(roundTrip.settings.appearance.categoryPalette.mode==="independent","Independent setting failed a JSON round-trip");
      return "Theme-specific role colors/labels persist; Follow switches palettes while Independent, app colors, and category overrides stay safe";
    }));
    results.push(regressionResult("Per-theme photo backgrounds preserve categories and safe backup structure",()=>{
      const ds=regressionDataset(), original=data;
      try{
        ds.settings.appearance={paletteId:"rose",paletteOverrides:{},paletteResetDefaults:{}};
        setSynthetic(ds,false);normalizePaletteSettings(ds);
        const first=normalizedThemeBackground({source:"collage",blur:12,overlay:50,panelOpacity:83});
        ds.settings.appearance.themeWallpapers.rose=first;
        ds.settings.appearance.themeWallpapers.blue=normalizedThemeBackground({source:"none",blur:0,overlay:0,panelOpacity:100});
        const roleBefore=JSON.stringify(categoryPaletteRoleColors());
        regressionAssert(themeBackgroundImageUrl(themeBackgroundForId("rose"))===MONEY_NEST_COLLAGE_PATH,"Bundled collage URL not selected");
        regressionAssert(themeBackgroundImageUrl(themeBackgroundForId("blue"))==="","Solid-color theme incorrectly shows an image");
        regressionAssert(themeBackgroundForId("rose").panelOpacity===83,"Opacity not saved per theme");
        regressionAssert(normalizedThemeBackground({source:"upload",imageData:"https://bad.example/test.svg"}).source==="none","Unsafe photo URL accepted");
        regressionAssert(normalizedThemeBackground({source:"collage",blur:999,overlay:-80,panelOpacity:12}).panelOpacity===60,"Opacity not bounded");
        regressionAssert(normalizedThemeBackground({source:"collage",calendarOpacity:12}).calendarOpacity===55 && normalizedThemeBackground({calendarOpacity:999}).calendarOpacity===100,"Calendar opacity not bounded");
        regressionAssert(JSON.stringify(categoryPaletteRoleColors())===roleBefore,"Wallpaper changed category colors");
        const again=JSON.parse(JSON.stringify(ds));
        regressionAssert(again.settings.appearance.themeWallpapers.rose.blur===12,"Background settings missing from JSON backup");
        return "Per-theme image/blur/overlay/opacity persist without touching categories or schema";
      }finally{data=original;}
    }));
    results.push(regressionResult("Category palette decouples theme and hue preserves role shades",()=>{
      const ds=regressionDataset();
      ds.settings.appearance={paletteId:"custom",customPalette:paletteSnapshot(MONEY_NEST_PALETTES.legacy,"Custom")};
      ds.categories=[
        {id:"core",name:"Core",color:"#2837a9",paletteRole:"light1"},
        {id:"support",name:"Support",color:"#6584e2",paletteRole:"light2"},
        {id:"special",name:"Special",color:"#abcdef",paletteRole:"light1",customColor:"#abcdef",customColorOverride:true}
      ];
      setSynthetic(ds,false);
      normalizePaletteSettings(ds);
      const original={light1:"#2837a9",light2:"#6584e2"};
      ds.settings.appearance.customPalette.roles={...ds.settings.appearance.customPalette.roles,...original};
      ds.settings.appearance.categoryPalette={mode:"independent",roles:{...ds.settings.appearance.customPalette.roles},resetRoles:{...ds.settings.appearance.customPalette.roles},labels:{light1:"Core Bills"}};
      const before=effectiveCategoryColor(ds.categories[0]);
      ds.settings.appearance.customPalette.roles.light1="#ff0000";
      ds.settings.appearance.customPalette.app.bg="#000000";
      regressionAssert(effectiveCategoryColor(ds.categories[0])===before,"Independent category changed with app theme");
      regressionAssert(effectiveCategoryColor(ds.categories[2])==="#abcdef","Custom override was overwritten");
      ["light1","light2"].forEach(role=>{
        const src=ds.settings.appearance.categoryPalette.roles[role];
        const rotated=paletteHueRotate(src,75);
        regressionApprox(paletteHexToHsl(rotated)[2],paletteHexToHsl(src)[2],0.3,"Hue rotation changed lightness");
        regressionApprox(paletteHexToHsl(rotated)[1],paletteHexToHsl(src)[1],1,"Hue rotation changed saturation");
      });
      ds.settings.appearance.categoryPalette.mode="follow";
      regressionAssert(effectiveCategoryColor(ds.categories[0])==="#ff0000","Following app did not restore linked category colors");
      ds.settings.appearance.categoryPalette.mode="independent";
      const roundTrip=normalizeData(JSON.parse(JSON.stringify(ds)));
      regressionAssert(roundTrip.settings.appearance.categoryPalette.roles.light1===before,"Separate category palette lost during JSON load");
      return "Independent palette survives theme changes/JSON, custom overrides and hue shades preserved";
    }));

    results.push(regressionResult("Weekly recurrence survives DST",()=>{
      const ds=regressionDataset({
        accounts:[{id:"ty",name:"Ty",owner:"Ty",type:"cash",startingBalance:0}],
        transactions:[{
          id:"weekly-dst",date:"2027-02-10",title:"Weekly",amount:1,type:"expense",status:"planned",
          accountId:"ty",categoryId:"utilities",transferToAccountId:"",
          recurrence:{type:"weekly",interval:1,weekday:3,weekendHandling:"none"},occurrenceOverrides:{},dateOverrides:{}
        }]
      });
      setSynthetic(ds,false);
      const dates=expandedTransactions("2027-03-31").filter(tx=>(tx.originalId||tx.id)==="weekly-dst").map(tx=>tx.date);
      ["2027-03-17","2027-03-24","2027-03-31"].forEach(date=>regressionAssert(dates.includes(date),`Missing ${date}`));
      regressionAssert(daysBetween(parseDate("2027-03-10"),parseDate("2027-03-17"))===7,"Calendar-day difference across DST was not 7");
      return "Mar 17/24/31 all generated";
    }));

    results.push(regressionResult("Credit-card search labels and spending filters exclude payments and reconciliations",()=>{
      const ds=regressionDataset({
        accounts:[{id:"joint",name:"Joint Checking",owner:"Joint",type:"cash",startingBalance:200}],
        debts:[{id:"ty-card",name:"Ty Card",type:"Credit Card",owner:"Ty",balance:100},{id:"mak-card",name:"Mak Card",type:"Credit Card",owner:"Mak",balance:40},{id:"ty-loan",name:"Ty Loan",type:"Loan",owner:"Ty",balance:100}],
        categories:[{id:"food",name:"Food",emoji:"🍔"},{id:"moving",name:"Moving",emoji:"🏠"},{id:"banking",name:"Banking"}],
        transactions:[
          {id:"food",title:"Shell",date:"2026-11-01",amount:35,type:"expense",status:"cleared",accountId:"",debtAccountId:"ty-card",categoryId:"food"},
          {id:"move",title:"Moving Supplies",date:"2026-11-02",amount:100,type:"expense",status:"cleared",accountId:"",debtAccountId:"mak-card",categoryId:"moving"},
          {id:"reconcile",title:"Reconcile",date:"2026-11-02",amount:750,type:"expense",status:"cleared",accountId:"",debtAccountId:"ty-card",categoryId:"banking"},
          {id:"payment",title:"Card payment",date:"2026-11-02",amount:400,type:"transfer",status:"cleared",accountId:"joint",linkedDebtId:"ty-card",categoryId:"credit-card-payment"},
          {id:"future",title:"Future Food",date:"2026-11-03",amount:60,type:"expense",status:"planned",accountId:"",debtAccountId:"ty-card",categoryId:"food"},
          {id:"loan",title:"Loan Spend",date:"2026-11-04",amount:12,type:"expense",status:"cleared",accountId:"",debtAccountId:"ty-loan",categoryId:"food"}
        ]
      });
      setSynthetic(ds,false);
      regressionAssert(transactionFundingLabel(ds.transactions[0]).includes("Ty Card"),"Card funding account incorrectly appears unknown");
      const search=globalSearchMatchingRows(ds.transactions,"Ty Card","","","2026-11-05");
      regressionAssert(search.some(tx=>tx.id==="food"),"Search does not match the card name");
      const all=creditCardPurchaseRows({},"2026-11-05");
      regressionAssert(all.length===2 && all.reduce((sum,tx)=>sum+tx.amount,0)===135,"Card report counted payments, reconciliations, planned purchases, or loans");
      regressionAssert(creditCardPurchaseRows({owner:"Ty",categoryId:"food"},"2026-11-05").length===1,"Ty + Food filtering failed");
      regressionAssert(creditCardPurchaseRows({categoryId:"moving"},"2026-11-05")[0]?.id==="move","Moving category filter failed");
      regressionAssert(creditCardPurchaseRows({from:"2026-11-02",through:"2026-11-02"},"2026-11-05").length===1,"Inclusive date filter failed");
      return "Card name in Search; category/owner/date filters; no payments, planned purchases, loans, Banking or Reconcile";
    }));

    results.push(regressionResult("Monthly due-day offsets post before due, across months and leap years",()=>{
      const ds=regressionDataset({accounts:[{id:"joint",name:"Joint Checking",type:"cash",startingBalance:1000}],transactions:[{
        id:"rent-offset",date:"2026-12-01",title:"Rent",amount:100,type:"expense",status:"planned",accountId:"joint",categoryId:"utilities",
        recurrence:{type:"monthly-due-offset",interval:1,daysBeforeDue:5,weekendHandling:"none"},dateOverrides:{},occurrenceOverrides:{}
      }]});
      setSynthetic(ds,false);
      const entries=expandedTransactions("2027-03-31").filter(tx=>(tx.originalId||tx.id)==="rent-offset");
      const dates=entries.map(tx=>tx.date);
      regressionAssert(JSON.stringify(dates)==='["2026-11-26","2026-12-27","2027-01-27","2027-02-24","2027-03-27"]',`Due-day offset dates wrong: ${dates.join(", ")}`);
      regressionAssert(entries[0]?.originalDate==="2026-12-01","Base due-date anchor not preserved");
      regressionApprox(accountBalance("joint",true,"2026-11-26"),900,0.001,"First early withdrawal missing from balance");
      regressionApprox(accountBalance("joint",true,"2026-12-26"),900,0.001,"Next withdrawal counted too early");
      regressionApprox(accountBalance("joint",true,"2026-12-27"),800,0.001,"December withdrawal missing");
      ds.transactions[0].recurrenceUntil="2027-02-01";invalidateExpandedTransactionsCache();
      regressionAssert(expandedTransactions("2027-06-30").filter(tx=>(tx.originalId||tx.id)==="rent-offset").length===3,"End-due-date constraint ignored");
      const leap={...ds.transactions[0],id:"leap",date:"2028-03-01",recurrenceUntil:"",occurrenceOverrides:{}};
      ds.transactions=[leap];invalidateExpandedTransactionsCache();
      regressionAssert(expandedTransactions("2028-04-30").some(tx=>tx.id==="leap"&&tx.date==="2028-02-25"),"Leap-year February payment not correct");
      return "Dec 1 due → Nov 26 posting; following months, balance, end-date, leap year checked";
    }));

    results.push(regressionResult("Due-day offset honors weekend, overrides, and JSON compatibility",()=>{
      const ds=regressionDataset({accounts:[{id:"joint",name:"Joint",type:"cash",startingBalance:500}],transactions:[{
        id:"autopay",date:"2027-04-01",title:"Autopay",amount:50,type:"expense",status:"planned",accountId:"joint",categoryId:"utilities",
        recurrence:{type:"monthly-due-offset",interval:1,daysBeforeDue:5,weekendHandling:"previous-friday"},
        dateOverrides:{},occurrenceOverrides:{"2027-05-01":{amount:60,status:"cleared"}}
      }]});
      setSynthetic(ds,false);
      const rows=expandedTransactions("2027-06-01").filter(tx=>(tx.originalId||tx.id)==="autopay");
      regressionAssert(rows.some(tx=>tx.date==="2027-03-26" && tx.originalDate==="2027-04-01"),"First posted date not five days before due");
      regressionAssert(rows.some(tx=>tx.date==="2027-04-26" && tx.amount===60 && tx.status==="cleared"),"Cleared monthly occurrence override not applied to effective date");
      const roundTrip=normalizeData(JSON.parse(JSON.stringify(ds)));
      regressionAssert(roundTrip.transactions[0].recurrence.type==="monthly-due-offset" && roundTrip.transactions[0].recurrence.daysBeforeDue===5,"JSON backup lost the relative recurrence parameters");
      const ordinary={...roundTrip.transactions[0],date:"2027-04-01",recurrence:{type:"monthly",interval:1,weekendHandling:"none"},occurrenceOverrides:{}};
      ds.transactions=[ordinary];invalidateExpandedTransactionsCache();
      regressionAssert(expandedTransactions("2027-05-01").map(tx=>tx.date).includes("2027-05-01"),"Old monthly recurrence shifted unexpectedly");
      return "Weekend handling, occurrence edits, JSON, and ordinary monthly compatibility checked";
    }));

    results.push(regressionResult("Planning recurring transfers are two-sided",()=>{
      const ds=regressionDataset({
        planning:true,
        accounts:[
          {id:"ty",name:"Ty Checking",owner:"Ty",type:"cash",startingBalance:0},
          {id:"joint",name:"Joint Checking",owner:"Joint",type:"cash",startingBalance:430.92}
        ],
        transactions:[
          {id:"ty-joint",date:"2027-07-07",title:"Ty to Joint",amount:490,type:"transfer",status:"planned",accountId:"ty",transferToAccountId:"joint",categoryId:"banking",recurrence:{type:"weekly",interval:1,weekday:3,weekendHandling:"none"},occurrenceOverrides:{},dateOverrides:{}},
          {id:"joint-income",date:"2027-07-07",title:"Other inflow",amount:1000,type:"income",status:"planned",accountId:"joint",transferToAccountId:"",categoryId:"income",recurrence:{type:"none",interval:1}},
          {id:"joint-expense",date:"2027-07-07",title:"Other outflow",amount:283,type:"expense",status:"planned",accountId:"joint",transferToAccountId:"",categoryId:"utilities",recurrence:{type:"none",interval:1}},
          {id:"joint-later",date:"2027-07-20",title:"Later outflow",amount:529,type:"expense",status:"planned",accountId:"joint",transferToAccountId:"",categoryId:"utilities",recurrence:{type:"none",interval:1}}
        ]
      });
      setSynthetic(ds,true);
      const jointRows=expandedCashTransactionsForAccount("joint","2027-07-31");
      const transfers=jointRows.filter(tx=>(tx.originalId||tx.id)==="ty-joint");
      const transferDates=transfers.map(tx=>tx.date);
      ["2027-07-07","2027-07-14","2027-07-21","2027-07-28"].forEach(date=>regressionAssert(transferDates.includes(date),`Incoming transfer missing on ${date}`));
      transfers.forEach(tx=>regressionApprox(txEffectOnCash(tx,"joint",true),490,0.001,"Joint transfer effect"));
      transfers.forEach(tx=>regressionApprox(txEffectOnCash(tx,"ty",true),-490,0.001,"Ty transfer effect"));
      const july7=jointRows.filter(tx=>tx.date==="2027-07-07").reduce((sum,tx)=>sum+txEffectOnCash(tx,"joint",true),0);
      regressionApprox(july7,1207,0.001,"July 7 Joint net");
      regressionApprox(accountBalance("joint",true,"2027-07-31"),2578.92,0.001,"July-end Joint balance");
      return "Jul 7 +$1,207; Jul 31 $2,578.92";
    }));

    results.push(regressionResult("Calendar and account cash effects stay in sync",()=>{
      const ds=regressionDataset({
        accounts:[
          {id:"mak",name:"Mak Checking",owner:"Mak",type:"cash",startingBalance:50},
          {id:"joint",name:"Joint Checking",owner:"Joint",type:"cash",startingBalance:100}
        ],
        transactions:[
          {id:"in",date:"2027-01-05",title:"Income",amount:50,type:"income",status:"planned",accountId:"joint",categoryId:"income",transferToAccountId:"",recurrence:{type:"none",interval:1}},
          {id:"expense",date:"2027-01-05",title:"Expense",amount:20,type:"expense",status:"planned",accountId:"joint",categoryId:"utilities",transferToAccountId:"",recurrence:{type:"none",interval:1}},
          {id:"transfer",date:"2027-01-05",title:"Mak to Joint",amount:30,type:"transfer",status:"planned",accountId:"mak",transferToAccountId:"joint",categoryId:"banking",recurrence:{type:"none",interval:1}}
        ]
      });
      setSynthetic(ds,false);
      calendarFilter="joint";
      const rows=cashAccountOccurrences("joint","2027-01-05");
      const calendarRows=calendarDisplayEntries(rows);
      const ledgerDelta=rows.reduce((sum,tx)=>sum+txEffectOnCash(tx,"joint",true),0);
      const calendarDelta=calendarRows.reduce((sum,tx)=>sum+Number(tx.calendarCashEffect||0),0);
      regressionApprox(ledgerDelta,60,0.001,"Joint ledger delta");
      regressionApprox(calendarDelta,ledgerDelta,0.001,"Calendar/ledger effect mismatch");
      regressionApprox(accountBalance("joint",true,"2027-01-05"),160,0.001,"Joint projected balance");
      regressionAssert(calendarRows.length===3,`Expected 3 Joint calendar rows, got ${calendarRows.length}`);
      return "Calendar +$60 matches account projection; ending $160";
    }));

    results.push(regressionResult("Canonical recurrence cadence covers monthly/yearly/nth patterns",()=>{
      const ds=regressionDataset({
        accounts:[{id:"joint",name:"Joint",owner:"Joint",type:"cash",startingBalance:0}],
        transactions:[
          {id:"month-end",date:"2027-01-31",title:"Month end",amount:1,type:"expense",status:"planned",accountId:"joint",categoryId:"utilities",recurrence:{type:"monthly",interval:1,weekendHandling:"none"},occurrenceOverrides:{},dateOverrides:{}},
          {id:"yearly",date:"2027-02-15",title:"Yearly",amount:1,type:"expense",status:"planned",accountId:"joint",categoryId:"utilities",recurrence:{type:"yearly",interval:1,weekendHandling:"none"},occurrenceOverrides:{},dateOverrides:{}},
          {id:"nth",date:"2027-01-12",title:"Second Tuesday",amount:1,type:"expense",status:"planned",accountId:"joint",categoryId:"utilities",recurrence:{type:"nth-weekday",interval:1,weekday:2,ordinal:2,weekendHandling:"none"},occurrenceOverrides:{},dateOverrides:{}}
        ]
      });
      setSynthetic(ds,false);
      const throughMarch=expandedTransactions("2027-03-31");
      const monthDates=throughMarch.filter(tx=>(tx.originalId||tx.id)==="month-end").map(tx=>tx.date);
      const nthDates=throughMarch.filter(tx=>(tx.originalId||tx.id)==="nth").map(tx=>tx.date);
      const yearlyDates=expandedTransactions("2028-02-15").filter(tx=>(tx.originalId||tx.id)==="yearly").map(tx=>tx.date);
      regressionAssert(JSON.stringify(monthDates)==='["2027-01-31","2027-02-28","2027-03-31"]',`Monthly dates drifted: ${monthDates.join(", ")}`);
      regressionAssert(JSON.stringify(nthDates)==='["2027-01-12","2027-02-09","2027-03-09"]',`Nth-weekday dates drifted: ${nthDates.join(", ")}`);
      regressionAssert(JSON.stringify(yearlyDates)==='["2027-02-15","2028-02-15"]',`Yearly dates drifted: ${yearlyDates.join(", ")}`);
      return "31st fallback + yearly + second-Tuesday cadence agree";
    }));

    results.push(regressionResult("Recurrence materializer shares weekend/override/delete behavior",()=>{
      const ds=regressionDataset({
        accounts:[{id:"joint",name:"Joint",owner:"Joint",type:"cash",startingBalance:0}],
        transactions:[
          {id:"moved",date:"2027-01-31",title:"Moved",amount:1,type:"expense",status:"planned",accountId:"joint",categoryId:"utilities",recurrence:{type:"monthly",interval:1,weekendHandling:"previous-friday"},occurrenceOverrides:{"2027-02-28":{deleted:true}},dateOverrides:{"2027-03-31":"2027-03-30"}},
          {id:"lookahead",date:"2027-01-01",title:"Look ahead",amount:1,type:"expense",status:"planned",accountId:"joint",categoryId:"utilities",recurrence:{type:"monthly",interval:1,weekendHandling:"none"},occurrenceOverrides:{},dateOverrides:{"2027-04-01":"2027-03-30"}}
        ]
      });
      setSynthetic(ds,false);
      const rows=expandedTransactions("2027-03-31");
      const moved=rows.filter(tx=>(tx.originalId||tx.id)==="moved").map(tx=>`${tx.originalDate}:${tx.date}`);
      regressionAssert(moved.includes("2027-01-31:2027-01-29"),`Weekend move missing: ${moved.join(", ")}`);
      regressionAssert(!moved.some(value=>value.startsWith("2027-02-28:")),`Deleted Feb occurrence leaked: ${moved.join(", ")}`);
      regressionAssert(moved.includes("2027-03-31:2027-03-30"),`Date override missing: ${moved.join(", ")}`);
      const early=rows.find(tx=>(tx.originalId||tx.id)==="lookahead"&&tx.originalDate==="2027-04-01");
      regressionAssert(early?.date==="2027-03-30",`Moved-earlier look-ahead missing: ${early?.date||"not found"}`);
      return "Weekend move + delete + date override + moved-earlier look-ahead agree";
    }));

    results.push(regressionResult("Recurring end dates stop future occurrences",()=>{
      const ds=regressionDataset({
        accounts:[{id:"joint",name:"Joint",owner:"Joint",type:"cash",startingBalance:0}],
        transactions:[{id:"finite",date:"2027-07-07",title:"Finite",amount:10,type:"expense",status:"planned",accountId:"joint",categoryId:"utilities",transferToAccountId:"",recurrence:{type:"weekly",interval:1,weekday:3,weekendHandling:"none"},recurrenceUntil:"2027-07-14",occurrenceOverrides:{},dateOverrides:{}}]
      });
      setSynthetic(ds,false);
      const dates=expandedTransactions("2027-07-31").filter(tx=>(tx.originalId||tx.id)==="finite").map(tx=>tx.date);
      regressionAssert(JSON.stringify(dates)==='["2027-07-07","2027-07-14"]',`Unexpected occurrences: ${dates.join(", ")}`);
      return "Stops after Jul 14";
    }));

    results.push(regressionResult("Planning paychecks use current scenario profile",()=>{
      const profile={enabled:true,mode:"pay-period-weekdays",hourlyRate:26,hoursPerWorkday:8,deductionPercent:19.5,fixedDeduction:0};
      const ds=regressionDataset({
        planning:true,
        accounts:[{id:"mak",name:"Mak Checking",owner:"Mak",type:"cash",startingBalance:0}],
        paycheckProfiles:{Mak:profile},
        transactions:[{
          id:"mak-pay",date:"2027-01-07",title:"Mak Paycheck",amount:999,type:"paycheck",status:"planned",accountId:"mak",categoryId:"income",
          autoPaycheck:true,autoMakPaycheck:true,autoPaycheckInfo:{hourlyRate:24,amount:999},
          recurrence:{type:"monthly",interval:1,weekendHandling:"previous-friday"},
          occurrenceOverrides:{"2027-02-07":{date:"2027-02-05",title:"Mak Paycheck",amount:1234,type:"paycheck",status:"cleared",accountId:"mak",categoryId:"income",autoPaycheck:false,autoMakPaycheck:false}},
          dateOverrides:{}
        }]
      });
      setSynthetic(ds,true);
      const jan=expandedTransactions("2027-01-07").find(tx=>(tx.originalId||tx.id)==="mak-pay"&&tx.date==="2027-01-07");
      const expected=estimatePaycheckFromProfile("Mak",profile,"2027-01-07","");
      regressionAssert(!!jan,"January paycheck missing");
      regressionApprox(jan.amount,expected.amount,0.001,"Scenario paycheck amount");
      regressionAssert(Number(jan.autoPaycheckInfo?.hourlyRate)===26,"Stale hourly rate was reused");
      const feb=expandedTransactions("2027-02-28").find(tx=>(tx.originalId||tx.id)==="mak-pay"&&tx.status==="cleared"&&Number(tx.amount)===1234);
      regressionAssert(!!feb,"Cleared paycheck override was recalculated instead of preserved");
      return `Uses $26/hr profile; cleared override preserved`;
    }));

    results.push(regressionResult("BNPL without schedule keeps saved remaining balance",()=>{
      const ds=regressionDataset({
        debts:[{id:"bnpl",name:"Amazon",type:"Buy Now, Pay Later",startingBalance:207.30,balance:197.16,statementBalance:207.30}],
        transactions:[]
      });
      setSynthetic(ds,false);
      regressionApprox(bnplRemainingBalance("bnpl"),197.16,0.001,"BNPL remaining balance fallback");
      regressionApprox(bnplOriginalPurchaseAmount("bnpl"),207.30,0.001,"BNPL original purchase amount");
      return "Remaining $197.16; original $207.30";
    }));

    results.push(regressionResult("Expanded-occurrence cache reuses work and invalidates safely",()=>{
      const ds=regressionDataset({
        accounts:[{id:"joint",name:"Joint",owner:"Joint",type:"cash",startingBalance:0}],
        transactions:[{id:"cache-weekly",date:"2027-01-06",title:"Weekly",amount:10,type:"expense",status:"planned",accountId:"joint",categoryId:"utilities",recurrence:{type:"weekly",interval:1,weekday:3,weekendHandling:"none"},occurrenceOverrides:{},dateOverrides:{}}]
      });
      setSynthetic(ds,false);
      const startHits=expandedTransactionsCacheStats.hits;
      const first=expandedTransactions("2027-01-31");
      const missesAfterFirst=expandedTransactionsCacheStats.misses;
      const second=expandedTransactions("2027-01-31");
      regressionAssert(expandedTransactionsCacheStats.hits===startHits+1,"Second identical expansion did not hit cache");
      regressionAssert(expandedTransactionsCacheStats.misses===missesAfterFirst,"Second identical expansion unexpectedly recomputed");
      regressionAssert(first!==second,"Cached callers received the same mutable array instance");
      regressionAssert(JSON.stringify(first)===JSON.stringify(second),"Cached expansion changed occurrence content");
      ds.transactions[0].amount=25;
      invalidateExpandedTransactionsCache();
      const refreshed=expandedTransactions("2027-01-31");
      regressionAssert(refreshed.every(tx=>Number(tx.amount)===25),"Cache served stale rows after invalidation");
      return "Repeated horizons reuse expansion; invalidation refreshes edited amounts";
    }));

    results.push(regressionResult("Debt archive preserves history and active-view isolation",()=>{
      const ds=regressionDataset({
        debts:[{id:"old-card",name:"Old Card",company:"Test",owner:"Mak",type:"Credit Card",startingBalance:0,balance:0,statementBalance:0,limit:500}],
        transactions:[
          {id:"old-charge",date:"2026-01-01",title:"Old charge",amount:25,type:"expense",status:"cleared",accountId:"",debtAccountId:"old-card",categoryId:"utilities",recurrence:{type:"none",interval:1}},
          {id:"old-payment",date:"2026-01-02",title:"Old payment",amount:25,type:"transfer",status:"cleared",accountId:"",linkedDebtId:"old-card",categoryId:"banking",recurrence:{type:"none",interval:1}}
        ]
      });
      setSynthetic(ds,false);
      regressionAssert(activeDebts().length===1,"Debt was not active before archive");
      regressionAssert(setDebtArchivedState("old-card",true)===true,"Archive mutation failed");
      regressionAssert(!!debtById("old-card"),"Archived debt record disappeared");
      regressionAssert(activeDebts().length===0,"Archived debt remained in active debt list");
      regressionAssert(archivedDebts().length===1,"Archived debt was not discoverable for restore");
      regressionAssert(ds.transactions.every(tx=>tx.linkedDebtId==="old-card" || tx.debtAccountId==="old-card"),"Historical debt references were rewritten");
      const normalized=normalizeData(JSON.parse(JSON.stringify(ds)));
      regressionAssert(normalized.debts.find(d=>d.id==="old-card")?.archived===true,"Archive flag was lost during normalization");
      setDebtArchivedState("old-card",false);
      regressionAssert(activeDebts().some(d=>d.id==="old-card"),"Restored debt did not return to active list");
      return "Archive keeps record + transaction links; restore returns it to active views";
    }));

    results.push(regressionResult("Archived BNPL stays visibly restorable",()=>{
      const ds=regressionDataset({
        debts:[{id:"bnpl-archive",name:"Amazon",company:"Klarna",owner:"Mak",type:"Buy Now, Pay Later",startingBalance:207.30,balance:197.16,statementBalance:207.30,minDue:65.72}],
        transactions:[]
      });
      setSynthetic(ds,false);
      debtOpenState.archivedDebtsOpen=false;
      regressionAssert(setDebtArchivedState("bnpl-archive",true)===true,"BNPL archive mutation failed");
      regressionAssert(debtOpenState.archivedDebtsOpen===true,"Archive section did not auto-open after archive");
      const html=archivedDebtSectionHTML(orderedDebts(archivedDebts()));
      regressionAssert(/<details[^>]*\sopen(?:\s|>)/.test(html),"Archived section markup was not open");
      regressionAssert(html.includes("Amazon"),"Archived BNPL card was missing from archive markup");
      regressionAssert(html.includes("Restore"),"Archived BNPL did not expose a Restore action");
      regressionAssert(html.includes('data-archived-debt-id="bnpl-archive"'),"Archived BNPL card identifier was missing");
      setDebtArchivedState("bnpl-archive",false);
      regressionAssert(activeDebts().some(d=>d.id==="bnpl-archive"),"Restored BNPL did not return to active debts");
      return "Archive auto-opens with Amazon + Restore; restore returns BNPL active";
    }));

    results.push(regressionResult("Quick-action delete removes only the clicked recurring occurrence",()=>{
      const ds=regressionDataset({
        accounts:[{id:"joint",name:"Joint",owner:"Joint",type:"cash",startingBalance:0}],
        transactions:[{
          id:"quick-delete",date:"2027-01-06",title:"Weekly bill",amount:10,type:"expense",status:"planned",
          accountId:"joint",categoryId:"utilities",transferToAccountId:"",
          recurrence:{type:"weekly",interval:1,weekday:3,weekendHandling:"none"},occurrenceOverrides:{},dateOverrides:{}
        }]
      });
      setSynthetic(ds,false);
      const clicked={originalDate:"2027-01-20",occurrenceDate:"2027-01-20"};
      contextTxId="quick-delete";
      contextTxMeta={...clicked};
      const capturedId=contextTxId;
      const capturedMeta={...contextTxMeta};
      hideTxContextMenu();
      const base=data.transactions.find(tx=>tx.id===capturedId);
      deleteTransactionWithScope(capturedId,"one",transactionDeleteMeta(base,capturedMeta));
      invalidateExpandedTransactionsCache();
      const dates=expandedTransactions("2027-01-31")
        .filter(tx=>(tx.originalId||tx.id)==="quick-delete")
        .map(tx=>tx.date);
      regressionAssert(dates.includes("2027-01-13"),"Previous weekly occurrence was removed");
      regressionAssert(!dates.includes("2027-01-20"),"Clicked Jan 20 occurrence was not removed");
      regressionAssert(dates.includes("2027-01-27"),"Future weekly occurrence was removed");
      regressionAssert(ds.transactions[0].occurrenceOverrides?.["2027-01-20"]?.deleted===true,"Clicked occurrence did not receive a deleted override");
      regressionAssert(!ds.transactions[0].occurrenceOverrides?.["2027-01-06"]?.deleted,"Series anchor was deleted instead of the clicked occurrence");
      return "Jan 20 removed; Jan 13/27 preserved after context menu closes";
    }));

    results.push(regressionResult("Template intelligence quiets one-use learning without mutating money data",()=>{
      const ds=regressionDataset({
        accounts:[{id:"cash",name:"Cash",owner:"Mak",type:"cash",startingBalance:100}],
        transactions:[
          {id:"r1",date:"2027-01-01",title:"Rare Shop",amount:10,type:"expense",status:"cleared",accountId:"cash",categoryId:"utilities",recurrence:{type:"none",interval:1}},
          {id:"p1",date:"2027-01-02",title:"Repeat Shop",amount:12,type:"expense",status:"cleared",accountId:"cash",categoryId:"utilities",recurrence:{type:"none",interval:1}},
          {id:"p2",date:"2027-01-03",title:"Repeat Shop",amount:13,type:"expense",status:"cleared",accountId:"cash",categoryId:"utilities",recurrence:{type:"none",interval:1}},
          {id:"j1",date:"2027-01-04",title:"1",amount:5,type:"expense",status:"cleared",accountId:"cash",categoryId:"utilities",recurrence:{type:"none",interval:1}},
          {id:"m1",date:"2027-01-05",title:"Manual Shop",amount:7,type:"expense",status:"cleared",accountId:"cash",categoryId:"utilities",recurrence:{type:"none",interval:1}}
        ]
      });
      ds.settings.transactionTemplates=[
        normalizeTransactionTemplate({id:"rare",title:"Rare Shop",categoryId:"utilities",source:"auto",fields:{...AUTO_TEMPLATE_FIELDS},isDefault:true},{legacySafe:false}),
        normalizeTransactionTemplate({id:"repeat",title:"Repeat Shop",categoryId:"utilities",source:"auto",fields:{...AUTO_TEMPLATE_FIELDS},isDefault:true},{legacySafe:false}),
        normalizeTransactionTemplate({id:"junk",title:"1",categoryId:"utilities",source:"auto",fields:{...AUTO_TEMPLATE_FIELDS},isDefault:true},{legacySafe:false}),
        normalizeTransactionTemplate({id:"manual",title:"Manual Shop",categoryId:"utilities",source:"manual",fields:{...AUTO_TEMPLATE_FIELDS},isDefault:true},{legacySafe:false}),
        normalizeTransactionTemplate({id:"archived",title:"Old Shop",categoryId:"utilities",source:"auto",archived:true,fields:{...AUTO_TEMPLATE_FIELDS},isDefault:false},{legacySafe:false})
      ];
      setSynthetic(ds,false);
      const moneyBefore=JSON.stringify(ds.transactions);
      regressionAssert(templateLearnedState(ds.settings.transactionTemplates.find(t=>t.id==="rare")).state==="dormant","One-use learned template was not dormant");
      regressionAssert(templateLearnedState(ds.settings.transactionTemplates.find(t=>t.id==="repeat")).state==="useful","Repeated learned template was not useful");
      regressionAssert(templateLearnedState(ds.settings.transactionTemplates.find(t=>t.id==="junk")).state==="junk","Numeric learned title was not marked junk candidate");
      regressionAssert(!templateSuggestionEligible(ds.settings.transactionTemplates.find(t=>t.id==="rare"),"Ra"),"Dormant learned template leaked into partial suggestions");
      regressionAssert(templateSuggestionEligible(ds.settings.transactionTemplates.find(t=>t.id==="rare"),"Rare Shop"),"Dormant learned template was unavailable on exact repeat");
      regressionAssert(templateSuggestionEligible(ds.settings.transactionTemplates.find(t=>t.id==="repeat"),"Rep"),"Useful repeated template was hidden from partial suggestions");
      regressionAssert(!templateSuggestionEligible(ds.settings.transactionTemplates.find(t=>t.id==="junk"),"1"),"Junk candidate leaked into normal suggestions");
      regressionAssert(templateSuggestionEligible(ds.settings.transactionTemplates.find(t=>t.id==="manual"),"Man"),"Manual template was quieted unexpectedly");
      rememberTransactionTemplate({id:"new-old",date:"2027-01-06",title:"Old Shop",amount:9,type:"expense",status:"cleared",accountId:"cash",categoryId:"utilities",spendingBucketId:"",recurrence:{type:"none",interval:1}});
      regressionAssert(ds.settings.transactionTemplates.find(t=>t.id==="archived")?.archived===true,"Archived learned template was silently reactivated");
      regressionAssert(JSON.stringify(ds.transactions)===moneyBefore,"Template intelligence mutated saved transactions");
      return "Useful repeated stays prominent; one-use exact-only; junk hidden; archived stays archived";
    }));

    results.push(regressionResult("Learned templates ignore buckets and collapse old bucket variants",()=>{
      const ds=regressionDataset({accounts:[{id:"cash",name:"Cash",owner:"Mak",type:"cash",startingBalance:50}]});
      const legacyFields={...AUTO_TEMPLATE_FIELDS,spendingBucketId:true};
      ds.settings.transactionTemplates=[
        normalizeTransactionTemplate({id:"legacy-shared",title:"Shell",categoryId:"utilities",spendingBucketId:"",source:"auto",fields:legacyFields},{legacySafe:false}),
        normalizeTransactionTemplate({id:"legacy-ty",title:"Shell",categoryId:"utilities",spendingBucketId:"ty-spending",source:"auto",fields:legacyFields},{legacySafe:false}),
        normalizeTransactionTemplate({id:"manual-ty",title:"Shell",categoryId:"utilities",spendingBucketId:"ty-spending",source:"manual",fields:{...legacyFields}},{legacySafe:false})
      ];
      setSynthetic(ds,false);
      const originalTx=JSON.stringify(ds.transactions);
      const storedCount=ds.settings.transactionTemplates.length;
      const tx={title:"Shell",amount:23,type:"expense",status:"cleared",accountId:"cash",categoryId:"utilities",spendingBucketId:"mak-spending",recurrence:{type:"none",interval:1}};
      const learned=cleanTemplateFromTx(tx);
      regressionAssert(!learned.fields.spendingBucketId && !learned.spendingBucketId,"Learned shortcut captured the bucket");
      rememberTransactionTemplate(tx);
      regressionAssert(ds.settings.transactionTemplates.length===storedCount,"Saving with another bucket created an extra shortcut");
      const suggestions=matchingTransactionTemplateFamilies("Shell").flatMap(f=>f.templates);
      regressionAssert(suggestions.filter(t=>t.source==="auto").length===1,"Old learned bucket variants all appeared as options");
      regressionAssert(suggestions.some(t=>t.id==="manual-ty"),"Explicit manually bucketed variant was hidden");
      regressionAssert(JSON.stringify(ds.transactions)===originalTx,"Template consolidation mutated money transactions");
      return "One learned option regardless of spending bucket; custom bucket shortcut preserved";
    }));

    results.push(regressionResult("Budget exclusions prevent personal-bucket overlap",()=>{
      const ds=regressionDataset({
        accounts:[{id:"joint",name:"Joint",owner:"Joint",type:"cash",startingBalance:100}],
        transactions:[
          {id:"ty-food",date:"2027-01-05",title:"McDonald's",amount:10,type:"expense",status:"cleared",accountId:"joint",categoryId:"food",spendingBucketId:"ty-spending",recurrence:{type:"none",interval:1}},
          {id:"ty-shopping",date:"2027-01-06",title:"Game",amount:20,type:"expense",status:"cleared",accountId:"joint",categoryId:"shopping",spendingBucketId:"ty-spending",recurrence:{type:"none",interval:1}},
          {id:"shared-food",date:"2027-01-07",title:"DoorDash",amount:30,type:"expense",status:"cleared",accountId:"joint",categoryId:"food",spendingBucketId:"",recurrence:{type:"none",interval:1}}
        ]
      });
      ds.categories.push(
        {id:"food",name:"Food",emoji:"🍔",color:"#888"},
        {id:"shopping",name:"Shopping",emoji:"🛍️",color:"#888"},
        {id:"ty-spending",name:"Ty Spending",emoji:"🎱",color:"#888"}
      );
      ds.budgets=[
        {id:"personal",name:"Ty Spending",accountScope:"all",accountId:"",accountIds:[],categoryId:"",categoryIds:[],excludedCategoryIds:["food"],spendingBucketId:"ty-spending",amount:200,amountMethod:"fixed",period:"monthly"},
        {id:"food-budget",name:"Ty Food",accountScope:"all",accountId:"",accountIds:[],categoryId:"food",categoryIds:["food"],excludedCategoryIds:[],spendingBucketId:"ty-spending",amount:100,amountMethod:"fixed",period:"monthly"},
        {id:"shared-food-budget",name:"Shared Food",accountScope:"all",accountId:"",accountIds:[],categoryId:"food",categoryIds:["food"],excludedCategoryIds:[],spendingBucketId:"",amount:100,amountMethod:"fixed",period:"monthly"}
      ];
      setSynthetic(ds,false);
      const personal=ds.budgets[0], foodBudget=ds.budgets[1], sharedFoodBudget=ds.budgets[2];
      const foodTx=ds.transactions[0], shoppingTx=ds.transactions[1], sharedFoodTx=ds.transactions[2];
      regressionAssert(!txMatchesBudgetDefinition(foodTx,personal),"Food in Ty Spending still matched the budget that excludes Food");
      regressionAssert(txMatchesBudgetDefinition(foodTx,foodBudget),"Food in Ty Spending did not match the dedicated Ty Food budget");
      regressionAssert(txMatchesBudgetDefinition(shoppingTx,personal),"Non-Food Ty Spending purchase was incorrectly excluded");
      regressionAssert(!txMatchesBudgetDefinition(shoppingTx,foodBudget),"Non-Food Ty Spending purchase leaked into Ty Food");
      regressionAssert(!txMatchesBudgetDefinition(sharedFoodTx,foodBudget),"Shared Food without Ty Spending bucket leaked into Ty Food");
      regressionAssert(txMatchesBudgetDefinition(sharedFoodTx,sharedFoodBudget),"Not-bucket-specific Food did not match the shared Food budget");
      regressionAssert(!txMatchesBudgetDefinition(foodTx,sharedFoodBudget),"Ty-bucket Food leaked into the not-bucket-specific shared Food budget");
      const range=budgetMonthRange("2027-01");
      regressionApprox(budgetActualSpent(personal,range),20,0.001,"Ty Spending exclusion total");
      regressionApprox(budgetActualSpent(foodBudget,range),10,0.001,"Ty Food total");
      const roundTrip=normalizeData(JSON.parse(JSON.stringify(ds)));
      regressionAssert(roundTrip.budgets.find(b=>b.id==="personal")?.excludedCategoryIds?.includes("food"),"Budget exclusions were lost during JSON normalization");
      return "Food routes to Ty Food; other Ty-bucket purchases stay in Ty Spending";
    }));

    results.push(regressionResult("Primary local save wins over undo history under quota pressure",()=>{
      const store=new Map([[STORAGE_KEY,"old-data"],[CHANGE_HISTORY_KEY,"large-undo-history"]]);
      const fakeStorage={
        get length(){ return store.size; },
        key(index){ return [...store.keys()][index] ?? null; },
        getItem(key){ return store.has(key) ? store.get(key) : null; },
        setItem(key,value){
          if(key===STORAGE_KEY && store.has(CHANGE_HISTORY_KEY)){
            const err=new Error("quota exceeded by undo history"); err.name="QuotaExceededError"; throw err;
          }
          store.set(key,String(value));
        },
        removeItem(key){ store.delete(key); }
      };
      const result=persistPrimaryDataRaw("new-primary-data",{storage:fakeStorage,trackSession:false});
      regressionAssert(result.recovered===true,"Quota recovery path did not report recovery");
      regressionAssert(fakeStorage.getItem(STORAGE_KEY)==="new-primary-data","Primary finance data was not persisted after recovery");
      regressionAssert(fakeStorage.getItem(CHANGE_HISTORY_KEY)===null,"Undo history was not released before retrying the primary save");
      return "Quota retry drops undo history, verifies primary finance blob";
    }));

    results.push(regressionResult("Advanced JSON round-trip preserves archive, recurrence, templates, and planning",()=>{
      const raw=regressionDataset({
        accounts:[{id:"joint",name:"Joint",owner:"Joint",type:"cash",startingBalance:100}],
        debts:[{id:"old-card",name:"Old Card",type:"credit",balance:0,archived:true,archivedAt:"2027-01-02T00:00:00.000Z"}],
        transactions:[{id:"series",date:"2027-01-31",title:"Series",amount:20,type:"expense",status:"planned",accountId:"joint",categoryId:"utilities",linkedDebtId:"old-card",recurrence:{type:"monthly",interval:1,weekendHandling:"previous-friday"},recurrenceUntil:"2027-06-30",dateOverrides:{"2027-02-28":"2027-02-26"},occurrenceOverrides:{"2027-03-31":{amount:25,status:"cleared"}}}]
      });
      raw.settings.transactionTemplates=[normalizeTransactionTemplate({id:"manual-template",title:"Series",categoryId:"utilities",source:"manual",archived:false,fields:{...AUTO_TEMPLATE_FIELDS}},{legacySafe:false})];
      raw.settings.planningScenarios=[{id:"plan-advanced",name:"Advanced Plan",snapshotDate:"2027-04-01",sourceAccountIds:["joint"],dataset:regressionDataset({planning:true,accounts:[{id:"joint",name:"Joint",owner:"Joint",type:"cash",startingBalance:80}],transactions:[{id:"plan-only",date:"2027-04-01",title:"Plan only",amount:9,type:"expense",status:"planned",accountId:"joint",categoryId:"utilities",recurrence:{type:"none",interval:1}}]})}];
      const roundTrip=normalizeData(JSON.parse(JSON.stringify(raw)));
      const debt=roundTrip.debts.find(d=>d.id==="old-card");
      const tx=roundTrip.transactions.find(t=>t.id==="series");
      regressionAssert(debt?.archived===true && !!debt?.archivedAt,"Archived debt metadata was lost");
      regressionAssert(tx?.recurrenceUntil==="2027-06-30","Recurrence end date was lost");
      regressionAssert(tx?.dateOverrides?.["2027-02-28"]==="2027-02-26","Date override was lost");
      regressionAssert(Number(tx?.occurrenceOverrides?.["2027-03-31"]?.amount)===25,"Occurrence override was lost");
      regressionAssert(roundTrip.settings.transactionTemplates.some(t=>t.id==="manual-template"),"Manual template was lost");
      regressionAssert(roundTrip.settings.planningScenarios.some(p=>p.id==="plan-advanced"&&p.dataset?.transactions?.some(t=>t.id==="plan-only")),"Planning dataset was lost");
      return "Archive + recurrence overrides + template + planning dataset survive normalization";
    }));

    results.push(regressionResult("Bills next occurrence matches canonical recurrence expansion",()=>{
      const start=todayISO();
      const nextWeek=toISO(addDays(parseDate(start),7));
      const through=toISO(addDays(parseDate(start),15));
      const ds=regressionDataset({
        accounts:[{id:"joint",name:"Joint",owner:"Joint",type:"cash",startingBalance:0}],
        transactions:[{id:"bill-parity",date:start,title:"Parity Bill",amount:15,type:"expense",status:"planned",accountId:"joint",categoryId:"utilities",recurrence:{type:"weekly",interval:1,weekday:parseDate(start).getDay(),weekendHandling:"none"},occurrenceOverrides:{[start]:{deleted:true}},dateOverrides:{}}]
      });
      setSynthetic(ds,false);
      const tx=ds.transactions[0];
      const bill=billOccurrenceInfo(tx);
      const expanded=expandedTransactions(through).filter(row=>(row.originalId||row.id)==="bill-parity"&&row.date>=start).sort((a,b)=>a.date.localeCompare(b.date));
      regressionAssert(expanded[0]?.date===nextWeek,`Canonical expansion expected ${nextWeek}, got ${expanded[0]?.date||"none"}`);
      regressionAssert(bill.date===expanded[0].date,`Bills next date ${bill.date} disagreed with expansion ${expanded[0].date}`);
      regressionAssert(bill.originalDate===nextWeek,"Bills helper did not advance past the deleted occurrence");
      return `Deleted today; both Bills + expansion advance to ${nextWeek}`;
    }));

    results.push(regressionResult("Cloud payload stays rooted in real data during Planning Mode",()=>{
      const real=regressionDataset({
        accounts:[{id:"joint",name:"Joint",owner:"Joint",type:"cash",startingBalance:100}],
        transactions:[{id:"real-only",date:"2027-01-01",title:"Real",amount:1,type:"income",status:"cleared",accountId:"joint",categoryId:"income",recurrence:{type:"none",interval:1}}]
      });
      const plan=regressionDataset({planning:true,accounts:[{id:"joint",name:"Joint",owner:"Joint",type:"cash",startingBalance:90}],transactions:[{id:"plan-only",date:"2027-02-01",title:"Plan",amount:5,type:"expense",status:"planned",accountId:"joint",categoryId:"utilities",recurrence:{type:"none",interval:1}}]});
      real.settings.planningScenarios=[{id:"self-test",name:"Self test",snapshotDate:"2027-02-01",sourceAccountIds:["joint"],dataset:plan}];
      rootData=real; data=plan; calendarMode="planning"; planningScenarioId="self-test";
      const payload=cloudPayload();
      regressionAssert(payload.transactions.some(tx=>tx.id==="real-only"),"Cloud payload lost real transactions while Planning Mode was active");
      regressionAssert(!payload.transactions.some(tx=>tx.id==="plan-only"),"Planning sandbox replaced the root cloud transaction list");
      regressionAssert(payload.settings?.planningScenarios?.some(p=>p.id==="self-test"&&p.dataset?.transactions?.some(tx=>tx.id==="plan-only")),"Planning scenario was not included inside the root cloud backup");
      payload.transactions[0].amount=999;
      regressionAssert(real.transactions[0].amount===1,"Cloud payload was not a defensive clone");
      return "Real root stays primary; planning sandbox remains nested and cloned";
    }));

    results.push(regressionResult("Recent Changes byte cap prevents snapshot multiplication",()=>{
      const big="x".repeat(700000);
      const history=[1,2,3,4,5].map(i=>({id:`h${i}`,at:`2027-01-0${i}T00:00:00.000Z`,label:`Change ${i}`,before:big,details:{kind:"test"}}));
      const compacted=compactChangeHistoryForStorage(history);
      const bytes=storageTextBytes(JSON.stringify(compacted));
      regressionAssert(bytes<=CHANGE_HISTORY_MAX_BYTES,`Compacted history exceeded byte budget: ${bytes}`);
      regressionAssert(compacted[0]?.before===big,"Newest full undo snapshot was not preserved");
      regressionAssert(compacted.slice(1).every(item=>item.storageLimited && !item.before),"Older oversized snapshots did not become breadcrumbs");
      regressionAssert(compacted.length===5,"Visible Recent Changes breadcrumbs were unexpectedly lost");
      return `Newest undo kept; history capped at ${formatDataSize(bytes)}`;
    }));

    results.push(regressionResult("Legacy debt-link cleanup preserves cash history",()=>{
      const ds=regressionDataset({
        accounts:[{id:"joint",name:"Joint",owner:"Joint",type:"cash",startingBalance:100}],
        debts:[],
        transactions:[{id:"old-payment",date:"2027-01-05",title:"Old BNPL payment",amount:25,type:"transfer",status:"cleared",accountId:"joint",linkedDebtId:"deleted-debt",categoryId:"klarna",recurrence:{type:"none",interval:1}}]
      });
      setSynthetic(ds,false);
      const tx=ds.transactions[0];
      const beforeEffect=cashAccountPerspective(tx,"joint").effect;
      const result=resolveHistoricalDebtLinksInDataset(ds);
      const afterEffect=cashAccountPerspective(tx,"joint").effect;
      regressionAssert(result.links===1 && result.transactions===1,"Expected one legacy debt link to resolve");
      regressionAssert(tx.linkedDebtId==="","Dead active linkedDebtId was not cleared");
      regressionAssert(tx.legacyDebtRefs?.some(ref=>ref.field==="linkedDebtId"&&ref.debtId==="deleted-debt"),"Original removed debt ID was not preserved as legacy metadata");
      regressionApprox(beforeEffect,-25,0.001,"Pre-cleanup cash effect");
      regressionApprox(afterEffect,beforeEffect,0.001,"Cash effect changed during legacy cleanup");
      regressionAssert(maintenanceDataScan().historicalDebtLinks.length===0,"Resolved legacy link still appeared as unresolved Maintenance debt history");
      const roundTrip=normalizeData(JSON.parse(JSON.stringify(ds)));
      const roundTripTx=roundTrip.transactions.find(item=>item.id==="old-payment");
      regressionAssert(roundTripTx?.legacyDebtRefs?.some(ref=>ref.field==="linkedDebtId"&&ref.debtId==="deleted-debt"),"Legacy debt metadata was lost during JSON normalization");
      return "Dead pointer cleared; removed ID preserved; cash effect unchanged";
    }));

    results.push(regressionResult("Ledger range and repeat-end helpers stay bounded and series-wide",()=>{
      const ds=regressionDataset({
        accounts:[{id:"joint",name:"Joint",owner:"Joint",type:"cash",startingBalance:0}],
        transactions:[{id:"repeat",date:"2027-01-07",title:"Repeat",amount:10,type:"expense",status:"planned",accountId:"joint",categoryId:"utilities",recurrence:{type:"monthly",interval:1,weekendHandling:"none"},recurrenceUntil:"",occurrenceOverrides:{},dateOverrides:{}}]
      });
      setSynthetic(ds,false);
      const source=ds.transactions[0];
      regressionAssert(recurrenceSeriesStatusText(source)==="Repeats forever","Open-ended series label was wrong");
      transactionFilters={...transactionFilters,dateRange:"custom",customStart:"2027-01-01",customEnd:"2027-08-31"};
      regressionAssert(ledgerProjectionEndISO()==="2027-08-31","Custom ledger range did not extend the projection horizon");
      regressionAssert(setRecurringSeriesEndDate(source,"2027-04-07"),"Series-wide end-date helper rejected a valid end date");
      regressionAssert(/Repeats until/.test(recurrenceSeriesStatusText(source)),"Finite series label was missing");
      const rows=expandedTransactions("2027-04-30").filter(tx=>(tx.originalId||tx.id)==="repeat");
      const tails=recurringSeriesTailKeys(rows);
      regressionAssert(rows.filter(tx=>isRecurringTailRow(tx,tails)).length===1,"Ledger did not identify exactly one farthest shown occurrence");
      regressionAssert(rows.some(tx=>tx.date==="2027-04-07"),"Series end date did not preserve the final valid occurrence");
      regressionAssert(!rows.some(tx=>tx.date>"2027-04-07"),"Series generated past recurrenceUntil");
      return "One visible tail is labeled; recurrence stops at the series-wide end date";
    }));

    results.push(regressionResult("Budget set-asides carry allowance across months",()=>{
      const ds=regressionDataset({
        accounts:[{id:"mak",name:"Mak Checking",owner:"Mak",type:"cash",startingBalance:500}],
        transactions:[
          {id:"reserve",date:"2027-09-23",title:"Set Aside",amount:80,type:"expense",status:"cleared",accountId:"mak",categoryId:"banking",spendingBucketId:"mak-spending",recurrence:{type:"none",interval:1}},
          {id:"release",date:"2027-10-08",title:"Had Set Aside",amount:80,type:"income",status:"cleared",accountId:"mak",categoryId:"banking",spendingBucketId:"mak-spending",recurrence:{type:"none",interval:1}},
          {id:"hair",date:"2027-10-09",title:"Hair deposit",amount:160,type:"expense",status:"cleared",accountId:"mak",categoryId:"beauty",spendingBucketId:"mak-spending",recurrence:{type:"none",interval:1}}
        ]
      });
      ds.categories.push(
        {id:"beauty",name:"Beauty",emoji:"💄",color:"#888"},
        {id:"mak-spending",name:"Mak Spending",emoji:"🎀",color:"#888"}
      );
      ds.budgets=[{id:"mak-budget",name:"Mak Spending",accountScope:"all",accountId:"",accountIds:[],categoryId:"",categoryIds:[],excludedCategoryIds:[],spendingBucketId:"mak-spending",amount:200,amountMethod:"fixed",period:"monthly"}];
      setSynthetic(ds,false);
      const budget=ds.budgets[0];
      regressionApprox(budgetActualSpent(budget,budgetMonthRange("2027-09")),80,0.001,"September set-aside budget use");
      regressionApprox(budgetActualSpent(budget,budgetMonthRange("2027-10")),80,0.001,"October net budget use");
      const october=budgetActualActivity(budget,budgetMonthRange("2027-10"));
      regressionApprox(october.grossSpent,160,0.001,"October actual hair spending");
      regressionApprox(october.reserveAdjustment,-80,0.001,"October prior set-aside credit");
      const review=budgetReviewStats("2027-10",[]);
      regressionApprox(review.totalSpent,160,0.001,"Spending analysis should stay gross");
      regressionApprox(review.totalIncome,0,0.001,"Set-aside release should not inflate income analysis");
      return "Sep reserves $80; Oct $160 hair minus $80 prior set-aside = $80 budget use";
    }));

    results.push(regressionResult("Dashboard preserves explicit autopay for non-card debts",()=>{
      const ds=regressionDataset({
        accounts:[{id:"mak",name:"Mak Checking",owner:"Mak",type:"cash",startingBalance:500}],
        debts:[{id:"medical",name:"Medical Plan",type:"Medical",owner:"Mak",startingBalance:500,balance:500,minDue:50,totalMonthlyPayment:50,dueDate:"2027-01-10",paymentStatus:"autopay"}],
        transactions:[{id:"medical-pay",date:"2027-01-10",title:"Medical Plan",amount:50,type:"transfer",status:"planned",accountId:"mak",categoryId:"utilities",linkedDebtId:"medical",transferToAccountId:"",recurrence:{type:"monthly",interval:1,weekendHandling:"none"},occurrenceOverrides:{},dateOverrides:{}}]
      });
      setSynthetic(ds,false);
      const debt=ds.debts[0];
      const badge=dashboardDebtPaymentBadgeInfo(debt,"2027-01-10");
      regressionAssert(!!badge.paymentTx,"Synthetic medical payment occurrence was not found");
      regressionAssert(badge.status==="autopay",`Expected Autopay status, got ${badge.status}`);
      regressionAssert(badge.label==="Autopay",`Expected Autopay label, got ${badge.label}`);
      regressionAssert(badge.paymentTx.status==="planned","Underlying future payment should remain planned");
      return "Medical Autopay stays Autopay while its future transfer remains planned";
    }));

    results.push(regressionResult("Contribution-goal budgets reward exceeding the target",()=>{
      const ds=regressionDataset({
        accounts:[
          {id:"checking",name:"Checking",owner:"Mak",type:"cash",startingBalance:500},
          {id:"savings",name:"Savings",owner:"Joint",type:"savings",startingBalance:0}
        ],
        transactions:[
          {id:"jan-save",date:"2027-01-10",title:"Save",amount:80,type:"transfer",status:"cleared",accountId:"checking",transferToAccountId:"savings",categoryId:"savings",recurrence:{type:"none",interval:1}},
          {id:"feb-save",date:"2027-02-10",title:"Save",amount:130,type:"transfer",status:"cleared",accountId:"checking",transferToAccountId:"savings",categoryId:"savings",recurrence:{type:"none",interval:1}}
        ]
      });
      ds.categories.push({id:"savings",name:"Savings",emoji:"🏠",color:"#888"});
      ds.budgets=[{id:"save-goal",name:"Savings",accountScope:"all",accountId:"",accountIds:[],categoryId:"savings",categoryIds:["savings"],excludedCategoryIds:[],spendingBucketId:"",amount:100,amountMethod:"fixed",targetDirection:"min",period:"monthly"}];
      setSynthetic(ds,false);
      const budget=ds.budgets[0];
      const january=budgetPerformanceEvaluation(budgetActualSpent(budget,budgetMonthRange("2027-01")),100,budget);
      const february=budgetPerformanceEvaluation(budgetActualSpent(budget,budgetMonthRange("2027-02")),100,budget);
      regressionAssert(january.state==="bad" && january.label===`${money(20)} short`,`Expected January to be $20 short, got ${january.label}`);
      regressionAssert(february.state==="good" && february.label===`${money(30)} extra`,`Expected February to be $30 extra, got ${february.label}`);
      const janStats=budgetPerformanceStats("2027-01");
      const febStats=budgetPerformanceStats("2027-02");
      regressionAssert(janStats.needsAttentionCount===1,"Under-funded contribution goal did not need attention");
      regressionAssert(febStats.needsAttentionCount===0,"Exceeded contribution goal was incorrectly flagged");
      const roundTrip=normalizeData(JSON.parse(JSON.stringify(ds)));
      regressionAssert(roundTrip.budgets[0]?.targetDirection==="min","Contribution-goal direction was lost during JSON normalization");
      const legacyRaw=regressionDataset();
      legacyRaw.budgets=[{id:"legacy",name:"Legacy",accountScope:"all",categoryId:"savings",categoryIds:["savings"],amount:100,amountMethod:"fixed"}];
      const legacy=normalizeData(legacyRaw);
      regressionAssert(legacy.budgets[0]?.targetDirection==="max","Legacy budget did not default to stay-under behavior");
      return "Jan $20 short is bad; Feb $30 extra is good; legacy budgets stay normal";
    }));

    results.push(regressionResult("Net-saved budgets count deposits minus withdrawals",()=>{
      const ds=regressionDataset({
        accounts:[
          {id:"mak",name:"Mak Checking",owner:"Mak",type:"cash",startingBalance:500},
          {id:"ty",name:"Ty Checking",owner:"Ty",type:"cash",startingBalance:500},
          {id:"joint",name:"Joint Checking",owner:"Joint",type:"cash",startingBalance:500},
          {id:"savings",name:"Savings",owner:"Joint",type:"cash",startingBalance:1000}
        ],
        transactions:[
          {id:"mak-save",date:"2027-03-05",title:"Mak to Savings",amount:325,type:"transfer",status:"cleared",accountId:"mak",transferToAccountId:"savings",categoryId:"savings",recurrence:{type:"none",interval:1}},
          {id:"ty-save",date:"2027-03-12",title:"Ty to Savings",amount:200,type:"transfer",status:"cleared",accountId:"ty",transferToAccountId:"savings",categoryId:"savings",recurrence:{type:"none",interval:1}},
          {id:"withdraw",date:"2027-03-20",title:"Savings to Joint",amount:175,type:"transfer",status:"cleared",accountId:"savings",transferToAccountId:"joint",categoryId:"banking",recurrence:{type:"none",interval:1}},
          {id:"interest",date:"2027-03-31",title:"Savings interest",amount:5,type:"income",status:"cleared",accountId:"savings",categoryId:"income",recurrence:{type:"none",interval:1}},
          {id:"planned",date:"2027-03-28",title:"Future withdrawal",amount:50,type:"transfer",status:"planned",accountId:"savings",transferToAccountId:"mak",categoryId:"savings",recurrence:{type:"none",interval:1}}
        ]
      });
      ds.budgets=[{id:"net",name:"Household Net Savings",measurement:"net-saved",savingsAccountId:"savings",accountScope:"all",accountId:"",accountIds:[],categoryId:"",categoryIds:[],excludedCategoryIds:[],spendingBucketId:"",amount:400,amountMethod:"fixed",targetDirection:"min",period:"monthly"}];
      setSynthetic(ds,false);
      const budget=ds.budgets[0];
      const activity=budgetActualActivity(budget,budgetMonthRange("2027-03"));
      regressionApprox(activity.deposits,530,0.001,"Net-saved deposits");
      regressionApprox(activity.withdrawals,175,0.001,"Net-saved withdrawals");
      regressionApprox(activity.used,355,0.001,"Net-saved result");
      regressionAssert(activity.transactions.length===4,"Planned savings activity should not count toward net saved");
      const evaluation=budgetPerformanceEvaluation(activity.used,400,budget);
      regressionAssert(evaluation.state==="bad" && evaluation.label===`${money(45)} short`,`Expected $45 short, got ${evaluation.label}`);
      const stats=budgetPerformanceStats("2027-03");
      regressionAssert(stats.trackingTargetCount===1,"Net-saved goal was not marked as a tracking target");
      regressionApprox(stats.totalBudgeted,0,0.001,"Net-saved goal should not double-count the assigned budget total");
      const roundTrip=normalizeData(JSON.parse(JSON.stringify(ds)));
      regressionAssert(roundTrip.budgets[0]?.measurement==="net-saved","Net-saved measurement was lost during normalization");
      regressionAssert(roundTrip.budgets[0]?.savingsAccountId==="savings","Net-saved account was lost during normalization");
      regressionAssert(roundTrip.budgets[0]?.targetDirection==="min","Net-saved budget did not remain reach-at-least");
      const legacy=normalizeData({...regressionDataset(),budgets:[{id:"legacy",name:"Legacy",categoryId:"utilities",categoryIds:["utilities"],amount:100}]});
      regressionAssert(legacy.budgets[0]?.measurement==="activity","Legacy budget did not default to normal transaction measurement");
      return "$530 in − $175 out = $355 net saved; planned activity excluded";
    }));

    results.push(regressionResult("Unbudgeted excludes activity already tracked by Net saved",()=>{
      const ds=regressionDataset({
        accounts:[
          {id:"joint",name:"Joint Checking",owner:"Joint",type:"cash",startingBalance:500},
          {id:"savings",name:"Savings",owner:"Joint",type:"cash",startingBalance:1000}
        ],
        transactions:[
          {id:"deposit",date:"2027-04-05",title:"Joint to Savings",amount:100,type:"transfer",status:"cleared",accountId:"joint",transferToAccountId:"savings",categoryId:"savings",recurrence:{type:"none",interval:1}},
          {id:"withdraw",date:"2027-04-10",title:"Savings to Joint",amount:200,type:"transfer",status:"cleared",accountId:"savings",transferToAccountId:"joint",categoryId:"savings",recurrence:{type:"none",interval:1}},
          {id:"cash",date:"2027-04-12",title:"Cash Withdrawal",amount:40,type:"expense",status:"cleared",accountId:"joint",categoryId:"atm",recurrence:{type:"none",interval:1}}
        ]
      });
      ds.categories.push({id:"savings",name:"Savings",emoji:"🏠",color:"#888"},{id:"atm",name:"ATM",emoji:"🏧",color:"#888"});
      ds.budgets=[{id:"net",name:"Net Savings",measurement:"net-saved",savingsAccountId:"savings",accountScope:"single",accountId:"savings",accountIds:["savings"],categoryId:"",categoryIds:[],excludedCategoryIds:[],spendingBucketId:"",amount:100,amountMethod:"fixed",targetDirection:"min",period:"monthly"}];
      setSynthetic(ds,false);
      const review=budgetReviewStats("2027-04",[]);
      regressionApprox(review.unbudgetedSpent,40,0.001,"Unbudgeted total should contain only the ATM expense");
      regressionAssert(review.unbudgetedTransactions.length===1 && review.unbudgetedTransactions[0].id==="cash","Unbudgeted drill-down did not isolate the unmatched expense");
      regressionAssert(review.netSavedExcludedTransactions.length===2,"Net-saved deposit/withdrawal were not excluded from unbudgeted activity");
      return "$100 deposit and $200 withdrawal stay in Net saved; only $40 ATM remains unbudgeted";
    }));

    results.push(regressionResult("Needs Review ignores ended recurring rules and explains live findings",()=>{
      const today=todayISO();
      const oldDate=toISO(addDays(parseDate(today),-200));
      const inactive={id:"old-espn",date:oldDate,title:"Old ESPN",amount:35,type:"expense",status:"planned",accountId:"joint",categoryId:"utilities",recurrenceUntil:toISO(addDays(parseDate(today),-145)),recurrence:{type:"monthly",interval:1,weekendHandling:"none"},occurrenceOverrides:{},dateOverrides:{}};
      const active={id:"untracked-series",date:oldDate,title:"Untracked bill",amount:12,type:"expense",status:"planned",accountId:"joint",categoryId:"utilities",recurrence:{type:"monthly",interval:1,weekendHandling:"none"},occurrenceOverrides:{},dateOverrides:{}};
      setSynthetic(regressionDataset({accounts:[{id:"joint",name:"Joint Checking",type:"cash",owner:"Joint",startingBalance:100}],transactions:[inactive,active]}),false);
      regressionAssert(billOccurrenceStatus(inactive)==="ended","Synthetic old bill should be ended");
      const stale=healthScan().stale;
      regressionAssert(!stale.some(tx=>tx.id==="old-espn"),"Ended historic series incorrectly reported stale");
      regressionAssert(stale.some(tx=>tx.id==="untracked-series"),"Active rule with no cleared activity should be reviewed");
      const item=collectNeedsReview().find(item=>item.kind==="stale"&&item.id==="untracked-series");
      regressionAssert(item?.action?.includes("openBillDetails") && !!item.next && !!item.why,"Stale warning does not direct user to Bills with guidance");
      regressionAssert(reviewFindingExplanationHTML(item).includes("Suggested next step"),"Review card lost its visible suggested fix");
      return "Old ended recurring rule excluded; active stale rule shows reason and resolution path";
    }));

    results.push(regressionResult("Reviewed Bills history doesn't masquerade as an open finding",()=>{
      const active={id:"reviewed-series",date:"2026-01-01",title:"Reviewed bill",amount:10,type:"expense",status:"planned",accountId:"joint",categoryId:"utilities",recurrence:{type:"monthly",interval:1,weekendHandling:"none"},occurrenceOverrides:{},dateOverrides:{}};
      const ds=regressionDataset({accounts:[{id:"joint",name:"Joint Checking",type:"cash",owner:"Joint",startingBalance:100}],transactions:[active]});
      ds.settings.recurringHealthReviews={"reviewed-series":{"amount-drift":{reviewedAt:"2026-09-01T12:00:00Z",acceptedAmount:12}}};
      setSynthetic(ds,false);
      const row={...active,billInfo:{status:"planned"},recurringHealth:{needsReview:false,findings:[]}};
      const healthEl=document.getElementById("billHealthSummary"),historyEl=document.getElementById("billReviewedHistoryTools");
      regressionAssert(!!healthEl&&!!historyEl,"Bills history controls missing from HTML");
      renderBillHealthSummary([row],[]);
      regressionAssert(!healthEl.textContent.includes("reviewed")&&!healthEl.textContent.includes("Restore"),"Historical acknowledgement still looks like an active status");
      regressionAssert(historyEl.textContent.includes("1 previously reviewed")&&historyEl.textContent.includes("Restore"),"Advanced tools did not preserve restoration of acknowledged warning");
      regressionAssert(recurringHealthReviewedCount([row])===1,"Warning acknowledgement was altered instead of just moved");
      return "Healthy summary stays clean; acknowledgement and recovery remain in advanced tools";
    }));

    results.push(regressionResult("Savings and HSA account types show goals and preserve transfers",()=>{
      const ds=regressionDataset({
        accounts:[
          {id:"mak",name:"Mak Checking",owner:"Mak",type:"cash",startingBalance:500,paycheckAccount:true},
          {id:"hsa",name:"Fidelity HSA",owner:"Mak",type:"cash",startingBalance:0,goalName:"Minimum",goalAmount:5000},
          {id:"new-hsa",name:"Medical fund",owner:"Mak",type:"hsa",startingBalance:0,goalName:"Medical",goalAmount:5000},
          {id:"new-savings",name:"Rainy Day",owner:"Mak",type:"savings",startingBalance:0,goalName:"Rainy day",goalAmount:300}
        ],
        transactions:[{id:"contribution",date:"2024-02-01",title:"HSA Contribution",amount:100,type:"transfer",status:"cleared",accountId:"mak",transferToAccountId:"hsa",categoryId:"banking",recurrence:{type:"none",interval:1}}]
      });
      setSynthetic(ds,false);
      regressionAssert(accountKind(ds.accounts[1])==="hsa","Legacy Fidelity HSA account did not infer HSA type");
      regressionAssert(accountKind(ds.accounts[2])==="hsa","Explicit HSA type was lost");
      regressionAssert(accountKind(ds.accounts[3])==="savings","Explicit Savings type was lost");
      regressionAssert(!isSavingsAccount(ds.accounts[0]),"Checking was classified as savings");
      regressionAssert(isSavingsAccount(ds.accounts[1])&&isSavingsAccount(ds.accounts[2])&&isSavingsAccount(ds.accounts[3]),"Reserved accounts should be recognized");
      regressionApprox(accountBalance("mak",false,todayISO()),400,0.001,"Checking balance after HSA deposit");
      regressionApprox(accountBalance("hsa",false,todayISO()),100,0.001,"HSA balance after deposit");
      regressionApprox(savingsGoalRemaining(ds.accounts[1]),4900,0.001,"HSA goal remaining");
      regressionAssert(savingsGoalProgress(ds.accounts[1])===2,"HSA goal percentage should be 2%");
      regressionAssert(safeToSpend(ds.accounts[1]).amount===null,"HSA must not show checking safe-to-spend");
      regressionAssert(mobileAccountSnapshot(ds.accounts[1]).secondary==="2% of goal","Mobile Home did not report HSA goal progress");
      const roundTrip=normalizeData(JSON.parse(JSON.stringify(ds)));
      regressionAssert(roundTrip.accounts.find(a=>a.id==="new-hsa")?.type==="hsa","JSON round trip lost explicit HSA type");
      regressionAssert(roundTrip.accounts.find(a=>a.id==="hsa")?.goalAmount===5000,"JSON round trip lost legacy HSA goal");
      return "Legacy HSA recognized; $100 transfer moves between accounts; $5,000 goal displays";
    }));

    results.push(regressionResult("Combined cash offsets internal transfers, excludes HSA and stays separate from checking",()=>{
      const ds=regressionDataset({
        accounts:[
          {id:"mak",name:"Mak Checking",type:"cash",owner:"Mak",startingBalance:1000},
          {id:"joint",name:"Joint Checking",type:"cash",owner:"Joint",startingBalance:300},
          {id:"savings",name:"Savings",type:"savings",owner:"Joint",startingBalance:500},
          {id:"hsa",name:"Fidelity HSA",type:"hsa",owner:"Mak",startingBalance:200}
        ],
        transactions:[
          {id:"int-1",date:"2027-01-10",title:"Mak to Joint",type:"transfer",amount:100,status:"planned",accountId:"mak",transferToAccountId:"joint",categoryId:"banking"},
          {id:"int-2",date:"2027-01-10",title:"Joint to Savings",type:"transfer",amount:200,status:"planned",accountId:"joint",transferToAccountId:"savings",categoryId:"banking"},
          {id:"out",date:"2027-01-10",title:"HSA deposit",type:"transfer",amount:50,status:"planned",accountId:"mak",transferToAccountId:"hsa",categoryId:"banking"},
          {id:"move",date:"2027-01-10",title:"Moving expense",type:"expense",amount:400,status:"planned",accountId:"joint",categoryId:"unassigned"},
          {id:"income",date:"2027-01-10",title:"Bonus",type:"income",amount:100,status:"planned",accountId:"mak",categoryId:"income"}
        ]
      });
      setSynthetic(ds,false);calendarFilter="combined";
      regressionAssert(calendarAccountIdsForFilter().join(",")==="mak,joint,savings","Combined cash account membership incorrect");
      regressionApprox(calendarBalanceForFilter(true,"2027-01-31"),1450,0.001,"Combined projected cash after moving expenses");
      regressionApprox(calendarBalanceForFilter(false,"2027-01-31"),1800,0.001,"Combined cleared cash should ignore planned payments");
      regressionApprox(accountBalance("joint",true,"2027-01-31"),-200,0.001,"Joint alone should be short even if household cash is sufficient");
      const rows=calendarDisplayEntries(expandedTransactions("2027-01-31"));
      regressionAssert(rows.length===3 && !rows.some(tx=>tx.id.startsWith("int-")),"Internal group transfers should be net-zero and hidden");
      regressionApprox(rows.reduce((sum,tx)=>sum+tx.calendarCashEffect,0),-350,0.001,"Combined transaction delta");
      regressionAssert(calendarViewLabel().includes("Combined cash"),"Combined cash label should be explicit");
      return "Combined cash $1,450; Joint -$200; internal transfers cancel and HSA remains excluded";
    }));

    results.push(regressionResult("Live planning mirrors real changes but keeps scenario-only edits and deletions",()=>{
      const joint={id:"joint",name:"Joint Checking",owner:"Joint",type:"cash",startingBalance:1000};
      const utility={id:"storage",date:"2026-12-01",title:"Storage",amount:50,type:"expense",status:"planned",accountId:"joint",categoryId:"utilities",recurrence:{type:"monthly",interval:1}};
      const expense={id:"once",date:"2027-01-16",title:"Groceries",amount:20,type:"expense",status:"planned",accountId:"joint",categoryId:"utilities",recurrence:{type:"none",interval:1}};
      const real=regressionDataset({accounts:[joint],transactions:[utility,expense]});
      setSynthetic(real,false);
      const meta={id:"live",name:"After Move",snapshotDate:"2027-01-01"};
      const seed=real.transactions.filter(tx=>transactionTouchesPlanningAccounts(tx,new Set(["joint"]))
        && (planningSeriesStillActive(tx,meta.snapshotDate) || (!isRecurring(tx) && tx.date>=meta.snapshotDate)))
        .map(tx=>clonePlanningTransaction(tx,new Set(["joint"])));
      const plan={...meta,sourceAccountIds:["joint"],syncMode:"live",overriddenSourceIds:[],excludedSourceIds:[],
        dataset:normalizePlanningScenarioDataset({accounts:[{...joint}],transactions:seed},meta,real)};
      plan.mirrorBaseline=Object.fromEntries(plan.dataset.transactions.map(tx=>[tx.id,planningTransactionFingerprint(tx)]));
      real.settings.planningScenarios=[plan];
      data=plan.dataset;calendarMode="planning";planningScenarioId="live";
      // Deliberately delete January and every later monthly Storage occurrence.
      deleteTransactionWithScope("storage","future",{originalDate:"2027-01-01",occurrenceDate:"2027-01-01"});
      plan.dataset.transactions.push({id:"plan-only",date:"2027-01-10",title:"New house expense",amount:42,type:"expense",status:"planned",accountId:"joint",categoryId:"utilities",recurrence:{type:"none",interval:1}});
      captureLivePlanningChanges(plan);
      regressionAssert(plan.overriddenSourceIds.includes("storage"),"Future-only deletion wasn't recorded as a planning override");
      real.transactions.push({id:"new-real",date:"2027-01-25",title:"Real payment",amount:12,type:"expense",status:"planned",accountId:"joint",categoryId:"utilities",recurrence:{type:"none",interval:1}});
      real.transactions.find(tx=>tx.id==="once").amount=27;
      real.transactions.find(tx=>tx.id==="storage").amount=65;
      refreshLivePlanningScenario(plan,real);
      regressionAssert(plan.dataset.transactions.find(tx=>tx.id==="new-real")?.amount===12,"New real expense missing from the plan");
      regressionAssert(plan.dataset.transactions.find(tx=>tx.id==="once")?.amount===27,"Untouched real expense didn't update in the plan");
      regressionAssert(plan.dataset.transactions.find(tx=>tx.id==="storage")?.recurrenceUntil==="2026-12-31","Deleted future storage series was resurrected");
      regressionAssert(plan.dataset.transactions.some(tx=>tx.id==="plan-only"),"Planning-only expense was overwritten");
      // A deleted entire real-sourced transaction stays absent despite new edits
      // on the real side. This also tests refreshing repeatedly.
      deleteTransactionWithScope("new-real","all");
      captureLivePlanningChanges(plan);
      regressionAssert(plan.excludedSourceIds.includes("new-real"),"Deleted real-sourced transaction lacked a tombstone");
      real.transactions.find(tx=>tx.id==="new-real").amount=99;
      refreshLivePlanningScenario(plan,real);
      regressionAssert(!plan.dataset.transactions.some(tx=>tx.id==="new-real"),"Deleted plan transaction was restored by the real mirror");
      regressionAssert(plan.dataset.transactions.find(tx=>tx.id==="storage")?.recurrenceUntil==="2026-12-31","Recurring future deletion disappeared on repeated refresh");
      const normalized=normalizeData(JSON.parse(JSON.stringify(real))).settings.planningScenarios[0];
      regressionAssert(normalized.syncMode==="live" && normalized.excludedSourceIds.includes("new-real") && normalized.overriddenSourceIds.includes("storage"),"Plan-specific exceptions did not survive JSON/cloud normalization");
      const legacy={...plan,syncMode:"snapshot",dataset:{transactions:[{id:"legacy-unchanged"}]}};
      refreshLivePlanningScenario(legacy,real);
      regressionAssert(legacy.dataset.transactions[0]?.id==="legacy-unchanged","Legacy snapshot was silently converted to live-linked");
      return "New and edited real payments appear; recurring deletion, one-off deletion and plan-only expenses persist across refresh and JSON";
    }));

    results.push(regressionResult("What-if move date hides recurring bills reversibly without freezing live mirroring",()=>{
      const joint={id:"joint",name:"Joint Checking",owner:"Joint",type:"cash",startingBalance:1500};
      const storage={id:"storage-live",date:"2026-11-01",title:"Storage",amount:85,type:"expense",status:"planned",accountId:"joint",categoryId:"utilities",recurrence:{type:"monthly",interval:1,weekendHandling:"none"},occurrenceOverrides:{},dateOverrides:{}};
      const leesa={id:"leesa-live",date:"2026-12-31",title:"Leesa",amount:460,type:"expense",status:"planned",accountId:"joint",categoryId:"utilities",recurrence:{type:"monthly",interval:1,weekendHandling:"previous-friday"},occurrenceOverrides:{},dateOverrides:{}};
      const real=regressionDataset({accounts:[joint],transactions:[storage,leesa]});
      setSynthetic(real,false);
      const meta={id:"move-test",name:"Moving",snapshotDate:"2026-11-01"};
      const selected=new Set(["joint"]);
      const cloned=mirroredPlanningTransactions(real,{...meta,sourceAccountIds:[...selected]});
      const plan={...meta,sourceAccountIds:[...selected],syncMode:"live",mirrorBaseline:Object.fromEntries(cloned.map(tx=>[tx.id,planningTransactionFingerprint(tx)])),overriddenSourceIds:[],excludedSourceIds:[],hypotheticalMoveDate:"2027-01-30",endOnMoveSeriesIds:["storage-live","leesa-live"],dataset:normalizePlanningScenarioDataset({accounts:[{...joint}],transactions:cloned},meta,real)};
      real.settings.planningScenarios=[plan];
      data=plan.dataset;rootData=real;calendarMode="planning";planningScenarioId=plan.id;
      const visible=()=>expandedTransactions("2027-03-31").filter(tx=>tx.title==="Storage"||tx.title==="Leesa");
      const first=visible();
      regressionAssert(first.some(tx=>tx.title==="Storage"&&tx.date==="2027-01-01") && !first.some(tx=>tx.title==="Storage"&&tx.date==="2027-02-01"),"Storage was not cut off on the move date");
      regressionAssert(first.some(tx=>tx.title==="Leesa"&&tx.date==="2027-01-29"),"A Leesa payment actually due BEFORE the move was incorrectly hidden");
      regressionAssert(!first.some(tx=>tx.title==="Leesa"&&tx.date.startsWith("2027-02")),"Leesa wasn't stopped after the move");
      plan.hypotheticalMoveDate="2027-03-15";invalidateExpandedTransactionsCache();
      const later=visible();
      regressionAssert(later.some(tx=>tx.title==="Storage"&&tx.date==="2027-02-01")&&later.some(tx=>tx.title==="Leesa"&&tx.date.startsWith("2027-02")),"Moving later did not restore earlier bills");
      const savedMove=plan.hypotheticalMoveDate;
      // Real-world edits still mirror even when a recurring series is selected
      // for hypothetical cutoff; this must not set overriddenSourceIds.
      real.transactions.find(tx=>tx.id==="storage-live").amount=99;
      refreshLivePlanningScenario(plan,real);
      regressionAssert(!plan.overriddenSourceIds.includes("storage-live") && plan.dataset.transactions.find(tx=>tx.id==="storage-live")?.amount===99,"Hypothetical cutoff froze the live-linked real bill");
      plan.hypotheticalMoveDate="2027-01-01";invalidateExpandedTransactionsCache();
      regressionAssert(!visible().some(tx=>tx.title==="Storage"&&tx.date==="2027-01-01"),"Moved-earlier scenario still counted Storage after moving");
      plan.endOnMoveSeriesIds=[];invalidateExpandedTransactionsCache();
      regressionAssert(visible().some(tx=>tx.title==="Storage"&&tx.date==="2027-02-01"),"Unchecking the plan-only rule did not restore Storage");
      plan.endOnMoveSeriesIds=["storage-live"];
      plan.hypotheticalMoveDate="";invalidateExpandedTransactionsCache();
      regressionAssert(visible().some(tx=>tx.title==="Storage"&&tx.date==="2027-02-01"),"Clearing move date did not restore Storage");
      plan.hypotheticalMoveDate=savedMove;
      const normalized=normalizeData(JSON.parse(JSON.stringify(real))).settings.planningScenarios[0];
      regressionAssert(normalized.hypotheticalMoveDate===savedMove && normalized.endOnMoveSeriesIds.includes("storage-live"),"Move assumptions didn't survive JSON/Supabase normalization");
      data=real;calendarMode="real";invalidateExpandedTransactionsCache();
      regressionAssert(expandedTransactions("2027-03-31").some(tx=>tx.title==="Storage"&&tx.date==="2027-03-01"),"Real recurring Storage was modified by what-if move rules");
      return "Move date can shift or clear; selected recurring bills return, live real edits still sync, JSON preserves rules, real finances unchanged";
    }));

    results.push(regressionResult("Moving cost schedule shifts plan-only dates reversibly and leaves live real bills intact",()=>{
      const joint={id:"joint",name:"Joint Checking",owner:"Joint",type:"cash",startingBalance:7500};
      const storage={id:"storage-real",date:"2026-11-01",title:"Storage",amount:85,type:"expense",status:"planned",accountId:"joint",categoryId:"utilities",recurrence:{type:"monthly",interval:1}};
      const root=regressionDataset({accounts:[joint],transactions:[storage]});
      setSynthetic(root,false);
      const meta={id:"moving-rules",name:"Moving",snapshotDate:"2026-11-01"};
      const selected=new Set(["joint"]);
      const inherited=mirroredPlanningTransactions(root,{...meta,sourceAccountIds:[...selected]});
      const newExpenses=[
        {id:"app-fee",date:"2026-12-28",title:"Application Fees",amount:300,type:"expense",status:"planned",accountId:"joint",categoryId:"unassigned",notes:"fees noted",recurrence:{type:"none",interval:1}},
        {id:"first-rent",date:"2027-01-11",title:"First Months Rent",amount:1620,type:"expense",status:"planned",accountId:"joint",categoryId:"unassigned",notes:"rent noted",recurrence:{type:"none",interval:1}},
        {id:"rent",date:"2027-03-01",title:"Rent",amount:1620,type:"expense",status:"planned",accountId:"joint",categoryId:"unassigned",notes:"monthly noted",recurrence:{type:"monthly",interval:1}}
      ];
      const plan={...meta,sourceAccountIds:["joint"],syncMode:"live",mirrorBaseline:Object.fromEntries(inherited.map(tx=>[tx.id,planningTransactionFingerprint(tx)])),overriddenSourceIds:[],excludedSourceIds:[],hypotheticalMoveDate:"",endOnMoveSeriesIds:["storage-real"],dataset:normalizePlanningScenarioDataset({accounts:[{...joint}],transactions:[...inherited,...newExpenses]},meta,root)};
      root.settings.planningScenarios=[plan];rootData=root;data=plan.dataset;calendarMode="planning";planningScenarioId=plan.id;
      const rules={
        "app-fee":{anchor:"application",offsetDays:0,originalDate:"2026-12-28"},
        "first-rent":{anchor:"move",offsetDays:0,originalDate:"2027-01-11"},
        "rent":{anchor:"month-after-move",offsetDays:0,originalDate:"2027-03-01"}
      };
      plan.hypotheticalApplicationDate="2026-11-12";
      plan.moveDateMode="next-month";
      plan.hypotheticalMoveDate=planningFirstOfFollowingMonth(plan.hypotheticalApplicationDate);
      applyPlanningMovingCostRules(plan,{},rules,plan.hypotheticalApplicationDate,plan.hypotheticalMoveDate);
      regressionAssert(plan.dataset.transactions.find(tx=>tx.id==="app-fee").date==="2026-11-12" && plan.dataset.transactions.find(tx=>tx.id==="first-rent").date==="2026-12-01" && plan.dataset.transactions.find(tx=>tx.id==="rent").date==="2027-01-01", "Move costs didn't follow application and next-month moving dates");
      regressionAssert(expandedTransactions("2027-02-01").filter(tx=>tx.title==="Rent").some(tx=>tx.date==="2027-02-01"),"New monthly rent didn't repeat after moving");
      regressionAssert(!expandedTransactions("2027-02-01").some(tx=>tx.title==="Storage" && tx.date==="2027-01-01"),"Storage wasn't suppressed by coordinated move date");
      const before=plan.dataset.transactions.find(tx=>tx.id==="first-rent");
      regressionAssert(before.amount===1620 && before.notes==="rent noted","Rescheduling changed amount or notes");
      plan.hypotheticalApplicationDate="2027-01-12";
      plan.hypotheticalMoveDate=planningFirstOfFollowingMonth(plan.hypotheticalApplicationDate);
      applyPlanningMovingCostRules(plan,rules,rules,plan.hypotheticalApplicationDate,plan.hypotheticalMoveDate);
      regressionAssert(plan.dataset.transactions.find(tx=>tx.id==="first-rent").date==="2027-02-01" && plan.dataset.transactions.find(tx=>tx.id==="rent").date==="2027-03-01","Delaying the application didn't move linked expenses and rent");
      regressionAssert(expandedTransactions("2027-02-15").some(tx=>tx.title==="Storage" && tx.date==="2027-01-01"),"Storage didn't return when moving date was delayed");
      applyPlanningMovingCostRules(plan,rules,{},plan.hypotheticalApplicationDate,plan.hypotheticalMoveDate);
      regressionAssert(plan.dataset.transactions.find(tx=>tx.id==="first-rent").date==="2027-01-11" && plan.dataset.transactions.find(tx=>tx.id==="rent").date==="2027-03-01", "Unlinking didn't restore each original date");
      applyPlanningMovingCostRules(plan,{},rules,plan.hypotheticalApplicationDate,plan.hypotheticalMoveDate);
      captureLivePlanningChanges(plan);refreshLivePlanningScenario(plan,root);
      regressionAssert(plan.dataset.transactions.some(tx=>tx.id==="app-fee" && tx.date==="2027-01-12") && !plan.overriddenSourceIds.includes("storage-real"),"Live refresh overwrote moving costs or froze storage");
      const normalized=normalizeData(JSON.parse(JSON.stringify(root))).settings.planningScenarios[0];
      regressionAssert(normalized.moveDateMode==="next-month" && normalized.hypotheticalApplicationDate==="2027-01-12" && normalized.movingCostRules.rent?.originalDate==="2027-03-01", "Moving cost rules didn't survive backup normalization");
      data=root;calendarMode="real";invalidateExpandedTransactionsCache();
      regressionAssert(root.transactions.length===1 && root.transactions[0].date==="2026-11-01" && expandedTransactions("2027-02-01").some(tx=>tx.title==="Storage"&&tx.date==="2027-02-01"), "Real Storage was modified by scenario costs");
      return "Application and move-in shift one-offs/monthly bills; delaying restores Storage; unlink restores dates; backup and live mirroring safe";
    }));

    results.push(regressionResult("Moving-cost amount updates stay plan-only through rescheduling and JSON save",()=>{
      const joint={id:"joint",name:"Joint Checking",owner:"Joint",type:"cash",startingBalance:6000};
      const realRent={id:"real-rent",date:"2026-11-01",title:"Actual Rent",amount:450,type:"expense",status:"planned",accountId:"joint",categoryId:"rent",recurrence:{type:"monthly",interval:1}};
      const root=regressionDataset({accounts:[joint],transactions:[realRent]});
      setSynthetic(root,false);
      const meta={id:"moving-amounts",name:"Moving",snapshotDate:"2026-11-01"};
      const inherited=mirroredPlanningTransactions(root,{...meta,sourceAccountIds:["joint"]});
      const application={id:"app-cost",date:"2026-12-28",title:"Application Fees",amount:300,type:"expense",status:"planned",accountId:"joint",categoryId:"unassigned",notes:"Application notes",recurrence:{type:"none",interval:1}};
      const newRent={id:"new-rent",date:"2027-03-01",title:"Rent",amount:1620,type:"expense",status:"planned",accountId:"joint",categoryId:"unassigned",notes:"Rent notes",recurrence:{type:"monthly",interval:1}};
      const plan={...meta,sourceAccountIds:["joint"],syncMode:"live",mirrorBaseline:Object.fromEntries(inherited.map(tx=>[tx.id,planningTransactionFingerprint(tx)])),overriddenSourceIds:[],excludedSourceIds:[],hypotheticalApplicationDate:"2026-11-12",hypotheticalMoveDate:"2026-12-01",moveDateMode:"next-month",movingCostSetupDone:true,movingCostRules:{},endOnMoveSeriesIds:[],dataset:normalizePlanningScenarioDataset({accounts:[{...joint}],transactions:[...inherited,application,newRent]},meta,root)};
      root.settings.planningScenarios=[plan];rootData=root;data=plan.dataset;calendarMode="planning";planningScenarioId=plan.id;
      const rules={"app-cost":{anchor:"application",offsetDays:0,originalDate:application.date},"new-rent":{anchor:"month-after-move",offsetDays:0,originalDate:newRent.date}};
      const app=plan.dataset.transactions.find(tx=>tx.id==="app-cost");
      const rent=plan.dataset.transactions.find(tx=>tx.id==="new-rent");
      app.amount=185.25;
      rent.amount=1695.50;
      applyPlanningMovingCostRules(plan,{},rules,plan.hypotheticalApplicationDate,plan.hypotheticalMoveDate);
      regressionAssert(app.date==="2026-11-12" && app.amount===185.25 && rent.date==="2027-01-01" && rent.amount===1695.5,"Plan-only dates/amounts did not save together");
      regressionAssert(expandedTransactions("2027-02-02").some(tx=>tx.title==="Rent" && tx.date==="2027-02-01" && tx.amount===1695.5),"A rescheduled recurring rent did not use the edited amount");
      plan.hypotheticalApplicationDate="2027-01-12";plan.hypotheticalMoveDate="2027-02-01";
      applyPlanningMovingCostRules(plan,rules,rules,plan.hypotheticalApplicationDate,plan.hypotheticalMoveDate);
      regressionAssert(app.date==="2027-01-12" && rent.date==="2027-03-01" && app.amount===185.25 && rent.amount===1695.5,"Delaying a move reset customized amounts");
      applyPlanningMovingCostRules(plan,rules,{},plan.hypotheticalApplicationDate,plan.hypotheticalMoveDate);
      regressionAssert(app.date==="2026-12-28" && rent.date==="2027-03-01" && app.amount===185.25 && rent.amount===1695.5,"Unlinking restored amounts instead of only original dates");
      const roundTrip=normalizeData(JSON.parse(JSON.stringify(root))).settings.planningScenarios[0];
      regressionAssert(roundTrip.movingCostSetupDone===true && roundTrip.dataset.transactions.find(tx=>tx.id==="app-cost")?.amount===185.25 && roundTrip.dataset.transactions.find(tx=>tx.id==="new-rent")?.amount===1695.5,"Amount updates or explicit unlinked state were lost in JSON normalization");
      data=root;calendarMode="real";invalidateExpandedTransactionsCache();
      regressionAssert(root.transactions.length===1 && root.transactions[0].amount===450 && root.transactions[0].date==="2026-11-01","Editing a plan amount affected real recurring rent");
      return "Plan-only monthly and one-time amounts stay edited after moving date changes, unlink, JSON save; real series unchanged";
    }));

    results.push(regressionResult("Set planning default and revert restores dates, amounts, bill stops, and paychecks without touching real data",()=>{
      const joint={id:"joint",name:"Joint Checking",owner:"Joint",type:"cash",startingBalance:3000};
      const storage={id:"storage",date:"2026-11-01",title:"Storage",amount:85,type:"expense",status:"planned",accountId:"joint",categoryId:"utilities",recurrence:{type:"monthly",interval:1}};
      const root=regressionDataset({accounts:[joint],transactions:[storage]});
      setSynthetic(root,false);
      const meta={id:"default-plan",name:"Moving",snapshotDate:"2026-11-01"};
      const inherited=mirroredPlanningTransactions(root,{...meta,sourceAccountIds:["joint"]});
      const application={id:"app-fee",date:"2026-12-28",title:"Application Fees",amount:300,type:"expense",status:"planned",accountId:"joint",categoryId:"unassigned",notes:"Keep my note",recurrence:{type:"none",interval:1}};
      const rent={id:"rent",date:"2027-03-01",title:"Rent",amount:1620,type:"expense",status:"planned",accountId:"joint",categoryId:"unassigned",recurrence:{type:"monthly",interval:1}};
      const plan={...meta,sourceAccountIds:["joint"],syncMode:"live",mirrorBaseline:Object.fromEntries(inherited.map(tx=>[tx.id,planningTransactionFingerprint(tx)])),overriddenSourceIds:[],excludedSourceIds:[],hypotheticalApplicationDate:"2026-11-12",hypotheticalMoveDate:"2026-12-01",moveDateMode:"next-month",movingCostSetupDone:true,endOnMoveSeriesIds:["storage"],movingCostRules:{},dataset:normalizePlanningScenarioDataset({accounts:[{...joint}],transactions:[...inherited,application,rent],settings:{paycheckProfiles:{Mak:{hourlyRate:26},Ty:{hourlyRate:24}}}},meta,root)};
      root.settings.planningScenarios=[plan];rootData=root;data=plan.dataset;calendarMode="planning";planningScenarioId=plan.id;
      const ruleApp={anchor:"application",offsetDays:0,originalDate:application.date};
      const ruleRent={anchor:"month-after-move",offsetDays:0,originalDate:rent.date};
      applyPlanningMovingCostRules(plan,{}, {"app-fee":ruleApp,"rent":ruleRent},plan.hypotheticalApplicationDate,plan.hypotheticalMoveDate);
      plan.dataset.transactions.find(tx=>tx.id==="rent").amount=1700;
      plan.planningDefault=capturePlanningDefault(plan);
      regressionAssert(plan.planningDefault.movingCosts.rent.amount===1700 && plan.planningDefault.movingCosts.rent.date==="2027-01-01", "Default didn't capture current moving costs and calculated dates");
      // Experiment: unlink a cost, change amounts/dates, and alter bill/paycheck.
      plan.hypotheticalApplicationDate="2027-01-12";
      plan.hypotheticalMoveDate="2027-02-01";
      plan.endOnMoveSeriesIds=[];
      plan.dataset.settings.paycheckProfiles.Mak.hourlyRate=30;
      plan.dataset.transactions.find(tx=>tx.id==="rent").amount=2200;
      applyPlanningMovingCostRules(plan,plan.movingCostRules,{"rent":{...ruleRent,offsetDays:4}},plan.hypotheticalApplicationDate,plan.hypotheticalMoveDate);
      plan.dataset.transactions.push({id:"new-plan-only",date:"2027-01-06",title:"Different plan expense",amount:77,type:"expense",status:"planned",accountId:"joint",categoryId:"unassigned",recurrence:{type:"none",interval:1}});
      // A real series changed while the user was experimenting; it must still refresh.
      root.transactions.find(tx=>tx.id==="storage").amount=99;
      refreshLivePlanningScenario(plan,root);
      regressionAssert(restorePlanningDefault(plan)===true,"Could not restore a saved planning default");
      const appTx=plan.dataset.transactions.find(tx=>tx.id==="app-fee");
      const rentTx=plan.dataset.transactions.find(tx=>tx.id==="rent");
      regressionAssert(plan.hypotheticalApplicationDate==="2026-11-12" && plan.hypotheticalMoveDate==="2026-12-01" && plan.moveDateMode==="next-month","Default move dates or mode were not restored");
      regressionAssert(appTx.date==="2026-11-12" && appTx.amount===300 && rentTx.date==="2027-01-01" && rentTx.amount===1700,"Default date links or amounts were not restored");
      regressionAssert(plan.endOnMoveSeriesIds.includes("storage") && plan.dataset.settings.paycheckProfiles.Mak.hourlyRate===26,"Default recurring stop or paycheck assumption missing");
      regressionAssert(plan.dataset.transactions.find(tx=>tx.id==="storage").amount===99 && plan.dataset.transactions.some(tx=>tx.id==="new-plan-only"),"Reverting a default overwrote live real activity or deleted a new plan-only transaction");
      regressionAssert(root.transactions[0].amount===99 && appTx.notes==="Keep my note","Revert changed real transactions or moving notes");
      const roundTrip=normalizeData(JSON.parse(JSON.stringify(root))).settings.planningScenarios[0];
      regressionAssert(roundTrip.planningDefault?.movingCosts?.rent?.amount===1700 && roundTrip.planningDefault?.endOnMoveSeriesIds?.includes("storage"),"Saved default lost during JSON/cloud normalization");
      // After a transaction clears, a revert must not rewrite history.
      const alreadyPaid=plan.dataset.transactions.find(tx=>tx.id==="app-fee");
      alreadyPaid.status="cleared";alreadyPaid.amount=315;alreadyPaid.date="2026-11-13";
      restorePlanningDefault(plan);
      regressionAssert(alreadyPaid.amount===315 && alreadyPaid.date==="2026-11-13","Restoring default changed a cleared transaction");
      data=root;calendarMode="real";invalidateExpandedTransactionsCache();
      return "Saved baseline survives JSON, restores scenario amounts/dates/paychecks/cancellations, respects cleared history and live real updates";
    }));

    results.push(regressionResult("Saved moving rules and default hydrate without losing plan or real transactions",()=>{
      const real={id:"joint",name:"Joint Checking",type:"cash",owner:"Joint",startingBalance:5000};
      const source={id:"real-storage",date:"2026-11-01",title:"Storage",amount:85,type:"expense",status:"planned",accountId:"joint",categoryId:"utilities",recurrence:{type:"monthly",interval:1}};
      const cost={id:"plan-rent",date:"2027-01-01",title:"Rent",amount:1890,type:"expense",status:"planned",accountId:"joint",categoryId:"unassigned",recurrence:{type:"monthly",interval:1}};
      const root=regressionDataset({accounts:[real],transactions:[source]});
      const rule={anchor:"month-after-move",offsetDays:0,originalDate:"2027-03-01"};
      root.settings.planningScenarios=[{
        id:"moving",name:"Moving",createdAt:"2026-11-11T12:00:00.000Z",snapshotDate:"2026-11-01",
        sourceAccountIds:["joint"],syncMode:"live",mirrorBaseline:{"real-storage":"fingerprint"},
        overriddenSourceIds:[],excludedSourceIds:[],hypotheticalApplicationDate:"2026-11-12",hypotheticalMoveDate:"2026-12-01",
        moveDateMode:"next-month",movingCostSetupDone:true,endOnMoveSeriesIds:["real-storage"],
        movingCostRules:{"plan-rent":rule},
        planningDefault:{savedAt:"2026-11-11T12:01:00.000Z",name:"Moving",hypotheticalApplicationDate:"2026-11-12",hypotheticalMoveDate:"2026-12-01",moveDateMode:"next-month",movingCostSetupDone:true,endOnMoveSeriesIds:["real-storage"],movingCostRules:{"plan-rent":rule},movingCosts:{"plan-rent":{date:"2027-01-01",amount:1890}},paycheckProfiles:{}},
        dataset:{accounts:[real],transactions:[source,cost],settings:{paycheckProfiles:{}}}
      }];
      const hydrated=normalizeData(JSON.parse(JSON.stringify(root)));
      const scenario=hydrated.settings.planningScenarios[0];
      regressionAssert(hydrated.transactions[0].id==="real-storage" && hydrated.transactions[0].amount===85,"Real transaction was lost");
      regressionAssert(scenario?.dataset?.transactions?.some(tx=>tx.id==="plan-rent" && tx.amount===1890),"Planning transaction was lost");
      regressionAssert(scenario.movingCostRules["plan-rent"].anchor==="month-after-move" && scenario.planningDefault.movingCosts["plan-rent"].amount===1890,"Saved timing or default was lost");
      regressionAssert(scenario.endOnMoveSeriesIds.includes("real-storage"),"Plan-only bill ending did not survive load");
      return "Saved moving cost timing/default, ended series and both real/plan amounts survived JSON normalization";
    }));

    results.push(regressionResult("Calendar upcoming red-low date matches Safe to Spend and pooled floors",()=>{
      const now=todayISO();
      const next=(n)=>toISO(addDays(parseDate(now),n));
      setSynthetic(regressionDataset({
        accounts:[
          {id:"joint-checking",name:"Joint Checking",owner:"Joint",type:"cash",startingBalance:1000},
          {id:"savings",name:"Savings",owner:"Joint",type:"savings",startingBalance:800}
        ],
        transactions:[
          {id:"a",date:next(2),title:"Bill A",type:"expense",amount:120,status:"planned",accountId:"joint-checking",categoryId:"utilities"},
          {id:"b",date:next(4),title:"Bill B",type:"expense",amount:280,status:"planned",accountId:"joint-checking",categoryId:"utilities"},
          {id:"c",date:next(6),title:"Paycheck",type:"paycheck",amount:600,status:"planned",accountId:"joint-checking",categoryId:"income"},
          {id:"d",date:next(7),title:"Move cash",type:"transfer",amount:200,status:"planned",accountId:"joint-checking",transferToAccountId:"savings",categoryId:"banking"}
        ]
      }));
      calendarFilter="joint-checking";
      const safe=safeToSpend(accountById("joint-checking"));
      const nextLow=calendarUpcomingBalanceLow();
      regressionAssert(nextLow.date===next(4),`Wrong next low day: ${nextLow.date}`);
      regressionAssert(nextLow.date===safe.date && nextLow.isSafeToSpend,"Calendar next-low day differs from Joint Safe to Spend date");
      regressionApprox(nextLow.amount,600,.001,"Safe-to-spend/next low amount differs");
      calendarFilter="combined";
      const pooled=calendarUpcomingBalanceLow();
      regressionAssert(pooled.date===next(4) && !pooled.isSafeToSpend,"Combined view upcoming minimum wrong");
      regressionApprox(pooled.amount,1400,.001,"Pooled next low amount incorrectly counts internal transfer");
      return "Joint Safe to Spend low and combined cash low both point to the correct upcoming date";
    }));

    results.push(regressionResult("Search finds recent matches before old ones, filters inclusive dates, and retains every result",()=>{
      const today=todayISO();
      const old=toISO(addDays(parseDate(today),-90));
      const recent=toISO(addDays(parseDate(today),-2));
      const upcoming=toISO(addDays(parseDate(today),7));
      const older=Array.from({length:105},(_,i)=>({
        id:`gas-old-${i}`,date:old,title:"Gas",notes:"sample",amount:i+1,
        type:"expense",status:"cleared",accountId:"joint",categoryId:"utilities",recurrence:{type:"none"}
      }));
      const ds=regressionDataset({
        accounts:[{id:"joint",name:"Joint Checking",owner:"Joint",type:"cash",startingBalance:0}],
        transactions:[...older,
          {id:"gas-recent",date:recent,title:"Gas",amount:55,type:"expense",status:"cleared",accountId:"joint",categoryId:"utilities"},
          {id:"gas-today",date:today,title:"Gas",amount:56,type:"expense",status:"cleared",accountId:"joint",categoryId:"utilities"},
          {id:"gas-future",date:upcoming,title:"Gas",amount:57,type:"expense",status:"planned",accountId:"joint",categoryId:"utilities"}
        ]
      });
      setSynthetic(ds,false);
      const all=globalSearchMatchingRows(expandedTransactions(toISO(addMonths(new Date(),24))),"gas","","",today);
      regressionAssert(all.length===108,`Missing transactions after first 80: found ${all.length}`);
      regressionAssert(all[0].id==="gas-today" && all[1].id==="gas-recent","Most recent cleared entries were not first");
      regressionAssert(all.at(-1).id==="gas-future","Upcoming forecasts were not listed after past activity");
      const dateOnly=globalSearchMatchingRows(all,"",recent,today,today);
      regressionAssert(dateOnly.length===2 && dateOnly[0].id==="gas-today" && dateOnly[1].id==="gas-recent","Inclusive date-only filtering failed");
      regressionAssert(globalSearchMatchingRows(all,"gas",old,old,today).length===105,"Historical inclusive date range skipped entries");
      regressionAssert(globalSearchMatchingRows(all,"gas",today,today,today).length===1,"Exact-day filter failed");
      regressionAssert(globalSearchMatchingRows(all,"not-found","","",today).length===0,"Text search failed to exclude unrelated matches");
      return "108 matches retained; newest cleared first, future after; inclusive dates work without text";
    }));

    results.push(regressionResult("JSON normalization preserves planning scenarios",()=>{
      const raw=regressionDataset({
        accounts:[{id:"a",name:"A",owner:"Mak",type:"cash",startingBalance:10}],
        transactions:[{id:"t",date:"2027-01-01",title:"T",amount:1,type:"expense",status:"planned",accountId:"a",categoryId:"utilities",recurrence:{type:"none",interval:1}}]
      });
      raw.settings.planningScenarios=[{id:"p",name:"Plan",snapshotDate:"2027-02-01",sourceAccountIds:["a"],dataset:regressionDataset({planning:true,accounts:[{id:"a",name:"A",owner:"Mak",type:"cash",startingBalance:9}],transactions:[]})}];
      const roundTrip=normalizeData(JSON.parse(JSON.stringify(raw)));
      regressionAssert(roundTrip.schemaVersion===CURRENT_SCHEMA_VERSION,"Schema version changed unexpectedly");
      regressionAssert(roundTrip.transactions.some(tx=>tx.id==="t"),"Transaction ID was lost");
      regressionAssert(roundTrip.settings?.planningScenarios?.some(s=>s.id==="p"),"Planning scenario was lost");
      return "Core IDs + planning scenario survive normalization";
    }));
  }finally{
    data=saved.data;
    rootData=saved.rootData;
    invalidateExpandedTransactionsCache();
    calendarMode=saved.calendarMode;
    planningScenarioId=saved.planningScenarioId;
    calendarFilter=saved.calendarFilter;
    transactionFilters={...saved.transactionFilters};
    debtOpenState.archivedDebtsOpen=saved.archivedDebtsOpen;
  }

  const passed=results.filter(r=>r.pass).length;
  const summary={passed,total:results.length,failed:results.length-passed,results,ranAt:new Date().toISOString()};
  if(options.render){
    const el=document.getElementById("regressionTestResults");
    if(el){
      el.innerHTML=`<div class="regression-summary ${summary.failed?"bad":"good"}"><b>${summary.failed?`⚠ ${summary.failed} regression check${summary.failed===1?"":"s"} failed`:`✓ ${summary.passed} regression checks passed`}</b><small>Tests use temporary synthetic data only; your saved Money Nest data is restored immediately afterward.</small></div><div class="regression-result-list">${results.map(r=>`<div class="regression-result ${r.pass?"pass":"fail"}"><span>${r.pass?"✓":"✕"}</span><div><b>${escapeAttr(r.name)}</b><small>${escapeAttr(r.detail)}</small></div></div>`).join("")}</div>`;
    }
    renderMaintenanceCenter();
  }
  return summary;
}
window.runMoneyNestRegressionTests=runMoneyNestRegressionTests;

if(typeof location!=="undefined" && new URLSearchParams(location.search).get("selftest")==="1"){
  setTimeout(()=>{
    const result=runMoneyNestRegressionTests();
    document.documentElement.dataset.moneyNestRegression=result.failed?"failed":"passed";
    document.documentElement.dataset.moneyNestRegressionSummary=`${result.passed}/${result.total}`;
  },0);
}

const _renderSettings304=renderSettings;
renderSettings=function(){
  _renderSettings304();
  renderMaintenanceCenter();
};

function backupHealthData(){
  const meta=loadLocalMeta(), cloud=loadCloudConfig();
  const local=meta.lastLocalChange||'', json=meta.lastJsonBackup||'', cloudSave=cloud.lastCloudSave||'';
  const newestBackup=newestISO(json,cloudSave); const changedSince=!newestBackup||isoIsAfter(local,newestBackup);
  return {local,json,cloudSave,changedSince,startupLoadFailed:!!startupLocalLoadIssue,localSaveFailed:!!lastLocalSaveError,localSaveError:lastLocalSaveError};
}
window.renderBackupHealthIndicator=function(){
  const el=document.getElementById('backupHealthIndicator');if(!el)return;
  const b=backupHealthData();
  const status = b.startupLoadFailed
    ? `<article><b class="backup-warn">Local data not loaded</b><span>The saved browser copy was preserved, but this session could not open it. Money Nest will not overwrite it.</span></article>`
    : b.localSaveFailed
      ? `<article><b class="backup-warn">Local save failed</b><span>This tab has a change that was not verified in browser storage. Export JSON before reloading. ${escapeAttr(b.localSaveError||"")}</span></article>`
      : `<article><b class="${b.changedSince?'backup-warn':'backup-good'}">${b.changedSince?'Backup recommended':'Backed up'}</b><span>${b.changedSince?'Local data changed after the newest saved copy.':'Newest backup is at least as recent as local edits.'}</span></article>`;
  el.innerHTML=`${status}<article><b>${fmtCloudTime(b.json)}</b><span>Last JSON backup</span></article><article><b>${fmtCloudTime(b.cloudSave)}</b><span>Last cloud save</span></article>`;
};
const _renderSettings214=renderSettings;renderSettings=function(){_renderSettings214();renderBackupHealthIndicator();};

// Render the Dashboard review inbox after startup normalization.
renderNeedsReview();

// v2-215 legacy area: Needs Review and Smart Cleanup are unified on Dashboard.

// v2-216: palette rendering hook.
const _render216=render; render=function(){applyMoneyNestPalette();_render216();};
applyMoneyNestPalette();

// v2-220: Calendar uses the original comfortable layout.
// v2-222: Search moved to the sidebar card; Original migrated into editable Custom and removed as a separate choice.


// v2-223 recurring management shortcut.
window.setBillFilterPreset=function(mode){
  if(mode==='active'){ billFilters.account='all'; billFilters.type='all'; billFilters.recurrence='all'; billFilters.categories=[]; billHealthReviewOnly=false; saveUiPrefs(); renderBills(); }
};


function renderVersionSaveIndicator(){
  const el=document.getElementById('appVersionSaveIndicator'); if(!el)return;
  const meta=loadLocalMeta(); const warning=meta.olderSchemaWarning;
  el.innerHTML=`<article><b>Money Nest v${APP_VERSION}</b><span>Data schema ${CURRENT_SCHEMA_VERSION}</span></article><article><b>${lastLocalSaveError?'Save failed':fmtCloudTime(meta.lastLocalChange)}</b><span>${lastLocalSaveError?'Current tab has an unverified local change':'Last local data save'}</span></article>${warning?`<article class="schema-warning"><b>Older data upgraded</b><span>Schema ${warning.from} → ${warning.to}. Keep a fresh JSON backup.</span></article>`:''}`;
}
function organizeSettingsIntoFourSections(){
  const stack=document.querySelector('#settings .settings-stack'); if(!stack || stack.dataset.grouped223==='1')return;
  stack.dataset.grouped223='1';
  const overview=stack.querySelector('.settings-overview');
  const cards=[...stack.children].filter(el=>el!==overview && el.matches('details.panel'));
  const defs=[
    ['data','📦','Data & Backup','Cloud sync, backups, reports, and undo history'],
    ['appearance','🎨','Appearance','Palettes, categories, colors, and labels'],
    ['automation','⚙️','Automation','Templates, paychecks, and repeating workflows'],
    ['preferences','🎛️','App Preferences','Defaults, reference notes, and behavior']
  ];
  const groups={};
  defs.forEach(([id,emoji,title,sub])=>{const d=document.createElement('details');d.className='panel settings-collapsible settings-master-group';d.innerHTML=`<summary><span class="settings-summary-main"><span class="settings-emoji">${emoji}</span><span><b>${title}</b><small>${sub}</small></span></span><span class="summary-pill">open</span></summary><div class="settings-collapse-body settings-master-body" data-settings-master="${id}"></div>`;stack.appendChild(d);groups[id]=d.querySelector('.settings-master-body');});
  cards.forEach(card=>{
    const t=(card.querySelector('summary b')?.textContent||'').toLowerCase();
    let g='preferences';
    if(/appearance|categor/.test(t))g='appearance';
    else if(/cloud|backup|recent changes|maintenance|diagnostic/.test(t))g='data';
    else if(/template|paycheck/.test(t))g='automation';
    groups[g].appendChild(card);
  });
  [...stack.children].filter(el=>el.classList?.contains('settings-group-label')).forEach(el=>el.remove());
}
const _renderSettings223=renderSettings; renderSettings=function(){_renderSettings223();renderVersionSaveIndicator();organizeSettingsIntoFourSections();};


// Existing transactions open the edit form directly.
const openTransactionEditor = window.openTransaction;
window.openTransaction=(id=null,defaults={})=>openTransactionEditor(id,defaults);
// Bill series editing is an explicit edit action, so bypass the review screen.
const _openBillSeriesEditor223=openBillSeriesEditor; openBillSeriesEditor=function(txId){
  const selected=data.transactions.find(t=>t.id===txId); const tx=canonicalRecurringSeries(selected)||selected; if(!tx||!isRecurring(tx))return;
  const editOccurrence=billSeriesEditOccurrence(tx); billSeriesEditId=tx.id; document.getElementById('billDetailModal')?.close();
  openTransactionEditor(tx.id,editOccurrence);
};


// v2-253: older-schema information remains in Settings/Data & Backup; do not interrupt startup with a banner.

// v2-229: Data & Backup is the first grouped Settings card below the Settings Map.

// v2-230: Bill-series transaction details sort chronologically with the soonest date first.
const RECURRING_REPAIR_231_KEY = `${STORAGE_KEY}.recurringRepair231`;
(function autoRepairKnownSplitRecurringSeries(){
  try{
    // Startup fallback data is read-only until the preserved local copy loads.
    if(startupLocalLoadIssue) return;
    if(localStorage.getItem(RECURRING_REPAIR_231_KEY)) return;
    const result = repairSplitRecurringSeriesData();
    localStorage.setItem(RECURRING_REPAIR_231_KEY, JSON.stringify({...result, at:new Date().toISOString()}));
    if(result.merged || result.removedPlanned || result.materialized){
      persistPrimaryDataRaw(JSON.stringify(data));
      saveLocalMeta({lastRecurringSeriesRepair:new Date().toISOString(), recurringSeriesRepairResult:result});
    }
  } catch(err){
    console.warn("Could not auto-repair older split recurring series", err);
  }
})();

// v2-231: Bill series edits now replace the active rule in place, preserve cleared history, repair old split fragments, and prevent loose payment matches from skipping multiple occurrences.

// v2-232: Planned loose matches remain the current upcoming bill; only cleared matches advance the displayed Next date.

// v2-233: Bills page cards use the earliest actual linked planned occurrence for their Next date, matching bill details.

// v2-234: Budgets support an optional custom emoji, preserved in JSON and budget CSV import/export.
// v2-235: Budget performance rows are sorted alphabetically by displayed budget title.
// v2-237: Recurring series identity now includes its schedule, so same-title bills on different dates/rules remain separate and safe to edit/delete.
// v2-236: Bill series editing starts from the earliest uncleared linked occurrence, preserving cleared history and updating that occurrence forward.

// v2-242: loan forecasts learn from completed cleared recurring occurrences; incomplete cleared loan breakdowns are flagged on Dashboard.

// v2-243: Dashboard hierarchy is calmer and more compact; Action Center groups are collapsible and shared surfaces use lighter visual weight.

// v2-244: Action Center groups default closed; Bills and Budgets use flatter, more compact presentation without changing finance logic.
// v2-246: Bills deduplication preserves derived next-date display fields; bill rows also fall back safely instead of ever rendering "Next undefined".
// v2-245: Accounts use calmer scan-first rows, arrangement controls are opt-in, debt utilities are tucked away, and touch/detail action layouts are less cluttered.

// v2-247: iPhone task-first mode adds a streamlined Home, Future cashflow view, four-item mobile nav, More sheet, and quicker transaction-entry presentation without changing saved financial data.

// v2-248: Calendar drag/drop now moves cleared recurring occurrences by keeping their occurrence-override date in sync with the recurrence date override.

// v2-249: Dashboard past-planned alerts now wait more than 7 days; credit-card payment statuses are derived automatically from statement/minimum due plus linked planned, cleared, or active recurring payments.

// v2-257: Template edits return to the preserved manager view; recurring-linked shortcuts can be identified and hidden without persisting new template fields.

// v2-258: Palette reset baselines can be user-defined per palette; color swatches are full-bleed via CSS.

// v2-260: Template notes can be intentionally cleared; template edits remain shortcut-only and never mutate recurring Bills series.
// v2-284: Recurring Health amount-change findings can be marked reviewed; acknowledged observed amounts stay quiet until a materially different repeated amount appears.
// v2-283: Bills Recurring Health also surfaces conservative unscheduled monthly-charge patterns with Schedule/Dismiss actions.

// v2-261: Template Manager can filter by the fields a shortcut actively autofills.

// v2-274: IOU repayment dates follow the selected paying-later account paycheck; Search stays open behind transaction edits.

// v2-285: Transactions can carry an optional Mak/Ty Spending bucket independently from category; bucket-targeted budgets preserve category breakdowns and legacy personal-spending categories remain compatible.
// v2-286: Bucketed personal spending now has exclusive budget ownership: category-only budgets cannot also claim Mak/Ty bucket transactions, while category remains available for reporting and same-bucket filtering.

// v2-287: Budget performance is independent of Spending view/account filters; Spending by Category remains filterable and category analysis no longer implies category-budget ownership for bucketed personal spending.
// v2-288: Budgets support fixed, per-weekday-occurrence, and per-paycheck monthly target rules plus month-specific amount overrides. Dynamic targets are used consistently in Budget Performance, details, manager rows, and CSV backup/edit flows.
// v2-289: Fixed startup local-data hydration by initializing spending-bucket constants before normalizeData runs. Startup normalization failures now preserve the existing localStorage copy, block accidental overwrite, and show a truthful backup-health warning until cloud/JSON data is explicitly restored.

// v2-290: Transaction save/delete/status mutations now re-render the active view immediately so Accounts Actual/Safe metrics cannot remain stale while Calendar reflects newer cleared activity.

// v2-291: Recurrence expansion now discovers occurrences moved earlier than their original schedule date (weekend previous-Friday handling or explicit overrides), so Account Actual and other effective-date calculations include them at the date they really land.

// v2-292: Generated recurring occurrence actions/editor reconstruction now defaults to Planned unless that exact occurrence has a saved override, matching Calendar status rendering.
// v2-293: Bucketed transactions show the editable Mak/Ty bucket emoji as a compact marker across transaction views; full bucket words stay in selectors/configuration.

// v2-294: Mak/Ty Spending selections in category-based UI filters map to effective bucket membership; recurring-bill fallback no longer treats unrelated same-category cash expenses as Bills without matching charge identity.
// v2-295: Calendar Planning Mode stores one-time account/transaction scenario snapshots inside the real root backup blob; planning edits remain isolated from real Bills, Budgets, Accounts history, and templates.
// v2-296: Planning scenario creation accepts a custom start date; future-dated plans seed each account from the real projected balance entering that date and copy activity from that date forward.


// v2-297: Calendar account View dropdown now includes savings accounts in both real and Planning modes; “All checking accounts” remains checking-only.

// v2-299: Planning scenario selection/settings live in the compact Planning banner so the desktop Calendar toolbar keeps the same one-row height as Real mode.

// v2-301: Planning cash-account relevance is evaluated after recurrence expansion. Calendar cards and account balances share source-or-destination transfer semantics, so recurring incoming transfers cannot be dropped before projection.
// v2-304: Stabilization release adds read-only Maintenance & Diagnostics, storage/template/orphan-link scans, and synthetic regression checks for recurrence, Planning transfers/paychecks, BNPL fallback, and backup normalization.
// v2-303: BNPL creation restores finite installment scheduling, orphan BNPL balances fall back to saved Remaining Balance, and recurring transactions can optionally end on a chosen date.
// v2-302: Calendar-day recurrence math is DST-safe, so weekly/biweekly/every-X-days schedules continue across spring-forward/fall-back boundaries.
// v2-300: Planning recurring transfers retain both cash-account sides during expansion/projection; future auto-paychecks regenerate from scenario paycheck profiles, which are editable in Plan settings.

// v2-305: Cash-account projection uses one post-expansion account-perspective path across Calendar, ledgers, and balance math; regression coverage includes Calendar/account cash-effect parity.
// v2-306: Recurrence cadence matching and concrete occurrence materialization are centralized; expanded projections and Bills share weekend/override/delete/end-date semantics.
// v2-307: Expanded recurrence results are cached by active dataset/horizon and invalidated on saved/replaced data; regression coverage verifies reuse + stale-data prevention.

// v2-308: Debt records can be archived/restored without breaking historical links; active debt views exclude archived records and permanent deletion is explicit.
// v2-309: Newly archived debts auto-open the Archived debts section so the Restore path is immediately visible; archive rendering has direct regression coverage.
// v2-310: Right-click/long-press recurring delete snapshots occurrence metadata before closing the context menu so deleting one occurrence targets the clicked date.

// v2-311: Learned transaction templates are confidence-aware: repeated learned shortcuts stay prominent, one-use learned shortcuts are exact-match-only, suspicious short/numeric learned titles stay out of normal suggestions, and archived learned templates do not auto-reactivate.

// v2-312: First CSS consolidation pass removes superseded Calendar chip rollback layers and merges duplicate transaction-modal rules while preserving the existing visual cascade.

// v2-316: Final stabilization baseline adds verified/quota-resilient primary saves, whole-Money-Nest storage diagnostics, expanded backup/planning/cloud/bill regression coverage, and the final safe dead-selector/app-shell CSS cleanup.
// v2-317: Maintenance can compact/clear browser-only Recent Changes storage, undo snapshots are byte-capped, and pre-archive dangling debt pointers can be resolved into preserved legacy metadata.
// v2-318: Budgets support optional excludedCategoryIds so a spending-bucket budget can omit categories (for example Ty Spending except Food) without changing transaction categorization.

// v2-319: Account/debt ledgers support custom/12-month date windows, label the farthest shown recurring occurrence with repeat status, and allow ending the canonical series from any occurrence via quick actions.

// v2-320: Bucket-tagged Banking Set Aside/Had Set Aside entries act as budget reserve adjustments without changing ordinary Spending/Income analysis.

// v2-321: Dashboard debt-due badges preserve explicit non-card payment states such as Autopay instead of replacing them with the linked occurrence's Planned status.

// v2-322: iPhone bottom navigation shows Calendar, Home, Accounts, Budgets, Bills, and Settings directly; Needs Review has a visible mobile preview and tappable review sheet.

// v2-323: Budgets can be normal stay-under spending limits or reach-at-least contribution goals; savings goals flag shortfalls red and extra contributions green.

// v2-324: Budgets can measure net savings growth (deposits minus withdrawals in a chosen savings account); category selectors use compact dropdown multi-selects and Budget Manager rows use card dividers that do not cross row content.

// v2-326: Budget Review excludes activity already explained by Net Saved tracking goals from Unbudgeted, and the Unbudgeted summary drills into the exact unmatched transactions.
// v2-332: New Planning scenarios live-mirror real transactions and opening balances while respecting persistent plan-only edits, exclusions, and recurring future deletions. Existing snapshots remain static.

// v2-343: App theme and transaction category palette are independent when opted in; hue-only edits preserve role lightness/saturation.

// v2-344: App theme preset 'Adjusted' badge checks app colors against effective reset baseline; preserved transaction role overrides do not trigger it.
// v2-345: Rainbow hue-family sliders preview all app/category swatches live; individual hue sliders preserve saturation/lightness while independent category palettes stay separate.
// v2-346: Save Independent category role colors and labels to the selected app preset, then Follow app theme to use each preset's own saved category palette.

// v2-347: App presets may carry a bundled or compressed user photo, blur/tint, and panel-opacity settings without changing category palettes.
