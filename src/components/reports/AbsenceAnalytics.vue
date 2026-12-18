<template>
  <div class="ooc-panel">
    <!-- ── 1. Unified Toolbar (View Switcher + Metric Filter Pills + Search) ── -->
    <div class="ooc-toolbar">
      <div class="ooc-toolbar__left">
        <div class="ooc-view-switcher" role="group" aria-label="Absences View Switcher">
          <button
            type="button"
            class="ooc-view-btn"
            :class="{ 'ooc-view-btn--active': viewMode === 'rank' }"
            @click="viewMode = 'rank'"
          >
            <List :size="13" /> Stack-Rank
          </button>
          <button
            type="button"
            class="ooc-view-btn"
            :class="{ 'ooc-view-btn--active': viewMode === 'charts' }"
            @click="viewMode = 'charts'"
          >
            <BarChart2 :size="13" /> Charts &amp; Patterns
          </button>
        </div>

        <!-- Metric Filter Pills (Active in Stack-Rank mode) -->
        <div v-if="viewMode === 'rank'" class="ooc-filter-pills" role="group" aria-label="Attendance Metric Filters">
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
        <div v-if="viewMode === 'rank'" class="ooc-search-wrap">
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
        <template v-if="viewMode === 'rank'">
          Showing <strong>{{ activeMetricLabel }}</strong> · {{ rankedStudents.length }} of {{ totalStudentCount }} student{{ totalStudentCount === 1 ? '' : 's' }}
        </template>
        <template v-else>
          {{ periodLabel }} · {{ totalStudentCount }} student{{ totalStudentCount === 1 ? '' : 's' }}
        </template>
      </span>
    </div>

    <!-- ═════════════════════════════════════════════════════════════════ -->
    <!-- VIEW 1: STACK-RANK LIST                                           -->
    <!-- ═════════════════════════════════════════════════════════════════ -->
    <template v-if="viewMode === 'rank'">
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
              :lastName="st.lastName"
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
    </template>

    <!-- ═════════════════════════════════════════════════════════════════ -->
    <!-- VIEW 2: CHARTS & PATTERNS GRID                                    -->
    <!-- ═════════════════════════════════════════════════════════════════ -->
    <template v-else>
      <div class="abs-charts-grid">
        <!-- Card 1: Absences Over Time (Full Width) -->
        <div class="abs-chart-card abs-chart-card--wide">
          <div class="abs-chart-card__header">
            <div>
              <h4 class="abs-chart-card__title">Absences Over Time</h4>
              <p class="abs-chart-card__sub">
                {{ isDailyTrend ? 'Daily breakdown (Mon–Fri)' : 'Weekly totals' }} · Test-day absences highlighted
              </p>
            </div>
          </div>
          <div class="abs-chart-card__canvas abs-chart-card__canvas--wide">
            <Bar :data="overTimeChartData" :options="stackedBarOptions" />
          </div>
        </div>

        <!-- Card 2: Day-of-Week Pattern -->
        <div class="abs-chart-card">
          <div class="abs-chart-card__header">
            <div>
              <h4 class="abs-chart-card__title">Day-of-Week Pattern</h4>
              <p class="abs-chart-card__sub">Absences &amp; lates by weekday ({{ periodLabel }})</p>
            </div>
          </div>
          <div class="abs-chart-card__canvas">
            <Bar :data="weekdayChartData" :options="groupedBarOptions" />
          </div>
        </div>

        <!-- Card 3: Student Absence Tiers -->
        <div class="abs-chart-card">
          <div class="abs-chart-card__header">
            <div>
              <h4 class="abs-chart-card__title">Student Absence Tiers</h4>
              <p class="abs-chart-card__sub">Distribution across all {{ totalStudentCount }} students</p>
            </div>
          </div>
          <div class="abs-chart-card__canvas">
            <Bar :data="tiersChartData" :options="tiersBarOptions" />
          </div>
        </div>

        <!-- Card 4: Attendance Calendar Heatmap (Full Width, No Internal Scroll) -->
        <div class="abs-chart-card abs-chart-card--wide">
          <div class="abs-chart-card__header">
            <div>
              <h4 class="abs-chart-card__title">Attendance Calendar</h4>
              <p class="abs-chart-card__sub">Hover any school day to see who was absent</p>
            </div>
            <div class="abs-cal-legend">
              <span class="abs-cal-legend__item"><span class="abs-cal-dot abs-cal-dot--test"></span> Test Day</span>
            </div>
          </div>

          <div v-if="calendarWeeks.length > 0" class="abs-cal-wrap">
            <div class="abs-cal-weekdays">
              <span></span>
              <span>Mon</span>
              <span>Tue</span>
              <span>Wed</span>
              <span>Thu</span>
              <span>Fri</span>
            </div>
            <div class="abs-cal-rows">
              <div v-for="wk in calendarWeeks" :key="wk.key" class="abs-cal-row">
                <span class="abs-cal-week-label">{{ wk.label }}</span>
                <div
                  v-for="day in wk.days"
                  :key="day.key"
                  class="abs-cal-cell"
                  :class="[
                    'abs-cal-cell--lvl-' + day.level,
                    { 'abs-cal-cell--future': day.isFuture }
                  ]"
                  :title="day.tooltip"
                >
                  <span class="abs-cal-day-num">{{ day.dayNum }}</span>
                  <span v-if="day.count > 0" class="abs-cal-count">{{ day.count }}</span>
                  <span v-if="day.hasTestDay" class="abs-cal-test-pip"></span>
                </div>
              </div>
            </div>
          </div>
          <div v-else class="abs-cal-empty">
            No school dates in this period.
          </div>
        </div>
      </div>
    </template>
  </div>
</template>

<script setup>
import { ref, computed } from 'vue'
import { Search, UserX, List, BarChart2 } from 'lucide-vue-next'
import {
  Chart as ChartJS,
  Title,
  Tooltip,
  Legend,
  BarElement,
  CategoryScale,
  LinearScale
} from 'chart.js'
import { Bar } from 'vue-chartjs'
import StudentAvatar from '../photos/StudentAvatar.vue'
import { toMinutes } from '../../utils/timeUtils.js'
import { formatLocalDate, parseLocal } from '../../utils/dates.js'
import { buildDailyTrend, buildWeeklyTrend } from '../../utils/trendAggregation.js'

ChartJS.register(Title, Tooltip, Legend, BarElement, CategoryScale, LinearScale)

const props = defineProps({
  sidebarStudents: { type: Array, default: () => [] },
  allClassEvents: { type: Array, default: () => [] },
  periodEvents: { type: Array, default: () => [] },
  selectedPeriod: { type: String, default: 'week' }
})

defineEmits(['select-student'])

const viewMode = ref('rank') // 'rank' | 'charts'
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
    semester: 'This Semester',
    term: 'This Term',
    all: 'All Time'
  }
  return map[props.selectedPeriod] || 'Selected Period'
})

const isDailyTrend = computed(() => props.selectedPeriod === 'week' || props.selectedPeriod === 'last_week')

const eventsSource = computed(() => {
  if (props.periodEvents) return props.periodEvents
  return props.allClassEvents || []
})

const attendanceEvents = computed(() => {
  return (eventsSource.value || []).filter(e => !e.superseded && (e.code === 'a' || e.code === 'l'))
})

const totalStudentCount = computed(() => (props.sidebarStudents || []).length)

const studentNameMap = computed(() => {
  const map = {}
  ;(props.sidebarStudents || []).forEach(st => {
    map[String(st.studentId)] = `${st.firstName || ''} ${st.lastName || ''}`.trim() || String(st.studentId)
  })
  return map
})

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

// ── Chart 1: Absences Over Time (Regular vs Test Day) ──────────────────────
const trendDateBounds = computed(() => {
  const now = new Date()
  const todayStr = formatLocalDate(now)
  if (props.selectedPeriod === 'month') {
    const start = new Date(now)
    start.setDate(start.getDate() - 29)
    return { fromDate: formatLocalDate(start), toDate: todayStr }
  }
  const timestamps = attendanceEvents.value
    .map(e => e.timestamp)
    .filter(Boolean)
    .sort()
  if (timestamps.length > 0) {
    return {
      fromDate: formatLocalDate(timestamps[0]),
      toDate: todayStr
    }
  }
  const fallback = new Date(now)
  fallback.setDate(fallback.getDate() - 29)
  return { fromDate: formatLocalDate(fallback), toDate: todayStr }
})

const overTimeChartData = computed(() => {
  const absencesOnly = attendanceEvents.value.filter(e => e.code === 'a')
  const regularEvents = absencesOnly.filter(e => !e.testDay)
  const testDayEvents = absencesOnly.filter(e => !!e.testDay)

  if (isDailyTrend.value) {
    const regBuckets = buildDailyTrend(regularEvents, props.selectedPeriod)
    const testBuckets = buildDailyTrend(testDayEvents, props.selectedPeriod)
    return {
      labels: regBuckets.map(b => b.label),
      datasets: [
        {
          label: 'Regular Absences',
          data: regBuckets.map(b => b.absence),
          backgroundColor: '#3b82f6',
          borderRadius: 4
        },
        {
          label: 'Test Day Absences',
          data: testBuckets.map(b => b.absence),
          backgroundColor: '#ec4899',
          borderRadius: 4
        }
      ]
    }
  }

  const { fromDate, toDate } = trendDateBounds.value
  const regBuckets = buildWeeklyTrend(regularEvents, fromDate, toDate)
  const testBuckets = buildWeeklyTrend(testDayEvents, fromDate, toDate)
  const testByKey = Object.fromEntries(testBuckets.map(b => [b.key, b.absence]))

  return {
    labels: regBuckets.map(b => b.label),
    datasets: [
      {
        label: 'Regular Absences',
        data: regBuckets.map(b => b.absence),
        backgroundColor: '#3b82f6',
        borderRadius: 4
      },
      {
        label: 'Test Day Absences',
        data: regBuckets.map(b => testByKey[b.key] || 0),
        backgroundColor: '#ec4899',
        borderRadius: 4
      }
    ]
  }
})

// ── Chart 2: Day-of-Week Pattern (Mon–Fri) ─────────────────────────────────
const weekdayChartData = computed(() => {
  const absCounts = [0, 0, 0, 0, 0]
  const lateCounts = [0, 0, 0, 0, 0]

  attendanceEvents.value.forEach(e => {
    const d = new Date(e.timestamp)
    if (isNaN(d.getTime())) return
    const dayIdx = d.getDay() - 1 // Mon=0 .. Fri=4
    if (dayIdx < 0 || dayIdx > 4) return
    if (e.code === 'a') absCounts[dayIdx]++
    else if (e.code === 'l') lateCounts[dayIdx]++
  })

  return {
    labels: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'],
    datasets: [
      {
        label: 'Absences',
        data: absCounts,
        backgroundColor: '#3b82f6',
        borderRadius: 4
      },
      {
        label: 'Lates',
        data: lateCounts,
        backgroundColor: '#f59e0b',
        borderRadius: 4
      }
    ]
  }
})

// ── Chart 3: Student Absence Tiers Histogram ───────────────────────────────
const tiersChartData = computed(() => {
  const buckets = [0, 0, 0, 0, 0, 0] // 0, 1-2, 3-5, 6-9, 10-14, 15+
  Object.values(studentStatsMap.value).forEach(st => {
    const a = st.absences
    if (a === 0) buckets[0]++
    else if (a <= 2) buckets[1]++
    else if (a <= 5) buckets[2]++
    else if (a <= 9) buckets[3]++
    else if (a <= 14) buckets[4]++
    else buckets[5]++
  })

  return {
    labels: ['0', '1–2', '3–5', '6–9', '10–14', '15+'],
    datasets: [
      {
        label: 'Students',
        data: buckets,
        backgroundColor: ['#10b981', '#3b82f6', '#eab308', '#f97316', '#ef4444', '#991b1b'],
        borderRadius: 6
      }
    ]
  }
})

// ── Chart 4: Attendance Calendar Heatmap ───────────────────────────────────
const calendarWeeks = computed(() => {
  const now = new Date()
  const todayStr = formatLocalDate(now)

  // Group absence events by YYYY-MM-DD
  const byDate = {}
  attendanceEvents.value
    .filter(e => e.code === 'a')
    .forEach(e => {
      const key = formatLocalDate(e.timestamp)
      if (!byDate[key]) byDate[key] = { count: 0, hasTestDay: false, names: [] }
      byDate[key].count++
      if (e.testDay) byDate[key].hasTestDay = true
      const name = studentNameMap.value[String(e.studentId)] || String(e.studentId)
      if (!byDate[key].names.includes(name)) byDate[key].names.push(name)
    })

  let startDate
  let endDate = new Date(now)
  endDate.setHours(0, 0, 0, 0)

  if (props.selectedPeriod === 'week') {
    startDate = new Date(now)
    const day = startDate.getDay()
    startDate.setDate(startDate.getDate() - day + (day === 0 ? -6 : 1))
    endDate = new Date(startDate)
    endDate.setDate(startDate.getDate() + 4)
  } else if (props.selectedPeriod === 'last_week') {
    startDate = new Date(now)
    const day = startDate.getDay()
    startDate.setDate(startDate.getDate() - day + (day === 0 ? -6 : 1) - 7)
    endDate = new Date(startDate)
    endDate.setDate(startDate.getDate() + 4)
  } else {
    const { fromDate } = trendDateBounds.value
    startDate = parseLocal(fromDate)
    const day = startDate.getDay()
    startDate.setDate(startDate.getDate() - day + (day === 0 ? -6 : 1))
  }
  startDate.setHours(0, 0, 0, 0)

  const weeks = []
  const curMonday = new Date(startDate)
  const visibleMondays = []
  while (curMonday <= endDate) {
    visibleMondays.push(new Date(curMonday))
    curMonday.setDate(curMonday.getDate() + 7)
  }

  visibleMondays.forEach(mon => {
    const weekKey = formatLocalDate(mon)
    const weekLabel = mon.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
    const days = []

    for (let i = 0; i < 5; i++) {
      const d = new Date(mon)
      d.setDate(mon.getDate() + i)
      const key = formatLocalDate(d)
      const info = byDate[key] || { count: 0, hasTestDay: false, names: [] }
      const isFuture = key > todayStr

      let level = 0
      if (info.count >= 4) level = 3
      else if (info.count >= 2) level = 2
      else if (info.count >= 1) level = 1

      const fullDate = d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })
      const tooltip = info.count > 0
        ? `${fullDate}: ${info.count} absent${info.hasTestDay ? ' (Test Day)' : ''}\n${info.names.join(', ')}`
        : `${fullDate}: 0 absences`

      days.push({
        key,
        dayNum: d.getDate(),
        count: info.count,
        hasTestDay: info.hasTestDay,
        level,
        isFuture,
        tooltip
      })
    }

    weeks.push({ key: weekKey, label: weekLabel, days })
  })

  return weeks
})

// ── Shared Chart.js Options ────────────────────────────────────────────────
const baseChartOptions = {
  responsive: true,
  maintainAspectRatio: false,
  plugins: {
    legend: {
      position: 'bottom',
      labels: {
        boxWidth: 10,
        boxHeight: 10,
        padding: 12,
        font: { size: 11 }
      }
    }
  },
  scales: {
    x: {
      grid: { display: false },
      ticks: { font: { size: 11 } }
    },
    y: {
      beginAtZero: true,
      ticks: { precision: 0, font: { size: 11 } },
      grid: { color: 'rgba(148, 163, 184, 0.15)' }
    }
  }
}

const stackedBarOptions = {
  ...baseChartOptions,
  scales: {
    x: { ...baseChartOptions.scales.x, stacked: true },
    y: { ...baseChartOptions.scales.y, stacked: true }
  }
}

const groupedBarOptions = {
  ...baseChartOptions
}

const tiersBarOptions = {
  ...baseChartOptions,
  plugins: {
    legend: { display: false }
  }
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

/* ── Charts Grid (Wide + 2-Col + Wide) ── */
.abs-charts-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
  margin-top: 8px;
}

.abs-chart-card--wide {
  grid-column: 1 / -1;
}

@media (max-width: 720px) {
  .abs-charts-grid {
    grid-template-columns: 1fr;
  }
}

.abs-chart-card {
  background: var(--bg-surface, #ffffff);
  border: 1px solid var(--border-subtle, #e2e8f0);
  border-radius: 10px;
  padding: 12px 14px;
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
}

.abs-chart-card__header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.abs-chart-card__title {
  margin: 0;
  font-size: 13px;
  font-weight: 700;
  color: var(--text-primary, #0f172a);
}

.abs-chart-card__sub {
  margin: 2px 0 0;
  font-size: 11px;
  color: var(--text-muted, #64748b);
}

.abs-chart-card__canvas {
  position: relative;
  height: 185px;
  width: 100%;
}

.abs-chart-card__canvas--wide {
  height: 200px;
}

/* ── Calendar Heatmap ── */
.abs-cal-legend {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 11px;
  color: var(--text-muted, #64748b);
  white-space: nowrap;
  flex-shrink: 0;
}

.abs-cal-legend__item {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  white-space: nowrap;
}

.abs-cal-dot--test {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #ec4899;
  display: inline-block;
  flex-shrink: 0;
}

.abs-cal-wrap {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.abs-cal-rows {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.abs-cal-weekdays,
.abs-cal-row {
  display: grid;
  grid-template-columns: 56px repeat(5, minmax(0, 1fr));
  gap: 5px;
  align-items: center;
}

.abs-cal-weekdays {
  font-size: 10px;
  font-weight: 600;
  color: var(--text-muted, #64748b);
  text-align: center;
  padding-bottom: 2px;
}

.abs-cal-week-label {
  font-size: 10px;
  color: var(--text-muted, #64748b);
  white-space: nowrap;
}

.abs-cal-cell {
  position: relative;
  height: 24px;
  border-radius: 5px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 8px;
  font-size: 10px;
  border: 1px solid transparent;
  cursor: default;
}

.abs-cal-cell--lvl-0 {
  background: var(--bg-subtle, #f8fafc);
  color: var(--text-muted, #94a3b8);
  border-color: var(--border-subtle, #e2e8f0);
}

.abs-cal-cell--lvl-1 {
  background: #dbeafe;
  color: #1e40af;
  border-color: #bfdbfe;
}

.abs-cal-cell--lvl-2 {
  background: #93c5fd;
  color: #1e3a8a;
  border-color: #60a5fa;
}

.abs-cal-cell--lvl-3 {
  background: #2563eb;
  color: #ffffff;
  border-color: #1d4ed8;
}

.abs-cal-cell--future {
  opacity: 0.45;
}

.abs-cal-day-num {
  font-weight: 600;
}

.abs-cal-count {
  font-weight: 700;
  font-size: 10px;
}

.abs-cal-test-pip {
  position: absolute;
  top: 2px;
  right: 2px;
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: #ec4899;
}

.abs-cal-empty {
  height: 190px;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 12px;
  color: var(--text-muted, #64748b);
}
</style>
