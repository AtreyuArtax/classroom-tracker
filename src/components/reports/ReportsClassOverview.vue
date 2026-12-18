<template>
  <div v-if="loading" class="reports__loading" aria-live="polite">Loading…</div>

  <div v-else class="reports__overview">

    <!-- ── Section 1: Executive KPI Ribbon ────────────────────────── -->
    <div class="reports__kpi-ribbon">

      <!-- Tile 1: Academics -->
      <div class="kpi-tile kpi-tile--academics">
        <div class="kpi-tile__header">
          <span class="kpi-tile__label"><GraduationCap :size="13" /> ACADEMICS</span>
          <div v-if="failingStudentsList.length > 0" class="kpi-tile__badge-wrap" tabindex="0">
            <span class="kpi-tile__badge kpi-tile__badge--danger kpi-tile__badge--interactive">
              <AlertTriangle :size="10" /> {{ failingStudentsList.length }} failing
            </span>

            <!-- Hover Popover listing failing students with click-to-Student360 -->
            <div class="kpi-tile__popover" role="region" aria-label="Failing Students">
              <div class="kpi-tile__popover-title">
                <span>Failing Students (&lt;50%)</span>
                <span class="kpi-tile__popover-count">{{ failingStudentsList.length }}</span>
              </div>
              <ul class="kpi-tile__popover-list">
                <li
                  v-for="st in failingStudentsList"
                  :key="'fail-' + st.studentId"
                  class="kpi-tile__popover-item"
                  role="button"
                  tabindex="0"
                  @click.stop="openFromQueue(st.studentId)"
                  @keydown.enter.stop="openFromQueue(st.studentId)"
                >
                  <span class="kpi-tile__popover-name" :title="st.name">{{ st.name }}</span>
                  <div class="kpi-tile__popover-right">
                    <span class="kpi-tile__popover-grade">{{ formatGradeDisplay(st.grade) }}</span>
                    <span class="kpi-tile__popover-arrow">→</span>
                  </div>
                </li>
              </ul>
              <div class="kpi-tile__popover-hint">Click a student to open Student 360 →</div>
            </div>
          </div>
          <span v-else class="kpi-tile__badge kpi-tile__badge--ok">
            <Check :size="10" /> All passing
          </span>
        </div>
        <div class="kpi-tile__body">
          <div class="kpi-tile__primary">
            <template v-if="isSBAR">
              <span class="kpi-tile__value">{{ classAverageBadge ? classAverageBadge.level : '—' }}</span>
            </template>
            <template v-else>
              <span class="kpi-tile__value">{{ classAverage !== null ? classAverage.toFixed(1) : '—' }}</span>
              <span class="kpi-tile__unit">%</span>
            </template>
          </div>
          <div class="kpi-tile__meta">
            <span class="kpi-tile__sub">Med: {{ isSBAR ? (classMedianBadge ? classMedianBadge.level : '—') : (classMedian !== null ? classMedian.toFixed(1) + '%' : '—') }}</span>
            <span class="kpi-tile__dot">·</span>
            <span class="kpi-tile__sub">{{ totalAssessmentsCount }} assessments</span>
          </div>
        </div>
      </div>

      <!-- Tile 2: Expectations (if SBAR or Expectations exist) -->
      <div v-if="isSBAR || totalExpectationsCount > 0" class="kpi-tile kpi-tile--expectations">
        <div class="kpi-tile__header">
          <span class="kpi-tile__label"><Target :size="13" /> EXPECTATIONS</span>
          <span v-if="strugglingExpectationsCount > 0" class="kpi-tile__badge kpi-tile__badge--danger">
            <AlertTriangle :size="10" /> {{ strugglingExpectationsCount }} &lt; 65%
          </span>
          <span v-else class="kpi-tile__badge kpi-tile__badge--ok">
            <Check :size="10" /> On target
          </span>
        </div>
        <div class="kpi-tile__body">
          <div class="kpi-tile__primary">
            <span class="kpi-tile__value">{{ assessedExpectationsCount }}</span>
            <span class="kpi-tile__unit">/ {{ totalExpectationsCount }}</span>
          </div>
          <div class="kpi-tile__meta">
            <span class="kpi-tile__sub">Standards evaluated</span>
            <template v-if="classEvaluationStats.missingCount > 0">
              <span class="kpi-tile__dot">·</span>
              <span class="kpi-tile__sub" style="color: #f59e0b; font-weight: 600;">{{ classEvaluationStats.missingCount }} missing</span>
            </template>
          </div>
        </div>
      </div>

      <!-- Tile 2 (Alt): Task Completion & Missing Work (Traditional / Non-SBAR) -->
      <div 
        v-else 
        class="kpi-tile kpi-tile--completion kpi-tile--clickable"
        title="Click to view missing tasks breakdown"
        @click="showMissingModal = true"
      >
        <div class="kpi-tile__header">
          <span class="kpi-tile__label"><ClipboardCheck :size="13" /> EVALUATION &amp; TASKS</span>
          <span v-if="classEvaluationStats.missingCount > 0" class="kpi-tile__badge kpi-tile__badge--warning">
            <AlertTriangle :size="10" /> {{ classEvaluationStats.missingCount }} missing
          </span>
          <span v-else-if="classEvaluationStats.completionRate !== null" class="kpi-tile__badge kpi-tile__badge--ok">
            <Check :size="10" /> All caught up
          </span>
        </div>
        <div class="kpi-tile__body">
          <div class="kpi-tile__primary">
            <span class="kpi-tile__value">{{ classEvaluationStats.completionRate !== null ? classEvaluationStats.completionRate : '—' }}</span>
            <span v-if="classEvaluationStats.completionRate !== null" class="kpi-tile__unit">%</span>
          </div>
          <div class="kpi-tile__meta">
            <span v-if="classEvaluationStats.missingCount > 0" class="kpi-tile__sub">
              Owed by <strong style="color: #f59e0b;">{{ classEvaluationStats.missingStudentsCount }} student{{ classEvaluationStats.missingStudentsCount !== 1 ? 's' : '' }}</strong>
              <span class="kpi-tile__click-hint">· View details ↗</span>
            </span>
            <span v-else class="kpi-tile__sub">
              All {{ totalAssessmentsCount }} assessments submitted
            </span>
          </div>
        </div>
      </div>

      <!-- Tile 3: Positive Recognition KPI (Shows when positive events exist) -->
      <div 
        v-if="positiveStats.totalCount > 0"
        class="kpi-tile kpi-tile--positive kpi-tile--clickable"
        title="Click to view positive recognition audit"
        @click="showPositiveModal = true"
      >
        <div class="kpi-tile__header">
          <span class="kpi-tile__label"><Star :size="13" /> RECOGNITION</span>
          <span class="kpi-tile__badge kpi-tile__badge--ok">
            <Sparkles :size="10" /> {{ positiveStats.uniqueStudentsCount }} student{{ positiveStats.uniqueStudentsCount !== 1 ? 's' : '' }}
          </span>
        </div>
        <div class="kpi-tile__body">
          <div class="kpi-tile__primary">
            <span class="kpi-tile__value">{{ positiveStats.totalCount }}</span>
            <span class="kpi-tile__unit">Logged</span>
          </div>
          <div class="kpi-tile__meta">
            <span class="kpi-tile__sub">
              Top: <strong>{{ positiveStats.topBehaviorLabel }}</strong> ({{ positiveStats.topBehaviorCount }})
              <span class="kpi-tile__click-hint">· View details ↗</span>
            </span>
          </div>
        </div>
      </div>

    </div>

    <!-- ── Section 2: Action Required + Primary Visual Area ─── -->
    <div class="reports__two-col">

      <!-- Left Column: Action Required Panel -->
      <div class="reports__followup-col">
        <div class="reports__col-header">
          <h4 class="reports__col-title">ACTION REQUIRED</h4>

          <div class="reports__col-pills">
            <button
              type="button"
              class="reports__col-badge reports__col-badge--btn"
              :class="{
                'reports__col-badge--zero': evaluatedActionItems.active.length === 0,
                'reports__col-badge--active-tab': actionQueueTab === 'active' && evaluatedActionItems.handled.length > 0
              }"
              @click="actionQueueTab = 'active'"
            >
              {{ evaluatedActionItems.active.length }} Flagged
            </button>
            <button
              v-if="evaluatedActionItems.handled.length > 0"
              type="button"
              class="reports__col-badge reports__col-badge--handled reports__col-badge--btn"
              :class="{ 'reports__col-badge--active-tab': actionQueueTab === 'handled' }"
              title="Switch to view addressed items"
              @click="actionQueueTab = actionQueueTab === 'handled' ? 'active' : 'handled'"
            >
              <CheckCircle2 :size="10" /> {{ evaluatedActionItems.handled.length }} Handled
            </button>
          </div>
        </div>

        <div class="reports__followup-scroll-wrap">
          <!-- VIEW A: Active Action Items (and pinned Pending Email confirmations) -->
          <template v-if="actionQueueTab === 'active' || evaluatedActionItems.handled.length === 0">
            <div v-if="evaluatedActionItems.active.length === 0 && visiblePendingEmails.length === 0" class="reports__followup-empty">
              <Check :size="15" class="reports__followup-ok-icon" />
              <span class="reports__followup-ok">No active alerts requiring attention</span>
            </div>

            <ul v-else class="reports__followup-list">
              <!-- Pinned Pending Email Confirmation Cards -->
              <li
                v-for="pe in visiblePendingEmails"
                :key="'pending-' + pe.studentId"
                class="reports__followup-item reports__followup-item--pending"
                @click="openFromQueue(pe.studentId)"
              >
                <div class="reports__followup-info">
                  <div class="reports__followup-row">
                    <span class="reports__followup-name" :title="pe.name">{{ pe.name }}</span>
                    <span class="reports__pending-inline-tag"><Mail :size="9" /> Confirm email?</span>
                  </div>
                  <div class="reports__followup-meta">
                    <span class="reports__followup-reason" :title="pe.note || pe.reason">
                      {{ pe.note || pe.reason || 'Email opened in mail app' }}
                    </span>
                  </div>
                </div>

                <div class="reports__followup-actions">
                  <button
                    type="button"
                    class="reports__btn-ack reports__btn-ack--confirm"
                    title="Confirm email was sent and mark alert handled"
                    @click.stop="confirmPendingEmailInline(pe)"
                  >
                    <Check :size="11" /> Sent
                  </button>
                  <button
                    type="button"
                    class="reports__btn-dismiss-pending"
                    title="Not sent — dismiss pending email prompt"
                    @click.stop="clearPendingEmail(pe.studentId)"
                  >
                    <X :size="11" />
                  </button>
                </div>
              </li>

              <!-- Active Flagged Student Cards -->
              <li
                v-for="(item, idx) in evaluatedActionItems.active"
                :key="item.studentId + '-' + item.reason"
                class="reports__followup-item"
                :class="[
                  `reports__followup-item--${item.severity}`,
                  { 'reports__followup-item--flip-up': idx >= Math.max(0, evaluatedActionItems.active.length - 3) }
                ]"
                @click="openFromQueue(item.studentId)"
              >
                <div class="reports__followup-info">
                  <div class="reports__followup-row">
                    <span class="reports__followup-name" :title="item.name">{{ item.name }}</span>
                    <span v-if="item.reTriggered" class="reports__retrigger-tag">Re-triggered</span>
                  </div>
                  <div class="reports__followup-meta">
                    <span v-if="item.grade !== null" class="reports__grade-badge" :class="{ 'reports__grade-badge--failing': item.grade < 50 }">
                      {{ formatGradeDisplay(item.grade) }}
                    </span>
                    <span class="reports__followup-reason" :title="item.reason">{{ item.reason }}</span>
                  </div>
                </div>

                <div class="reports__followup-actions">
                  <button 
                    class="reports__btn-ack" 
                    title="Mark as Addressed"
                    @click.stop="acknowledgeItem(item)"
                  >
                    <Check :size="11" /> Handled
                  </button>
                  <span class="reports__followup-arrow">→</span>
                </div>

                <!-- Sleek Rich Hover Tooltip showing all cut-off items -->
                <div class="reports__followup-tooltip" role="tooltip">
                  <div class="reports__tooltip-header">
                    <span class="reports__tooltip-name">{{ item.name }}</span>
                    <span v-if="item.grade !== null" class="reports__tooltip-grade" :class="{ 'reports__tooltip-grade--failing': item.grade < 50 }">
                      {{ formatGradeDisplay(item.grade) }}
                    </span>
                  </div>
                  <ul class="reports__tooltip-list">
                    <li v-for="(reasonPart, rIdx) in getReasonParts(item.reason)" :key="rIdx" class="reports__tooltip-item">
                      <span class="reports__tooltip-bullet" />
                      <span class="reports__tooltip-text">{{ formatReasonPart(reasonPart) }}</span>
                    </li>
                  </ul>
                  <div class="reports__tooltip-hint">Click card to open Dossier →</div>
                </div>
              </li>
            </ul>
          </template>

          <!-- VIEW B: Handled / Addressed Items -->
          <template v-else>
            <ul class="reports__handled-list">
              <li 
                v-for="item in evaluatedActionItems.handled" 
                :key="'handled-' + item.studentId" 
                class="reports__handled-item"
                role="button"
                tabindex="0"
                @click="openFromQueue(item.studentId)"
                @keydown.enter="openFromQueue(item.studentId)"
              >
                <div class="handled-info">
                  <span class="handled-name">{{ item.name }}</span>
                  <span class="handled-meta" :title="item.reason">Handled {{ item.ackDate }} · {{ item.reason }}</span>
                </div>
                <button 
                  class="reports__btn-reopen" 
                  title="Re-activate alert"
                  @click.stop="unacknowledgeItem(item.studentId)"
                >
                  <RotateCcw :size="11" /> Restore
                </button>
              </li>
            </ul>
          </template>
        </div>
      </div>

      <!-- Right Column: Primary Visual Display Container -->
      <div class="reports__visual-col">
        <!-- Sub-tab Switcher -->
        <div class="reports__visual-tabs">
          <button 
            class="reports__visual-tab-btn"
            :class="{ 'reports__visual-tab-btn--active': activeVisualTab === 'risk' }"
            @click="activeVisualTab = 'risk'"
          >
            <BarChart2 :size="14" /> Risk Matrix
          </button>
          <button 
            v-if="totalExpectationsCount > 0"
            class="reports__visual-tab-btn"
            :class="{ 'reports__visual-tab-btn--active': activeVisualTab === 'expectations' }"
            @click="activeVisualTab = 'expectations'"
          >
            <BookOpen :size="14" /> Expectations ({{ assessedExpectationsCount }}/{{ totalExpectationsCount }})
          </button>
          <button 
            class="reports__visual-tab-btn"
            :class="{ 'reports__visual-tab-btn--active': activeVisualTab === 'washroom' }"
            @click="activeVisualTab = 'washroom'"
          >
            <DoorOpen :size="14" /> Out of Class
          </button>
          <button 
            class="reports__visual-tab-btn"
            :class="{ 'reports__visual-tab-btn--active': activeVisualTab === 'absences' }"
            @click="activeVisualTab = 'absences'"
          >
            <UserX :size="14" /> Absences
          </button>
          <button 
            v-if="hasAnySurveyResponses"
            class="reports__visual-tab-btn"
            :class="{ 'reports__visual-tab-btn--active': activeVisualTab === 'mindset' }"
            @click="activeVisualTab = 'mindset'"
          >
            <Sparkles :size="14" /> Mindset &amp; Goals
          </button>
        </div>

        <!-- Tab 1: Expectation Mastery Heatmap -->
        <div v-if="activeVisualTab === 'expectations' && totalExpectationsCount > 0" class="reports__visual-pane">
          <ExpectationMasteryHeatmap 
            :active-class="reportClass"
            :assessments="assessments"
            :class-grades="classGrades"
            :active-grade-filter="activeGradeFilter"
            :events="allClassEvents"
            :sidebar-students="sidebarStudents"
          />
        </div>

        <!-- Tab 2: Student Risk Scatter Plot -->
        <div v-else-if="activeVisualTab === 'risk'" class="reports__visual-pane">
          <StudentRiskScatterPlot
            :sidebar-students="sidebarStudents"
            :class-grades="classGrades"
            :aggregates="aggregates"
            :all-class-events="allClassEvents"
            :is-sbar="isSBAR"
            @select-student="$emit('select-student', $event)"
          />
        </div>

        <!-- Tab 3: Out of Class Detail -->
        <div v-else-if="activeVisualTab === 'washroom'" class="reports__visual-pane">
          <OutOfClassAnalytics
            :sidebar-students="sidebarStudents"
            :all-class-events="allClassEvents"
            :period-events="periodEvents"
            :selected-period="selectedPeriod"
            :aggregates="aggregates"
            :report-class="reportClass"
            @select-student="$emit('select-student', $event)"
          />
        </div>

        <!-- Tab 4: Absences & Lates Stack-Rank -->
        <div v-else-if="activeVisualTab === 'absences'" class="reports__visual-pane">
          <AbsenceAnalytics
            :sidebar-students="sidebarStudents"
            :all-class-events="allClassEvents"
            :period-events="periodEvents"
            :selected-period="selectedPeriod"
            @select-student="$emit('select-student', $event)"
          />
        </div>

        <!-- Tab 4: Student Mindset & Goals Matrix -->
        <div v-else-if="activeVisualTab === 'mindset' && hasAnySurveyResponses" class="reports__visual-pane">
          <StudentMindsetAnalytics
            :sidebar-students="sidebarStudents"
            :class-grades="classGrades"
            :is-sbar="isSBAR"
            :class-id="props.reportClass?.classId || props.classId"
            @select-student="$emit('select-student', $event)"
            @survey-imported="$emit('survey-imported', $event)"
          />
        </div>

      </div>

    </div>

    <!-- ── Section 3: Recent Classroom Logs ──────────────────── -->
    <div class="reports__notes-card">
      <div class="reports__notes-header">
        <div class="reports__notes-title-group">
          <h4 class="reports__col-title">RECENT CLASSROOM LOGS</h4>
        </div>
        <button 
          type="button"
          class="reports__notes-toggle-btn" 
          @click="$emit('toggle-show-completed')"
        >
          {{ showCompletedNotes ? 'HIDE COMPLETED' : 'SHOW COMPLETED' }}
        </button>
      </div>

      <div v-if="recentNotes.length === 0" class="reports__notes-empty">
        No classroom notes logged yet.
      </div>

      <ul v-else class="reports__notes-list">
        <li v-for="note in recentNotes" :key="note.eventId" class="reports__note-item">
          <div class="reports__note-content">
            <div class="reports__note-top-row">
              <span 
                class="reports__note-student" 
                role="button"
                tabindex="0"
                :title="`View ${note.studentName}`"
                @click="$emit('select-student', note.studentId)"
                @keydown.enter="$emit('select-student', note.studentId)"
              >
                {{ note.studentName }}
              </span>
              <span v-if="getNoteLabel(note.code)" class="reports__note-type-badge">
                {{ getNoteLabel(note.code) }}
              </span>
              <span class="reports__note-time">{{ formatNoteTime(note.timestamp) }}</span>
              <button 
                type="button"
                class="reports__note-check-btn" 
                :class="{ 'reports__note-check-btn--checked': note.completed || note.isCompleted }"
                :title="(note.completed || note.isCompleted) ? 'Mark pending' : 'Mark complete'"
                @click="$emit('toggle-note-complete', note.eventId, note.completed ?? note.isCompleted)"
              >
                <Check :size="12" />
              </button>
            </div>
            <p class="reports__note-text" :class="{ 'reports__note-text--completed': note.completed || note.isCompleted }">
              {{ note.text || note.note }}
            </p>
          </div>
        </li>
      </ul>
    </div>

    <!-- Missing Tasks Drill-Down Modal -->
    <ReportsMissingTasksModal
      :show="showMissingModal"
      :missing-students-list="missingStudentsSummary"
      @close="showMissingModal = false"
      @select-student="$emit('select-student', $event)"
    />

    <!-- Positive Recognition Drill-Down Modal -->
    <ReportsPositiveModal
      :show="showPositiveModal"
      :positive-summary="positiveStats"
      @close="showPositiveModal = false"
      @select-student="$emit('select-student', $event)"
    />

  </div>
</template>

<script setup>
import { ref, computed, watch } from 'vue'
import { 
  UserCheck, Toilet, Activity, AlertTriangle, Check, 
  GraduationCap, Target, BookOpen, BarChart2,
  CheckCircle2, RotateCcw,
  ClipboardCheck, DoorOpen, Star, Sparkles, Mail, X, UserX
} from 'lucide-vue-next'
import { Bar } from 'vue-chartjs'
import ExpectationMasteryHeatmap from './ExpectationMasteryHeatmap.vue'
import StudentRiskScatterPlot from './StudentRiskScatterPlot.vue'
import OutOfClassAnalytics from './OutOfClassAnalytics.vue'
import AbsenceAnalytics from './AbsenceAnalytics.vue'
import StudentMindsetAnalytics from './StudentMindsetAnalytics.vue'
import ReportsMissingTasksModal from './ReportsMissingTasksModal.vue'
import ReportsPositiveModal from './ReportsPositiveModal.vue'
import { getSBARLevelBadge, calculateSBARExpectationMastery } from '../../utils/gradeCalcSBAR.js'
import { gradeMap } from '../../composables/useGradebook.js'
import { useClassroom } from '../../composables/useClassroom.js'
import { isCohortMatch, filterAssessmentsForSubject } from '../../utils/gradeCalc.js'
import { buildMissingSummary } from '../../utils/actionAlerts.js'
import { useActionAlerts } from '../../composables/useActionAlerts.js'

const props = defineProps({
  loading: { type: Boolean, default: false },
  attendanceRate: { type: [String, Number], default: null },
  aggregates: { type: Object, required: true },
  chronicallyAbsentCount: { type: Number, default: 0 },
  tripsPerStudentAvg: { type: [String, Number], default: '0.0' },
  notesLoggedCount: { type: Number, default: 0 },
  washroomChartData: { type: Object, required: true },
  washroomChartOptions: { type: Object, required: true },
  longTripsVisible: { type: Array, default: () => [] },
  longTripsExpanded: { type: Boolean, default: false },
  hasAnyNotes: { type: Boolean, default: false },
  recentNotes: { type: Array, default: () => [] },
  showCompletedNotes: { type: Boolean, default: false },
  // Academic & expectation props
  reportClass: { type: Object, default: null },
  classGrades: { type: Object, default: () => ({}) },
  assessments: { type: Array, default: () => [] },
  sidebarStudents: { type: Array, default: () => [] },
  allClassEvents: { type: Array, default: () => [] },
  periodEvents: { type: Array, default: () => [] },
  selectedPeriod: { type: String, default: 'week' },
  activeVisualTab: { type: String, default: null },
  activeGradeFilter: { type: String, default: 'all' },
  classId: { type: String, default: '' }
})

const emit = defineEmits([
  'select-student',
  'update:activeVisualTab',
  'toggle-longtrips-expand',
  'toggle-show-completed',
  'toggle-note-complete',
  'survey-imported'
])

const showMissingModal = ref(false)
const showPositiveModal = ref(false)
const { behaviorCodes } = useClassroom()

const behaviorCodesMap = computed(() => {
  const list = Array.isArray(behaviorCodes.value) ? behaviorCodes.value : []
  return Object.fromEntries(list.map(c => [c.codeKey, c]))
})

// Active enrolled student ID set
const activeStudentIds = computed(() => new Set((props.sidebarStudents || []).map(s => String(s.studentId))))

// Filtered positive recognition events for the active period/cohort
const positiveEvents = computed(() => {
  const events = Array.isArray(props.periodEvents) ? props.periodEvents : []
  return events.filter(e => {
    if (e.superseded) return false
    if (!activeStudentIds.value.has(String(e.studentId))) return false
    const config = behaviorCodesMap.value[e.code] || {}
    return e.category === 'positive' || config.category === 'positive'
  })
})

const positiveStats = computed(() => {
  const evts = positiveEvents.value
  const totalCount = evts.length
  if (totalCount === 0) {
    return {
      totalCount: 0,
      uniqueStudentsCount: 0,
      topBehaviorLabel: '',
      topBehaviorCount: 0,
      studentsList: []
    }
  }

  const studentMap = {}
  const behaviorCountMap = {}

  evts.forEach(e => {
    const sId = String(e.studentId)
    const st = props.sidebarStudents.find(s => String(s.studentId) === sId)
    const sName = st ? `${st.firstName} ${st.lastName}` : 'Student'
    const config = behaviorCodesMap.value[e.code] || {}
    const label = config.label || e.code

    behaviorCountMap[label] = (behaviorCountMap[label] || 0) + 1

    if (!studentMap[sId]) {
      studentMap[sId] = {
        studentId: sId,
        name: sName,
        photoUrl: st?.photoUrl,
        count: 0,
        events: []
      }
    }

    studentMap[sId].count++
    studentMap[sId].events.push({
      eventId: e.eventId,
      code: e.code,
      label,
      icon: config.icon || 'Star',
      timestamp: e.timestamp,
      note: e.note
    })
  })

  let topBehaviorLabel = ''
  let topBehaviorCount = 0
  Object.entries(behaviorCountMap).forEach(([lbl, cnt]) => {
    if (cnt > topBehaviorCount) {
      topBehaviorCount = cnt
      topBehaviorLabel = lbl
    }
  })

  const studentsList = Object.values(studentMap).sort((a, b) => b.count - a.count)

  return {
    totalCount,
    uniqueStudentsCount: Object.keys(studentMap).length,
    topBehaviorLabel,
    topBehaviorCount,
    studentsList
  }
})

const isSBAR = computed(() => props.reportClass?.gradingFramework === 'sbar')

function formatNoteTime(ts) {
  if (!ts) return ''
  const d = new Date(ts)
  const dateStr = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
  const timeStr = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }).toLowerCase()
  return `${dateStr}, ${timeStr}`
}

function getNoteLabel(code) {
  if (!code || code === 'note') return null
  return behaviorCodesMap.value[code]?.label || code
}

// Academic Calculations
const classAverage = computed(() => {
  if (totalAssessmentsCount.value === 0) return null
  const gradesArr = Object.entries(props.classGrades)
    .filter(([sId]) => activeStudentIds.value.has(String(sId)))
    .map(([, g]) => g?.overallGrade)
    .filter(g => g !== undefined && g !== null && !isNaN(Number(g)) && isFinite(Number(g)))
    .map(Number)
  if (gradesArr.length === 0) return null
  return gradesArr.reduce((a, b) => a + b, 0) / gradesArr.length
})

const classAverageBadge = computed(() => {
  if (classAverage.value === null) return null
  return getSBARLevelBadge(classAverage.value)
})

const classMedian = computed(() => {
  if (totalAssessmentsCount.value === 0) return null
  const gradesArr = Object.entries(props.classGrades)
    .filter(([sId]) => activeStudentIds.value.has(String(sId)))
    .map(([, g]) => g?.overallGrade)
    .filter(g => g !== undefined && g !== null && !isNaN(Number(g)) && isFinite(Number(g)))
    .map(Number)
    .sort((a, b) => a - b)
  if (gradesArr.length === 0) return null
  const mid = Math.floor(gradesArr.length / 2)
  return gradesArr.length % 2 !== 0 ? gradesArr[mid] : (gradesArr[mid - 1] + gradesArr[mid]) / 2
})

const classMedianBadge = computed(() => {
  if (classMedian.value === null) return null
  return getSBARLevelBadge(classMedian.value)
})

function formatGradeDisplay(overallPct) {
  if (overallPct === null || overallPct === undefined) return '—'
  if (isSBAR.value) {
    const badge = getSBARLevelBadge(overallPct)
    return badge.level
  }
  return `${Math.round(overallPct)}%`
}

const subjectAssessments = computed(() => {
  return filterAssessmentsForSubject(props.assessments, props.reportClass)
})

const totalAssessmentsCount = computed(() => subjectAssessments.value.length)

const failingStudentsList = computed(() => {
  const list = []
  Object.entries(props.classGrades).forEach(([sId, g]) => {
    if (
      activeStudentIds.value.has(String(sId)) &&
      g &&
      g.overallGrade !== undefined &&
      g.overallGrade !== null &&
      g.overallGrade < 50
    ) {
      const st = (props.sidebarStudents || []).find(s => String(s.studentId) === String(sId))
      const name = st ? `${st.lastName}, ${st.firstName}` : `Student ${sId}`
      list.push({
        studentId: String(sId),
        name,
        grade: Number(g.overallGrade)
      })
    }
  })
  return list.sort((a, b) => a.grade - b.grade)
})

const failingStudentsCount = computed(() => failingStudentsList.value.length)

// Expectation Calculations
const totalExpectationsCount = computed(() => {
  const cls = props.reportClass
  if (!cls) return 0

  if (cls.expectations && Array.isArray(cls.expectations) && cls.expectations.length > 0) {
    if (props.activeGradeFilter && props.activeGradeFilter !== 'all') {
      const filtered = cls.expectations.filter(e => !e.gradeLevel || isCohortMatch(e.gradeLevel, props.activeGradeFilter))
      return filtered.length
    }
    return cls.expectations.length
  }

  const units = cls.gradebookUnits || cls.units || []
  let total = 0
  units.forEach(u => {
    if (u.expectations && Array.isArray(u.expectations)) {
      total += u.expectations.length
    }
  })
  return total
})

const internalVisualTab = ref(
  props.activeVisualTab || (totalExpectationsCount.value > 0 ? 'expectations' : 'risk')
)

const activeVisualTab = computed({
  get() {
    return props.activeVisualTab || internalVisualTab.value
  },
  set(val) {
    internalVisualTab.value = val
    emit('update:activeVisualTab', val)
  }
})

const hasAnySurveyResponses = computed(() => {
  const students = (props.sidebarStudents && props.sidebarStudents.length > 0)
    ? props.sidebarStudents
    : Object.values(props.reportClass?.students || {})

  return students.some(s => {
    const survey = s.intakeSurvey || {}
    return Boolean(
      survey.courseConfidence ||
      survey.targetGrade ||
      survey.seatingPreference ||
      survey.helpSeeking ||
      survey.helpSeekingLabel ||
      survey.extracurricularsHobbies ||
      survey.curiosities ||
      survey.confidentialNote ||
      survey.completedAt ||
      s.preferredName ||
      s.pronouns
    )
  })
})

watch(hasAnySurveyResponses, (hasSurvey) => {
  if (!hasSurvey && activeVisualTab.value === 'mindset') {
    activeVisualTab.value = 'risk'
  }
})

watch(totalExpectationsCount, (newCount) => {
  if (newCount === 0 && activeVisualTab.value === 'expectations') {
    activeVisualTab.value = 'risk'
  } else if (newCount > 0 && !props.activeVisualTab && activeVisualTab.value === 'risk' && props.reportClass?.gradingFramework === 'sbar') {
    activeVisualTab.value = 'expectations'
  }
}, { immediate: true })

const assessedExpectationsCount = computed(() => {
  if (totalExpectationsCount.value === 0) return 0

  const clsExps = props.reportClass?.expectations || []
  const validExpCodes = new Set(clsExps.map(e => String(e.code || e.expectationId).toLowerCase()))

  const set = new Set()
  props.assessments.forEach(a => {
    const expIds = a.expectationIds || (a.expectationId ? [a.expectationId] : [])
    expIds.forEach(id => {
      const strId = String(id).toLowerCase()
      if (validExpCodes.size === 0 || validExpCodes.has(strId)) {
        set.add(strId)
      }
    })
  })
  return set.size
})

const strugglingExpectationsCount = computed(() => {
  const cls = props.reportClass
  if (!cls || !props.assessments || !props.assessments.length || !gradeMap.value) return 0

  const allClassExps = [
    ...(cls.expectations || []),
    ...((cls.gradebookUnits || []).flatMap(u => u.expectations || []))
  ]
  if (allClassExps.length === 0) return 0

  const expScores = {}

  if (isSBAR.value) {
    const algo = cls.sbarAlgorithm || 'decaying_average'
    const sbarMasteryMap = calculateSBARExpectationMastery(cls, props.assessments, gradeMap.value, algo, props.allClassEvents || [])
    Object.entries(sbarMasteryMap).forEach(([studentId, studentExpMap]) => {
      if (!studentExpMap) return
      if (activeStudentIds.value.size > 0 && !activeStudentIds.value.has(String(studentId))) return
      Object.entries(studentExpMap).forEach(([expCode, mObj]) => {
        if (mObj && mObj.score !== null && mObj.score !== undefined) {
          const key = String(expCode).toLowerCase()
          if (!expScores[key]) expScores[key] = []
          expScores[key].push(mObj.score)
        }
      })
    })
  } else {
    Object.entries(gradeMap.value).forEach(([assId, studentMap]) => {
      if (!studentMap) return
      const ass = props.assessments.find(a => String(a.assessmentId) === String(assId))
      if (!ass || ass.excluded) return
      const ids = ass.expectationIds && Array.isArray(ass.expectationIds) ? ass.expectationIds : (ass.expectationId ? [ass.expectationId] : [])
      const total = ass.scaledTotal || ass.totalPoints || 100

      Object.entries(studentMap).forEach(([studentId, gRecord]) => {
        if (!gRecord || gRecord.excluded || gRecord.missing) return
        if (activeStudentIds.value.size > 0 && !activeStudentIds.value.has(String(gRecord.studentId || studentId))) return

        let hasPerExpScores = false
        if (gRecord.expectationScores && typeof gRecord.expectationScores === 'object' && Object.keys(gRecord.expectationScores).length > 0) {
          Object.entries(gRecord.expectationScores).forEach(([expCode, val]) => {
            if (val != null && val !== '' && !isNaN(Number(val))) {
              const key = String(expCode).toLowerCase()
              if (!expScores[key]) expScores[key] = []
              expScores[key].push(Number(val))
              hasPerExpScores = true
            }
          })
        }
        if (!hasPerExpScores && ids.length > 0 && gRecord.resolvedScore != null && gRecord.resolvedScore !== '' && !isNaN(Number(gRecord.resolvedScore))) {
          const pct = (Number(gRecord.resolvedScore) / total) * 100
          ids.forEach(id => {
            const key = String(id).toLowerCase()
            if (!expScores[key]) expScores[key] = []
            expScores[key].push(pct)
          })
        }
      })
    })
  }

  let count = 0
  const evaluatedExps = new Set()
  allClassExps.forEach(exp => {
    const expId = exp.expectationId ? String(exp.expectationId).toLowerCase() : null
    const expCode = exp.code ? String(exp.code).toLowerCase() : null
    const key = expCode || expId
    if (!key || evaluatedExps.has(key)) return
    evaluatedExps.add(key)

    const scores = [
      ...(expId && expScores[expId] ? expScores[expId] : []),
      ...(expCode && expCode !== expId && expScores[expCode] ? expScores[expCode] : [])
    ]
    const validScores = scores
      .map(Number)
      .filter(v => !isNaN(v) && isFinite(v))
    if (validScores.length > 0) {
      const avg = validScores.reduce((a, b) => a + b, 0) / validScores.length
      if (avg < 65) count++
    }
  })

  return count
})

// Missing Tasks Breakdown & Audit
const missingStudentsSummary = computed(() => buildMissingSummary({
  studentList: (props.sidebarStudents || []).filter(s => activeStudentIds.value.has(String(s.studentId))),
  assessments: subjectAssessments.value || [],
  gradeMap: gradeMap.value,
  classGrades: props.classGrades
}))

// Task Completion & Evaluation Logistics
const classEvaluationStats = computed(() => {
  const activeStudents = (props.sidebarStudents || []).filter(s => activeStudentIds.value.has(String(s.studentId)))
  const astList = subjectAssessments.value || []
  
  if (activeStudents.length === 0 || astList.length === 0 || !gradeMap.value) {
    return {
      totalExpectedSlots: 0,
      recordedCount: 0,
      missingCount: 0,
      missingStudentsCount: 0,
      completionRate: null
    }
  }

  let totalExpectedSlots = 0
  let recordedCount = 0
  
  astList.forEach(ast => {
    if (ast.excluded) return
    const astIdStr = String(ast.assessmentId)
    const astMap = gradeMap.value[astIdStr] || {}

    activeStudents.forEach(st => {
      const sId = String(st.studentId)
      const g = astMap[sId]

      if (g && g.excluded) return

      totalExpectedSlots++

      if (g && g.resolvedScore !== null && g.resolvedScore !== undefined && !g.missing) {
        recordedCount++
      }
    })
  })

  const missingList = missingStudentsSummary.value
  const totalMissing = missingList.reduce((sum, s) => sum + s.tasks.length, 0)
  const completionRate = totalExpectedSlots > 0 
    ? Math.round((recordedCount / totalExpectedSlots) * 1000) / 10 
    : null

  return {
    totalExpectedSlots,
    recordedCount,
    missingCount: totalMissing,
    missingStudentsCount: missingList.length,
    completionRate
  }
})

// ── Action Required (shared with the Student360 action bar) ──────────
const {
  evaluated: sharedActionItems,
  acknowledge: acknowledgeItem,
  unacknowledge: unacknowledgeItem,
  pendingEmailList,
  clearPendingEmail,
  logContactAndHandle,
  enterFromQueue
} = useActionAlerts(computed(() => props.reportClass?.classId))
const actionQueueTab = ref('active')

const visiblePendingEmails = computed(() => {
  return (pendingEmailList.value || []).filter(item => activeStudentIds.value.has(String(item.studentId)))
})

async function confirmPendingEmailInline(pe) {
  if (!pe || !pe.studentId) return
  const note = (pe.note || '').trim() || 'Parent email sent'
  await logContactAndHandle(pe.studentId, note)
}

// Respect the sub-cohort filter: only show students currently in the sidebar
const evaluatedActionItems = computed(() => {
  const visible = item => activeStudentIds.value.has(item.studentId)
  return {
    active: sharedActionItems.value.active.filter(visible),
    handled: sharedActionItems.value.handled.filter(visible)
  }
})

watch(() => evaluatedActionItems.value.handled.length, (newLen) => {
  if (newLen === 0 && actionQueueTab.value === 'handled') {
    actionQueueTab.value = 'active'
  }
})

function openFromQueue(studentId) {
  enterFromQueue(studentId)
  emit('select-student', studentId)
}

function getReasonParts(reason) {
  if (!reason) return []
  return String(reason).split(' · ').map(s => s.trim()).filter(Boolean)
}

function formatReasonPart(part) {
  if (!part) return ''
  if (/^\d+\s+total$/.test(part)) {
    return `${part} absences`
  }
  return part
}
</script>

<style scoped>
.reports__loading { padding: 40px; text-align: center; font-weight: 600; color: var(--text-secondary); }
.reports__overview { flex: 1 0 auto; display: flex; flex-direction: column; gap: 8px; }

/* ── Section 1: Executive KPI Ribbon ────────────────────────── */
.reports__kpi-ribbon {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
  gap: 8px;
  flex-shrink: 0;
}
.kpi-tile {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  padding: 5px 10px;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 2px;
  min-height: 48px;
  box-sizing: border-box;
}
.kpi-tile--academics { border-left: 3px solid var(--primary); }
.kpi-tile--expectations { border-left: 3px solid #8b5cf6; }
.kpi-tile--completion { border-left: 3px solid #0ea5e9; }
.kpi-tile--positive { border-left: 3px solid #10b981; }
.kpi-tile--clickable {
  cursor: pointer;
  transition: border-color 0.15s ease, box-shadow 0.15s ease, background-color 0.15s ease;
}
.kpi-tile--clickable:hover {
  border-color: #0ea5e9;
  box-shadow: var(--shadow-sm);
  background: var(--surface-hover);
}
.kpi-tile--positive.kpi-tile--clickable:hover {
  border-color: #10b981;
}
.kpi-tile__click-hint {
  font-size: 0.68rem;
  color: var(--primary);
  margin-left: 4px;
  font-weight: 600;
}
.kpi-tile--interventions { border-left: 3px solid #f59e0b; }
.kpi-tile--attendance { border-left: 3px solid #10b981; }
.kpi-tile--climate { border-left: 3px solid #6366f1; }

.kpi-tile__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}
.kpi-tile__label {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 0.65rem;
  font-weight: 700;
  color: var(--text-secondary);
  letter-spacing: 0.04em;
}
.kpi-tile__badge {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  font-size: 0.62rem;
  font-weight: 700;
  padding: 1px 4px;
  border-radius: 4px;
  line-height: 1.2;
}
.kpi-tile__badge--danger {
  background: rgba(239, 68, 68, 0.12);
  color: #ef4444;
}
.kpi-tile__badge--warning {
  background: rgba(245, 158, 11, 0.12);
  color: #d97706;
}
.kpi-tile__badge--ok {
  background: rgba(16, 185, 129, 0.12);
  color: #059669;
}

.kpi-tile__badge-wrap {
  position: relative;
  display: inline-flex;
  outline: none;
}

.kpi-tile__badge--interactive {
  cursor: pointer;
  border: 1px solid transparent;
  transition: border-color 0.15s ease, background-color 0.15s ease;
}

.kpi-tile__badge-wrap:hover .kpi-tile__badge--interactive,
.kpi-tile__badge-wrap:focus-within .kpi-tile__badge--interactive {
  background: rgba(239, 68, 68, 0.2);
  border-color: rgba(239, 68, 68, 0.45);
}

.kpi-tile__popover {
  position: absolute;
  top: calc(100% + 6px);
  right: 0;
  width: 240px;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  box-shadow: 0 10px 25px -3px rgba(0, 0, 0, 0.25), 0 4px 6px -2px rgba(0, 0, 0, 0.12);
  padding: 8px 10px;
  z-index: 60;
  opacity: 0;
  visibility: hidden;
  pointer-events: none;
  transform: translateY(-4px);
  transition: opacity 0.16s ease, transform 0.16s ease, visibility 0.16s ease;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

/* Invisible hover bridge so moving the cursor from badge to popover doesn't close it */
.kpi-tile__popover::before {
  content: '';
  position: absolute;
  top: -8px;
  left: 0;
  right: 0;
  height: 8px;
}

.kpi-tile__badge-wrap:hover .kpi-tile__popover,
.kpi-tile__badge-wrap:focus-within .kpi-tile__popover {
  opacity: 1;
  visibility: visible;
  pointer-events: auto;
  transform: translateY(0);
}

.kpi-tile__popover-title {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 0.7rem;
  font-weight: 700;
  color: var(--text-secondary);
  padding-bottom: 4px;
  border-bottom: 1px solid var(--border);
}

.kpi-tile__popover-count {
  background: rgba(239, 68, 68, 0.12);
  color: #ef4444;
  padding: 0 5px;
  border-radius: 4px;
  font-size: 0.65rem;
}

.kpi-tile__popover-count--pending {
  background: var(--primary-light, rgba(59, 130, 246, 0.12));
  color: var(--primary);
}

.kpi-tile__popover--pending {
  left: 0;
  right: auto;
  width: 245px;
}

.kpi-tile__popover-item--pending {
  flex-direction: column;
  align-items: stretch;
  gap: 2px;
}

.kpi-tile__popover-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 6px;
}

.kpi-tile__popover-sub {
  font-size: 0.65rem;
  color: var(--text-secondary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.kpi-tile__popover-list {
  list-style: none;
  padding: 0;
  margin: 0;
  display: flex;
  flex-direction: column;
  gap: 3px;
  max-height: 200px;
  overflow-y: auto;
  scrollbar-gutter: stable;
  overscroll-behavior: contain;
}

.kpi-tile__popover-item {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  padding: 4px 6px;
  border-radius: var(--radius-sm);
  background: var(--surface-hover);
  border: 1px solid transparent;
  cursor: pointer;
  transition: background-color 0.12s ease, border-color 0.12s ease;
}

.kpi-tile__popover-item:hover,
.kpi-tile__popover-item:focus-visible {
  background: var(--surface);
  border-color: var(--primary);
  outline: none;
}

.kpi-tile__popover-name {
  font-size: 0.74rem;
  font-weight: 700;
  color: var(--text);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  min-width: 0;
}

.kpi-tile__popover-right {
  display: flex;
  align-items: center;
  gap: 5px;
  flex-shrink: 0;
}

.kpi-tile__popover-grade {
  font-size: 0.66rem;
  font-weight: 700;
  background: rgba(239, 68, 68, 0.12);
  color: #ef4444;
  padding: 1px 4px;
  border-radius: 3px;
}

.kpi-tile__popover-arrow {
  font-size: 0.75rem;
  color: var(--text-secondary);
  transition: transform 0.12s ease, color 0.12s ease;
}

.kpi-tile__popover-item:hover .kpi-tile__popover-arrow {
  color: var(--primary);
  transform: translateX(2px);
}

.kpi-tile__popover-hint {
  font-size: 0.63rem;
  font-weight: 600;
  color: var(--primary);
  padding-top: 2px;
  border-top: 1px solid var(--border);
}

.kpi-tile__body {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 6px;
  flex-wrap: wrap;
}
.kpi-tile__primary {
  display: flex;
  align-items: baseline;
  gap: 2px;
  white-space: nowrap;
  flex-shrink: 0;
}
.kpi-tile__value {
  font-size: 1.15rem;
  font-weight: 800;
  color: var(--text);
  line-height: 1.1;
}
.kpi-tile__unit {
  font-size: 0.72rem;
  font-weight: 600;
  color: var(--text-secondary);
}
.kpi-tile__meta {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 0.68rem;
  color: var(--text-secondary);
}
.kpi-tile__sub {
  white-space: nowrap;
}
.kpi-tile__dot {
  color: var(--border);
}

/* ── Section 2: Two-Column Split ────────────────────────────── */
.reports__two-col {
  flex: 1 0 auto;
  display: grid;
  grid-template-columns: minmax(300px, 340px) minmax(0, 1fr);
  grid-template-rows: 1fr;
  gap: 8px;
  min-width: 0;
  align-items: stretch;
}
@media (max-width: 1000px) {
  .reports__two-col {
    grid-template-columns: 1fr;
    grid-template-rows: auto;
  }
  .reports__followup-scroll-wrap {
    flex: none;
    min-height: 0;
  }
  .reports__followup-list,
  .reports__handled-list {
    position: static;
    max-height: 360px;
  }
}

.reports__followup-col {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  padding: 8px 10px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-height: 0;
  position: relative;
}
.reports__col-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 4px;
  flex-wrap: nowrap;
}
.reports__col-pills {
  display: flex;
  align-items: center;
  gap: 3px;
  margin-left: auto;
  flex-shrink: 0;
}
.reports__col-title {
  font-size: 0.7rem;
  font-weight: 700;
  color: var(--text-secondary);
  letter-spacing: 0.03em;
  margin: 0;
  white-space: nowrap;
}
.reports__col-badge {
  display: inline-flex;
  align-items: center;
  gap: 2.5px;
  font-size: 0.63rem;
  font-weight: 700;
  background: rgba(239, 68, 68, 0.12);
  color: #ef4444;
  padding: 2px 5px;
  border-radius: 4px;
  border: 1px solid transparent;
  white-space: nowrap;
}
.reports__col-badge--btn {
  cursor: pointer;
  transition: all 0.15s ease;
}
.reports__col-badge--btn:hover {
  filter: brightness(0.95);
}
.reports__col-badge--zero {
  background: rgba(16, 185, 129, 0.12);
  color: #059669;
}
.reports__col-badge--handled {
  background: rgba(16, 185, 129, 0.12);
  color: #059669;
}
.reports__col-badge--pending {
  background: var(--primary-light, rgba(59, 130, 246, 0.12));
  color: var(--primary);
}
.reports__col-badge--pending:hover {
  border-color: var(--primary);
}
.reports__col-badge--active-tab {
  border-color: currentColor;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.08);
}

.reports__followup-empty {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 10px;
  background: var(--surface-hover);
  border-radius: var(--radius-sm);
}
.reports__followup-ok-icon { color: #10b981; }
.reports__followup-ok { font-size: 0.75rem; color: var(--text-secondary); font-weight: 500; }

.reports__followup-scroll-wrap {
  position: relative;
  flex: 1 1 0px;
  min-height: 220px;
}

.reports__followup-list {
  position: absolute;
  inset: 0;
  list-style: none;
  padding: 0 2px 0 0;
  margin: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
  overflow-y: auto;
  scrollbar-gutter: stable;
  overscroll-behavior: contain;
}
.reports__followup-item {
  position: relative;
  display: flex;
  justify-content: space-between;
  align-items: center;
  background: var(--surface-hover);
  border: 1px solid var(--border);
  padding: 4px 8px;
  border-radius: var(--radius-sm);
  cursor: pointer;
  transition: border-color 0.15s ease, background 0.15s ease;
}
.reports__followup-item:hover {
  border-color: var(--primary);
  background: var(--surface);
  z-index: 40;
}
.reports__followup-item--danger,
.reports__followup-item--high {
  border-left: 3px solid #ef4444;
}
.reports__followup-item--warning,
.reports__followup-item--medium {
  border-left: 3px solid #f59e0b;
}
.reports__followup-item--pending {
  border-left: 3px solid var(--primary);
  background: color-mix(in srgb, var(--primary) 6%, var(--surface));
}
.reports__pending-inline-tag {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  font-size: 0.6rem;
  font-weight: 700;
  background: var(--primary-light, rgba(59, 130, 246, 0.14));
  color: var(--primary);
  padding: 1px 5px;
  border-radius: 3px;
  white-space: nowrap;
}
.reports__btn-ack--confirm {
  background: var(--primary);
  border-color: var(--primary);
  color: #fff;
}
.reports__btn-ack--confirm:hover {
  background: var(--primary);
  border-color: var(--primary);
  color: #fff;
  filter: brightness(0.93);
}
.reports__btn-dismiss-pending {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  color: var(--text-secondary);
  cursor: pointer;
  transition: all 0.15s ease;
  padding: 0;
}
.reports__btn-dismiss-pending:hover {
  background: rgba(239, 68, 68, 0.1);
  border-color: #ef4444;
  color: #ef4444;
}

/* ── Rich Action Required Hover Tooltip ── */
.reports__followup-tooltip {
  position: absolute;
  top: calc(100% + 4px);
  left: 0;
  width: 100%;
  box-sizing: border-box;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius-sm, 6px);
  box-shadow: 0 10px 25px -3px rgba(0, 0, 0, 0.28), 0 4px 6px -2px rgba(0, 0, 0, 0.15);
  padding: 8px 10px;
  z-index: 50;
  pointer-events: none;
  opacity: 0;
  visibility: hidden;
  transform: translateY(-3px);
  transition: opacity 0.16s ease, transform 0.16s ease, visibility 0.16s ease;
  transition-delay: 0.08s;
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.reports__followup-item--flip-up .reports__followup-tooltip {
  top: auto;
  bottom: calc(100% + 4px);
  transform: translateY(3px);
}

.reports__followup-item:hover .reports__followup-tooltip {
  opacity: 1;
  visibility: visible;
  transform: translateY(0);
}

.reports__tooltip-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  padding-bottom: 4px;
  border-bottom: 1px solid var(--border);
}

.reports__tooltip-name {
  font-size: 0.76rem;
  font-weight: 700;
  color: var(--text);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.reports__tooltip-grade {
  font-size: 0.68rem;
  font-weight: 700;
  padding: 1px 4px;
  border-radius: 3px;
  background: rgba(59, 130, 246, 0.12);
  color: #3b82f6;
  flex-shrink: 0;
}

.reports__tooltip-grade--failing {
  background: rgba(239, 68, 68, 0.12);
  color: #ef4444;
}

.reports__tooltip-list {
  list-style: none;
  padding: 0;
  margin: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.reports__tooltip-item {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  font-size: 0.72rem;
  line-height: 1.3;
}

.reports__tooltip-bullet {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: var(--primary);
  margin-top: 4px;
  flex-shrink: 0;
}

.reports__followup-item--danger .reports__tooltip-bullet,
.reports__followup-item--high .reports__tooltip-bullet {
  background: #ef4444;
}

.reports__followup-item--warning .reports__tooltip-bullet,
.reports__followup-item--medium .reports__tooltip-bullet {
  background: #f59e0b;
}

.reports__tooltip-text {
  flex: 1;
  color: var(--text);
  font-weight: 500;
}

.reports__tooltip-hint {
  font-size: 0.64rem;
  color: var(--primary);
  font-weight: 600;
  margin-top: 2px;
  display: flex;
  align-items: center;
  gap: 4px;
}
.reports__followup-info {
  display: flex;
  flex-direction: column;
  gap: 2px;
  overflow: hidden;
  min-width: 0;
}
.reports__followup-row {
  display: flex;
  align-items: center;
  gap: 4px;
}
.reports__followup-name {
  font-size: 0.76rem;
  font-weight: 700;
  color: var(--text);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.reports__retrigger-tag {
  font-size: 0.58rem;
  font-weight: 700;
  background: rgba(239, 68, 68, 0.15);
  color: #ef4444;
  padding: 1px 3px;
  border-radius: 3px;
  text-transform: uppercase;
}
.reports__followup-meta {
  display: flex;
  align-items: center;
  gap: 4px;
  overflow: hidden;
}
.reports__grade-badge {
  font-size: 0.65rem;
  font-weight: 700;
  background: rgba(59, 130, 246, 0.1);
  color: #3b82f6;
  padding: 1px 4px;
  border-radius: 3px;
  flex-shrink: 0;
}
.reports__grade-badge--failing {
  background: rgba(239, 68, 68, 0.1);
  color: #ef4444;
}
.reports__followup-reason {
  font-size: 0.68rem;
  color: var(--text-secondary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.reports__followup-actions {
  display: flex;
  align-items: center;
  gap: 3px;
  flex-shrink: 0;
  margin-left: 4px;
}
.reports__btn-ack {
  display: flex;
  align-items: center;
  gap: 2px;
  background: var(--surface);
  border: 1px solid var(--border);
  color: var(--text-secondary);
  font-size: 0.65rem;
  font-weight: 600;
  padding: 2px 5px;
  border-radius: var(--radius-sm);
  cursor: pointer;
  transition: all 0.15s ease;
}
.reports__btn-ack:hover {
  background: rgba(16, 185, 129, 0.1);
  border-color: #10b981;
  color: #059669;
}
.reports__followup-arrow {
  color: var(--text-secondary);
  font-size: 0.8rem;
}
.reports__followup-more {
  background: none;
  border: none;
  color: var(--primary);
  font-size: 0.75rem;
  font-weight: 600;
  cursor: pointer;
  padding: 2px 0;
  text-align: left;
}

/* Handled items */
.reports__handled-list {
  position: absolute;
  inset: 0;
  list-style: none;
  padding: 0 2px 0 0;
  margin: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
  overflow-y: auto;
  scrollbar-gutter: stable;
  overscroll-behavior: contain;
}
.reports__handled-item {
  display: flex;
  justify-content: space-between;
  align-items: center;
  background: var(--surface-hover);
  border: 1px dashed var(--border);
  border-left: 3px solid #10b981;
  padding: 5px 8px;
  border-radius: var(--radius-sm);
  cursor: pointer;
  transition: border-color 0.15s ease, background 0.15s ease;
}
.reports__handled-item:hover {
  background: var(--surface);
  border-color: var(--primary);
}
.handled-info { display: flex; flex-direction: column; gap: 1px; min-width: 0; }
.handled-name { font-size: 0.76rem; font-weight: 700; color: var(--text); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.handled-meta { font-size: 0.66rem; color: var(--text-secondary); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.reports__btn-reopen { display: flex; align-items: center; gap: 2px; background: var(--surface); border: 1px solid var(--border); color: var(--text-secondary); font-size: 0.65rem; font-weight: 600; padding: 2px 6px; border-radius: var(--radius-sm); cursor: pointer; flex-shrink: 0; margin-left: 4px; transition: all 0.15s ease; }
.reports__btn-reopen:hover { background: var(--surface-hover); color: var(--primary); border-color: var(--primary); }

/* Right Visual Column */
.reports__visual-col { display: flex; flex-direction: column; gap: 6px; min-width: 0; min-height: 0; width: 100%; }
.reports__visual-tabs { display: flex; gap: 4px; border-bottom: 1px solid var(--border); padding-bottom: 2px; flex-shrink: 0; }
.reports__visual-tab-btn { display: flex; align-items: center; gap: 4px; background: none; border: 1px solid transparent; padding: 3px 8px; border-radius: var(--radius-sm); font-size: 0.74rem; font-weight: 600; color: var(--text-secondary); cursor: pointer; transition: all 0.15s ease; }
.reports__visual-tab-btn:hover { background: var(--surface-hover); color: var(--text); }
.reports__visual-tab-btn--active { background: var(--surface); border-color: var(--border); color: var(--primary); box-shadow: var(--shadow-sm); }
.reports__visual-pane { flex: 1 0 auto; display: flex; flex-direction: column; background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius-md); padding: 8px 10px; }
.reports__chart-container { height: 220px; }
.reports__no-data { font-size: 0.78rem; color: var(--text-secondary); padding: 8px 0; }
.reports__long-trips { margin-top: 8px; }
.reports__section-title { font-size: 0.74rem; font-weight: 700; color: var(--text-secondary); margin: 0 0 4px 0; }
.reports__section-title--alert { color: #ef4444; }
.reports__list { list-style: none; padding: 0; margin: 0; display: flex; flex-direction: column; gap: 3px; font-size: 0.74rem; }
.reports__list--alert li { display: flex; justify-content: space-between; background: rgba(239, 68, 68, 0.05); padding: 3px 6px; border-radius: 4px; }
.reports__list-count { font-weight: 700; color: #ef4444; }

/* Section 3: Notes Card */
.reports__notes-card { flex-shrink: 0; background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius-md); padding: 8px 12px; margin-top: 0; }
.reports__notes-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px; }
.reports__notes-toggle-btn { background: none; border: none; color: var(--primary); font-size: 0.68rem; font-weight: 700; letter-spacing: 0.04em; cursor: pointer; padding: 1px 3px; }
.reports__notes-toggle-btn:hover { text-decoration: underline; }
.reports__notes-empty { font-size: 0.75rem; color: var(--text-secondary); font-style: italic; padding: 2px 0; }
.reports__notes-list { list-style: none; padding: 0; margin: 0; display: flex; flex-direction: column; gap: 5px; max-height: clamp(100px, 14vh, 160px); overflow-y: auto; padding-right: 2px; }
.reports__note-item { background: var(--bg-secondary); border: 1px solid var(--border); border-radius: var(--radius-sm); padding: 6px 10px; transition: background 0.15s, border-color 0.15s; }
.reports__note-item:hover { border-color: var(--border-hover, var(--border)); }
.reports__note-top-row { display: flex; align-items: center; gap: 6px; margin-bottom: 2px; }
.reports__note-student { font-weight: 700; font-size: 0.78rem; color: var(--text); cursor: pointer; transition: color 0.15s; }
.reports__note-student:hover { color: var(--primary); text-decoration: underline; }
.reports__note-type-badge { font-size: 0.65rem; font-weight: 600; padding: 1px 5px; border-radius: 4px; background: var(--surface); border: 1px solid var(--border); color: var(--text-secondary); }
.reports__note-time { margin-left: auto; font-size: 0.68rem; color: var(--text-secondary); }
.reports__note-check-btn { width: 20px; height: 20px; border-radius: 50%; border: 1px solid var(--border); background: var(--surface); color: transparent; display: flex; align-items: center; justify-content: center; cursor: pointer; transition: all 0.15s ease; flex-shrink: 0; }
.reports__note-check-btn:hover { border-color: var(--primary); color: var(--primary); }
.reports__note-check-btn--checked { background: var(--primary); border-color: var(--primary); color: #fff !important; }
.reports__note-text { font-size: 0.76rem; color: var(--text); line-height: 1.35; margin: 0; white-space: pre-wrap; word-break: break-word; }
.reports__note-text--completed { text-decoration: line-through; opacity: 0.6; }

@media (max-height: 820px) {
  .reports__overview { gap: 6px; }
  .reports__two-col { gap: 6px; }
  .reports__kpi-ribbon { gap: 6px; }
  .kpi-tile { padding: 4px 8px; min-height: 42px; }
  .kpi-tile__value { font-size: 1.05rem; }
  .reports__visual-pane { padding: 6px 8px; }
  .reports__notes-card { padding: 6px 10px; }
  .reports__notes-list { max-height: 105px; gap: 4px; }
  .reports__note-item { padding: 4px 8px; }
}
</style>
