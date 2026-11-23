<template>
  <div class="app-shell">

    <!-- ── Navigation bar ─────────────────────────────────────────────── -->
    <nav v-if="currentView !== 'ScanStation'" class="app-nav" role="navigation" aria-label="Main navigation">
      <div class="app-nav__brand">
        <ClipboardList :size="24" class="app-nav__logo" />
        <span class="app-nav__title">Classroom Tracker</span>
        <button 
          v-if="isSyncLinked" 
          type="button"
          class="app-nav__sync-btn" 
          :class="{
            'app-nav__sync-btn--synced':   !isUnsynced && !isSyncing && !syncBroken && !syncNeedsPermission,
            'app-nav__sync-btn--unsynced': isUnsynced && !isSyncing && !syncBroken && !syncNeedsPermission,
            'app-nav__sync-btn--warn':     syncNeedsPermission && !isSyncing,
            'app-nav__sync-btn--broken':   syncBroken && !isSyncing,
            'app-nav__sync-btn--success':  syncSuccess 
          }"
          @click="doQuickSync" 
          :title="syncButtonLabel"
          :aria-label="syncButtonLabel"
          :aria-busy="isSyncing"
          :aria-disabled="isSyncing"
        >
          <CloudOff     v-if="syncBroken && !isSyncing"          :size="20" aria-hidden="true" />
          <CloudAlert   v-else-if="syncNeedsPermission && !isSyncing" :size="20" aria-hidden="true" />
          <CloudUpload  v-else-if="isUnsynced && !isSyncing"     :size="20" class="app-nav__sync-icon--pulse" aria-hidden="true" />
          <Cloud        v-else-if="isSyncing"                    :size="20" class="app-nav__sync-icon--syncing" aria-hidden="true" />
          <CloudCheck   v-else                                   :size="20" aria-hidden="true" />
        </button>
      </div>

      <div class="app-nav__center">
        <YearSemesterSelector />
      </div>

      <ActiveStudentsOutCapsule :current-view="currentView" @navigate="navigateTo" />

      <div class="app-nav__tabs" role="tablist">
        <button
          v-for="view in visibleViews"
          :key="view.id"
          class="app-nav__tab"
          :class="{ 'app-nav__tab--active': currentView === view.id }"
          role="tab"
          :aria-selected="currentView === view.id"
          @click="navigateTo(view.id)"
        >
          <component :is="view.icon" :size="22" class="app-nav__tab-icon" />
          <span class="app-nav__tab-label">{{ view.label }}</span>
          <span v-if="view.id === 'Setup' && curriculumEditorDirty" class="app-nav__dirty-dot" title="Unsaved changes in Curriculum Library"></span>
        </button>
      </div>
    </nav>

    <!-- ── Slim Local Folder Sync Warning Banner ──────────────────────── -->
    <div
      v-if="showSyncBanner"
      class="app-sync-banner"
      :class="isSyncWarningCritical ? 'app-sync-banner--danger' : 'app-sync-banner--warn'"
      :role="isSyncWarningCritical ? 'alert' : 'status'"
      :aria-live="isSyncWarningCritical ? 'assertive' : 'polite'"
    >
      <div class="app-sync-banner__info">
        <AlertTriangle :size="16" class="app-sync-banner__icon" aria-hidden="true" />
        <span>{{ activeSyncWarning.message }}</span>
      </div>
      <div class="app-sync-banner__actions">
        <template v-if="syncNeedsPermission">
          <button
            type="button"
            class="app-sync-banner__btn app-sync-banner__btn--primary"
            :aria-busy="isSyncing"
            :aria-disabled="isSyncing"
            @click="doQuickSync"
          >
            Allow Access
          </button>
          <button
            type="button"
            class="app-sync-banner__btn app-sync-banner__btn--ghost"
            @click="relinkSyncFolderFromBanner"
          >
            Re-link Folder
          </button>
        </template>
        <template v-else>
          <button
            type="button"
            class="app-sync-banner__btn app-sync-banner__btn--primary"
            @click="relinkSyncFolderFromBanner"
          >
            Re-link Folder
          </button>
          <button
            type="button"
            class="app-sync-banner__btn app-sync-banner__btn--ghost"
            @click="openBackupSettings"
          >
            Backup Settings
          </button>
        </template>
        <button
          type="button"
          class="app-sync-banner__close"
          aria-label="Dismiss backup warning"
          @click="dismissSyncBanner"
        >
          <X :size="15" aria-hidden="true" />
        </button>
      </div>
    </div>

    <!-- ── Main content — dynamic component (CLAUDE.md: no vue-router) ── -->
    <main class="app-main" role="main">
      <component
        :is="currentComponent"
        v-bind="viewParams"
        @navigate="navigateTo"
      />
    </main>

    <!-- ── Global Modals ────────────────────────────────────────────────── -->
    <AddAssessmentModal />
    <QRScanner v-if="isScannerOpen" @close="isScannerOpen = false" />
    <MessageOverlay />
  </div>
</template>

<script setup>
/**
 * App.vue
 *
 * Root component. Owns the single reactive ref that drives navigation.
 * CLAUDE.md §2 (Navigation directive):
 *   const currentView = ref('Dashboard') // 'Dashboard' | 'Setup' | 'Reports'
 *   <component :is="currentView" />
 *
 * The class switcher and nav buttons mutate currentView.
 * Do NOT install or use vue-router.
 */

import { ref, computed, onMounted, onUnmounted, watch, defineAsyncComponent } from 'vue'
import { ClipboardList, LayoutDashboard, Settings, BarChart2, Cloud, CloudUpload, CloudCheck, CloudOff, CloudAlert, AlertTriangle, X, GraduationCap, CalendarCheck } from 'lucide-vue-next'

// Lazy-load views to reduce initial bundle size
const Dashboard = defineAsyncComponent(() => import('./views/Dashboard.vue'))
const Setup     = defineAsyncComponent(() => import('./views/Setup.vue'))
const Reports   = defineAsyncComponent(() => import('./views/Reports.vue'))
const Grades    = defineAsyncComponent(() => import('./views/Grades.vue'))
const Duties    = defineAsyncComponent(() => import('./views/Duties.vue'))
const ScanStation = defineAsyncComponent(() => import('./views/ScanStation.vue'))

import { useClassroom } from './composables/useClassroom.js'
import { consumeUpdateNotice } from './composables/useAppUpdate.js'
import { APP_VERSION, BUILD_ID } from './utils/appVersion.js'
const AddAssessmentModal = defineAsyncComponent(() => import('./components/dossier/AddAssessmentModal.vue'))
const QRScanner          = defineAsyncComponent(() => import('./components/QRScanner.vue'))
import YearSemesterSelector from './components/YearSemesterSelector.vue'
import ActiveStudentsOutCapsule from './components/ActiveStudentsOutCapsule.vue'
import MessageOverlay      from './components/MessageOverlay.vue'
import * as settingsService from './db/settingsService.js'
import * as eventService from './db/eventService.js'
import { hasUnsyncedChanges, syncHealth, checkSyncHealth, resetSyncHealth, getLastSyncedAt, isSyncActive } from './db/eventService.js'

// Wrap external ref in computed to guarantee template unwrapping inside object literals
const isUnsynced = computed(() => hasUnsyncedChanges.value)

// ─── navigation ──────────────────────────────────────────────────────────────

const queryParams = new URLSearchParams(window.location.search)

// Feature flag: Report Card Comments (?comments=1 to enable, ?comments=0 to disable)
if (queryParams.get('comments') === '1' || queryParams.get('comments') === 'true' || window.location.hash.includes('comments')) {
  localStorage.setItem('feature_comments_enabled', 'true')
} else if (queryParams.get('comments') === '0' || queryParams.get('comments') === 'false') {
  localStorage.removeItem('feature_comments_enabled')
}

const normalizedPath = window.location.pathname.replace(/\/$/, '')
const isScanRoute = normalizedPath.endsWith('/scan') || queryParams.get('view') === 'scan'
// After a "Check for Updates" / "Force refresh" reload, reopen App Settings instead of the Dashboard
const updateNotice = isScanRoute ? null : consumeUpdateNotice()
const initialView = isScanRoute 
  ? 'ScanStation' 
  : updateNotice 
    ? 'Setup' 
    : (queryParams.get('comments') === '1' || queryParams.get('comments') === 'true' || window.location.hash.includes('comments'))
      ? 'Reports'
      : 'Dashboard'
const currentView = ref(initialView)
const viewParams  = ref(updateNotice ? { tab: 'app' } : {})

const views = [
  { id: 'Dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'Reports',   label: 'Reports',   icon: BarChart2 },
  { id: 'Grades',    label: 'Grades',    icon: GraduationCap },
  { id: 'Duties',    label: 'Duties',    icon: CalendarCheck },
  { id: 'Setup',     label: 'Setup',     icon: Settings },
]

import { useUndo } from './composables/useUndo.js'
import { 
  curriculumEditorDirty, 
  curriculumEditorTitle, 
  curriculumEditorSaveHandler,
  curriculumEditorDiscardHandler 
} from './composables/useCurriculumEditorState.js'
import { useMessage } from './composables/useMessage.js'

const { select: selectMessage, alert: alertMessage } = useMessage()

const { init, isScannerOpen, showDutiesNav } = useClassroom()

const visibleViews = computed(() => {
  return views.filter(v => v.id !== 'Duties' || showDutiesNav.value)
})

watch(showDutiesNav, (enabled) => {
  if (!enabled && currentView.value === 'Duties') {
    navigateTo('Dashboard')
  }
})

const { clear: clearUndo } = useUndo()
const viewComponents = { Dashboard, Setup, Reports, Grades, ScanStation, Duties }
const currentComponent = computed(() => viewComponents[currentView.value])

async function navigateTo(viewId, params = {}) {
  if (viewId === 'Duties' && !showDutiesNav.value) {
    viewId = 'Dashboard'
  }
  if (viewComponents[viewId]) {
    if (currentView.value === 'Setup' && viewId !== 'Setup' && curriculumEditorDirty.value) {
      const courseTitle = curriculumEditorTitle.value || 'this course blueprint'
      const choice = await selectMessage(
        `You have unsaved multiplier and text changes for "${courseTitle}". What would you like to do before leaving Setup?`,
        [
          { label: 'Save Changes to Master Library', value: 'save' },
          { label: 'Discard Unsaved Changes', value: 'discard' }
        ],
        'Unsaved Blueprint Changes',
        { cancelLabel: 'Keep Editing' }
      )
      if (choice === 'save') {
        if (curriculumEditorSaveHandler.value) {
          await curriculumEditorSaveHandler.value()
        }
      } else if (choice === 'discard') {
        if (curriculumEditorDiscardHandler.value) {
          curriculumEditorDiscardHandler.value()
        } else {
          curriculumEditorDirty.value = false
        }
      } else {
        return
      }
    }
    if (currentView.value !== viewId) {
      clearUndo()
    }
    currentView.value = viewId
    viewParams.value = params
  }
}

// ─── init — load IDB data before first render ─────────────────────────────

const isSyncLinked   = ref(false)
const isSyncing      = ref(false)
const syncSuccess    = ref(false)
const lastSyncedAt   = ref(null)   // ISO string, persisted across reloads via IndexedDB
const dismissedIssueKey = ref(null)
let   autoSyncTimer  = null        // debounce handle for auto-sync

const syncStatus = computed(() => syncHealth.value.status)
const syncBroken = computed(() => syncStatus.value === 'stalled' || syncStatus.value === 'broken')
const syncNeedsPermission = computed(() => syncStatus.value === 'needs-permission')
const activeSyncWarning = computed(() => (syncBroken.value || syncNeedsPermission.value) ? syncHealth.value : null)
const isSyncWarningCritical = computed(() => syncBroken.value)
const showSyncBanner = computed(() => (
  currentView.value !== 'ScanStation' &&
  isSyncLinked.value &&
  !!activeSyncWarning.value &&
  dismissedIssueKey.value !== activeSyncWarning.value.status
))

const syncButtonLabel = computed(() => {
  if (isSyncing.value) return 'Syncing backup to local folder…'
  if (syncBroken.value) {
    return syncHealth.value.message || 'Sync failed — click to retry, or re-link folder in Setup → Backup & Data'
  }
  if (syncNeedsPermission.value) {
    return syncHealth.value.message || 'Folder backup permission needed — click to allow access'
  }
  if (isUnsynced.value) return 'Unsaved changes — click to backup now'
  if (lastSyncedAt.value) return `All changes backed up · Last sync: ${formatSyncTime(lastSyncedAt.value)}`
  return 'All changes backed up'
})

watch(syncStatus, (status) => {
  if (status === 'healthy' || status === 'unlinked') {
    dismissedIssueKey.value = null
  }
})

const { computeSuggestedClass } = useClassroom()

watch(currentView, (newView) => {
  if (newView === 'Dashboard') {
    computeSuggestedClass()
  }
})

async function checkSyncStatus() {
  isSyncLinked.value = await isSyncActive()
}

function scheduleAutoSync() {
  if (!hasUnsyncedChanges.value || !isSyncLinked.value) return
  clearTimeout(autoSyncTimer)
  autoSyncTimer = setTimeout(async () => {
    if (!hasUnsyncedChanges.value || !isSyncLinked.value || isSyncing.value) return
    const result = await eventService.quickSyncBackup({ allowPrompt: false })
    if (result) {
      lastSyncedAt.value = result
    }
  }, 6000)
}

async function runStartupSyncCheck() {
  if (!isSyncLinked.value) {
    resetSyncHealth('unlinked')
    return
  }
  const health = await checkSyncHealth()
  if (health.status === 'healthy' && hasUnsyncedChanges.value) {
    scheduleAutoSync()
  }
}

async function handleBackupLinked() {
  await checkSyncStatus()
  dismissedIssueKey.value = null
  if (isSyncLinked.value) {
    if (!isSyncing.value) {
      await checkSyncHealth()
    }
  } else {
    resetSyncHealth('unlinked')
  }
}

onMounted(async () => {
  await init()
  await checkSyncStatus()

  // Bootstrap sync display from persisted timestamp
  const stored = await getLastSyncedAt()
  if (stored) {
    lastSyncedAt.value = stored
  }

  window.addEventListener('backup-linked', handleBackupLinked)

  if (updateNotice) showUpdateNotice(updateNotice)
  void runStartupSyncCheck()
})

function showUpdateNotice({ kind, fromVersion, fromBuild }) {
  if (kind === 'refresh') {
    alertMessage(`Classroom Tracker reloaded with a fresh copy of v${APP_VERSION} (build ${BUILD_ID}).`, 'App Refreshed')
  } else if (fromVersion && fromVersion !== APP_VERSION) {
    alertMessage(`Classroom Tracker was updated from v${fromVersion} to v${APP_VERSION} (build ${BUILD_ID}).`, 'Update Installed')
  } else if (fromBuild && fromBuild !== BUILD_ID) {
    alertMessage(`Classroom Tracker v${APP_VERSION} was updated from build ${fromBuild} to build ${BUILD_ID}.`, 'Update Installed')
  } else {
    alertMessage(`The latest build of Classroom Tracker (v${APP_VERSION}, build ${BUILD_ID}) is now running.`, 'Update Installed')
  }
}

onUnmounted(() => {
  window.removeEventListener('backup-linked', handleBackupLinked)
  clearTimeout(autoSyncTimer)
})

// ─── auto-sync watcher (6-second debounce) ────────────────────────────────
watch(hasUnsyncedChanges, (dirty) => {
  if (!dirty || !isSyncLinked.value) return
  scheduleAutoSync()
})

function formatSyncTime(iso) {
  if (!iso) return ''
  return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
}

function dismissSyncBanner() {
  if (activeSyncWarning.value?.status) {
    dismissedIssueKey.value = activeSyncWarning.value.status
  }
}

async function openBackupSettings() {
  await navigateTo('Setup', { tab: 'data' })
  if (currentView.value === 'Setup') {
    window.dispatchEvent(new CustomEvent('switch-setup-tab', { detail: 'data' }))
  }
}

async function relinkSyncFolderFromBanner() {
  if (typeof window === 'undefined' || !window.showDirectoryPicker) {
    await openBackupSettings()
    return
  }
  try {
    const handle = await window.showDirectoryPicker({ mode: 'readwrite' })
    const settings = await settingsService.getSettings()
    await settingsService.saveSettings({ ...settings, backupDirHandle: handle, backupFileHandle: null })
    dismissedIssueKey.value = null
    await checkSyncStatus()
    await doQuickSync()
    window.dispatchEvent(new Event('backup-linked'))
  } catch (err) {
    if (err?.name !== 'AbortError') {
      await openBackupSettings()
    }
  }
}

async function doQuickSync() {
  if (isSyncing.value) return
  clearTimeout(autoSyncTimer)  // cancel pending auto-sync if user clicked manually
  isSyncing.value = true
  try {
    const result = await eventService.quickSyncBackup({ allowPrompt: true })
    if (result) {
      lastSyncedAt.value = result
      syncSuccess.value = true
      setTimeout(() => { syncSuccess.value = false }, 2500)
    } else {
      dismissedIssueKey.value = null
    }
  } finally {
    isSyncing.value = false
  }
}
</script>

<style scoped>
/* ── App shell ────────────────────────────────────────────────────────── */
.app-shell {
  display:        flex;
  flex-direction: column;
  height:         100dvh;   /* cap height so children can own their scroll */
  overflow:       hidden;
  background:     var(--bg-secondary);
}

/* ── Navigation bar ──────────────────────────────────────────────────── */
.app-nav {
  display:          flex;
  align-items:      center;
  justify-content:  space-between;
  padding:          0 16px;
  height:           56px;
  background:       var(--surface);
  box-shadow:       var(--shadow-sm);
  position:         sticky;
  top:              0;
  z-index:          200;
  border-bottom:    1px solid var(--border);
}

.app-nav__brand {
  display:     flex;
  align-items: center;
  gap:         8px;
}

.app-nav__logo {
  font-size: 1.3rem;
}

.app-nav__title {
  font-size:   1rem;
  font-weight: 700;
  color:       var(--text);
}

.app-nav__center {
  flex: 1;
  display: flex;
  justify-content: center;
  padding: 0 12px;
}

.app-nav__sync-btn {
  background:      transparent;
  border:          none;
  color:           var(--text-secondary);
  cursor:          pointer;
  padding:         6px;
  border-radius:   50%;
  margin-left:     8px;
  display:         flex;
  align-items:     center;
  justify-content: center;
  transition:      all 0.2s ease;
}

.app-nav__sync-btn:hover {
  background: var(--bg-secondary);
  color:      var(--primary);
}

.app-nav__sync-btn--success {
  color: var(--state-success) !important;
}

.app-nav__sync-btn--broken {
  color: var(--state-danger);
  animation: brokenPulse 2s ease-in-out infinite;
}

.app-nav__sync-btn--warn {
  color: var(--color-warn);
}

.app-nav__sync-btn:focus-visible {
  outline: 2px solid currentColor;
  outline-offset: 2px;
}

/* ── Slim Local Folder Sync Warning Banner ───────────────────────────── */
.app-sync-banner {
  display:         flex;
  align-items:     center;
  justify-content: space-between;
  gap:             12px;
  flex-wrap:       wrap;
  padding:         6px 16px;
  font-size:       0.82rem;
  border-bottom:   1px solid var(--border);
  flex-shrink:     0;
}

.app-sync-banner--danger {
  background:          var(--color-danger-bg);
  border-bottom-color: color-mix(in srgb, var(--color-danger) 35%, transparent);
  color:               var(--color-danger-text);
}

.app-sync-banner--warn {
  background:          var(--color-warn-bg);
  border-bottom-color: color-mix(in srgb, var(--color-warn) 35%, transparent);
  color:               var(--color-warn-text);
}

.app-sync-banner__info {
  display:     flex;
  align-items: center;
  gap:         8px;
  min-width:   0;
  flex:        1 1 280px;
}

.app-sync-banner__icon {
  flex-shrink: 0;
}

.app-sync-banner__actions {
  display:     flex;
  align-items: center;
  gap:         8px;
  flex-wrap:   wrap;
}

.app-sync-banner__btn {
  display:         inline-flex;
  align-items:     center;
  justify-content: center;
  min-block-size:  32px;
  padding:         4px 12px;
  border-radius:   var(--radius-sm);
  font-size:       0.78rem;
  font-weight:     600;
  cursor:          pointer;
  border:          1px solid transparent;
  transition:      opacity 0.15s ease, background 0.15s ease;
}

.app-sync-banner--danger .app-sync-banner__btn--primary {
  background:   color-mix(in srgb, var(--color-danger) 78%, black);
  border-color: color-mix(in srgb, var(--color-danger) 78%, black);
  color:        #ffffff;
}

.app-sync-banner--warn .app-sync-banner__btn--primary {
  background:   color-mix(in srgb, var(--color-warn) 62%, black);
  border-color: color-mix(in srgb, var(--color-warn) 62%, black);
  color:        #ffffff;
}

.app-sync-banner__btn--ghost {
  background:   var(--surface);
  border-color: var(--border);
  color:        var(--text-primary);
}

.app-sync-banner__btn:hover {
  opacity: 0.9;
}

.app-sync-banner__btn:focus-visible,
.app-sync-banner__close:focus-visible {
  outline:        2px solid currentColor;
  outline-offset: 2px;
}

.app-sync-banner__close {
  display:         inline-flex;
  align-items:     center;
  justify-content: center;
  min-block-size:  32px;
  min-inline-size: 32px;
  padding:         4px;
  border:          none;
  border-radius:   var(--radius-sm);
  background:      transparent;
  color:           currentColor;
  cursor:          pointer;
  opacity:         0.8;
}

.app-sync-banner__close:hover {
  background: var(--surface-hover);
  opacity:    1;
}

@media (pointer: coarse) {
  .app-nav__sync-btn,
  .app-sync-banner__btn,
  .app-sync-banner__close {
    min-block-size:  44px;
    min-inline-size: 44px;
  }
}

@keyframes brokenPulse {
  0%, 100% { opacity: 1; }
  50%       { opacity: 0.6; }
}

.app-nav__sync-btn--synced {
  color:      var(--state-success);
}

.app-nav__sync-btn--synced:hover {
  opacity: 0.8;
}

.app-nav__sync-btn--unsynced {
  color:      var(--primary); /* App loud blue theme */
}

.app-nav__sync-icon--pulse {
  animation: pulseBlue 2s infinite;
}

@keyframes pulseBlue {
  0% { transform: scale(1); opacity: 1; }
  50% { transform: scale(1.1); opacity: 0.8; }
  100% { transform: scale(1); opacity: 1; }
}

.app-nav__sync-icon--syncing { 
  opacity:   0.5; 
  animation: setupPulse 1s infinite alternate; 
}

@keyframes setupPulse {
  0%   { transform: scale(1); }
  100% { transform: scale(1.15); }
}

/* ── Tab strip ───────────────────────────────────────────────────────── */
.app-nav__tabs {
  display: flex;
  gap:     2px;
}

.app-nav__tab {
  display:         flex;
  flex-direction:  column;
  align-items:     center;
  gap:             2px;
  padding:         6px 10px;
  border:          none;
  border-radius:   var(--radius-sm);
  background:      transparent;
  cursor:          pointer;
  min-height:      44px;
  min-width:       44px;
  transition:      background 0.15s ease, color 0.15s ease;
}

.app-nav__tab:hover {
  background: var(--bg-secondary);
}

.app-nav__tab--active {
  background: var(--primary-light);
}

.app-nav__tab--active .app-nav__tab-label {
  color: var(--primary);
  font-weight: 700;
}

.app-nav__tab-icon {
  font-size: 1.1rem;
}

.app-nav__tab-label {
  font-size:  0.68rem;
  color:      var(--text-secondary);
  font-weight: 500;
}

@media (max-width: 850px) {
  .app-nav__tab-label {
    display: none;
  }
  .app-nav__tab {
    padding: 8px;
  }
  .app-nav__brand {
    gap: 4px;
  }
  .app-nav__title {
    display: none;
  }
}

@media (max-height: 760px) {
  .app-nav {
    height: 46px;
  }
  .app-nav__tab {
    min-height: 38px;
    padding: 4px 10px;
  }
  .app-nav__tab-icon {
    font-size: 1rem;
  }
}

/* ── Main content area ───────────────────────────────────────────────── */
.app-main {
  flex:     1;
  display:  flex;
  flex-direction: column;
  overflow: hidden;
}

/* ── Loading fallback ────────────────────────────────────────────────── */
.app-loading {
  display:         flex;
  align-items:     center;
  justify-content: center;
  flex:            1;
  color:           var(--text-secondary);
  font-size:       0.9rem;
}

.app-nav__dirty-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #f59e0b;
  margin-left: 4px;
  display: inline-block;
  box-shadow: 0 0 6px rgba(245, 158, 11, 0.8);
  animation: pulse-dot 2s infinite ease-in-out;
}

@keyframes pulse-dot {
  0%, 100% { transform: scale(1); opacity: 1; }
  50% { transform: scale(1.3); opacity: 0.7; }
}
</style>
