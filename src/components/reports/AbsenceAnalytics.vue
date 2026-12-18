<template>
  <div class="ooc-panel">
    <!-- ── 1. Unified Toolbar (Metric Filter Pills + Search) ── -->
    <div class="ooc-toolbar">
      <div class="ooc-toolbar__left">
        <div class="ooc-filter-pills" role="group" aria-label="Attendance Metric Filters">
          <button
            type="button"
            class="ooc-filter-pill"
            :class="{ 'ooc-filter-pill--active': activeMetric === 'absences' }"
            @click="activeMetric = 'absences'"
          >
            Total Absences
          </button>
          <button
            type="button"
            class="ooc-filter-pill ooc-filter-pill--test"
            :class="{
              'ooc-filter-pill--active': activeMetric === 'test_day',
              'ooc-filter-pill--has-count': summaryStats.testDayAbsences > 0
            }"
            @click="activeMetric = 'test_day'"
            title="Filter by absences on evaluation / test days"
          >
            Test Day
            <span v-if="summaryStats.testDayAbsences > 0" class="ooc-pill-badge ooc-pill-badge--test">
              {{ summaryStats.testDayAbsences }}
            </span>
          </button>
          <button
            type="button"
            class="ooc-filter-pill"
            :class="{
              'ooc-filter-pill--active': activeMetric === 'lates',
              'ooc-filter-pill--has-count': summaryStats.totalLates > 0
            }"
            @click="activeMetric = 'lates'"
            title="Rank students by late arrivals"
          >
            Lates
            <span v-if="summaryStats.totalLates > 0" class="ooc-pill-badge ooc-pill-badge--late">
              {{ summaryStats.totalLates }}
            </span>
          </button>
        </div>
      </div>

      <div class="ooc-toolbar__right">
        <div class="ooc-search-wrap">
          <Search :size="12" class="ooc-search-icon" />
          <input
            v-model="searchQuery"
            type="text"
            class="ooc-search-input"
            placeholder="Search..."
          />
        </div>
      </div>
    </div>

    <!-- ── 2. Contextual Meta Bar ── -->
    <div class="ooc-meta-bar">
      <span class="ooc-meta-text">
        <strong>{{ summaryStats.totalAbsences }}</strong> absence{{ summaryStats.totalAbsences === 1 ? '' : 's' }}
        <template v-if="summaryStats.testDayAbsences > 0">
          (<span class="ooc-meta-test">{{ summaryStats.testDayAbsences }} test day</span>)
        </template>
        · <strong>{{ summaryStats.totalLates }}</strong> late{{ summaryStats.totalLates === 1 ? '' : 's' }}
        <template v-if="summaryStats.avgAbsences > 0">
          · Avg: <strong>{{ summaryStats.avgAbsences }}</strong> / student
        </template>
      </span>
      <span class="ooc-meta-right">
        Showing <strong>{{ activeMetricLabel }}</strong> · {{ rankedStudents.length }} of {{ totalStudentCount }} student{{ totalStudentCount === 1 ? '' : 's' }}
      </span>
    </div>

    <!-- ── 3. Stack-Ranked Student List ── -->
    <div v-if="rankedStudents.length > 0" class="ooc-matrix">
      <div
        v-for="st in rankedStudents"
        :key="st.studentId"
        class="ooc-row"
        @click="$emit('select-student', st.studentId)"
        :title="getStudentTooltip(st)"
      >
        <!-- Student Avatar & Name -->
        <div class="ooc-student-info">
          <StudentAvatar
            :student-id="st.studentId"
            :first-name="st.firstName"
            :last-name="st.lastName"
            size="sm"
            shape="circle"
          />
          <div class="ooc-name-group">
            <span class="ooc-student-name">{{ st.lastName }}, {{ st.firstName }}</span>
            <span class="ooc-student-sub">
              <template v-if="activeMetric === 'absences'">
                <span v-if="st.lates > 0">{{ st.lates }} late{{ st.lates === 1 ? '' : 's' }}<template v-if="st.lateMins > 0"> ({{ Math.round(st.lateMins) }}m)</template></span>
                <span v-else>0 lates</span>
                <span v-if="st.testDayAbsences > 0" class="ooc-sub-test">
                  · {{ st.testDayAbsences }} test day
                </span>
              </template>
              <template v-else-if="activeMetric === 'test_day'">
                {{ st.absences }} total absence{{ st.absences === 1 ? '' : 's' }}
                <span v-if="st.lates > 0"> · {{ st.lates }} late{{ st.lates === 1 ? '' : 's' }}</span>
              </template>
              <template v-else>
                <span v-if="st.lateMins > 0">{{ Math.round(st.lateMins) }}m total (avg {{ Math.round(st.avgLateMins) }}m)</span>
                <span v-else>No duration logged</span>
                <span v-if="st.absences > 0"> · {{ st.absences }} absence{{ st.absences === 1 ? '' : 's' }}</span>
              </template>
            </span>
          </div>
        </div>

        <!-- Proportional Bar -->
        <div class="ooc-bar-track-wrap">
          <div class="ooc-bar-track">
            <div
              class="ooc-bar-fill"
              :class="'ooc-bar-fill--' + activeMetric"
              :style="{ width: st.barWidthPercent + '%' }"
            ></div>
          </div>
        </div>

        <!-- Primary Value Pill -->
        <div class="ooc-val-badge" :class="'ooc-val-badge--' + activeMetric">
          <span class="ooc-val-badge__num">{{ st.primaryValue }}</span>
          <span class="ooc-val-badge__unit">{{ st.primaryUnit }}</span>
        </div>
      </div>
    </div>

    <!-- Empty State -->
    <div v-else class="ooc-empty">
      <UserX :size="40" class="ooc-empty-icon" />
      <p class="ooc-empty-title">No {{ activeMetricLabel }} Records Found</p>
      <p class="ooc-empty-desc">{{ emptyStateMessage }}</p>
    </div>
  </div>
</template>

<script setup>
import { ref, computed } from 'vue'
import { Search, UserX } from 'lucide-vue-next'
import StudentAvatar from '../photos/StudentAvatar.vue'
import { toMinutes } from '../../utils/timeUtils.js'

const props = defineProps({
  sidebarStudents: { type: Array, default: () => [] },
  allClassEvents: { type: Array, default: () => [] },
  periodEvents: { type: Array, default: () => [] },
  selectedPeriod: { type: String, default: 'week' }
})

defineEmits(['select-student'])

const activeMetric = ref('absences') // 'absences' | 'test_day' | 'lates'
const searchQuery = ref('')

const METRIC_LABELS = {
  absences: 'Total Absences',
  test_day: 'Test Day Absences',
  lates: 'Lates'
}

const activeMetricLabel = computed(() => METRIC_LABELS[activeMetric.value] || 'Total Absences')

const periodLabel = computed(() => {
  const map = {
    week: 'This Week',
    last_week: 'Last Week',
    month: 'Last 30 Days',
    term: 'This Term',
    all: 'All Time'
  }
  return map[props.selectedPeriod] || 'Selected Period'
})

const eventsSource = computed(() => {
  if (props.periodEvents) return props.periodEvents
  return props.allClassEvents || []
})

const attendanceEvents = computed(() => {
  return (eventsSource.value || []).filter(e => !e.superseded && (e.code === 'a' || e.code === 'l'))
})

const totalStudentCount = computed(() => (props.sidebarStudents || []).length)

const studentStatsMap = computed(() => {
  const map = {}
  ;(props.sidebarStudents || []).forEach(st => {
    const sId = String(st.studentId)
    map[sId] = {
      studentId: st.studentId,
      firstName: st.firstName || '',
      lastName: st.lastName || '',
      absences: 0,
      testDayAbsences: 0,
      lates: 0,
      lateMins: 0,
      lateTimedCount: 0,
      avgLateMins: 0
    }
  })

  attendanceEvents.value.forEach(e => {
    const sId = String(e.studentId)
    if (!map[sId]) {
      map[sId] = {
        studentId: e.studentId,
        firstName: 'Student',
        lastName: sId,
        absences: 0,
        testDayAbsences: 0,
        lates: 0,
        lateMins: 0,
        lateTimedCount: 0,
        avgLateMins: 0
      }
    }
    if (e.code === 'a') {
      map[sId].absences++
      if (e.testDay) map[sId].testDayAbsences++
    } else if (e.code === 'l') {
      map[sId].lates++
      if (e.duration != null) {
        map[sId].lateMins += toMinutes(e.duration)
        map[sId].lateTimedCount++
      }
    }
  })

  Object.values(map).forEach(st => {
    st.avgLateMins = st.lateTimedCount > 0 ? st.lateMins / st.lateTimedCount : 0
  })

  return map
})

const summaryStats = computed(() => {
  const all = Object.values(studentStatsMap.value)
  const totalAbsences = all.reduce((sum, s) => sum + s.absences, 0)
  const testDayAbsences = all.reduce((sum, s) => sum + s.testDayAbsences, 0)
  const totalLates = all.reduce((sum, s) => sum + s.lates, 0)
  const avgAbsences = totalStudentCount.value > 0
    ? Number((totalAbsences / totalStudentCount.value).toFixed(1))
    : 0

  return {
    totalAbsences,
    testDayAbsences,
    totalLates,
    avgAbsences
  }
})

const emptyStateMessage = computed(() => {
  if (searchQuery.value.trim()) return `No students matched "${searchQuery.value.trim()}".`
  if (activeMetric.value === 'test_day') {
    return `No test-day absences were logged in ${periodLabel.value.toLowerCase()}.`
  }
  if (activeMetric.value === 'lates') {
    return `No lates were logged in ${periodLabel.value.toLowerCase()}.`
  }
  return `No absences were logged for this class in ${periodLabel.value.toLowerCase()}.`
})

const rankedStudents = computed(() => {
  const q = searchQuery.value.trim().toLowerCase()
  let filtered = Object.values(studentStatsMap.value)

  if (q) {
    filtered = filtered.filter(s =>
      `${s.firstName} ${s.lastName}`.toLowerCase().includes(q) ||
      `${s.lastName}, ${s.firstName}`.toLowerCase().includes(q)
    )
  }

  if (activeMetric.value === 'test_day') {
    filtered = filtered.filter(s => s.testDayAbsences > 0)
  } else if (activeMetric.value === 'lates') {
    filtered = filtered.filter(s => s.lates > 0)
  } else {
    filtered = filtered.filter(s => s.absences > 0)
  }

  filtered.sort((a, b) => {
    const valA = activeMetric.value === 'test_day' ? a.testDayAbsences
      : activeMetric.value === 'lates' ? a.lates
      : a.absences
    const valB = activeMetric.value === 'test_day' ? b.testDayAbsences
      : activeMetric.value === 'lates' ? b.lates
      : b.absences
    if (valB !== valA) return valB - valA
    if (b.absences !== a.absences) return b.absences - a.absences
    return `${a.lastName}, ${a.firstName}`.localeCompare(`${b.lastName}, ${b.firstName}`)
  })

  let maxVal = 0
  filtered.forEach(s => {
    const v = activeMetric.value === 'test_day' ? s.testDayAbsences
      : activeMetric.value === 'lates' ? s.lates
      : s.absences
    if (v > maxVal) maxVal = v
  })

  return filtered.map(s => {
    const val = activeMetric.value === 'test_day' ? s.testDayAbsences
      : activeMetric.value === 'lates' ? s.lates
      : s.absences
    const unit = activeMetric.value === 'lates'
      ? (val === 1 ? 'late' : 'lates')
      : (val === 1 ? 'day' : 'days')

    return {
      ...s,
      primaryValue: val,
      primaryUnit: unit,
      barWidthPercent: maxVal > 0 ? Math.max(4, Math.round((val / maxVal) * 100)) : 0
    }
  })
})

function getStudentTooltip(st) {
  return `${st.firstName} ${st.lastName}: ${st.absences} absence(s) (${st.testDayAbsences} test day), ${st.lates} late(s). Click to open Student 360.`
}
</script>

<style scoped src="./OutOfClassAnalytics.css"></style>
<style scoped>
.ooc-bar-fill--absences {
  background: linear-gradient(90deg, #3b82f6, #60a5fa);
}
.ooc-bar-fill--lates {
  background: linear-gradient(90deg, #f59e0b, #fbbf24);
}
.ooc-val-badge--absences .ooc-val-badge__num {
  color: #3b82f6;
}
.ooc-val-badge--lates .ooc-val-badge__num {
  color: #f59e0b;
}
.ooc-pill-badge--late {
  background: #fef3c7;
  color: #b45309;
}
</style>
