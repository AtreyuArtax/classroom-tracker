<template>
  <div class="grades__assessment-view">
    <!-- Compact Top Header Row -->
    <div class="compact-header-card" :style="{ borderLeft: '4px solid ' + unitColor }">
      <div class="compact-header-left">
        <button class="app-back-btn" @click="$emit('close')" title="Return to Previous View">
          <ArrowLeft :size="13" /> {{ returnTab === 'analytics' ? 'Analytics' : 'Grid' }}
        </button>
        <h1 class="compact-title">{{ currentAssessment.name }}</h1>
        <div class="compact-meta-chips">
          <template v-if="currentAssessment.purpose === 'administrative'">
            <span class="meta-chip meta-chip--type" style="color: var(--color-success-text, #10b981); font-weight: 700;">Admin</span>
            <span class="meta-chip meta-chip--points">
              {{ currentAssessment.adminFormat === 'text' ? 'Text' : 'Checklist' }}
            </span>
          </template>
          <template v-else>
            <span class="meta-chip meta-chip--type">{{ currentAssessment.assessmentType }}</span>
            <span class="meta-chip meta-chip--points"><Target :size="10" /> /{{ currentAssessment.totalPoints }}</span>
            <span v-if="currentAssessment.unitId" class="meta-chip meta-chip--unit" :style="{ color: unitColor }">
              <Hash :size="10" /> {{ getUnitName(currentAssessment.unitId) }}
            </span>
          </template>
          <span class="meta-chip meta-chip--date"><Calendar :size="10" /> {{ formatLocalDisplay(currentAssessment.date) }}</span>
          <span v-if="currentAssessment.excluded" class="meta-chip" style="background: rgba(100, 116, 139, 0.14); color: var(--text-secondary); font-weight: 700;" title="Excluded from all calculations and reports">
            <EyeOff :size="10" style="display: inline-block; vertical-align: -1px; margin-right: 2px;" /> Excluded
          </span>
          <span v-if="currentAssessment.weight && currentAssessment.purpose !== 'administrative'" class="meta-chip meta-chip--weight">
            <Flame :size="10" style="display: inline-block; vertical-align: -1px; margin-right: 2px;" /> {{ currentAssessment.weight }}%
          </span>
        </div>
      </div>

      <!-- Action Buttons Top Right -->
      <div class="assessment-header__actions">
        <UndoButton />
        <button 
          v-if="currentAssessment.purpose !== 'administrative'"
          class="btn-secondary-sm" 
          :title="currentAssessment.excluded ? 'Include in Calculations & Reports' : 'Exclude from Calculations & Reports'" 
          @click="toggleAssessmentExcluded(currentAssessment.assessmentId)"
        >
          <Eye v-if="currentAssessment.excluded" :size="12" />
          <EyeOff v-else :size="12" />
          {{ currentAssessment.excluded ? 'Include' : 'Exclude' }}
        </button>
        <button class="btn-secondary-sm" title="Edit Assessment Setup" @click="$emit('start-edit', currentAssessment)">
          <Edit2 :size="12" /> Edit
        </button>
        <button class="btn-secondary-sm" title="View Missing Students" @click="$emit('show-missing-modal')">
          <UserMinus :size="12" /> Missing
          <span v-if="levelBreakdown.missing > 0" class="badge-count-tiny">{{ levelBreakdown.missing }}</span>
        </button>
        <button class="btn-danger-sm" title="Delete Assessment" @click="$emit('confirm-delete', currentAssessment)">
          <Trash2 :size="12" />
        </button>
      </div>
    </div>

    <!-- Student Scoring Table Card with Integrated Metrics Strip & Toolbar -->
    <div class="grades__focused-view">
      <div class="grades__table-card">
        <!-- Integrated Metrics & Distribution Header Strip -->
        <div class="table-metrics-strip" v-if="currentAssessment.purpose === 'administrative'">
          <div class="metric-pill">
            <span class="metric-pill__label">FORMAT</span>
            <strong class="metric-pill__val" style="color: var(--color-success-text, #10b981);">
              {{ currentAssessment.adminFormat === 'text' ? 'Text Note' : 'Checklist (✓)' }}
            </strong>
          </div>
          <div class="metric-divider"></div>
          <div class="metric-pill">
            <span class="metric-pill__label">COMPLETED</span>
            <strong class="metric-pill__val">{{ getAdminDetailCompletionCount() }}/{{ targetCourseRoster.length }}</strong>
            <span class="metric-pill__sub">({{ targetCourseRoster.length ? Math.round((getAdminDetailCompletionCount() / targetCourseRoster.length) * 100) : 0 }}%)</span>
          </div>
          <div class="metric-divider"></div>
          <div class="metric-pill">
            <span class="metric-pill__label">WEIGHT</span>
            <strong class="metric-pill__val" style="color: var(--text-secondary);">0%</strong>
          </div>
        </div>

        <div class="table-metrics-strip" v-else>
          <div class="metric-pill" title="Class Average">
            <span class="metric-pill__label">AVG</span>
            <strong class="metric-pill__val" :style="{ color: getHeatTextColor(liveAssessmentStats.mean) }">
              {{ liveAssessmentStats.mean != null ? liveAssessmentStats.mean + '%' : '—' }}
            </strong>
            <span v-if="liveAssessmentStats.average != null" class="metric-pill__sub">({{ liveAssessmentStats.average }}/{{ currentAssessment.totalPoints }})</span>
          </div>

          <div class="metric-divider"></div>

          <div class="metric-pill" title="Grading Progress">
            <span class="metric-pill__label">PROG</span>
            <strong class="metric-pill__val">{{ currentAssessmentSummary?.enteredCount || levelBreakdown.graded }}/{{ targetCourseRoster.length }}</strong>
          </div>

          <div class="metric-divider" v-if="liveAssessmentStats.median != null"></div>

          <div class="metric-pill" v-if="liveAssessmentStats.median != null" title="Median and High/Low Scores">
            <span class="metric-pill__label">MED</span>
            <strong class="metric-pill__val">{{ liveAssessmentStats.median }}%</strong>
            <span class="metric-pill__sub">({{ liveAssessmentStats.highest }}% / {{ liveAssessmentStats.lowest }}%)</span>
          </div>

          <div class="metric-divider" v-if="levelBreakdown.graded > 0"></div>

          <!-- Mini Stacked Bar Tiers -->
          <div class="mini-stacked-bar-container" v-if="levelBreakdown.graded > 0" title="Click tier segment to filter roster">
            <span class="mini-bar-label">TIERS:</span>
            <div class="mini-stacked-bar">
              <div 
                v-if="levelBreakdown.level4 > 0"
                class="mini-bar-segment mini-bar-segment--l4" 
                :style="{ flex: levelBreakdown.level4 }" 
                :class="{ 'mini-bar-segment--active': activeFilter === 'l4' }"
                :title="'Level 4 (80%+): ' + levelBreakdown.level4"
                @click="activeFilter = activeFilter === 'l4' ? 'all' : 'l4'"
              >
                <span>{{ levelBreakdown.level4 }}</span>
              </div>
              <div 
                v-if="levelBreakdown.level3 > 0"
                class="mini-bar-segment mini-bar-segment--l3" 
                :style="{ flex: levelBreakdown.level3 }" 
                :class="{ 'mini-bar-segment--active': activeFilter === 'l3' }"
                :title="'Level 3 (70-79%): ' + levelBreakdown.level3"
                @click="activeFilter = activeFilter === 'l3' ? 'all' : 'l3'"
              >
                <span>{{ levelBreakdown.level3 }}</span>
              </div>
              <div 
                v-if="levelBreakdown.level2 > 0"
                class="mini-bar-segment mini-bar-segment--l2" 
                :style="{ flex: levelBreakdown.level2 }" 
                :class="{ 'mini-bar-segment--active': activeFilter === 'l2' }"
                :title="'Level 2 (60-69%): ' + levelBreakdown.level2"
                @click="activeFilter = activeFilter === 'l2' ? 'all' : 'l2'"
              >
                <span>{{ levelBreakdown.level2 }}</span>
              </div>
              <div 
                v-if="levelBreakdown.level1 > 0"
                class="mini-bar-segment mini-bar-segment--l1" 
                :style="{ flex: levelBreakdown.level1 }" 
                :class="{ 'mini-bar-segment--active': activeFilter === 'l1' }"
                :title="'Level 1 (<60%): ' + levelBreakdown.level1"
                @click="activeFilter = activeFilter === 'l1' ? 'all' : 'l1'"
              >
                <span>{{ levelBreakdown.level1 }}</span>
              </div>
            </div>
          </div>

          <div class="compact-alerts-group">
            <span v-if="levelBreakdown.missing > 0" class="alert-chip alert-chip--missing" @click="activeFilter = 'missing'" title="Click to filter missing">
              <AlertTriangle :size="11" style="display: inline-block; vertical-align: -1px; margin-right: 2px;" /> {{ levelBreakdown.missing }} Missing
            </span>
            <span v-if="levelBreakdown.level1 > 0" class="alert-chip alert-chip--risk" @click="activeFilter = 'at-risk'" title="Click to filter at-risk">
              <span class="status-dot status-dot--danger" /> {{ levelBreakdown.level1 }} At-Risk
            </span>
          </div>
        </div>

        <!-- Table Toolbar: Search & Filters -->
        <div class="table-toolbar">
          <!-- Search Box -->
          <div class="search-box">
            <Search :size="12" class="search-icon" />
            <input 
              v-model="searchQuery" 
              type="text" 
              placeholder="Filter student..." 
              class="search-input"
            />
            <button v-if="searchQuery" class="clear-search" @click="searchQuery = ''"><X :size="11" /></button>
          </div>

          <!-- Filter Chips -->
          <div class="table-filter-chips">
            <button class="chip-btn" :class="{ 'chip-btn--active': activeFilter === 'all' }" @click="activeFilter = 'all'">
              All ({{ targetCourseRoster.length }})
            </button>
            <button class="chip-btn" :class="{ 'chip-btn--active': activeFilter === 'graded' }" @click="activeFilter = 'graded'">
              Graded ({{ levelBreakdown.graded }})
            </button>
            <button v-if="levelBreakdown.ungraded > 0" class="chip-btn" :class="{ 'chip-btn--active': activeFilter === 'ungraded' }" @click="activeFilter = 'ungraded'">
              Ungraded ({{ levelBreakdown.ungraded }})
            </button>
            <button v-if="levelBreakdown.missing > 0" class="chip-btn chip-btn--danger" :class="{ 'chip-btn--active': activeFilter === 'missing' }" @click="activeFilter = 'missing'">
              Missing ({{ levelBreakdown.missing }})
            </button>
            <button v-if="levelBreakdown.level1 > 0" class="chip-btn chip-btn--warning" :class="{ 'chip-btn--active': activeFilter === 'at-risk' }" @click="activeFilter = 'at-risk'">
              &lt;50% ({{ levelBreakdown.level1 }})
            </button>
          </div>

          <!-- View Layout Toggle -->
          <div class="view-layout-toggle" role="group" aria-label="Layout view mode">
            <button 
              type="button"
              class="layout-toggle-btn"
              :class="{ 'layout-toggle-btn--active': layoutMode === 'split' }"
              @click="setLayoutMode('split')"
              title="2-Column Split View (Side-by-side, fits all students on screen)"
            >
              <Columns2 :size="12" />
              <span>2-Col</span>
            </button>
            <button 
              type="button"
              class="layout-toggle-btn"
              :class="{ 'layout-toggle-btn--active': layoutMode === 'single' }"
              @click="setLayoutMode('single')"
              title="1-Column Full Width View"
            >
              <Rows :size="12" />
              <span>1-Col</span>
            </button>
          </div>
        </div>

        <div class="grades__table-scroll-area">
          <div v-if="filteredRoster.length === 0" class="grades__empty-roster-msg">
            No students found matching your criteria.
          </div>
          <div v-else :class="['grades__table-layout-container', `grades__table-layout--${layoutMode}`]">
            <div 
              v-for="(columnList, colIdx) in activeColumns" 
              :key="colIdx" 
              class="grades__table-column"
            >
              <table class="grades__assessment-table">
                <thead>
                  <tr>
                    <th class="grades__ath-student">{{ getColumnStudentHeader(colIdx, columnList) }}</th>
                    <th class="grades__ath-score">
                      {{ currentAssessment.purpose === 'administrative' ? (currentAssessment.adminFormat === 'text' ? 'Text Note / ID' : 'Status') : `Score (/${currentAssessment.totalPoints})` }}
                    </th>
                    <th v-if="currentAssessment.purpose !== 'administrative'" class="grades__ath-percent">% Grade</th>
                    <th class="grades__ath-actions"></th>
                  </tr>
                </thead>
                <tbody>
                  <tr 
                    v-for="s in columnList" 
                    :key="s.studentId" 
                    class="grades__atr-student"
                    @contextmenu.prevent="e => handleOpenContextMenu(e, s.studentId)"
                  >
                    <!-- Student Cell -->
                    <td class="grades__atd-student">
                      <span 
                        class="grades__student-link" 
                        @click="$emit('show-dossier', s.studentId)"
                        title="Open Student 360 Dossier"
                      >
                        {{ s.lastName }}, {{ s.firstName }}
                      </span>
                    </td>
                    <td class="grades__atd-score">
                      <div v-if="newAttemptForm?.studentId === s.studentId" class="grades__new-attempt-inline">
                        <div class="grades__attempt-form-row">
                          <input 
                            v-model.number="newAttemptForm.points" 
                            type="number" 
                            min="0" 
                            class="grades__input-ghost grades__input-ghost--score"
                            placeholder="Score"
                            @wheel.prevent="$event.target.blur()"
                          />
                          <input 
                            v-model="newAttemptForm.date" 
                            type="date" 
                            class="grades__input-ghost grades__input-ghost--date"
                          />
                          <input 
                            v-model="newAttemptForm.comment" 
                            class="grades__input-ghost grades__input-ghost--note"
                            placeholder="Note"
                          />
                          <div class="grades__inline-actions">
                            <button class="grades__icon-btn grades__icon-btn--success" @click="$emit('save-new-attempt')">
                              <Check :size="16" />
                            </button>
                            <button class="grades__icon-btn" @click="$emit('cancel-new-attempt')">
                              <X :size="16" />
                            </button>
                          </div>
                        </div>
                      </div>
                      <div 
                        v-else-if="gradeMap[selectedAssessmentId]?.[s.studentId]?.missing" 
                        class="grades__cell-missing-badge"
                        @click="e => handleOpenContextMenu(e, s.studentId)"
                        @contextmenu.prevent="e => handleOpenContextMenu(e, s.studentId)"
                        title="Click or right-click to unmark missing / enter grade"
                      >
                        MISSING
                      </div>
                      <div 
                        v-else-if="gradeMap[selectedAssessmentId]?.[s.studentId]?.excluded" 
                        class="grades__cell-excluded-badge"
                        @click="e => handleOpenContextMenu(e, s.studentId)"
                        @contextmenu.prevent="e => handleOpenContextMenu(e, s.studentId)"
                        title="Click or right-click to include in grade"
                      >
                        EXCLUDED
                      </div>
                      <!-- Administrative Entry Controls -->
                      <div v-else-if="currentAssessment.purpose === 'administrative'" class="grades__admin-detail-cell">
                        <button 
                          v-if="currentAssessment.adminFormat !== 'text'"
                          type="button"
                          class="btn-admin-detail-check"
                          :class="{ 'btn-admin-detail-check--checked': isAdminChecked(s.studentId) }"
                          @click="toggleAdminChecklist(currentAssessment.assessmentId, s.studentId)"
                        >
                          <Check v-if="isAdminChecked(s.studentId)" :size="14" :stroke-width="3" />
                          <span>{{ isAdminChecked(s.studentId) ? 'Received' : 'Mark Received' }}</span>
                        </button>
                        <input 
                          v-else
                          type="text"
                          class="grades__input-ghost"
                          :value="getAdminTextValue(s.studentId)"
                          placeholder="e.g. 104"
                          @blur="e => saveAdminText(currentAssessment.assessmentId, s.studentId, e.target.value)"
                          @keydown.enter.prevent="e => { saveAdminText(currentAssessment.assessmentId, s.studentId, e.target.value); $emit('on-enter', s.studentId, 'down', e) }"
                        />
                      </div>
                      <div v-else class="grades__score-input-wrapper">
                        <!-- Change Overlay -->
                        <div v-if="editingCell?.sId === s.studentId && editingCell?.aId === selectedAssessmentId" class="grades__cell-edit">
                          <input 
                            v-model.number="editingCell.value"
                            type="number"
                            min="0"
                            :max="currentAssessment.totalPoints"
                            class="grades__input-ghost grades__input-ghost--active"
                            @blur="$emit('save-edit')"
                            @keydown.enter.prevent="$emit('save-edit')"
                            @keydown.esc.prevent="$emit('cancel-edit')"
                            @wheel.prevent="$event.target.blur()"
                          />
                        </div>
                        <template v-else>
                          <input 
                            type="number"
                            min="0"
                            :max="currentAssessment.totalPoints"
                            class="grades__input-ghost"
                            :value="gradeMap[selectedAssessmentId]?.[s.studentId]?.resolvedScore"
                            @blur="e => $emit('on-blur', s.studentId, e.target.value)"
                            @keydown.enter.prevent="e => $emit('on-enter', s.studentId, 'down', e)"
                            @keydown.tab.prevent="e => $emit('on-enter', s.studentId, 'down', e)"
                            @keydown.up.prevent="e => $emit('on-enter', s.studentId, 'up', e)"
                            @keydown.down.prevent="e => $emit('on-enter', s.studentId, 'down', e)"
                            @contextmenu.prevent="e => handleOpenContextMenu(e, s.studentId)"
                            @wheel.prevent="$event.target.blur()"
                          />
                          <button 
                            class="smart-badge" 
                            :class="'smart-badge--' + getSmartBadge(s.studentId).type"
                            @click.stop="openAttemptsPopover($event, s.studentId); cancelHoverTimer()"
                            @mouseenter="startDetailHover($event, s)"
                            @mouseleave="cancelHoverTimer"
                            :title="getSmartBadge(s.studentId).title"
                          >
                            <RefreshCw v-if="getSmartBadge(s.studentId).hasIcon" :size="11" class="smart-badge__icon" />
                            <span v-if="getSmartBadge(s.studentId).countText" class="smart-badge__text">{{ getSmartBadge(s.studentId).countText }}</span>
                            <NotebookPen v-if="getSmartBadge(s.studentId).hasNoteIcon" :size="11" class="smart-badge__icon" />
                          </button>
                        </template>
                      </div>
                    </td>

                    <!-- Color-Coded Percentage Badge -->
                    <td class="grades__atd-percent">
                      <span 
                        v-if="gradeMap[selectedAssessmentId]?.[s.studentId]?.resolvedScore != null" 
                        class="grade-percent-badge"
                        :style="getGradeBadgeStyle((gradeMap[selectedAssessmentId]?.[s.studentId]?.resolvedScore / currentAssessment.totalPoints) * 100)"
                      >
                        {{ Math.round((gradeMap[selectedAssessmentId]?.[s.studentId]?.resolvedScore / currentAssessment.totalPoints) * 100) }}%
                      </span>
                      <span v-else class="text-muted">—</span>
                    </td>

                    <!-- Actions Column -->
                    <td class="grades__atd-actions">
                      <button class="grades__icon-btn" @click="handleOpenContextMenu($event, s.studentId)">
                        <MoreVertical :size="14" />
                      </button>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- Attempt History Modal -->
    <GradesAttemptHistoryModal
      :show="!!attemptsPopover"
      :student-name="attemptsPopover?.studentName"
      :assessment-name="currentAssessment.name"
      :total-points="currentAssessment.totalPoints"
      :retest-policy="currentAssessment.retestPolicy || 'highest'"
      :resolved-score="gradeMap[selectedAssessmentId]?.[attemptsPopover?.studentId]?.resolvedScore"
      :attempts="popoverAttempts"
      :initial-add-mode="!!attemptsPopover?.initialAddMode"
      @close="attemptsPopover = null"
      @delete-attempt="handleDeleteAttempt"
      @update-comment="handleUpdateComment"
      @create-attempt="handleCreateAttempt"
      @set-primary="handleSetPrimary"
    />

    <!-- Unified Student Action Context Menu -->
    <GradesContextMenu
      :menu="contextMenu"
      :selected-assessment-id="selectedAssessmentId"
      :grade-map="gradeMap"
      @close="contextMenu = null"
      @open-attempts="openAttemptsPopover($event, contextMenu.studentId, { initialAddMode: false })"
      @start-new-attempt="openAttemptsPopover($event, contextMenu.studentId, { initialAddMode: true })"
      @toggle-missing="handleToggleMissing(contextMenu.studentId)"
      @toggle-excluded="handleToggleExcluded(contextMenu.studentId)"
    />

    <!-- Delayed Attempt & Note Hover Card (Unified Option 2) -->
    <GradeAttemptHoverCard :card="activeHoverCard" />
  </div>
</template>

<script setup>
import { ref, computed, onBeforeUnmount } from 'vue'
import { 
  ArrowLeft, FileText, Target, Hash, Calendar, Edit2, UserMinus, Trash2, X, 
  AlertCircle, AlertTriangle, Check, MoreVertical, BarChart3, CheckCircle2, TrendingUp, Search, NotebookPen, RefreshCw, Flame,
  Columns2, Rows, Eye, EyeOff
} from 'lucide-vue-next'
import { getHeatTextColor } from '../../utils/gradeColors.js'
import { formatLocalDisplay } from '../../utils/dates.js'
import { getGradeSmartBadge, isCohortMatch } from '../../utils/gradeCalc.js'
import { getStudentEffectiveGrade } from '../../composables/useElementary.js'
import { activeSubjectId } from '../../composables/useClassroomState.js'
import { removeAttempt, updateAttemptComment, setPrimaryAttempt, toggleAdminChecklist, saveAdminText, enterGrade, markMissing, markExcluded, toggleAssessmentExcluded } from '../../composables/useGradebook.js'
import { useMessage } from '../../composables/useMessage.js'
import GradesAttemptHistoryModal from './GradesAttemptHistoryModal.vue'
import GradeAttemptHoverCard from './GradeAttemptHoverCard.vue'
import GradesContextMenu from './GradesContextMenu.vue'
import UndoButton from '../UndoButton.vue'

const { confirm } = useMessage()

const props = defineProps({
  currentAssessment: { type: Object, required: true },
  currentAssessmentSummary: { type: Object, default: null },
  sortedRoster: { type: Array, default: () => [] },
  gradeMap: { type: Object, default: () => ({}) },
  editingCell: { type: Object, default: null },
  newAttemptForm: { type: Object, default: null },
  selectedAssessmentId: { type: [String, Number], required: true },
  excludedStudentsCount: { type: Number, default: 0 },
  activeClassRecord: { type: Object, default: null },
  returnTab: { type: String, default: 'grid' }
})

const emit = defineEmits([
  'close',
  'start-edit',
  'show-missing-modal',
  'confirm-delete',
  'show-dossier',
  'save-new-attempt',
  'cancel-new-attempt',
  'save-edit',
  'cancel-edit',
  'on-blur',
  'on-enter',
  'open-attempts',
  'open-context-menu',
  'open-action-menu'
])

// Local reactive refs
const searchQuery = ref('')
const activeFilter = ref('all')
const attemptsPopover = ref(null)
const contextMenu = ref(null)

// Layout mode: 'split' (2-column side-by-side) vs 'single' (1-column full width)
const layoutMode = ref(
  (typeof window !== 'undefined' && localStorage.getItem('grades_assessment_layout_mode')) || 'split'
)

function setLayoutMode(mode) {
  layoutMode.value = mode
  try {
    localStorage.setItem('grades_assessment_layout_mode', mode)
  } catch (e) {
    console.warn('Failed to save assessment layout mode to localStorage', e)
  }
}

const activeColumns = computed(() => {
  const roster = filteredRoster.value || []
  if (layoutMode.value !== 'split' || roster.length <= 1) {
    return [roster]
  }
  const half = Math.ceil(roster.length / 2)
  const col1 = roster.slice(0, half)
  const col2 = roster.slice(half)
  return col2.length > 0 ? [col1, col2] : [col1]
})

function getColumnStudentHeader(colIdx, columnList) {
  if (layoutMode.value !== 'split' || activeColumns.value.length <= 1) {
    return 'Student'
  }
  if (colIdx === 0) {
    return `Student (1–${columnList.length})`
  }
  const prevCount = activeColumns.value[0]?.length || 0
  return `Student (${prevCount + 1}–${filteredRoster.value.length})`
}

const popoverStyle = computed(() => {
  if (!attemptsPopover.value) return {}
  return {
    top: `${attemptsPopover.value.y}px`,
    left: `${attemptsPopover.value.x}px`
  }
})

const popoverAttempts = computed(() => {
  if (!attemptsPopover.value) return []
  const g = props.gradeMap[props.selectedAssessmentId]?.[attemptsPopover.value.studentId]
  return g?.attempts || []
})

function openAttemptsPopover(event, studentId, options = {}) {
  const s = props.sortedRoster?.find(item => item.studentId === studentId)
  if (!s) return

  let x = event?.clientX ?? (typeof window !== 'undefined' ? window.innerWidth / 2 - 160 : 100)
  let y = event?.clientY ?? (typeof window !== 'undefined' ? window.innerHeight / 2 - 150 : 100)

  if (event?.currentTarget && typeof event.currentTarget.getBoundingClientRect === 'function') {
    const rect = event.currentTarget.getBoundingClientRect()
    x = rect.left + window.scrollX
    y = rect.bottom + window.scrollY + 6

    if (x + 330 > window.innerWidth) x = window.innerWidth - 340
    if (y + 300 > window.innerHeight) y = rect.top + window.scrollY - 300
  }

  attemptsPopover.value = {
    studentId,
    studentName: `${s.lastName}, ${s.firstName}`,
    x: Math.max(16, x),
    y: Math.max(16, y),
    initialAddMode: !!options.initialAddMode
  }
}

function handleOpenContextMenu(event, studentId) {
  contextMenu.value = {
    x: event.clientX,
    y: event.clientY,
    studentId,
    assessmentId: props.selectedAssessmentId
  }
}

async function handleToggleMissing(studentId) {
  const current = !!props.gradeMap[props.selectedAssessmentId]?.[studentId]?.missing
  await markMissing(props.selectedAssessmentId, studentId, !current)
  contextMenu.value = null
}

async function handleToggleExcluded(studentId) {
  const current = !!props.gradeMap[props.selectedAssessmentId]?.[studentId]?.excluded
  await markExcluded(props.selectedAssessmentId, studentId, !current)
  contextMenu.value = null
}

async function handleDeleteAttempt(attemptId) {
  if (!attemptsPopover.value) return
  if (await confirm('Delete this attempt score?', 'Delete Attempt', { danger: true })) {
    await removeAttempt(props.selectedAssessmentId, attemptsPopover.value.studentId, attemptId)
  }
}

async function handleUpdateComment(attemptId, comment) {
  if (!attemptsPopover.value) return
  await updateAttemptComment(props.selectedAssessmentId, attemptsPopover.value.studentId, attemptId, comment)
}

async function handleSetPrimary(attemptId) {
  if (!attemptsPopover.value) return
  await setPrimaryAttempt(props.selectedAssessmentId, attemptsPopover.value.studentId, attemptId)
}

async function handleCreateAttempt(payload) {
  if (!attemptsPopover.value) return
  await enterGrade(
    props.selectedAssessmentId,
    attemptsPopover.value.studentId,
    payload.pointsEarned,
    payload.date,
    payload.comment
  )
}

// Smart Badge & Hover Preview (Unified Option 2)
const activeHoverCard = ref(null)
let hoverTimer = null

function getSmartBadge(studentId) {
  const g = props.gradeMap[props.selectedAssessmentId]?.[studentId]
  return getGradeSmartBadge(g, { showGhost: true })
}

function startDetailHover(e, student) {
  cancelHoverTimer()
  const g = props.gradeMap[props.selectedAssessmentId]?.[student.studentId]
  const badge = getSmartBadge(student.studentId)
  if (!badge || badge.type === 'ghost') return

  const targetEl = e.currentTarget
  hoverTimer = setTimeout(() => {
    if (!targetEl) return
    const rect = targetEl.getBoundingClientRect()
    const cardWidth = 290
    let x = rect.left + (rect.width / 2) - (cardWidth / 2)
    if (x < 12) x = 12
    if (x + cardWidth > window.innerWidth - 12) {
      x = window.innerWidth - cardWidth - 12
    }

    const placedAbove = rect.bottom + 210 > window.innerHeight
    const y = placedAbove ? Math.max(12, rect.top - 6) : rect.bottom + 6

    activeHoverCard.value = {
      studentName: `${student.lastName}, ${student.firstName}`,
      assessmentName: props.currentAssessment?.name || '',
      totalPoints: props.currentAssessment?.totalPoints || 100,
      retestPolicy: props.currentAssessment?.retestPolicy || 'highest',
      resolvedScore: g?.resolvedScore,
      attempts: g?.attempts || [],
      badgeType: badge.type,
      x,
      y,
      placedAbove
    }
  }, 300)
}

function cancelHoverTimer() {
  if (hoverTimer) {
    clearTimeout(hoverTimer)
    hoverTimer = null
  }
  activeHoverCard.value = null
}

onBeforeUnmount(() => {
  cancelHoverTimer()
})

const UNIT_COLORS = [
  '#0284c7', '#059669', '#7c3aed', '#d97706', '#db2777', '#0891b2', '#4f46e5'
]

const unitColor = computed(() => {
  if (!props.currentAssessment?.unitId || !props.activeClassRecord?.gradebookUnits) return '#3b82f6'
  const idx = props.activeClassRecord.gradebookUnits.findIndex(u => u.unitId === props.currentAssessment.unitId)
  if (idx < 0) return '#3b82f6'
  return UNIT_COLORS[idx % UNIT_COLORS.length]
})

const entryPercent = computed(() => {
  if (!props.currentAssessmentSummary?.totalStudents) return 0
  return Math.round((props.currentAssessmentSummary.enteredCount / props.currentAssessmentSummary.totalStudents) * 100)
})

function getUnitName(unitId) {
  return props.activeClassRecord?.gradebookUnits?.find(u => u.unitId === unitId)?.name ?? '—'
}

function getInitials(firstName, lastName) {
  const f = firstName?.[0] || ''
  const l = lastName?.[0] || ''
  return (f + l).toUpperCase() || 'S'
}

function getStudentStatus(studentId) {
  const g = props.gradeMap[props.selectedAssessmentId]?.[studentId]
  if (!g) return { label: 'Not Graded', class: 'empty' }
  if (g.excluded) return { label: 'Excluded', class: 'excluded' }
  if (g.missing) return { label: 'Missing', class: 'missing' }
  if (g.resolvedScore !== null) return { label: 'Graded', class: 'graded' }
  return { label: 'Not Graded', class: 'empty' }
}

function getGradeBadgeStyle(percent) {
  if (percent >= 80) return { background: 'var(--color-success-bg, rgba(34, 197, 94, 0.12))', color: 'var(--color-success-text, #10b981)', border: '1px solid rgba(50, 215, 75, 0.25)' }
  if (percent >= 70) return { background: 'var(--color-attention-bg, rgba(59, 130, 246, 0.12))', color: 'var(--color-attention-text, #3b82f6)', border: '1px solid rgba(59, 130, 246, 0.25)' }
  if (percent >= 60) return { background: 'var(--color-warn-bg, rgba(245, 158, 11, 0.12))', color: 'var(--color-warn-text, #f59e0b)', border: '1px solid rgba(245, 158, 11, 0.25)' }
  return { background: 'var(--color-danger-bg, rgba(239, 68, 68, 0.12))', color: 'var(--color-danger-text, #ef4444)', border: '1px solid rgba(239, 68, 68, 0.25)' }
}

const targetCourseRoster = computed(() => {
  const isElem = props.activeClassRecord?.classType === 'elementary'
  const targetCode = isElem 
    ? (props.currentAssessment?.gradeLevel || props.currentAssessment?.targetCourseCode)
    : (props.currentAssessment?.targetCourseCode || props.currentAssessment?.gradeLevel)

  if (!targetCode || targetCode === 'all') {
    return props.sortedRoster || []
  }

  return (props.sortedRoster || []).filter(s => {
    const sTag = isElem
      ? (getStudentEffectiveGrade(s, activeSubjectId.value) || s.gradeLevel || s.courseCode)
      : (s.courseCode || s.gradeLevel)
    return !sTag || isCohortMatch(targetCode, sTag)
  })
})

const levelBreakdown = computed(() => {
  const bd = { level4: 0, level3: 0, level2: 0, level1: 0, missing: 0, excluded: 0, ungraded: 0, graded: 0 }
  const total = props.currentAssessment.totalPoints || 100

  targetCourseRoster.value.forEach(s => {
    const g = props.gradeMap[props.selectedAssessmentId]?.[s.studentId]
    if (!g) {
      bd.ungraded++
      return
    }
    if (g.missing) {
      bd.missing++
      return
    }
    if (g.excluded) {
      bd.excluded++
      return
    }
    if (g.resolvedScore !== null) {
      bd.graded++
      const pct = (g.resolvedScore / total) * 100
      if (pct >= 80) bd.level4++
      else if (pct >= 70) bd.level3++
      else if (pct >= 60) bd.level2++
      else bd.level1++
    } else {
      bd.ungraded++
    }
  })

  return bd
})

const liveAssessmentStats = computed(() => {
  const total = Number(props.currentAssessment?.totalPoints) || 100
  const pointsList = []
  const percentList = []

  targetCourseRoster.value.forEach(s => {
    const g = props.gradeMap[props.selectedAssessmentId]?.[s.studentId]
    if (g && !g.missing && !g.excluded && g.resolvedScore !== null && g.resolvedScore !== undefined) {
      const num = Number(g.resolvedScore)
      if (!isNaN(num)) {
        pointsList.push(num)
        percentList.push((num / total) * 100)
      }
    }
  })

  if (!pointsList.length) {
    return { mean: null, average: null, highest: null, lowest: null, median: null }
  }

  const sumPoints = pointsList.reduce((a, b) => a + b, 0)
  const averagePoints = Math.round((sumPoints / pointsList.length) * 10) / 10
  const mean = Math.round((averagePoints / total) * 100)

  percentList.sort((a, b) => a - b)
  const lowest = Math.round(percentList[0])
  const highest = Math.round(percentList[percentList.length - 1])
  const mid = Math.floor(percentList.length / 2)
  const median = percentList.length % 2 !== 0 
    ? Math.round(percentList[mid]) 
    : Math.round((percentList[mid - 1] + percentList[mid]) / 2)

  return { mean, average: averagePoints, highest, lowest, median }
})

const filteredRoster = computed(() => {
  let list = targetCourseRoster.value || []
  const total = props.currentAssessment.totalPoints || 100

  // Search filter
  if (searchQuery.value.trim()) {
    const q = searchQuery.value.toLowerCase().trim()
    list = list.filter(s => 
      s.firstName?.toLowerCase().includes(q) || 
      s.lastName?.toLowerCase().includes(q)
    )
  }

  // Active chip filter
  if (activeFilter.value === 'graded') {
    list = list.filter(s => {
      const g = props.gradeMap[props.selectedAssessmentId]?.[s.studentId]
      return g && !g.missing && !g.excluded && g.resolvedScore !== null
    })
  } else if (activeFilter.value === 'ungraded') {
    list = list.filter(s => {
      const g = props.gradeMap[props.selectedAssessmentId]?.[s.studentId]
      return !g || (g.resolvedScore === null && !g.missing && !g.excluded)
    })
  } else if (activeFilter.value === 'missing') {
    list = list.filter(s => props.gradeMap[props.selectedAssessmentId]?.[s.studentId]?.missing)
  } else if (activeFilter.value === 'at-risk' || activeFilter.value === 'l1') {
    list = list.filter(s => {
      const g = props.gradeMap[props.selectedAssessmentId]?.[s.studentId]
      if (!g || g.missing || g.excluded || g.resolvedScore === null) return false
      return (g.resolvedScore / total) * 100 < 60
    })
  } else if (activeFilter.value === 'l4') {
    list = list.filter(s => {
      const g = props.gradeMap[props.selectedAssessmentId]?.[s.studentId]
      if (!g || g.missing || g.excluded || g.resolvedScore === null) return false
      return (g.resolvedScore / total) * 100 >= 80
    })
  } else if (activeFilter.value === 'l3') {
    list = list.filter(s => {
      const g = props.gradeMap[props.selectedAssessmentId]?.[s.studentId]
      if (!g || g.missing || g.excluded || g.resolvedScore === null) return false
      const pct = (g.resolvedScore / total) * 100
      return pct >= 70 && pct < 80
    })
  } else if (activeFilter.value === 'l2') {
    list = list.filter(s => {
      const g = props.gradeMap[props.selectedAssessmentId]?.[s.studentId]
      if (!g || g.missing || g.excluded || g.resolvedScore === null) return false
      const pct = (g.resolvedScore / total) * 100
      return pct >= 60 && pct < 70
    })
  }

  return list
})

function isAdminChecked(studentId) {
  const entry = props.gradeMap?.[String(props.selectedAssessmentId)]?.[String(studentId)]
  return Boolean(
    entry && (
      entry.resolvedScore === 1 ||
      entry.score === 1 ||
      entry.pointsEarned === 1 ||
      entry.received === true ||
      entry.attempts?.[0]?.pointsEarned === 1
    )
  )
}

function getAdminTextValue(studentId) {
  const entry = props.gradeMap?.[String(props.selectedAssessmentId)]?.[String(studentId)]
  return entry?.textValue || entry?.comment || (entry?.resolvedScore != null && isNaN(Number(entry.resolvedScore)) ? String(entry.resolvedScore) : '')
}

function getAdminDetailCompletionCount() {
  let count = 0
  const astIdStr = String(props.selectedAssessmentId)
  const isText = props.currentAssessment?.adminFormat === 'text'
  for (const s of targetCourseRoster.value) {
    const entry = props.gradeMap?.[astIdStr]?.[String(s.studentId)]
    if (!entry) continue
    if (isText) {
      const txt = entry.textValue || entry.comment || entry.resolvedScore
      if (txt && String(txt).trim() !== '') count++
    } else {
      if (entry.resolvedScore === 1 || entry.score === 1 || entry.pointsEarned === 1 || entry.received || entry.attempts?.[0]?.pointsEarned === 1) {
        count++
      }
    }
  }
  return count
}
</script>

<style scoped>
.grades__admin-detail-cell {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}

.btn-admin-detail-check {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 5px 12px;
  border-radius: 6px;
  font-size: 0.78rem;
  font-weight: 600;
  cursor: pointer;
  background: var(--surface);
  color: var(--text-secondary);
  border: 1px solid var(--border);
  transition: all 0.15s ease;
}

.btn-admin-detail-check:hover {
  background: var(--surface-hover);
  border-color: var(--border-hover);
  color: var(--text);
}

.btn-admin-detail-check--checked {
  background: var(--color-success-bg, rgba(16, 185, 129, 0.12));
  color: var(--color-success-text, #059669);
  border-color: rgba(16, 185, 129, 0.35);
  font-weight: 700;
}

.btn-admin-detail-check--checked:hover {
  background: rgba(16, 185, 129, 0.2);
  border-color: rgba(16, 185, 129, 0.5);
}

.grades__assessment-view {
  display: flex;
  flex-direction: column;
  height: 100%;
  gap: 6px;
  padding: 6px 10px;
  background: var(--bg);
  overflow-y: auto;
}

.assessment-view__top-bar {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.grades__breadcrumb {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 0.85rem;
}

.grades__breadcrumb-link {
  display: flex;
  align-items: center;
  gap: 4px;
  background: none;
  border: none;
  color: var(--primary);
  font-weight: 600;
  cursor: pointer;
}

.grades__breadcrumb-sep {
  color: var(--text-secondary);
}

.grades__breadcrumb-current {
  color: var(--text-secondary);
}

.assessment-header__actions {
  display: flex;
  align-items: center;
  gap: 8px;
}

.btn-secondary-sm {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px 8px;
  font-size: 0.74rem;
  font-weight: 600;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  color: var(--text);
  cursor: pointer;
  transition: all 0.15s ease;
  line-height: 1.2;
}

.btn-secondary-sm:hover {
  background: var(--surface-hover);
  border-color: var(--border-hover);
}

.btn-danger-sm {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 3px 6px;
  font-size: 0.74rem;
  font-weight: 600;
  background: rgba(239, 68, 68, 0.1);
  border: 1px solid rgba(239, 68, 68, 0.2);
  border-radius: var(--radius-sm);
  color: #ef4444;
  cursor: pointer;
  transition: all 0.15s ease;
}

.btn-danger-sm:hover {
  background: #ef4444;
  color: #fff;
}

.badge-count-tiny {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0 4px;
  min-width: 14px;
  height: 14px;
  border-radius: 7px;
  background: #ef4444;
  color: #fff;
  font-size: 0.65rem;
  font-weight: 800;
  margin-left: 2px;
}

.header-v-divider {
  width: 1px;
  height: 20px;
  background: var(--border);
  margin: 0 4px;
}

.grades__close-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  border-radius: 50%;
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--text-secondary);
  cursor: pointer;
}

.grades__close-btn:hover {
  background: var(--surface-hover);
  color: var(--text);
}

/* Glassmorphic Hero Banner Card */
.assessment-hero-card {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  padding: 20px;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.04);
}

.hero-identity {
  display: flex;
  align-items: flex-start;
  gap: 16px;
}

.hero-icon-wrap {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 52px;
  height: 52px;
  border-radius: var(--radius-md);
  flex-shrink: 0;
}

.hero-details {
  display: flex;
  flex-direction: column;
  gap: 6px;
  flex: 1;
}

.hero-title {
  margin: 0;
  font-size: 1.4rem;
  font-weight: 700;
  color: var(--text);
}

.hero-meta-row {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.meta-chip {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 1px 6px;
  border-radius: 8px;
  font-size: 0.68rem;
  font-weight: 600;
  background: var(--bg);
  border: 1px solid var(--border);
  color: var(--text-secondary);
  line-height: 1.3;
}

.meta-chip--type {
  text-transform: uppercase;
  letter-spacing: 0.04em;
  font-weight: 700;
}

.meta-chip--weight {
  background: rgba(239, 68, 68, 0.1);
  color: #ef4444;
  border-color: rgba(239, 68, 68, 0.2);
}

.hero-description {
  margin: 4px 0 0 0;
  font-size: 0.85rem;
  color: var(--text-secondary);
  line-height: 1.4;
}

/* 4 KPI Summary Cards Grid */
.assessment-kpi-grid {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 16px;
}

@media (max-width: 1024px) {
  .assessment-kpi-grid {
    grid-template-columns: repeat(2, 1fr);
  }
}

.kpi-card {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  padding: 16px;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 8px;
  box-shadow: 0 2px 6px rgba(0,0,0,0.03);
}

.kpi-card__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.kpi-card__label {
  font-size: 0.75rem;
  font-weight: 700;
  color: var(--text-secondary);
  text-transform: uppercase;
  letter-spacing: 0.04em;
}

.kpi-card__icon {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border-radius: 6px;
}

.kpi-card__icon--blue { background: rgba(59, 130, 246, 0.1); color: #3b82f6; }
.kpi-card__icon--green { background: rgba(34, 197, 94, 0.1); color: #22c55e; }
.kpi-card__icon--purple { background: rgba(147, 51, 234, 0.1); color: #9333ea; }
.kpi-card__icon--amber { background: rgba(245, 158, 11, 0.1); color: #f59e0b; }

.kpi-card__body {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.kpi-card__value {
  font-size: 1.5rem;
  font-weight: 800;
  color: var(--text);
}

.kpi-card__value small {
  font-size: 0.9rem;
  color: var(--text-secondary);
  font-weight: 600;
}

.kpi-card__subtext {
  font-size: 0.75rem;
  color: var(--text-secondary);
}

.kpi-progress-bar {
  height: 6px;
  background: var(--bg);
  border-radius: 3px;
  overflow: hidden;
  margin-top: 4px;
}

.kpi-progress-fill {
  height: 100%;
  background: #22c55e;
  border-radius: 3px;
  transition: width 0.3s ease;
}

.kpi-card__hero-row {
  display: flex;
  align-items: baseline;
  gap: 6px;
}

.kpi-card__hero-sub {
  font-size: 0.75rem;
  font-weight: 600;
  color: var(--text-secondary);
}

.kpi-range-pills {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 2px;
}

.range-pill {
  font-size: 0.72rem;
  font-weight: 600;
  padding: 2px 8px;
  border-radius: 10px;
  border: 1px solid transparent;
}

.range-pill strong {
  font-weight: 800;
}

.range-pill--high {
  background: var(--color-success-bg, rgba(34, 197, 94, 0.12));
  color: var(--color-success-text, #15803d);
  border-color: rgba(34, 197, 94, 0.2);
}

.range-pill--low {
  background: var(--color-danger-bg, rgba(239, 68, 68, 0.12));
  color: var(--color-danger-text, #b91c1c);
  border-color: rgba(239, 68, 68, 0.2);
}

.kpi-alerts-row {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}

.alert-tag {
  font-size: 0.7rem;
  font-weight: 700;
  padding: 3px 8px;
  border-radius: 10px;
  cursor: pointer;
  transition: opacity 0.15s ease;
}

.alert-tag:hover {
  opacity: 0.85;
}

.alert-tag--danger {
  background: rgba(239, 68, 68, 0.12);
  color: #ef4444;
}

.alert-tag--warning {
  background: rgba(245, 158, 11, 0.12);
  color: #f59e0b;
}

/* Distribution Bar Card */
.distribution-card {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  padding: 16px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.distribution-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}

.distribution-title {
  font-size: 0.85rem;
  font-weight: 700;
  color: var(--text);
}

.distribution-legend {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.legend-pill {
  font-size: 0.75rem;
  font-weight: 700;
  padding: 3px 10px;
  border-radius: 12px;
  cursor: pointer;
  transition: all 0.15s ease;
  border: 1px solid transparent;
}

.legend-pill--l4 { background: var(--color-success-bg, rgba(34, 197, 94, 0.12)); color: var(--color-success-text, #15803d); border-color: rgba(34, 197, 94, 0.25); }
.legend-pill--l3 { background: var(--color-attention-bg, rgba(59, 130, 246, 0.12)); color: var(--color-attention-text, #1d4ed8); border-color: rgba(59, 130, 246, 0.25); }
.legend-pill--l2 { background: var(--color-warn-bg, rgba(245, 158, 11, 0.12)); color: var(--color-warn-text, #b45309); border-color: rgba(245, 158, 11, 0.25); }
.legend-pill--l1 { background: var(--color-danger-bg, rgba(239, 68, 68, 0.12)); color: var(--color-danger-text, #b91c1c); border-color: rgba(239, 68, 68, 0.25); }
.legend-pill--missing { background: var(--color-neutral-bg, rgba(100, 116, 139, 0.12)); color: var(--color-neutral-text, #475569); border-color: rgba(100, 116, 139, 0.25); }

.legend-pill:hover,
.legend-pill--active {
  transform: translateY(-1px);
  box-shadow: 0 2px 4px rgba(0, 0, 0, 0.08);
}

.legend-pill--l4.legend-pill--active { background: #22c55e; color: #fff; }
.legend-pill--l3.legend-pill--active { background: #3b82f6; color: #fff; }
.legend-pill--l2.legend-pill--active { background: #f59e0b; color: #fff; }
.legend-pill--l1.legend-pill--active { background: #ef4444; color: #fff; }
.legend-pill--missing.legend-pill--active { background: #64748b; color: #fff; }

.distribution-bar {
  display: flex;
  height: 16px;
  border-radius: 8px;
  overflow: hidden;
  gap: 3px;
  background: var(--bg);
}

.dist-segment {
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 0.7rem;
  font-weight: 700;
  color: #fff;
  cursor: pointer;
  transition: opacity 0.15s ease;
}

.dist-segment:hover {
  opacity: 0.85;
}

.dist-segment--l4 { background: #22c55e; }
.dist-segment--l3 { background: #3b82f6; }
.dist-segment--l2 { background: #f59e0b; }
.dist-segment--l1 { background: #ef4444; }
.dist-segment--missing { background: #64748b; }

/* Table Card & Toolbar */
.grades__focused-view {
  flex: 1;
}

.grades__table-card {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  overflow: hidden;
}

.table-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 4px 10px;
  border-bottom: 1px solid var(--border);
  gap: 6px;
  flex-wrap: wrap;
  background: var(--surface);
}

.search-box {
  display: flex;
  align-items: center;
  gap: 4px;
  background: var(--bg);
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  padding: 2px 7px;
  width: 135px;
}

.search-icon {
  color: var(--text-secondary);
}

.search-input {
  border: none;
  background: transparent;
  outline: none;
  font-size: 0.74rem;
  width: 100%;
  color: var(--text);
}

.clear-search {
  background: none;
  border: none;
  color: var(--text-secondary);
  cursor: pointer;
  padding: 0;
  display: flex;
  align-items: center;
}

.table-filter-chips {
  display: flex;
  align-items: center;
  gap: 4px;
  flex-wrap: wrap;
}

.chip-btn {
  padding: 2px 7px;
  font-size: 0.7rem;
  font-weight: 600;
  border: 1px solid var(--border);
  border-radius: 10px;
  background: var(--surface);
  color: var(--text-secondary);
  cursor: pointer;
  transition: all 0.15s ease;
  line-height: 1.2;
}

.chip-btn:hover {
  background: var(--surface-hover);
  color: var(--text);
}

.chip-btn--active {
  background: var(--primary);
  color: white;
  border-color: var(--primary);
}

.chip-btn--danger.chip-btn--active {
  background: #ef4444;
  border-color: #ef4444;
}

.chip-btn--warning.chip-btn--active {
  background: #f59e0b;
  border-color: #f59e0b;
}

.view-layout-toggle {
  display: inline-flex;
  align-items: center;
  background: var(--bg);
  padding: 1px;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border);
  gap: 1px;
  margin-left: auto;
}

.layout-toggle-btn {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 2px 6px;
  font-size: 0.7rem;
  font-weight: 600;
  border: none;
  background: transparent;
  color: var(--text-secondary);
  border-radius: var(--radius-xs, 3px);
  cursor: pointer;
  transition: all 0.15s ease;
  line-height: 1;
}

.layout-toggle-btn:hover {
  color: var(--text);
}

.layout-toggle-btn--active {
  background: var(--surface);
  color: var(--primary);
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.08);
  font-weight: 700;
}

.grades__score-input-wrapper {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.smart-badge {
  display: inline-flex;
  align-items: center;
  gap: 2.5px;
  padding: 1.5px 5px;
  border-radius: 5px;
  font-size: 0.65rem;
  font-weight: 700;
  line-height: 1;
  background: var(--surface, #ffffff);
  color: var(--text, #1c1c1e);
  border: 1px solid var(--border, rgba(0, 0, 0, 0.15));
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.08);
  cursor: pointer;
  transition: all 0.15s ease;
  white-space: nowrap;
}

.smart-badge:hover {
  transform: scale(1.06);
  border-color: var(--primary, #4663ac);
  box-shadow: 0 2px 4px rgba(0, 0, 0, 0.14);
}

:root[data-theme="dark"] .smart-badge,
.dark .smart-badge {
  background: #1e293b;
  color: #f8fafc;
  border-color: rgba(255, 255, 255, 0.24);
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.45);
}

:root[data-theme="dark"] .smart-badge:hover,
.dark .smart-badge:hover {
  background: #283548;
  border-color: #60a5fa;
  color: #ffffff;
}

.smart-badge .smart-badge__icon {
  flex-shrink: 0;
  opacity: 0.85;
}

.smart-badge.smart-badge--note .smart-badge__icon {
  color: #d97706;
}

:root[data-theme="dark"] .smart-badge.smart-badge--note .smart-badge__icon,
.dark .smart-badge.smart-badge--note .smart-badge__icon {
  color: #fbbf24;
  opacity: 1;
}

.smart-badge.smart-badge--attempts .smart-badge__icon {
  color: #2563eb;
}

:root[data-theme="dark"] .smart-badge.smart-badge--attempts .smart-badge__icon,
.dark .smart-badge.smart-badge--attempts .smart-badge__icon {
  color: #60a5fa;
  opacity: 1;
}

.smart-badge.smart-badge--attempts-note .smart-badge__icon {
  color: #4f46e5;
}

:root[data-theme="dark"] .smart-badge.smart-badge--attempts-note .smart-badge__icon,
.dark .smart-badge.smart-badge--attempts-note .smart-badge__icon {
  color: #a78bfa;
  opacity: 1;
}

.smart-badge--ghost {
  background: transparent;
  color: var(--text-secondary);
  border-color: transparent;
  box-shadow: none;
  opacity: 0;
}

.grades__atr-student:hover .smart-badge--ghost,
.smart-badge--ghost:hover {
  opacity: 0.7;
  background: var(--surface-hover);
  border-color: var(--border);
}

.grade-percent-badge {
  display: inline-flex;
  align-items: center;
  padding: 1px 6px;
  border-radius: 8px;
  font-size: 0.74rem;
  font-weight: 700;
}

/* Layout Containers: 2-Column Split vs 1-Column Single */
.grades__table-layout-container {
  width: 100%;
}

.grades__table-layout--split {
  display: grid;
  grid-template-columns: 1fr 1fr;
  align-items: start;
}

.grades__table-layout--single {
  display: block;
}

.grades__table-column {
  min-width: 0;
}

.grades__table-layout--split .grades__table-column:first-child {
  border-right: 1px solid var(--border);
}

@media (max-width: 640px) {
  .grades__table-layout--split {
    grid-template-columns: 1fr;
  }
  .grades__table-layout--split .grades__table-column:first-child {
    border-right: none;
    border-bottom: 2px solid var(--border);
  }
}

.grades__empty-roster-msg {
  padding: 24px 16px;
  text-align: center;
  color: var(--text-secondary);
  font-size: 0.85rem;
}

.grades__assessment-table {
  width: 100%;
  border-collapse: collapse;
}

.grades__assessment-table th {
  padding: 6px 10px;
  text-align: left;
  font-size: 0.72rem;
  font-weight: 700;
  color: var(--text-secondary);
  text-transform: uppercase;
  border-bottom: 1px solid var(--border);
  background: var(--bg-secondary);
  white-space: nowrap;
}

.grades__assessment-table td {
  padding: 4px 8px;
  border-bottom: 1px solid var(--border);
}

.grades__atr-student:hover {
  background: var(--surface-hover);
}

.grades__ath-student {
  width: auto;
}

.grades__ath-score {
  width: 120px;
}

.grades__ath-percent {
  width: 55px;
  text-align: center;
}

.grades__atd-percent {
  text-align: center;
}

.grades__ath-actions {
  width: 28px;
  text-align: center;
}

.grades__atd-actions {
  text-align: center;
}

.grades__student-link {
  font-weight: 600;
  cursor: pointer;
  color: var(--text);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  display: inline-block;
  max-width: 155px;
  vertical-align: middle;
  font-size: 0.82rem;
}

.grades__student-link:hover {
  color: var(--primary);
  text-decoration: underline;
}

.grades__input-ghost {
  width: 68px;
  padding: 3px 6px;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--bg-secondary);
  font-weight: 700;
  color: var(--text);
  font-size: 0.82rem;
}

/* Single column override for spaciousness when toggled */
.grades__table-layout--single .grades__assessment-table th {
  padding: 8px 14px;
  font-size: 0.76rem;
}

.grades__table-layout--single .grades__assessment-table td {
  padding: 6px 14px;
}

.grades__table-layout--single .grades__student-link {
  max-width: 320px;
}

.grades__table-layout--single .grades__input-ghost {
  width: 82px;
  padding: 5px 8px;
}

.grades__cell-missing-badge {
  color: var(--color-danger-text, #ff453a);
  font-weight: 800;
  font-size: 0.8rem;
  cursor: pointer;
  display: inline-block;
  padding: 2px 6px;
  border-radius: 4px;
  transition: all 0.15s ease;
}

.grades__cell-missing-badge:hover {
  background: rgba(239, 68, 68, 0.15);
  text-decoration: underline;
}

.grades__cell-excluded-badge {
  color: var(--text-secondary);
  font-weight: 700;
  font-size: 0.8rem;
  cursor: pointer;
  display: inline-block;
  padding: 2px 6px;
  border-radius: 4px;
  transition: all 0.15s ease;
}

.grades__cell-excluded-badge:hover {
  background: var(--surface-hover);
  text-decoration: underline;
}

.grades__icon-btn {
  background: none;
  border: none;
  cursor: pointer;
  color: var(--text-secondary);
  padding: 4px;
}

/* Attempts & Teacher Notes Popover */
.grades__attempts-backdrop {
  position: fixed;
  inset: 0;
  z-index: 9999;
  background: rgba(0, 0, 0, 0.2);
  backdrop-filter: blur(2px);
}

.grades__attempts-popover {
  position: fixed;
  width: 320px;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  box-shadow: 0 10px 25px -5px rgba(0, 0, 0, 0.15), 0 8px 10px -6px rgba(0, 0, 0, 0.1);
  padding: 16px;
  display: flex;
  flex-direction: column;
  gap: 12px;
  z-index: 10000;
}

.popover-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  border-bottom: 1px solid var(--border);
  padding-bottom: 10px;
}

.popover-title {
  margin: 0;
  font-size: 0.9rem;
  font-weight: 700;
  color: var(--text);
}

.popover-subtitle {
  font-size: 0.75rem;
  color: var(--text-secondary);
  margin-top: 2px;
}

.popover-close-btn {
  background: none;
  border: none;
  color: var(--text-secondary);
  cursor: pointer;
  padding: 2px;
}

.popover-body {
  max-height: 260px;
  overflow-y: auto;
}

.attempts-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.attempt-card {
  background: var(--bg);
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  padding: 10px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.attempt-card__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.attempt-score-tag {
  font-size: 0.85rem;
  font-weight: 700;
  color: var(--text);
}

.attempt-score-tag small {
  color: var(--text-secondary);
  font-weight: 600;
}

.attempt-date-tag {
  font-size: 0.7rem;
  color: var(--text-secondary);
}

.attempt-delete-btn {
  background: none;
  border: none;
  color: var(--text-secondary);
  cursor: pointer;
  padding: 2px;
}

.attempt-delete-btn:hover {
  color: #ef4444;
}

.attempt-note-input {
  width: 100%;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--surface);
  color: var(--text);
  padding: 6px 8px;
  font-size: 0.8rem;
  resize: vertical;
}

.popover-empty {
  padding: 16px 0;
  text-align: center;
  font-size: 0.8rem;
  color: var(--text-secondary);
}

.popover-footer {
  border-top: 1px solid var(--border);
  padding-top: 10px;
  display: flex;
  justify-content: flex-end;
}

/* Compact Header & Integrated Metrics Strip */
.compact-header-card {
  display: flex;
  align-items: center;
  justify-content: space-between;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  padding: 4px 10px;
  margin-bottom: 0;
  gap: 8px;
}

.compact-header-left {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.compact-title {
  font-size: 1rem;
  font-weight: 700;
  color: var(--text);
  margin: 0;
  line-height: 1.2;
}

.compact-meta-chips {
  display: flex;
  align-items: center;
  gap: 4px;
}

.table-metrics-strip {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  background: var(--bg-secondary);
  border-bottom: 1px solid var(--border);
  padding: 3px 10px;
  font-size: 0.74rem;
}

.metric-pill {
  display: flex;
  align-items: baseline;
  gap: 4px;
  font-size: 0.75rem;
}

.metric-pill__label {
  font-size: 0.62rem;
  font-weight: 700;
  letter-spacing: 0.03em;
  color: var(--text-secondary);
  text-transform: uppercase;
}

.metric-pill__val {
  font-size: 0.86rem;
  font-weight: 800;
  color: var(--text);
}

.metric-pill__sub {
  font-size: 0.68rem;
  color: var(--text-secondary);
}

.metric-divider {
  width: 1px;
  height: 12px;
  background: var(--border);
}

.mini-stacked-bar-container {
  display: flex;
  align-items: center;
  gap: 5px;
}

.mini-bar-label {
  font-size: 0.62rem;
  font-weight: 700;
  color: var(--text-secondary);
  letter-spacing: 0.03em;
}

.mini-stacked-bar {
  display: flex;
  height: 16px;
  min-width: 110px;
  max-width: 150px;
  border-radius: 4px;
  overflow: hidden;
  background: var(--border);
  cursor: pointer;
  box-shadow: inset 0 1px 2px rgba(0,0,0,0.12);
}

.mini-bar-segment {
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #ffffff;
  font-size: 0.68rem;
  font-weight: 800;
  line-height: 1;
  transition: all 0.15s ease;
  user-select: none;
}

.mini-bar-segment:hover, .mini-bar-segment--active {
  filter: brightness(1.15);
  box-shadow: inset 0 0 0 1.5px rgba(255,255,255,0.6);
}

.mini-bar-segment--l4 { background-color: #34c759; }
.mini-bar-segment--l3 { background-color: #3b82f6; }
.mini-bar-segment--l2 { background-color: #f59e0b; }
.mini-bar-segment--l1 { background-color: #ef4444; }

.compact-alerts-group {
  display: flex;
  align-items: center;
  gap: 5px;
  margin-left: auto;
}

.alert-chip {
  padding: 1px 6px;
  border-radius: 10px;
  font-size: 0.68rem;
  font-weight: 700;
  cursor: pointer;
  border: 1px solid transparent;
  transition: all 0.15s ease;
  line-height: 1.3;
}

.alert-chip:hover {
  filter: brightness(1.1);
}

.alert-chip--missing {
  background: var(--color-danger-bg, rgba(239, 68, 68, 0.12));
  color: var(--color-danger-text, #ef4444);
  border-color: rgba(239, 68, 68, 0.25);
}

.alert-chip--risk {
  background: var(--color-warn-bg, rgba(245, 158, 11, 0.12));
  color: var(--color-warn-text, #f59e0b);
  border-color: rgba(245, 158, 11, 0.25);
}
</style>
