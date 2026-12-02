<template>
  <div class="reports">
    <div class="reports__layout">

      <!-- ══ LEFT SIDEBAR ══════════════════════════════════════════════ -->
      <StudentSidebar 
        v-if="sidebarClassId && filteredClassList.length > 0"
        :students="filteredSidebarStudents"
        :selected-student-id="dossier.selectedStudentId.value"
        :show-academics="rightMode === 'dossier'"
        :is-privacy-mode="isPrivacyMode"
        :class-grades="classGrades"
        :student-trends="studentTrends"
        :is-collapsed="isSidebarCollapsed"
        @select-student="onSelectStudent"
        @navigate="$emit('navigate', $event)"
        @toggle-privacy="isPrivacyMode = !isPrivacyMode"
        @toggle-collapse="isSidebarCollapsed = !isSidebarCollapsed"
      />

      <!-- ══ RIGHT PANEL ════════════════════════════════════════════════ -->
      <div class="reports__panel" :class="{ 'reports__panel--sidebar-collapsed': isSidebarCollapsed && sidebarClassId && filteredClassList.length > 0 }">

        <!-- Pillar Navigation Bar + Grade Filter Pills + Inline Time Filter (Fixed Header, Hidden in Student 360 mode) -->
        <header v-if="rightMode !== 'dossier'" class="reports__header-bar">
          <div class="reports__pillar-nav" role="tablist" aria-label="Reports Mode">
            <button 
              class="reports__pillar-btn"
              :class="{ 'reports__pillar-btn--active': rightMode === 'overview' }"
              @click="switchPillar('overview')"
            >
              <BarChart2 :size="14" /> Reports Overview
            </button>
            <button 
              class="reports__pillar-btn"
              :class="{ 'reports__pillar-btn--active': rightMode === 'printhub' }"
              @click="switchPillar('printhub')"
            >
              <Send :size="14" /> Documents &amp; Communication
            </button>
            <button 
              class="reports__pillar-btn"
              :class="{ 'reports__pillar-btn--active': rightMode === 'learningskills' }"
              @click="switchPillar('learningskills')"
            >
              <Award :size="14" /> Learning Skills
            </button>
            <button 
              v-if="isCommentsEnabled"
              class="reports__pillar-btn"
              :class="{ 'reports__pillar-btn--active': rightMode === 'comments' }"
              @click="switchPillar('comments')"
            >
              <MessageSquareText :size="14" /> Report Comments
            </button>
          </div>

          <div class="reports__header-controls">
            <!-- Split Class Sub-Cohort Filter Pills -->
            <div v-if="availableSubCohortFilters.length > 1" class="sbar-grade-pills">
              <button 
                v-for="subFilter in availableSubCohortFilters" 
                :key="subFilter" 
                class="grade-pill"
                :class="{ 'grade-pill--active': activeSubCohortFilter === subFilter }"
                @click="activeSubCohortFilter = subFilter"
              >
                {{ subFilter === 'all' ? 'All' : subFilter }}
              </button>
            </div>

            <!-- Inline Time Period Filter (Visible in overview / analytics mode) -->
            <div v-if="rightMode === 'overview'" class="reports__period-row" role="group" aria-label="Time period">
              <button
                v-for="p in PERIOD_OPTIONS"
                :key="p.value"
                class="reports__period-btn"
                :class="{ 'reports__period-btn--active': selectedPeriod === p.value }"
                @click="selectedPeriod = p.value"
              >{{ p.label }}</button>
            </div>
          </div>
        </header>

        <main class="reports__main">
          <!-- ── PILLAR 3: STUDENT 360 DOSSIER ────────────────────────── -->
        <template v-if="rightMode === 'dossier' && dossier.selectedStudentId.value">
          <Student360 
            :student-id="dossier.selectedStudentId.value" 
            :class-id="sidebarClassId"
            @select-student="onSelectStudent"
            @close="switchPillar(previousModeBeforeDossier)"
          />
        </template>

        <!-- Loading -->
        <div v-else-if="dossier.loading.value" class="reports__loading" aria-live="polite">Loading…</div>

        <!-- Placeholder states -->
        <div v-else-if="!sidebarClassId || filteredClassList.length === 0" class="reports__placeholder">
          <BarChart2 :size="48" class="reports__placeholder-icon" />
          <p>Select a class to view reports and analytics</p>
        </div>

        <!-- ── PILLAR 2: DOCUMENTS & COMMUNICATION HUB ──────────────── -->
        <template v-else-if="rightMode === 'printhub'">
          <ReportsPrintHub
            :report-class="reportClass"
            :sidebar-students="sidebarStudents"
            @open-batch-print="showPrintModal = true"
            @open-print-grid="showPrintGridModal = true"
            @open-print-expectations="showPrintExpectationsModal = true"
            @open-print-classlist="showPrintClassListModal = true"
            @open-print-calendar="showPrintCalendarModal = true"
            @open-print-seating="showPrintSeatingModal = true"
            @open-email-broadcast="showEmailBroadcastModal = true"
            @download-csv="handleDownloadCsv"
            @download-comments="handleDownloadComments"
          />
        </template>

        <!-- ── PILLAR 3: LEARNING SKILLS MATRIX ─────────────────────── -->
        <template v-else-if="rightMode === 'learningskills'">
          <ReportsLearningSkills
            :report-class="reportClass"
            :sidebar-students="filteredSidebarStudents"
          />
        </template>

        <!-- ── PILLAR 4: REPORT CARD COMMENTS ───────────────────────── -->
        <template v-else-if="rightMode === 'comments'">
          <!-- Elementary Homeroom View -->
          <ElementaryCommentGenerator
            v-if="reportClass?.classType === 'elementary'"
            :report-class="reportClass"
            :sidebar-students="filteredSidebarStudents"
            :assessments="assessmentsList"
            :events="allClassEvents"
            @back="switchPillar('overview')"
          />
          <!-- Secondary Course View -->
          <ReportsCommentGenerator
            v-else
            :report-class="reportClass"
            :sidebar-students="filteredSidebarStudents"
            :assessments="assessmentsList"
            :events="allClassEvents"
            @back="switchPillar('overview')"
          />
        </template>


        <!-- ── PILLAR 1: CLASS ANALYTICS ────────────────────────────── -->
        <template v-else>
          <!-- Class Overview & Analytics Panel -->

          <!-- Class Overview & Analytics Panel -->
          <ReportsClassOverview
            :loading="loading"
            :attendance-rate="attendanceRate"
            :aggregates="aggregates"
            :chronically-absent-count="chronicallyAbsentCount"
            :trips-per-student-avg="tripsPerStudentAvg"
            :notes-logged-count="notesLoggedCount"
            :washroom-chart-data="washroomChartData"
            :washroom-chart-options="washroomChartOptions"
            :long-trips-visible="longTripsVisible"
            :long-trips-expanded="longTripsExpanded"
            :has-any-notes="hasAnyNotes"
            :recent-notes="recentNotes"
            :show-completed-notes="showCompletedNotes"
            :report-class="effectiveReportClass"
            :class-grades="classGrades"
            :assessments="assessmentsList"
            :sidebar-students="filteredSidebarStudents"
            :all-class-events="allClassEvents"
            :period-events="reportData"
            :selected-period="selectedPeriod"
            :active-visual-tab="activeVisualTab"
            :active-grade-filter="activeGradeFilter"
            @update:active-visual-tab="activeVisualTab = $event"
            @select-student="onSelectStudent"
            @toggle-longtrips-expand="longTripsExpanded = !longTripsExpanded"
            @toggle-show-completed="showCompletedNotes = !showCompletedNotes"
            @toggle-note-complete="onToggleNoteComplete"
            @survey-imported="onSurveyImported"
          />
        </template>

        </main>
      </div>
    </div>

    <!-- Batch Print Modal Component -->
    <ReportsBatchPrintModal
      :show="showPrintModal"
      :sidebar-students="sidebarStudents"
      :sidebar-class-id="sidebarClassId"
      :report-class="reportClass"
      :initial-cohort="activeSubCohortFilter"
      @close="showPrintModal = false"
    />

    <!-- Print Final Grades Grid Modal -->
    <PrintGradesGridModal
      v-if="showPrintGridModal"
      :class-record="reportClass"
      :class-grades="classGrades"
      :teacher-name="teacherName"
      :initial-cohort="activeSubCohortFilter"
      @close="showPrintGridModal = false"
    />

    <!-- Print Expectation Mastery Audit Modal -->
    <PrintExpectationsModal
      v-if="showPrintExpectationsModal"
      :show="showPrintExpectationsModal"
      :report-class="reportClass"
      :assessments="assessmentsList"
      :class-grades="classGrades"
      :grade-map="gradeMap"
      :teacher-name="teacherName"
      :events="allClassEvents"
      :initial-cohort="activeSubCohortFilter"
      @close="showPrintExpectationsModal = false"
    />

    <!-- Print Class Roster Modal -->
    <PrintClassListModal
      v-if="showPrintClassListModal"
      :class-record="reportClass"
      :teacher-name="teacherName"
      :initial-cohort="activeSubCohortFilter"
      @close="showPrintClassListModal = false"
    />

    <!-- Print Semester Calendar Modal -->
    <PrintCalendarModal
      v-if="showPrintCalendarModal"
      :show="showPrintCalendarModal"
      :report-class="reportClass"
      @close="showPrintCalendarModal = false"
    />

    <!-- Print Classroom Seating Chart Modal -->
    <PrintSeatingChartModal
      v-if="showPrintSeatingModal"
      :show="showPrintSeatingModal"
      :report-class="reportClass"
      :class-list="filteredClassList"
      :teacher-name="teacherName"
      @close="showPrintSeatingModal = false"
    />

    <!-- Class Broadcast & BCC Email Modal -->
    <ClassEmailBroadcastModal
      v-if="showEmailBroadcastModal"
      :show="showEmailBroadcastModal"
      :class-record="reportClass"
      :teacher-name="teacherName"
      :initial-cohort="activeSubCohortFilter"
      @close="showEmailBroadcastModal = false"
    />
  </div>
</template>

<script setup>
import { ref, reactive, computed, watch, onMounted, onUnmounted, defineAsyncComponent } from 'vue'
import { BarChart2, Printer, User, Award, Send, MessageSquareText } from 'lucide-vue-next'

import { useClassroom } from '../composables/useClassroom.js'
import { getEffectiveClassRecord, getStudentEffectiveGrade } from '../composables/useElementary.js'
import { isCohortMatch } from '../utils/gradeCalc.js'
import { activeSubjectId, gradeMutationSignal, activeClassRecord } from '../composables/useClassroomState.js'
import { useStudentDossier } from '../composables/useStudentDossier.js'
import { refreshActionAlerts } from '../composables/useActionAlerts.js'
import * as classService from '../db/classService.js'
import * as eventService from '../db/eventService.js'
import { toMinutes } from '../db/eventService.js'
const Student360                   = defineAsyncComponent(() => import('../components/dossier/Student360.vue'))
import StudentSidebar from '../components/StudentSidebar.vue'
const PrintGradesGridModal         = defineAsyncComponent(() => import('../components/PrintGradesGridModal.vue'))
const PrintExpectationsModal       = defineAsyncComponent(() => import('../components/reports/PrintExpectationsModal.vue'))
const PrintClassListModal          = defineAsyncComponent(() => import('../components/PrintClassListModal.vue'))
const PrintCalendarModal           = defineAsyncComponent(() => import('../components/reports/PrintCalendarModal.vue'))
const PrintSeatingChartModal       = defineAsyncComponent(() => import('../components/reports/PrintSeatingChartModal.vue'))
const ClassEmailBroadcastModal     = defineAsyncComponent(() => import('../components/ClassEmailBroadcastModal.vue'))
import ReportsClassOverview from '../components/reports/ReportsClassOverview.vue'
const ReportsBatchPrintModal       = defineAsyncComponent(() => import('../components/reports/ReportsBatchPrintModal.vue'))
import ReportsPrintHub from '../components/reports/ReportsPrintHub.vue'
const ReportsLearningSkills        = defineAsyncComponent(() => import('../components/reports/ReportsLearningSkills.vue'))
const ReportsCommentGenerator      = defineAsyncComponent(() => import('../components/reports/ReportsCommentGenerator.vue'))
const ElementaryCommentGenerator   = defineAsyncComponent(() => import('../components/reports/ElementaryCommentGenerator.vue'))
import { calculateClassGrades, getAssessmentsByClass, getAssessmentPercentage } from '../db/gradebookService.js'
import { loadGradebook, clearGradebook, assessments as gbAssessments, gradeMap, activeGradeFilter, filteredMilestones, globalMilestones } from '../composables/useGradebook.js'
import { useMessage } from '../composables/useMessage.js'
import { formatLocalDate } from '../utils/dates.js'
import { formatStudentReportCardSummary } from '../utils/reportFormatter.js'
import { calculateSBARExpectationMastery } from '../utils/gradeCalcSBAR.js'
import { getSectionColor } from '../utils/gradeColors.js'
import { getSchoolDaysInRange } from '../utils/schoolDayUtils.js'

import { 
  Chart as ChartJS, 
  Title, 
  Tooltip, 
  Legend, 
  BarElement, 
  CategoryScale, 
  LinearScale 
} from 'chart.js'

ChartJS.register(Title, Tooltip, Legend, BarElement, CategoryScale, LinearScale)

const props = defineProps({
  studentId: String,
  classId: String,
  from: String
})

const {
  activeClass,
  behaviorCodes,
  classList,
  filteredClassList,
  switchClass,
  academicTerms,
  teacherName,
  thresholds,
  nonSchoolDays
} = useClassroom()

const dossier = useStudentDossier()
const { select, alert: showAlert } = useMessage()

const sidebarClassId = ref(activeClass.value?.classId || filteredClassList.value[0]?.classId || null)
const reportData = ref([])
const allClassEvents = ref([])
const assessmentsList = ref([])
const currentDateRange = ref(null)
const loading = ref(false)

watch(filteredClassList, (newList) => {
  if (newList.length > 0) {
    const stillExists = newList.find(c => c.classId === sidebarClassId.value)
    if (!stillExists) {
      sidebarClassId.value = newList[0].classId
      dossier.clearStudent()
      dossier.loadSidebarClass(newList[0].classId)
      runReport(true)
    }
  } else {
    sidebarClassId.value = null
    dossier.clearStudent()
    dossier.loadSidebarClass(null)
    clearGradebook()
  }
}, { immediate: true })

watch(sidebarClassId, () => {
  longTripsExpanded.value = false
  showCompletedNotes.value = false
})

watch([activeClass, activeSubjectId], async ([newClass, newSub], [oldClass, oldSub]) => {
  if (newClass) {
    const classChanged = !oldClass || newClass.classId !== oldClass.classId
    const subjectChanged = newSub !== oldSub
    if (classChanged) {
      sidebarClassId.value = newClass.classId
      dossier.clearStudent()
      dossier.loadSidebarClass(newClass.classId)
      if (rightMode.value === 'dossier') {
        rightMode.value = 'overview'
      }
    }
    if (classChanged || subjectChanged) {
      await runReport(true)
    }
  } else {
    sidebarClassId.value = null
    dossier.clearStudent()
    clearGradebook()
    await runReport(true)
  }
})

const isSidebarCollapsed = ref(false)
const isPrivacyMode = ref(false)

const studentTrends = computed(() => {
  if (!reportClass.value?.students || !gbAssessments.value || !gradeMap.value) return {}
  
  const productAssessments = [...gbAssessments.value]
    .filter(a => {
      if (a.excluded || a.target === 'individual' || a.isFormative || a.purpose === 'formative') return false
      if (a.assessmentType === 'observation' || a.assessmentType === 'conversation') return false
      return true
    })
    .sort((a, b) => new Date(a.date) - new Date(b.date))
    
  if (productAssessments.length === 0) return {}
  
  const trends = {}
  Object.keys(reportClass.value.students).forEach(studentId => {
    if (reportClass.value.students[studentId].archived) return
    const data = []
    productAssessments.forEach(a => {
      const grade = gradeMap.value[a.assessmentId]?.[studentId]
      const percentage = getAssessmentPercentage ? getAssessmentPercentage(a, grade) : null
      if (percentage !== null && !isNaN(percentage) && isFinite(percentage)) {
        data.push(Math.round(percentage * 10) / 10)
      }
    })
    trends[studentId] = data
  })
  return trends
})

watch(isSidebarCollapsed, () => {
  setTimeout(() => {
    window.dispatchEvent(new Event('resize'))
  }, 350)
})

// ── Feature Flag: Report Card Comments (?comments=1 to enable, ?comments=0 to disable) ──
const isCommentsEnabled = ref(localStorage.getItem('feature_comments_enabled') === 'true')

function checkCommentsFlag() {
  const urlParams = new URLSearchParams(window.location.search)
  const hash = window.location.hash
  if (urlParams.get('comments') === '1' || urlParams.get('comments') === 'true' || hash.includes('comments')) {
    localStorage.setItem('feature_comments_enabled', 'true')
    isCommentsEnabled.value = true
  } else if (urlParams.get('comments') === '0' || urlParams.get('comments') === 'false') {
    localStorage.removeItem('feature_comments_enabled')
    isCommentsEnabled.value = false
  }
}

function handleSecretKeydown(e) {
  // Secret hotkey toggle: Option + Shift + C (Mac) or Alt + Shift + C (Windows)
  if (e.altKey && e.shiftKey && (e.key === 'C' || e.key === 'c')) {
    e.preventDefault()
    isCommentsEnabled.value = !isCommentsEnabled.value
    if (isCommentsEnabled.value) {
      localStorage.setItem('feature_comments_enabled', 'true')
    } else {
      localStorage.removeItem('feature_comments_enabled')
      if (rightMode.value === 'comments') {
        switchPillar('overview')
      }
    }
  }
}

const rightMode = ref('overview') // 'overview' | 'printhub' | 'dossier' | 'learningskills' | 'comments'
const previousModeBeforeDossier = ref('overview')
const activeVisualTab = ref(null)

function switchPillar(mode) {
  if (mode === 'comments' && !isCommentsEnabled.value) {
    rightMode.value = 'overview'
    return
  }
  const wasDossier = rightMode.value === 'dossier'
  rightMode.value = mode
  if (mode !== 'dossier') {
    dossier.clearStudent()
  }
  if (wasDossier && mode === 'overview') {
    runReport(true)
  }
}

onMounted(async () => {
  checkCommentsFlag()
  window.addEventListener('keydown', handleSecretKeydown)

  const urlParams = new URLSearchParams(window.location.search)
  if ((urlParams.get('comments') === '1' || window.location.hash.includes('comments')) && isCommentsEnabled.value) {
    rightMode.value = 'comments'
  }

  if (props.classId) {
    sidebarClassId.value = props.classId
    switchClass(props.classId)
  }

  if (sidebarClassId.value) {
    dossier.loadSidebarClass(sidebarClassId.value)
    if (props.studentId) {
      const targetClass = (activeClass.value && activeClass.value.classId === sidebarClassId.value)
        ? activeClass.value
        : (classList.value.find(c => c.classId === sidebarClassId.value) || activeClass.value)
      if (targetClass) {
        await loadGradebook(targetClass, activeSubjectId.value)
      }
      onSelectStudent(props.studentId)
    } else {
      await runReport()
    }
  }
})

onUnmounted(() => {
  window.removeEventListener('keydown', handleSecretKeydown)
})

const sidebarStudents = dossier.sidebarStudents

const activeSubCohortFilter = ref('all')

const activeClassType = computed(() => {
  const rawClass = classList.value?.find(c => c.classId === sidebarClassId.value) ?? activeClass.value
  return rawClass?.classType || 'secondary'
})

const availableSubCohortFilters = computed(() => {
  const rawClass = classList.value?.find(c => c.classId === sidebarClassId.value) ?? activeClass.value
  if (!rawClass) return []
  const isElem = rawClass.classType === 'elementary'
  const set = new Set()
  const studentsMap = rawClass.students ?? {}
  Object.values(studentsMap).forEach(st => {
    if (!st.archived) {
      const tag = isElem ? st.gradeLevel : st.courseCode
      if (tag && tag.trim()) set.add(tag.trim())
    }
  })
  if (sidebarStudents.value) {
    sidebarStudents.value.forEach(st => {
      const tag = isElem ? st.gradeLevel : st.courseCode
      if (tag && tag.trim()) set.add(tag.trim())
    })
  }
  if (set.size <= 1) return []
  return ['all', ...Array.from(set).sort()]
})

const filteredSidebarStudents = computed(() => {
  let list = sidebarStudents.value || []
  if (activeSubCohortFilter.value !== 'all' && availableSubCohortFilters.value.length > 1) {
    const isElem = activeClassType.value === 'elementary'
    list = list.filter(s => {
      const tag = isElem
        ? (getStudentEffectiveGrade(s, activeSubjectId.value) || s.gradeLevel)
        : s.courseCode
      return isCohortMatch(tag, activeSubCohortFilter.value)
    })
  }
  return list
})

const selectedPeriod = ref('week')
const PERIOD_OPTIONS = [
  { label: 'Week', value: 'week' },
  { label: 'Last Week', value: 'last_week' },
  { label: 'Month', value: 'month' },
  { label: 'Semester', value: 'semester' },
]

watch(selectedPeriod, () => {
  if (rightMode.value === 'overview') runReport(true)
})

watch(gradeMutationSignal, signal => {
  if (!signal || !signal.classId || signal.classId !== sidebarClassId.value) return
  if (rightMode.value === 'overview') {
    runReport(true)
  }
})

async function onSelectStudent(studentId) {
  if (rightMode.value !== 'dossier') {
    previousModeBeforeDossier.value = rightMode.value
  }
  rightMode.value = 'dossier'
  await dossier.loadStudent(sidebarClassId.value, studentId)
}

async function onSurveyImported() {
  if (sidebarClassId.value) {
    await dossier.loadSidebarClass(sidebarClassId.value)
    const target = classList.value?.find(c => c.classId === sidebarClassId.value)
    if (target) {
      await loadGradebook(target, activeSubjectId.value)
    }
  }
}

const showPrintModal = ref(false)
const showPrintGridModal = ref(false)
const showPrintExpectationsModal = ref(false)
const showPrintClassListModal = ref(false)
const showPrintCalendarModal = ref(false)
const showPrintSeatingModal = ref(false)
const showEmailBroadcastModal = ref(false)

const reportClass = computed(() => {
  if (!sidebarClassId.value) return null
  if (activeClass.value && activeClass.value.classId === sidebarClassId.value) {
    return activeClass.value
  }
  return classList.value.find(c => c.classId === sidebarClassId.value) ?? null
})

const effectiveReportClass = computed(() => {
  if (!reportClass.value) return null
  return getEffectiveClassRecord(reportClass.value, activeSubjectId.value)
})

const availableGradeFilters = computed(() => {
  const rawClass = classList.value.find(c => c.classId === sidebarClassId.value) ?? activeClass.value
  if (rawClass?.classType !== 'elementary') return ['all']
  const studentsMap = rawClass?.students ?? {}
  const grades = new Set()
  Object.values(studentsMap).forEach(st => {
    if (!st.archived && st.gradeLevel) {
      grades.add(st.gradeLevel)
    }
  })
  if (sidebarStudents.value) {
    sidebarStudents.value.forEach(st => {
      if (st.gradeLevel) grades.add(st.gradeLevel)
    })
  }
  const sorted = Array.from(grades).sort()
  return sorted.length > 1 ? ['all', ...sorted] : ['all']
})

const reportStudents = computed(() => {
  const studentsMap = reportClass.value?.students ?? {}
  const active = {}
  for (const [id, s] of Object.entries(studentsMap)) {
    if (!s.archived) active[id] = s
  }
  return active
})

const aggregates = reactive({
  attendance: {
    totalAbsences: 0,
    testDayAbsences: 0,
    totalLates: 0,
    testDayLates: 0,
    avgAbsences: 0,
    avgAbsencesPerWeek: 0,
    avgLatesPerWeek: 0,
    avgLateDuration: 0,
    topAbsentees: []
  },
  washroom: {
    totalTrips: 0,
    testDayTrips: 0,
    totalDuration: 0,
    avgDuration: 0,
    avgTripsPerWeek: 0,
    studentTrips: [],
    longTrips: []
  },
  behavior: {
    topCode: null,
    totalRedirects: 0,
    testDayRedirects: 0,
    totalParentContacts: 0,
    redirectAlerts: []
  }
})

const classGrades = ref({})
const showCompletedNotes = ref(false)

const recentNotes = computed(() => {
  const studentsMap = reportStudents.value
  let filtered = allClassEvents.value
    .filter(e => e.note && e.note.trim() && e.code !== 'ac' && e.code !== 'pc' && !e.superseded && !e.note.startsWith('[ob]') && !e.note.startsWith('[cv]'))
  
  if (!showCompletedNotes.value) {
    filtered = filtered.filter(e => !e.completed)
  }

  return filtered
    .sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp))
    .map(e => ({
      ...e,
      text: e.note,
      isCompleted: !!e.completed,
      studentName: studentsMap[e.studentId] ? `${studentsMap[e.studentId].firstName} ${studentsMap[e.studentId].lastName}` : 'Unknown Student'
    }))
    .slice(0, 12)
})

const hasAnyNotes = computed(() => {
  return allClassEvents.value.some(e => e.note && e.note.trim() && e.code !== 'ac' && e.code !== 'pc' && !e.superseded && !e.note.startsWith('[ob]') && !e.note.startsWith('[cv]'))
})

async function onToggleNoteComplete(eventId, currentStatus) {
  const target = allClassEvents.value.find(e => e.eventId === eventId)
  const newStatus = currentStatus !== undefined ? !currentStatus : (target ? !target.completed : true)
  if (target) {
    target.completed = newStatus
  }
  await eventService.updateEvent(eventId, { completed: newStatus })
  await runReport(true)
}

async function handleDownloadCsv(type) {
  if (type === 'learning_skills') {
    if (!sidebarClassId.value || !filteredSidebarStudents.value.length) return
    try {
      const { getLearningSkillsByClass, exportAllLearningSkillsCsv } = await import('../composables/useLearningSkills.js')
      const { saveAs } = await import('file-saver')
      const list = await getLearningSkillsByClass(sidebarClassId.value)
      const blob = exportAllLearningSkillsCsv(reportClass.value, filteredSidebarStudents.value, list)
      const name = reportClass.value?.name || 'Class'
      saveAs(blob, `${name.replace(/[^a-zA-Z0-9_-]/g, '_')}_Learning_Skills_All_Terms.csv`)
    } catch (err) {
      console.error('Failed to export learning skills CSV:', err)
    }
    return
  }
  alert(`Preparing CSV export for ${type}...`)
}

async function handleDownloadComments(withNames) {
  const rawClass = reportClass.value
  const classObj = effectiveReportClass.value || rawClass
  if (!rawClass || !classObj) return

  const reportType = await select(
    'Select the report card term for this comment export.',
    ['Midterm', 'Final'],
    'Select Report Type'
  )
  if (!reportType) return

  try {
    const isGradebookLoaded = activeClassRecord.value &&
      activeClassRecord.value.classId === classObj.classId &&
      (classObj.classType !== 'elementary' || activeClassRecord.value.activeSubjectId === activeSubjectId.value)

    if (!isGradebookLoaded) {
      await loadGradebook(rawClass, activeSubjectId.value)
    }

    const grades = (classGrades.value && Object.keys(classGrades.value).length > 0)
      ? classGrades.value
      : await calculateClassGrades(classObj)

    let classEvents = allClassEvents.value
    if (!classEvents || classEvents.length === 0) {
      const activeStudentIds = new Set(filteredSidebarStudents.value.map(s => s.studentId))
      const allEventsRaw = await eventService.getEventsByClass(sidebarClassId.value)
      classEvents = allEventsRaw.filter(e => activeStudentIds.has(e.studentId))
    }

    const dr = eventService.getDateRangeForClassPeriod(selectedPeriod.value, rawClass, academicTerms.value)
    const midtermMs = filteredMilestones.value?.find(m => m.name?.toLowerCase() === 'midterm') ||
                      globalMilestones.value?.find(m => m.name?.toLowerCase() === 'midterm')
    const midtermDate = midtermMs?.date || 'N/A'

    const sbarMasteryMap = classObj.gradingFramework === 'sbar'
      ? calculateSBARExpectationMastery(
          classObj,
          gbAssessments.value || [],
          gradeMap.value || {},
          classObj.sbarAlgorithm || 'decaying_average',
          classEvents
        )
      : null

    let csvContent = withNames
      ? 'Student,Course,Progress Summary\r\n'
      : 'Row,Course,Progress Summary\r\n'

    const studentsToExport = filteredSidebarStudents.value.length > 0
      ? filteredSidebarStudents.value
      : Object.values(classObj.students || {}).filter(s => !s.archived)

    studentsToExport.forEach((studentItem, index) => {
      const sId = studentItem.studentId
      const s = classObj.students?.[sId] || studentItem
      if (!s) return

      const studentGrades = grades?.[sId] || {}
      const overallGrade = studentGrades.overallGrade ?? null
      const formattedGrade = overallGrade !== null ? `${Math.round(overallGrade)}%` : 'N/A'

      const studentEvents = classEvents.filter(e => {
        if (e.studentId !== sId) return false
        const dateStr = e.timestamp?.slice(0, 10)
        if (dr?.from && dateStr < dr.from) return false
        if (dr?.to && dateStr > dr.to) return false
        return true
      })
      const nonSuperseded = studentEvents.filter(e => !e.superseded)
      const absences = nonSuperseded.filter(e => e.code === 'a').length
      const lates = nonSuperseded.filter(e => e.code === 'l').length

      const studentAssessments = (gbAssessments.value || [])
        .filter(a => a.purpose !== 'administrative' && !a.excluded)
        .map(a => {
          const g = gradeMap.value?.[a.assessmentId]?.[sId]
          return {
            ...a,
            score: g?.resolvedScore ?? null,
            attempts: g?.attempts || [],
            missing: g?.missing,
            excluded: Boolean(a.excluded || g?.excluded)
          }
        })
        .filter(a => !a.excluded && (a.target !== 'individual' || String(a.targetStudentId) === String(sId)))

      const results = studentGrades.categoryResults || {}
      const categoryAverages = (classObj.gradebookCategories || []).map(cat => ({
        name: cat.name,
        score: results[cat.categoryId]?.percentage ?? null
      }))

      const text = formatStudentReportCardSummary({
        student: s,
        classRecord: classObj,
        includeName: withNames,
        reportType,
        midtermDate,
        formattedGrade,
        absences,
        lates,
        assessments: studentAssessments,
        categoryAverages,
        events: studentEvents,
        expectationMastery: sbarMasteryMap?.[sId] || null,
        lineEnding: '\r\n'
      })

      const escapedText = `"${text.replace(/"/g, '""')}"`
      const escapedCourse = `"${(classObj.courseCode || classObj.name || '').replace(/"/g, '""')}"`

      if (withNames) {
        const escapedName = `"${`${s.lastName || ''}, ${s.firstName || ''}`.trim().replace(/"/g, '""')}"`
        csvContent += `${escapedName},${escapedCourse},${escapedText}\r\n`
      } else {
        csvContent += `${index + 1},${escapedCourse},${escapedText}\r\n`
      }
    })

    const { saveAs } = await import('file-saver')
    const className = (rawClass.name || 'Class').replace(/[^a-zA-Z0-9_-]/g, '_')
    const date = formatLocalDate(new Date())
    const filename = `${className}-report-card-comments-${reportType.toLowerCase()}-${withNames ? 'with-names' : 'anonymous'}-${date}.csv`
    const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' })
    saveAs(blob, filename)
  } catch (err) {
    console.error('Failed to export report card comments CSV:', err)
    await showAlert('Failed to export report card comments CSV: ' + err.message)
  }
}

let reportRunId = 0

async function runReport(silent = false) {
  if (!sidebarClassId.value) return
  const runId = ++reportRunId
  if (!silent) loading.value = true
  try {
    const dr = eventService.getDateRangeForClassPeriod(selectedPeriod.value, reportClass.value, academicTerms.value)
    currentDateRange.value = dr
    
    const currentClass = await classService.getClass(sidebarClassId.value)
    if (runId !== reportRunId) return
    const activeStudents = {}
    Object.entries(currentClass?.students || {}).forEach(([id, s]) => {
      if (!s.archived) activeStudents[id] = s
    })
    const activeStudentIds = new Set(Object.keys(activeStudents))
    const studentsMap = activeStudents
    const studentCount = activeStudentIds.size

    // Single IDB fetch for all class events, filtering active students and date range in-memory
    const allEventsRaw = await eventService.getEventsByClass(sidebarClassId.value)
    if (runId !== reportRunId) return
    const activeAllEvents = allEventsRaw.filter(e => activeStudentIds.has(e.studentId))

    const events = (dr && (dr.from || dr.to))
      ? activeAllEvents.filter(e => {
          const date = e.timestamp?.slice(0, 10)
          if (dr.from && date < dr.from) return false
          if (dr.to && date > dr.to) return false
          return true
        })
      : activeAllEvents

    // Load gradebook & assessments for academics and expectations if not already loaded for this class
    const targetClassRecord = effectiveReportClass.value || reportClass.value
    const isGradebookLoaded = activeClassRecord.value &&
      activeClassRecord.value.classId === targetClassRecord?.classId &&
      (targetClassRecord?.classType !== 'elementary' || activeClassRecord.value.activeSubjectId === activeSubjectId.value)

    if (reportClass.value && !isGradebookLoaded) {
      await loadGradebook(reportClass.value, activeSubjectId.value)
      if (runId !== reportRunId) return
    }
    assessmentsList.value = gbAssessments.value?.length ? gbAssessments.value : await getAssessmentsByClass(sidebarClassId.value)
    if (runId !== reportRunId) return

    const grades = await calculateClassGrades(targetClassRecord)
    if (runId !== reportRunId) return

    allClassEvents.value = activeAllEvents
    reportData.value = events
    classGrades.value = grades
    refreshActionAlerts(sidebarClassId.value, { period: selectedPeriod.value, events: activeAllEvents, classGrades: grades })

    const attEvents = events.filter(e => (e.code === 'a' || e.code === 'l') && !e.superseded)
    const absenceEvents = attEvents.filter(e => e.code === 'a')
    const lateEvents = attEvents.filter(e => e.code === 'l')
    
    const absences = absenceEvents.length
    const testDayAbsences = absenceEvents.filter(e => e.testDay).length
    const lates = lateEvents.length
    const testDayLates = lateEvents.filter(e => e.testDay).length
    
    let weeks = 1
    if (selectedPeriod.value === 'month') weeks = 4.3
    else if (selectedPeriod.value === 'semester') weeks = 20
    else if (selectedPeriod.value === 'all' && events.length > 0) {
      const first = new Date(events[0].timestamp)
      const last = new Date(events[events.length - 1].timestamp)
      const diffMs = Math.abs(last - first)
      weeks = Math.max(1, diffMs / (1000 * 60 * 60 * 24 * 7))
    }

    const totalLateMins = lateEvents.reduce((acc, e) => acc + toMinutes(e.duration), 0)
    const avgLateDuration = lates.length ? (totalLateMins / lates.length).toFixed(1) : '0.0'
    
    const absCounts = {}
    attEvents.filter(e => e.code === 'a').forEach(e => {
      absCounts[e.studentId] = (absCounts[e.studentId] ?? 0) + 1
    })
    const topAbsentees = Object.entries(absCounts)
      .map(([id, count]) => ({ 
        name: studentsMap[id] ? `${studentsMap[id].lastName}, ${studentsMap[id].firstName}` : id, 
        count 
      }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 3)

    aggregates.attendance = {
      totalAbsences: absences,
      testDayAbsences,
      totalLates: lates,
      testDayLates,
      avgAbsences: studentCount ? (absences / studentCount).toFixed(1) : 0,
      avgAbsencesPerWeek: (absences / weeks).toFixed(1),
      avgLatesPerWeek: (lates / weeks).toFixed(1),
      avgLateDuration: avgLateDuration,
      topAbsentees
    }

    const washCodes = behaviorCodes.value.filter(c => c.type === 'toggle').map(c => c.codeKey)
    const washEvents = events.filter(e => washCodes.includes(e.code) && e.duration != null && !e.superseded)
    const totalTrips = washEvents.length
    const testDayTrips = washEvents.filter(e => e.testDay).length
    const totalMins = washEvents.reduce((acc, e) => acc + toMinutes(e.duration), 0)
    
    const tripCounts = {}
    washEvents.forEach(e => {
      tripCounts[e.studentId] = (tripCounts[e.studentId] ?? 0) + 1
    })
    const studentTripsData = Object.entries(tripCounts)
      .map(([id, count]) => ({ 
        name: studentsMap[id] ? `${studentsMap[id].firstName} ${studentsMap[id].lastName[0]}.` : id, 
        count 
      }))
      .sort((a, b) => b.count - a.count)

    aggregates.washroom = {
      totalTrips,
      testDayTrips,
      totalDuration: totalMins.toFixed(1),
      avgDuration: totalTrips ? (totalMins / totalTrips).toFixed(1) : '0.0',
      avgTripsPerWeek: (totalTrips / weeks).toFixed(1),
      avgMinsPerWeek: (totalMins / weeks).toFixed(1),
      studentTrips: studentTripsData,
      longTrips: washEvents
        .filter(e => toMinutes(e.duration) > 15)
        .map(e => ({
          name: studentsMap[e.studentId] ? `${studentsMap[e.studentId].lastName}, ${studentsMap[e.studentId].firstName}` : e.studentId,
          date: formatTimestamp(e.timestamp),
          duration: toMinutes(e.duration)
        }))
        .sort((a, b) => b.duration - a.duration)
    }

    const behaviorEvents = events.filter(e => e.category === 'redirect' && !e.superseded)
    const codeCounts = {}
    behaviorEvents.forEach(e => {
      codeCounts[e.code] = (codeCounts[e.code] ?? 0) + 1
    })
    
    let topCodeKey = null
    let maxCount = 0
    Object.entries(codeCounts).forEach(([code, count]) => {
      if (count > maxCount) {
        maxCount = count
        topCodeKey = code
      }
    })

    const topCodeObject = topCodeKey ? {
      ...behaviorCodesMap.value[topCodeKey],
      count: maxCount
    } : null

    const redirects = behaviorEvents.length
    const testDayRedirects = behaviorEvents.filter(e => e.testDay).length
    const parentContacts = events.filter(e => behaviorCodesMap.value[e.code]?.label?.toLowerCase().includes('parent') && !e.superseded).length
    
    const redCounts = {}
    events.filter(e => e.category === 'redirect' && !e.superseded).forEach(e => {
      redCounts[e.studentId] = (redCounts[e.studentId] ?? 0) + 1
    })
    const redirectAlerts = Object.entries(redCounts)
      .filter(([id, count]) => count >= 3)
      .map(([id]) => studentsMap[id] ? `${studentsMap[id].lastName}, ${studentsMap[id].firstName}` : id)

    aggregates.behavior = {
      topCode: topCodeObject,
      totalRedirects: redirects,
      testDayRedirects,
      totalParentContacts: parentContacts,
      redirectAlerts
    }

  } finally {
    if (!silent && runId === reportRunId) loading.value = false
  }
}

function formatTimestamp(ts) {
  if (!ts) return ''
  const parseStr = ts.includes('Z') || ts.match(/[+-]\d{2}:\d{2}$/) ? ts : ts + 'Z'
  return new Date(parseStr).toLocaleString('en-CA', {
    month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true,
  })
}

const behaviorCodesMap = computed(() =>
  Object.fromEntries(behaviorCodes.value.map(c => [c.codeKey, c]))
)

const washroomChartData = computed(() => {
  const data = aggregates.washroom.studentTrips.slice(0, 10)
  return {
    labels: data.map(d => d.name),
    datasets: [{
      label: 'Out-of-Class Trips',
      data: data.map(d => d.count),
      backgroundColor: '#4663ac',
      borderRadius: 4
    }]
  }
})

const attendanceRate = computed(() => {
  const studentCount = Object.keys(reportStudents.value).length
  if (studentCount === 0) return null

  let distinctDays = 0
  const dr = currentDateRange.value

  if (dr && dr.from) {
    const schoolDays = getSchoolDaysInRange(dr.from, dr.to, nonSchoolDays.value, { capToday: true })
    distinctDays = schoolDays.count
  }

  // Fallback to distinct dates of events if no calendar range
  if (distinctDays === 0) {
    const dates = new Set(
      reportData.value.filter(e => !e.superseded).map(e => e.timestamp.slice(0, 10))
    )
    distinctDays = dates.size
  }

  if (distinctDays === 0) return null

  const possible = studentCount * distinctDays
  if (possible === 0) return null
  const absences = aggregates.attendance.totalAbsences
  const rate = Math.max(0, Math.min(100, ((possible - absences) / possible) * 100))
  return rate.toFixed(1)
})

const chronicallyAbsentCount = computed(() => {
  const map = {}
  reportData.value.forEach(e => {
    if (e.code === 'a' && !e.superseded) {
      map[e.studentId] = (map[e.studentId] ?? 0) + 1
    }
  })
  return Object.values(map).filter(c => c >= 5).length
})

const tripsPerStudentAvg = computed(() => {
  const studentCount = Object.keys(reportStudents.value).length
  if (studentCount === 0) return '0.0'
  return (aggregates.washroom.totalTrips / studentCount).toFixed(1)
})

const notesLoggedCount = computed(() =>
  reportData.value.filter(e => e.note && e.note.trim() && e.code !== 'ac' && e.code !== 'pc' && !e.superseded && !e.note.startsWith('[ob]') && !e.note.startsWith('[cv]')).length
)

const longTripsExpanded = ref(false)

const longTripsVisible = computed(() =>
  longTripsExpanded.value ? aggregates.washroom.longTrips : aggregates.washroom.longTrips.slice(0, 5)
)

const washroomChartOptions = {
  indexAxis: 'y',
  responsive: true,
  maintainAspectRatio: false,
  plugins: {
    legend: { display: false },
    tooltip: { enabled: true }
  },
  scales: {
    x: { beginAtZero: true, ticks: { stepSize: 1 } },
    y: { grid: { display: false } }
  }
}
</script>

<style scoped>
.reports { flex: 1; display: flex; flex-direction: column; overflow: hidden; background: var(--bg-secondary); }
.reports__layout { display: flex; flex: 1; overflow: hidden; position: relative; }
.reports__panel { flex: 1; display: flex; flex-direction: column; min-width: 0; height: 100%; overflow: hidden; transition: padding-left 0.25s cubic-bezier(0.4, 0, 0.2, 1); }
.reports__panel--sidebar-collapsed { padding-left: 32px; }
.reports__header-bar { display: flex; align-items: center; justify-content: space-between; gap: 6px 8px; flex-wrap: wrap; min-width: 0; min-height: 44px; background: var(--surface); border-bottom: 1px solid var(--border); padding: 6px 14px; flex-shrink: 0; box-shadow: 0 1px 2px rgba(0, 0, 0, 0.03); z-index: 20; box-sizing: border-box; }
.reports__main { flex: 1; overflow-y: auto; padding: 8px 14px; display: flex; flex-direction: column; gap: 8px; }
.reports__header-controls { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; margin-left: auto; }
.reports__pillar-nav { display: flex; flex-wrap: wrap; gap: 2px; background: var(--surface); border: 1px solid var(--border); padding: 2px; border-radius: var(--radius-md); }
.reports__pillar-btn { display: flex; align-items: center; gap: 4px; background: none; border: none; padding: 4px 8px; border-radius: var(--radius-sm); font-size: 0.74rem; font-weight: 600; color: var(--text-secondary); cursor: pointer; transition: all 0.15s ease; white-space: nowrap; line-height: 1.2; }
.reports__pillar-btn:hover { color: var(--text); background: var(--surface-hover); }
.reports__pillar-btn--active { background: var(--primary); color: white; }
@media (max-width: 1300px) {
  .reports__header-bar { padding: 6px 12px; }
  .reports__main { padding: 8px 12px; }
  .reports__pillar-btn { padding: 4px 6px; font-size: 0.72rem; gap: 3.5px; }
  .reports__period-btn { padding: 4px 6px; font-size: 0.72rem; }
}
@media (max-width: 1024px) { 
  .reports__header-bar { padding: 5px 10px; }
  .reports__main { padding: 6px 10px; }
}
@media (max-height: 760px) {
  .reports__header-bar { min-height: 38px; padding: 4px 10px; }
  .reports__main { padding: 6px 10px; gap: 6px; }
  .reports__pillar-btn { padding: 3px 7px; font-size: 0.72rem; }
  .reports__period-btn { padding: 3px 6px; font-size: 0.72rem; }
}
.reports__loading { padding: 40px; text-align: center; font-weight: 600; color: var(--text-secondary); }
.sbar-grade-pills { display: inline-flex; gap: 2px; background: var(--surface); padding: 2px; border-radius: var(--radius-md); border: 1px solid var(--border); }
.sbar-grade-pills .grade-pill { background: transparent; border: 1px solid transparent; color: var(--text-secondary); font-size: 0.75rem; font-weight: 600; padding: 4px 8px; border-radius: var(--radius-sm); cursor: pointer; transition: all 0.15s ease; white-space: nowrap; line-height: 1.2; }
.sbar-grade-pills .grade-pill:hover { background: var(--bg-hover); color: var(--text); }
.sbar-grade-pills .grade-pill--active { background: var(--primary); color: #fff; border-color: var(--primary); }
.reports__period-row { display: flex; gap: 2px; background: var(--surface); border: 1px solid var(--border); padding: 2px; border-radius: var(--radius-md); }
.reports__period-btn { padding: 4px 8px; border: none; background: none; font-size: 0.75rem; font-weight: 600; color: var(--text-secondary); border-radius: var(--radius-sm); cursor: pointer; transition: all 0.15s ease; white-space: nowrap; line-height: 1.2; }
.reports__period-btn:hover { color: var(--text); }
.reports__period-btn--active { background: var(--primary-light, rgba(59, 130, 246, 0.1)); color: var(--primary); font-weight: 700; }
.reports__btn-export { display: flex; align-items: center; gap: 6px; padding: 5px 10px; background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius-sm); font-size: 0.78rem; font-weight: 600; cursor: pointer; color: var(--text); transition: all 0.15s ease; }
.reports__btn-export:hover { background: var(--bg-secondary); border-color: var(--primary); }
.reports__placeholder { display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 60px 20px; color: var(--text-secondary); font-weight: 600; }
.reports__placeholder-icon { margin-bottom: 12px; opacity: 0.5; }
</style>
