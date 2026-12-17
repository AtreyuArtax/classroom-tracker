<template>
  <div class="dashboard">

    <!-- ── Header ──────────────────────────────────────────────────── -->
    <header class="dashboard__header">
      <div class="dashboard__header-left">
        <ClassSwitcher @navigate="emit('navigate', $event)" />

        <!-- Sub-Cohort / Grade Filter Pills -->
        <div v-if="activeClass && availableNaturalSubCohorts.length > 1" class="dashboard__subcohort-pills">
          <button
            v-for="opt in availableNaturalSubCohorts"
            :key="opt"
            class="subcohort-pill"
            :class="{ 'subcohort-pill--active': activeSubCohortFilter === opt }"
            @click="setActiveSubCohortFilter(opt)"
          >
            {{ opt === 'all' ? (activeClass?.classType === 'elementary' ? 'All Grades' : 'All Sections') : opt }}
          </button>
        </div>
      </div>

      <div class="dashboard__header-right">
        <!-- Students-out badge -->
        <div v-if="studentsOut.length > 0" class="dashboard__out-badge" aria-live="polite">
          <DoorOpen :size="16" />
          {{ studentsOut.length }} out
        </div>
        
        <!-- Test Day Button -->
        <button
          v-if="activeClass"
          class="dashboard__test-day-btn"
          :class="{ 'dashboard__test-day-btn--active': isTestDay }"
          :aria-pressed="isTestDay"
          @click="toggleTestDay"
          :title="isTestDay ? 'Test Day Active for this class — attendance, lates & hall departures are tagged. Click to turn off.' : 'Activate Test Day for this class'"
        >
          <span v-if="isTestDay" class="dashboard__test-day-pulse" aria-hidden="true" />
          <component :is="isTestDay ? CalendarCheck : Calendar" :size="17" />
          <span class="dashboard__test-day-label">{{ isTestDay ? 'Test Day · ON' : 'Test Day' }}</span>
        </button>

        <!-- Attendance History Button -->
        <button
          v-if="activeClass"
          class="dashboard__history-btn"
          :class="{ 'dashboard__history-btn--active': isHistoryOpen }"
          @click="isHistoryOpen = !isHistoryOpen"
          title="View Attendance History"
        >
          <History :size="17" />
          <span class="dashboard__history-label">History</span>
        </button>

        <!-- QR Scanner Toggle -->
        <button 
          v-if="activeClass && showScannerButton"
          class="dashboard__qr-btn" 
          @click="isScannerOpen = !isScannerOpen"
          :class="{ 'dashboard__qr-btn--active': isScannerOpen }"
          title="Toggle Student Kiosk Scanner"
        >
          <Scan :size="17" />
          <span class="dashboard__qr-label">Scanner</span>
        </button>

        <!-- Toggle Unassigned Roster Button (Only visible when unseated students exist) -->
        <button 
          v-if="activeClass && unseatedStudents.length > 0"
          class="dashboard__pool-toggle" 
          :class="{ 'dashboard__pool-toggle--active': isPoolOpen }"
          title="Toggle Unassigned Students Roster"
          @click="isPoolOpen = !isPoolOpen"
        >
          <Users :size="18" />
          <span class="dashboard__pool-toggle-label">Needs Seats</span>
          <span class="dashboard__pool-badge">{{ unseatedStudents.length }}</span>
        </button>

        <UndoButton v-if="activeClass" variant="dashboard" />
      </div>
    </header>

    <!-- ── QR Scanner Component ─── -->
    <!-- MOVED TO App.vue for persistence -->

    <!-- ── Content area ─────────────────────────────────────────────── -->
    <div class="dashboard__content">

      <!-- Grid fills all remaining space -->
      <section
        class="dashboard__grid-area"
        :class="{ 'dashboard__grid-area--test-day': activeClass && isTestDay }"
        aria-label="Seating chart"
      >
        <SeatingGrid v-if="activeClass" />
        <div v-if="activeClass" class="dashboard__room-front" aria-hidden="true">
          <span class="dashboard__room-front-line" />
          <span class="dashboard__room-front-label">Front of Room</span>
          <span class="dashboard__room-front-line" />
        </div>
        <div v-else-if="classList.length === 0" class="dashboard__getting-started">
          <div class="dashboard__getting-started-card">
            <!-- Returning User / Device Restore Callout -->
            <div class="dashboard__restore-banner">
              <div class="dashboard__restore-banner-icon">
                <RefreshCcw :size="20" />
              </div>
              <div class="dashboard__restore-banner-body">
                <h3 class="dashboard__restore-banner-title">
                  Setting up a new computer or restoring previous records?
                </h3>
                <p class="dashboard__restore-banner-desc">
                  If you previously linked a backup folder in your school OneDrive or Google Drive, you can reconnect it to restore all your classes, students, and marks in one click.
                </p>
              </div>
              <button 
                class="dashboard__restore-banner-btn" 
                @click="emit('navigate', 'Setup', { tab: 'data' })"
              >
                Reconnect Folder & Restore →
              </button>
            </div>

            <GettingStartedGuide />
            <div class="dashboard__getting-started-actions">
              <button class="dashboard__go-setup" @click="emit('navigate', 'Setup', { tab: 'manage' })">
                Go to Setup & Import CSV →
              </button>
            </div>
          </div>
        </div>
        <div v-else class="dashboard__empty">
          <p class="dashboard__empty-title">No class selected</p>
          <p class="dashboard__empty-sub">Go to <strong>Setup</strong> to select or create a class.</p>
          <button class="dashboard__go-setup" @click="emit('navigate', 'Setup', { tab: 'manage' })">Go to Setup →</button>
        </div>
      </section>

      <!-- Pool: fixed-width scrollable column to the right of the grid -->
      <Transition name="pop-pool">
        <aside v-if="activeClass && isPoolOpen" class="dashboard__pool" aria-label="Unassigned students">
          <div class="dashboard__pool-header">
            <h3 class="dashboard__pool-title">Unassigned ({{ unseatedStudents.length }})</h3>
            <button 
              class="dashboard__pool-auto-assign"
              title="Automatically assign seats"
              @click="onAutoAssign"
            >
              Auto
            </button>
          </div>
          <div 
            class="dashboard__pool-list"
            @dragover.prevent="isPoolDragOver = true"
            @dragleave.prevent="isPoolDragOver = false"
            @drop.prevent="onPoolDrop"
            :class="{ 'dashboard__pool-list--drop': isPoolDragOver }"
          >
            <div v-if="unseatedStudents.length === 0" class="dashboard__pool-empty">
              Drag a student here to remove from seat.
            </div>
            <div
              v-for="s in unseatedStudents"
              :key="s.studentId"
              class="dashboard__pool-item"
              draggable="true"
              @dragstart="onDragStart($event, s)"
            >
              <span class="dashboard__pool-name">{{ s.firstName }} {{ s.lastName }}</span>
              <GripVertical :size="16" class="dashboard__pool-drag" />
            </div>
          </div>
        </aside>
      </Transition>

    </div>

    <!-- ── Radial menu overlay (Teleport is inside the component) ─── -->
    <RadialMenu />

    <!-- ── Event Note Modal ─────────────────────────────────────────── -->
    <EventNoteModal
      v-if="!isAssessmentCode"
      v-model="noteModalOpen"
      :student-name="pendingStudentName"
      :behavior-code="pendingNoteCode"
      @save="onNoteSave"
      @cancel="onNoteCancel"
    />

    <AssessmentConversationModal
      v-slot:modal v-if="isAssessmentCode"
      v-model="noteModalOpen"
      :student-id="pendingNoteStudent?.studentId"
      :student-name="pendingStudentName"
      :active-class="activeClass"
      @save="onAssessmentSave"
      @cancel="onNoteCancel"
    />

    <!-- ── Student Profile Modal ────────────────────────────────────── -->
    <StudentProfileModal
      v-if="profileModalOpen && profileStudentId"
      v-model="profileModalOpen"
      v-model:student-id="profileStudentId"
      :class-id="profileClassId"
    />

    <!-- ── Attendance History Drawer ─────────────────────────────────── -->
    <AttendanceHistoryDrawer
      v-if="activeClass && isHistoryOpen"
      :class-record="activeClass"
      @close="isHistoryOpen = false"
    />

  </div>
</template>

<script setup>
/**
 * Dashboard.vue — View A: Active Instruction
 *
 * Wires SeatingGrid, RadialMenu, ClassSwitcher, and UndoButton together.
 * CLAUDE.md §4: no direct src/db/ imports.
 *
 * Update 01:
 *  - Mounts EventNoteModal: shown when useRadial.pendingNoteCode is set
 *  - Mounts StudentProfileModal: shown when useRadial.profileStudent is set
 */

import { ref, computed, watch, defineAsyncComponent } from 'vue'
import ClassSwitcher       from '../components/ClassSwitcher.vue'
import SeatingGrid         from '../components/SeatingGrid.vue'
import RadialMenu          from '../components/RadialMenu.vue'
import UndoButton          from '../components/UndoButton.vue'
const EventNoteModal                  = defineAsyncComponent(() => import('../components/EventNoteModal.vue'))
const AssessmentConversationModal     = defineAsyncComponent(() => import('../components/AssessmentConversationModal.vue'))
const StudentProfileModal             = defineAsyncComponent(() => import('../components/StudentProfileModal.vue'))
const GettingStartedGuide             = defineAsyncComponent(() => import('../components/setup/GettingStartedGuide.vue'))
const AttendanceHistoryDrawer         = defineAsyncComponent(() => import('../components/AttendanceHistoryDrawer.vue'))
import { DoorOpen, Users, GripVertical, Calendar, CalendarCheck, Scan, History, RefreshCcw } from 'lucide-vue-next'
import { useClassroom }    from '../composables/useClassroom.js'
import { useRadial }       from '../composables/useRadial.js'
import { loadGradebook, activeSubCohortFilter, setActiveSubCohortFilter, availableSubCohorts, availableNaturalSubCohorts } from '../composables/useGradebook.js'
import { getSectionColor } from '../utils/gradeColors.js'

const emit = defineEmits(['navigate'])

const {
  activeClass,
  classList,
  studentsOut,
  unseatedStudents,
  assignSeat,
  autoAssignSeats,
  students,
  behaviorCodes,
  logStandardEvent,
  logAssessmentEvent,
  isTestDay,
  toggleTestDay,
  isScannerOpen,
  showScannerButton,
  getClass,
} = useClassroom()

watch(() => activeClass.value?.classId, async (newClassId) => {
  if (newClassId) {
    const cls = await getClass(newClassId)
    if (cls) {
      await loadGradebook(cls)
    }
  }
}, { immediate: true })

const {
  pendingNoteCode,
  pendingNoteStudent,
  profileStudent,
} = useRadial()

// ─── attendance history drawer ────────────────────────────────────────────────
const isHistoryOpen = ref(false)

// ─── pool panel ───────────────────────────────────────────────────────────────

const isPoolDragOver = ref(false)
const isPoolOpen     = ref(unseatedStudents.value.length > 0)

watch(
  [() => activeClass.value?.classId, () => unseatedStudents.value.length],
  ([classId, count], [prevClassId, prevCount]) => {
    if (classId !== prevClassId) {
      // When switching classes, open the unassigned pool ONLY if this class has unseated students
      isPoolOpen.value = Boolean(classId && count > 0)
    } else if (count > 0 && (prevCount === 0 || prevCount === undefined)) {
      // If students became unseated within the same class, open the pool
      isPoolOpen.value = true
    } else if (count === 0 && prevCount > 0) {
      // If all students got seated within the same class, close the pool
      isPoolOpen.value = false
    }
  },
  { immediate: true }
)

function onDragStart(evt, student) {
  evt.dataTransfer.effectAllowed = 'move'
  evt.dataTransfer.setData('text/plain', JSON.stringify({
    studentId: student.studentId
  }))
}

async function onPoolDrop(evt) {
  isPoolDragOver.value = false
  const data = evt.dataTransfer.getData('text/plain')
  if (!data) return
  
  try {
    const payload = JSON.parse(data)
    if (payload.studentId && payload.fromRow !== undefined) {
      await assignSeat(payload.studentId, null)
    }
  } catch (err) {
    // ignore
  }
}

async function onAutoAssign() {
  await autoAssignSeats()
}

// ─── behavior codes map for passing to StudentProfileModal ────────────────────

const behaviorCodesMap = computed(() =>
  Object.fromEntries(behaviorCodes.value.map(c => [c.codeKey, c]))
)

// ─── Assessment / Note Modal Logic ──────────────────────────────────────────

const noteModalOpen = ref(false)

const isAssessmentCode = computed(() => pendingNoteCode.value?.codeKey === 'ac')

// Derived display name for the pending student
const pendingStudentName = computed(() => {
  const s = pendingNoteStudent.value
  if (!s) return ''
  const data = students.value[s.studentId]
  if (!data) return s.studentId
  return `${data.firstName} ${data.lastName}`
})

// Watch: when a requiresNote code is intercepted, open the modal
watch(pendingNoteCode, (code) => {
  if (code) noteModalOpen.value = true
})

async function onNoteSave(note) {
  const student = pendingNoteStudent.value
  const code    = pendingNoteCode.value
  if (!student || !code) return

  await logStandardEvent(student.studentId, code.codeKey, note)

  // Clear pending state
  pendingNoteCode.value    = null
  pendingNoteStudent.value = null
}

async function onAssessmentSave({ note, acType, acContext, acOutcome, unitId, expectationId, nextSteps }) {
  const student = pendingNoteStudent.value
  if (!student) return

  await logAssessmentEvent({
    studentId: student.studentId,
    note,
    acType,
    acContext,
    acOutcome,
    unitId,
    expectationId,
    nextSteps
  })

  // Clear pending state
  pendingNoteCode.value    = null
  pendingNoteStudent.value = null
}

function onNoteCancel() {
  pendingNoteCode.value    = null
  pendingNoteStudent.value = null
}

// ─── Student Profile Modal ────────────────────────────────────────────────────

const profileModalOpen  = ref(false)
const profileStudentId  = ref('')
const profileClassId    = ref('')

// Watch: when the radial sets profileStudent, open the modal
watch(profileStudent, (student) => {
  if (!student) return
  profileStudentId.value  = student.studentId
  profileClassId.value    = student.classId
  profileModalOpen.value  = true
  // Clear the radial ref so subsequent taps register correctly
  profileStudent.value = null
})
</script>

<style scoped>
.dashboard {
  display:        flex;
  flex-direction: column;
  flex:           1;
  height:         100%;
  overflow:       hidden;
}

/* ── Header ──────────────────────────────────────────────────────── */
.dashboard__header {
  display:         flex;
  align-items:     center;
  justify-content: space-between;
  padding:         8px 12px;
  min-height:      52px;
  box-sizing:      border-box;
  background:      var(--surface);
  border-bottom:   1px solid var(--border);
  box-shadow:      var(--shadow-sm);
  gap:             12px;
  flex-shrink:     0;
}

.dashboard__header-left {
  display: flex;
  align-items: center;
  gap: 12px;
}

.dashboard__subcohort-pills {
  display: flex;
  align-items: center;
  gap: 4px;
  background: var(--bg-secondary);
  padding: 3px;
  border-radius: var(--radius-md);
  border: 1px solid var(--border);
}

.subcohort-pill {
  padding: 5px 10px;
  border-radius: var(--radius-sm);
  font-size: 0.8rem;
  font-weight: 600;
  border: none;
  background: transparent;
  color: var(--text-secondary);
  cursor: pointer;
  transition: all 0.15s ease;
}

.subcohort-pill:hover {
  color: var(--text);
}

.subcohort-pill--active {
  background: var(--surface);
  color: var(--primary);
  box-shadow: var(--shadow-sm);
}

.dashboard__header-right {
  display:     flex;
  align-items: center;
  gap:         10px;
}

@media (max-width: 1000px) {
  .dashboard__header-right {
    gap: 6px;
  }
  .dashboard__pool-toggle,
  .dashboard__test-day-btn,
  .dashboard__history-btn,
  .dashboard__out-badge {
    padding: 8px 10px;
    min-width: 44px;
    justify-content: center;
  }
}

/* Pool Toggle Button */
.dashboard__pool-toggle {
  display:         flex;
  align-items:     center;
  justify-content: center;
  gap:             6px;
  padding:         6px 12px;
  background:      var(--bg-secondary);
  border:          1px solid var(--border);
  border-radius:   var(--radius-md);
  font-size:       0.85rem;
  font-weight:     600;
  color:           var(--text);
  cursor:          pointer;
  min-height:      36px;
  transition:      all 0.15s ease;
}

.dashboard__pool-toggle:hover {
  background: var(--border);
}

.dashboard__pool-toggle--active {
  background:   var(--primary-light);
  border-color: var(--primary);
  color:        var(--primary);
}

.dashboard__pool-badge {
  background: var(--primary);
  color: #ffffff;
  font-size: 0.72rem;
  font-weight: 700;
  padding: 1px 7px;
  border-radius: 10px;
  line-height: 1.2;
}

.dashboard__pool-toggle--active .dashboard__pool-badge {
  background: var(--primary);
  color: #ffffff;
}

@media (max-width: 1000px) {
  .dashboard__pool-toggle-label {
    display: none;
  }
}

/* Test Day Button */
.dashboard__test-day-btn {
  display:         flex;
  align-items:     center;
  justify-content: center;
  gap:             6px;
  padding:         0 12px;
  background:      var(--bg-secondary);
  border:          1px solid var(--border);
  border-radius:   var(--radius-md);
  font-size:       0.84rem;
  font-weight:     600;
  color:           var(--text);
  cursor:          pointer;
  height:          36px;
  box-sizing:      border-box;
  transition:      all 0.15s ease;
}

.dashboard__test-day-btn:hover {
  background: var(--border);
}

.dashboard__test-day-btn--active {
  background:   #d97706;
  border-color: #b45309;
  color:        #ffffff;
  box-shadow:   0 0 0 2px rgba(245, 158, 11, 0.25), 0 2px 6px rgba(217, 119, 6, 0.28);
}

.dashboard__test-day-btn--active:hover {
  background:   #b45309;
  border-color: #92400e;
}

.dashboard__test-day-pulse {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #fef3c7;
  box-shadow: 0 0 0 0 rgba(254, 243, 199, 0.8);
  animation: test-day-pulse 1.8s infinite ease-out;
  flex-shrink: 0;
}

@keyframes test-day-pulse {
  0%   { box-shadow: 0 0 0 0 rgba(254, 243, 199, 0.85); }
  70%  { box-shadow: 0 0 0 6px rgba(254, 243, 199, 0); }
  100% { box-shadow: 0 0 0 0 rgba(254, 243, 199, 0); }
}

/* Attendance History Button */
.dashboard__history-btn {
  display:         flex;
  align-items:     center;
  justify-content: center;
  gap:             6px;
  padding:         0 12px;
  background:      var(--bg-secondary);
  border:          1px solid var(--border);
  border-radius:   var(--radius-md);
  font-size:       0.84rem;
  font-weight:     600;
  color:           var(--text);
  cursor:          pointer;
  height:          36px;
  box-sizing:      border-box;
  transition:      all 0.15s ease;
}

.dashboard__history-btn:hover {
  background: var(--border);
}

.dashboard__history-btn--active {
  background:   var(--primary-light, rgba(0, 113, 227, 0.12));
  border-color: var(--primary);
  color:        var(--primary);
}

@media (max-width: 1000px) {
  .dashboard__pool-toggle-label,
  .dashboard__test-day-label,
  .dashboard__history-label,
  .dashboard__qr-label {
    display: none;
  }
}

/* Students-out badge */
.dashboard__out-badge {
  display:       flex;
  align-items:   center;
  gap:           5px;
  padding:       6px 12px;
  border-radius: var(--radius-md);
  background:    rgba(2, 132, 199, 0.1);
  color:         #0284c7;
  border:        1px solid rgba(2, 132, 199, 0.25);
  font-size:     0.85rem;
  font-weight:   600;
  min-height:    36px;
}

/* QR Scanner Button */
.dashboard__qr-btn {
  display:         flex;
  align-items:     center;
  justify-content: center;
  gap:             6px;
  padding:         6px 12px;
  background:      var(--bg-secondary);
  border:          1px solid var(--border);
  border-radius:   var(--radius-md);
  font-size:       0.85rem;
  font-weight:     600;
  color:           var(--text);
  cursor:          pointer;
  min-height:      36px;
  transition:      all 0.15s ease;
}

.dashboard__qr-btn:hover {
  background: var(--border);
}

.dashboard__qr-btn--active {
  background:   var(--primary-light);
  border-color: var(--primary);
  color:        var(--primary);
}

/* ── Grid area ───────────────────────────────────────────────────── */
.dashboard__grid-area {
  flex:           1;
  display:        flex;
  flex-direction: column;
  overflow:       hidden;
  padding:        8px 8px 4px 8px;
  min-height:     0;
  border-top:     3px solid transparent;
  transition:     border-color 0.2s ease, background-color 0.2s ease, box-shadow 0.2s ease;
}

.dashboard__grid-area--test-day {
  border-top-color: #f59e0b;
  background:       rgba(245, 158, 11, 0.045);
  box-shadow:       inset 0 0 0 1.5px rgba(245, 158, 11, 0.28);
}

/* ── Subtle Bottom Room Orientation Cue ─────────────────────────── */
.dashboard__room-front {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 12px;
  padding: 2px 16px 2px 16px;
  user-select: none;
  pointer-events: none;
}

.dashboard__room-front-line {
  flex: 1;
  max-width: 180px;
  height: 1px;
  background: var(--border);
  opacity: 0.7;
}

.dashboard__room-front-label {
  font-size: 0.65rem;
  font-weight: 700;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: var(--text-secondary);
  opacity: 0.6;
}

/* ── Test Day Active Banner ────────────────────────────────────────── */
.dashboard__test-day-banner {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 6px 12px;
  margin-bottom: 6px;
  background: linear-gradient(135deg, rgba(99, 102, 241, 0.12), rgba(139, 92, 246, 0.12));
  border: 1px solid rgba(99, 102, 241, 0.28);
  border-radius: var(--radius-md);
  color: var(--text);
  font-size: 0.84rem;
  backdrop-filter: blur(8px);
}

.dashboard__test-day-banner-content {
  display: flex;
  align-items: center;
  gap: 10px;
}

.dashboard__test-day-banner-icon {
  color: #6366f1;
  flex-shrink: 0;
}

.dashboard__test-day-banner-text {
  line-height: 1.3;
}

.dashboard__test-day-banner-dismiss {
  background: rgba(99, 102, 241, 0.14);
  color: #6366f1;
  border: 1px solid rgba(99, 102, 241, 0.3);
  padding: 4px 10px;
  border-radius: var(--radius-sm);
  font-size: 0.78rem;
  font-weight: 600;
  cursor: pointer;
  white-space: nowrap;
  transition: all 0.2s ease;
}

.dashboard__test-day-banner-dismiss:hover {
  background: #6366f1;
  color: white;
}

/* ── Empty state ─────────────────────────────────────────────────── */
.dashboard__empty {
  display:         flex;
  flex-direction:  column;
  align-items:     center;
  justify-content: center;
  gap:             12px;
  height:          100%;
  color:           var(--text-secondary);
  text-align:      center;
  padding:         40px;
}

.dashboard__empty-title {
  font-size:   1.2rem;
  font-weight: 600;
  color:       var(--text);
}

.dashboard__empty-sub {
  font-size: 0.9rem;
}

.dashboard__go-setup {
  margin-top:    8px;
  padding:       12px 24px;
  border:        none;
  border-radius: var(--radius-md);
  background:    var(--primary);
  color:         #fff;
  font-size:     0.95rem;
  font-weight:   600;
  cursor:        pointer;
  min-height:    44px;
  transition:    opacity 0.15s ease;
}

.dashboard__go-setup:active {
  opacity: 0.8;
}

/* ── Content Layout ─────────────────────────────────────────────── */
.dashboard__content {
  display:        flex;
  flex-direction: row;
  flex:           1;
  overflow:       hidden;
}

/* ── Pool — scrollable right-hand column ──────────────────────── */
.dashboard__pool {
  width:          200px;
  flex-shrink:    0;
  display:        flex;
  flex-direction: column;
  border-left:    1px solid var(--border);
  background:     var(--surface);
  box-shadow:     -2px 0 8px rgba(0,0,0,0.06);
  overflow:       hidden;
}

.dashboard__pool-header {
  display:         flex;
  justify-content: space-between;
  align-items:     center;
  padding:         6px 12px;
  background:      var(--bg-secondary);
  border-bottom:   1px solid var(--border);
}

.dashboard__pool-title {
  font-size:     0.8rem;
  font-weight:   700;
  color:         var(--text-secondary);
  margin:        0;
}

.dashboard__pool-auto-assign {
  background:    var(--primary);
  color:         white;
  border:        none;
  border-radius: var(--radius-sm);
  padding:       4px 8px;
  font-size:     0.75rem;
  font-weight:   600;
  cursor:        pointer;
  transition:    background 0.15s ease, transform 0.1s ease;
}

.dashboard__pool-auto-assign:hover {
  background:    var(--primary-hover);
}

.dashboard__pool-auto-assign:active {
  transform:     scale(0.95);
}

.dashboard__pool-list {
  flex:           1;
  overflow-y:     auto;
  padding:        6px;
  display:        flex;
  flex-direction: column;
  gap:            4px;
  transition:     background 0.2s ease;
}

.dashboard__pool-empty {
  padding:       20px 10px;
  text-align:    center;
  color:         var(--text-secondary);
  font-size:     0.8rem;
  border:        2px dashed var(--border);
  border-radius: var(--radius-sm);
  margin:        6px;
}

.dashboard__pool-list--drop {
  background: var(--primary-light);
}

.dashboard__pool-item {
  display:         flex;
  align-items:     center;
  justify-content: space-between;
  padding:         6px 10px;
  background:      var(--bg-secondary);
  border-radius:   var(--radius-sm);
  cursor:          grab;
  user-select:     none;
  border:          1px solid transparent;
  transition:      border-color 0.15s ease, box-shadow 0.15s ease;
}

.dashboard__pool-item:hover {
  border-color: var(--border);
  box-shadow:   var(--shadow-sm);
}

.dashboard__pool-item:active {
  cursor: grabbing;
}

.dashboard__pool-name {
  font-size:     0.82rem;
  font-weight:   600;
  color:         var(--text);
  white-space:   nowrap;
  overflow:      hidden;
  text-overflow: ellipsis;
}

.dashboard__pool-drag {
  color:     var(--text-secondary);
  font-size: 1rem;
}

/* ── Transitions ─────────────────────────────────────────────────── */
.pop-pool-enter-active,
.pop-pool-leave-active {
  transition: opacity 0.2s ease, transform 0.2s ease;
}

.pop-pool-enter-from,
.pop-pool-leave-to {
  opacity:   0;
  transform: scale(0.92) translateY(8px);
  transform-origin: bottom right;
}

/* Getting Started / Onboarding */
.dashboard__getting-started {
  display: flex;
  justify-content: center;
  align-items: flex-start;
  padding: 24px 16px;
  overflow-y: auto;
  height: 100%;
}

.dashboard__getting-started-card {
  background: var(--surface);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-sm);
  max-width: 900px;
  width: 100%;
  padding: 32px;
  display: flex;
  flex-direction: column;
  gap: 24px;
}

.dashboard__getting-started-actions {
  display: flex;
  justify-content: center;
  margin-top: 12px;
  border-top: 1px solid var(--border);
  padding-top: 24px;
}

/* ── Restore Callout Banner ── */
.dashboard__restore-banner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 16px 20px;
  background: var(--primary-light, #eef2ff);
  border: 1px solid color-mix(in srgb, var(--primary) 22%, transparent);
  border-radius: var(--radius-md, 12px);
  flex-wrap: wrap;
}

.dashboard__restore-banner-icon {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 38px;
  height: 38px;
  border-radius: var(--radius-sm, 8px);
  background: var(--primary);
  color: #ffffff;
  flex-shrink: 0;
}

.dashboard__restore-banner-body {
  flex: 1;
  min-width: 240px;
}

.dashboard__restore-banner-title {
  font-size: 0.96rem;
  font-weight: 700;
  color: var(--text);
  margin: 0 0 4px 0;
}

.dashboard__restore-banner-desc {
  font-size: 0.84rem;
  color: var(--text-secondary);
  margin: 0;
  line-height: 1.4;
}

.dashboard__restore-banner-btn {
  background: var(--primary);
  color: #ffffff;
  border: none;
  border-radius: var(--radius-sm, 8px);
  padding: 10px 16px;
  font-size: 0.86rem;
  font-weight: 600;
  cursor: pointer;
  white-space: nowrap;
  transition: opacity 0.15s ease, transform 0.15s ease;
  box-shadow: var(--shadow-sm);
}

.dashboard__restore-banner-btn:hover {
  opacity: 0.92;
  transform: translateY(-1px);
}
</style>
