<template>
  <div v-if="show">
    <!-- BaseModal for Screen Preview and Print Configuration -->
    <BaseModal
      :show="show"
      :show-x="false"
      :max-width="showPreview ? 'min(96vw, 1340px)' : '520px'"
      title="Print Seating Plan & Dashboard"
      @close="$emit('close')"
    >
      <template #header>
        <div class="seating-modal__header">
          <div class="seating-modal__header-title-group">
            <Armchair class="seating-modal__header-icon" :size="22" />
            <div>
              <h3 class="seating-modal__title">Print Classroom Seating Plan</h3>
              <p class="seating-modal__subtitle">
                <span v-if="targetClasses.length <= 1">{{ currentPreviewClass?.name || 'Class' }} · {{ getClassSubheader(currentPreviewClass) }}</span>
                <span v-else>Batch Printing <strong>{{ targetClasses.length }} Classes</strong> (1 Page Each)</span>
              </p>
            </div>
          </div>
          <button class="header-close" @click="$emit('close')">
            <X :size="20" />
          </button>
        </div>
      </template>

      <div class="seating-modal__body" :class="{ 'seating-modal__body--single-col': !showPreview }">
        <!-- Configuration Controls Sidebar -->
        <aside class="seating-modal__controls">
          <div class="config-section-header">
            <h4 class="seating-modal__section-title">Class Scope &amp; Options</h4>
            <button class="reports__btn-preview" @click="showPreview = !showPreview">
              {{ showPreview ? 'Hide Preview' : 'Show Preview' }}
            </button>
          </div>

          <!-- Scope: Active Class vs All Term/Year Classes vs Custom Selection -->
          <label class="setup__label">
            Classes to Print
            <select v-model="scopeMode" class="setup__input">
              <option value="active">Active Class ({{ activeReportClass?.name || 'Current Class' }})</option>
              <option value="semester" v-if="semesterClasses.length > 1">
                {{ termLabel }} ({{ semesterClasses.length }} Classes)
              </option>
              <option value="custom" v-if="availableClasses.length > 1">
                Custom Selection... ({{ selectedClassIds.length }} Selected)
              </option>
            </select>
          </label>

          <!-- If Custom Selection: Checkbox list of classes -->
          <div v-if="scopeMode === 'custom'" class="seating-modal__custom-classes">
            <div class="custom-classes-header">
              <span class="custom-classes-title">Select Classes:</span>
              <div class="custom-classes-actions">
                <button type="button" class="setup__btn-ghost setup__btn--micro" @click="selectAllClasses">All</button>
                <button type="button" class="setup__btn-ghost setup__btn--micro" @click="selectedClassIds = []">None</button>
              </div>
            </div>
            <div class="custom-classes-list">
              <label 
                v-for="c in availableClasses" 
                :key="c.classId" 
                class="setup__label--checkbox custom-class-item"
              >
                <input 
                  type="checkbox" 
                  :value="c.classId" 
                  v-model="selectedClassIds" 
                  class="setup__checkbox" 
                />
                <span class="custom-class-name">{{ c.name }}</span>
                <span class="custom-class-tag" v-if="c.periodNumber || c.semester">
                  {{ c.periodNumber ? 'P' + c.periodNumber : '' }}{{ c.periodNumber && c.semester ? ' · ' : '' }}{{ c.semester ? 'S' + c.semester : '' }}
                </span>
              </label>
            </div>
          </div>

          <label class="setup__label">
            Document Title (Optional Override)
            <input v-model="form.title" class="setup__input" placeholder="Defaults to Class Name (e.g. Period 1 - Physics)" />
          </label>

          <label class="setup__label">
            Orientation
            <select v-model="form.orientation" class="setup__input">
              <option value="landscape">Landscape (Recommended)</option>
              <option value="portrait">Portrait</option>
            </select>
          </label>

          <label class="setup__label">
            Font Scale
            <select v-model="form.fontSize" class="setup__input">
              <option value="auto">Auto Scale (Responsive)</option>
              <option value="tiny">Tiny (Dense 9-12 Col Grids)</option>
              <option value="compact">Compact (Smaller)</option>
              <option value="normal">Normal (Standard)</option>
              <option value="large">Large (High Legibility)</option>
            </select>
          </label>

          <label class="setup__label">
            Student Name Format
            <select v-model="form.nameFormat" class="setup__input">
              <option value="full">First Name, Last Initial (e.g. Sarah M.)</option>
              <option value="lastFirst">First Name Bold, Last Name (e.g. Sarah Mitchell)</option>
              <option value="firstOnly">First Name Only (e.g. Sarah)</option>
              <option value="initial">First Name + Last Initial</option>
            </select>
          </label>

          <div class="seating-modal__checkboxes">
            <label class="setup__label--checkbox">
              <input type="checkbox" v-model="form.showPhotos" class="setup__checkbox" />
              Include Student Photos
            </label>
            <label class="setup__label" v-if="form.showPhotos" style="margin-top: 4px; margin-bottom: 8px;">
              Photo Layout
              <select v-model="form.photoLayout" class="setup__input">
                <option value="overlay">Bottom Name Overlay (Recommended - Fits Long Names)</option>
                <option value="side">Side-by-Side (Classic)</option>
              </select>
            </label>
            <label class="setup__label" v-if="form.showPhotos && form.photoLayout === 'side'" style="margin-top: 4px; margin-bottom: 8px;">
              Photo Size
              <select v-model="form.photoSize" class="setup__input">
                <option value="max">Maximized (Fill Card - Recommended)</option>
                <option value="large">Large</option>
                <option value="compact">Compact</option>
              </select>
            </label>
            <label class="setup__label--checkbox">
              <input type="checkbox" v-model="form.showPods" class="setup__checkbox" />
              Color-Code Group Pods
            </label>
            <label class="setup__label--checkbox">
              <input type="checkbox" v-model="form.showFrontIndicator" class="setup__checkbox" />
              Show Front of Room / Teacher Bar
            </label>
            <label class="setup__label--checkbox">
              <input type="checkbox" v-model="form.showIepDot" class="setup__checkbox" />
              Show Accommodations / IEP Dot
            </label>
            <label class="setup__label--checkbox" v-if="form.showIepDot">
              <input type="checkbox" v-model="form.showLegend" class="setup__checkbox" />
              Include Accommodations Legend in Footer
            </label>
          </div>

          <!-- Stat summary snippet -->
          <div class="seating-modal__stats-card">
            <div class="stat-item">
              <span class="stat-label">Students Placed:</span>
              <span class="stat-val">{{ getAssignedStudentCount(currentPreviewClass) }} / {{ getTotalStudentCount(currentPreviewClass) }}</span>
            </div>
            <div class="stat-item">
              <span class="stat-label">Room Dimensions:</span>
              <span class="stat-val">{{ getGridRows(currentPreviewClass) }} × {{ getGridCols(currentPreviewClass) }} Grid</span>
            </div>
            <div v-if="currentPreviewClass && getIepCount(currentPreviewClass) > 0" class="stat-item">
              <span class="stat-label">IEP Accommodations:</span>
              <span class="stat-val stat-val--iep">{{ getIepCount(currentPreviewClass) }} students</span>
            </div>
          </div>
        </aside>

        <!-- Live Preview Area -->
        <main v-if="showPreview" class="seating-modal__preview-area">
          <div class="preview-header-bar">
            <span class="preview-card-title">LIVE PRINT PREVIEW ({{ form.orientation.toUpperCase() }})</span>

            <!-- Class pagination if batch mode -->
            <div v-if="targetClasses.length > 1" class="preview-pagination">
              <button 
                class="preview-page-btn" 
                :disabled="previewIndex <= 0" 
                @click="previewIndex--"
              >‹ Prev</button>
              <span class="preview-page-label">
                Class {{ previewIndex + 1 }} of {{ targetClasses.length }} ({{ currentPreviewClass?.name }})
              </span>
              <button 
                class="preview-page-btn" 
                :disabled="previewIndex >= targetClasses.length - 1" 
                @click="previewIndex++"
              >Next ›</button>
            </div>
          </div>

          <div 
            v-if="currentPreviewClass"
            class="seating-preview__sheet"
            :class="[
              `seating-preview__sheet--${form.orientation}`,
              `font-scale--${form.fontSize}`,
              `photo-scale--${form.photoSize}`
            ]"
            :style="getDynamicClassStyles(currentPreviewClass)"
          >
            <!-- Document Header -->
            <header class="sheet-doc-header">
              <div class="sheet-title-group">
                <h1 class="sheet-main-title">{{ getDisplayTitle(currentPreviewClass) }}</h1>
                <div v-if="teacherMetaLine" class="sheet-meta-line">{{ teacherMetaLine }}</div>
              </div>
              <div v-if="form.showPods && getActivePods(currentPreviewClass).length > 0" class="sheet-pods-legend">
                <span 
                  v-for="pod in getActivePods(currentPreviewClass)" 
                  :key="pod.id" 
                  class="sheet-pod-pill"
                  :style="{ borderColor: pod.color, color: pod.color }"
                >
                  <span class="sheet-pod-dot" :style="{ backgroundColor: pod.color }" />
                  {{ pod.name }}
                </span>
              </div>
            </header>

            <!-- Seating Chart Grid Container -->
            <div class="sheet-grid-container" :style="getGridContainerStyle(currentPreviewClass)">
              <template v-for="r in getGridRows(currentPreviewClass)" :key="r">
                <template v-for="c in getGridCols(currentPreviewClass)" :key="`${r}-${c}`">
                  <!-- Aisle Cell -->
                  <div 
                    v-if="isAisle(currentPreviewClass, r, c)" 
                    class="sheet-cell sheet-cell--aisle"
                    aria-hidden="true"
                  />

                  <!-- Desk Cell -->
                  <div 
                    v-else 
                    class="sheet-cell sheet-cell--desk"
                    :class="{ 
                      'sheet-cell--occupied': getStudent(currentPreviewClass, r, c),
                      'sheet-cell--empty': !getStudent(currentPreviewClass, r, c),
                      'sheet-cell--has-photo': form.showPhotos && hasPhoto(getStudent(currentPreviewClass, r, c)?.studentId),
                      'sheet-cell--photo-overlay': form.showPhotos && hasPhoto(getStudent(currentPreviewClass, r, c)?.studentId) && form.photoLayout !== 'side'
                    }"
                    :style="getDeskPodStyle(currentPreviewClass, r, c)"
                  >
                    <!-- Pod Badge -->
                    <span 
                      v-if="form.showPods && getPod(currentPreviewClass, r, c)" 
                      class="sheet-desk__pod-badge" 
                      :style="{ backgroundColor: getPod(currentPreviewClass, r, c).color }"
                    >
                      {{ getPod(currentPreviewClass, r, c).name }}
                    </span>

                    <!-- ONLY the IEP Dot Indicator (Bottom Left) -->
                    <span 
                      v-if="form.showIepDot && getStudent(currentPreviewClass, r, c)?.hasIEP" 
                      class="sheet-desk__iep-dot" 
                      :class="{ 'sheet-desk__iep-dot--gifted': getStudent(currentPreviewClass, r, c)?.iepType === 'gifted' }"
                      :title="getStudent(currentPreviewClass, r, c)?.iepType === 'gifted' ? 'IEP: Gifted / Enrichment' : 'IEP / Accommodations Plan'"
                    />

                    <!-- Desk Content / Name -->
                    <div 
                      class="sheet-desk__content" 
                      :class="{ 
                        'sheet-desk__content--with-photo': form.showPhotos && hasPhoto(getStudent(currentPreviewClass, r, c)?.studentId),
                        'sheet-desk__content--overlay': form.showPhotos && hasPhoto(getStudent(currentPreviewClass, r, c)?.studentId) && form.photoLayout !== 'side'
                      }"
                    >
                      <template v-if="getStudent(currentPreviewClass, r, c)">
                        <StudentAvatar 
                          v-if="form.showPhotos && hasPhoto(getStudent(currentPreviewClass, r, c).studentId)"
                          :student-id="getStudent(currentPreviewClass, r, c).studentId"
                          :first-name="getStudent(currentPreviewClass, r, c).firstName"
                          :last-name="getStudent(currentPreviewClass, r, c).lastName"
                          size="desk"
                          shape="rounded"
                          class="sheet-desk__avatar"
                        />
                        <div class="sheet-desk__name-box">
                          <template v-if="form.showPhotos && hasPhoto(getStudent(currentPreviewClass, r, c).studentId)">
                            <template v-if="form.nameFormat === 'firstOnly'">
                              <span class="sheet-desk__first">{{ getStudent(currentPreviewClass, r, c).firstName }}</span>
                            </template>
                            <template v-else-if="form.nameFormat === 'lastFirst'">
                              <span class="sheet-desk__first">{{ getStudent(currentPreviewClass, r, c).firstName }}</span>
                              <span class="sheet-desk__last">{{ getStudent(currentPreviewClass, r, c).lastName }}</span>
                            </template>
                            <template v-else>
                              <span class="sheet-desk__first">{{ getStudent(currentPreviewClass, r, c).firstName }}</span>
                              <span class="sheet-desk__last">{{ (getStudent(currentPreviewClass, r, c).lastName || '')[0] ? (getStudent(currentPreviewClass, r, c).lastName)[0] + '.' : '' }}</span>
                            </template>
                          </template>
                          <template v-else-if="form.nameFormat === 'initial'">
                            <span class="sheet-desk__last">
                              {{ getStudent(currentPreviewClass, r, c).firstName }} {{ (getStudent(currentPreviewClass, r, c).lastName || '')[0] ? (getStudent(currentPreviewClass, r, c).lastName)[0] + '.' : '' }}
                            </span>
                          </template>
                          <template v-else-if="form.nameFormat === 'firstOnly'">
                            <span class="sheet-desk__last">{{ getStudent(currentPreviewClass, r, c).firstName }}</span>
                          </template>
                          <template v-else-if="form.nameFormat === 'lastFirst'">
                            <span class="sheet-desk__last">{{ getStudent(currentPreviewClass, r, c).lastName }}</span>
                            <span class="sheet-desk__first">{{ getStudent(currentPreviewClass, r, c).firstName }}</span>
                          </template>
                          <template v-else>
                            <span class="sheet-desk__first">{{ getStudent(currentPreviewClass, r, c).firstName }}</span>
                            <span class="sheet-desk__last">{{ getStudent(currentPreviewClass, r, c).lastName }}</span>
                          </template>
                        </div>
                      </template>
                    </div>
                  </div>
                </template>
              </template>
            </div>

            <!-- Front of Classroom Indicator (Placed at BOTTOM) -->
            <div v-if="form.showFrontIndicator" class="sheet-front-banner">
              ▼ FRONT OF CLASSROOM / WHITEBOARD ▼
            </div>

            <!-- Footer -->
            <footer class="sheet-doc-footer">
              <div v-if="form.showLegend && form.showIepDot" class="sheet-legend-items">
                <div class="sheet-legend-item">
                  <span class="sheet-desk__iep-dot sheet-legend-dot" />
                  <span class="sheet-legend-text"><strong>Accommodations (IEP)</strong></span>
                </div>
                <div class="sheet-legend-item">
                  <span class="sheet-desk__iep-dot sheet-desk__iep-dot--gifted sheet-legend-dot" />
                  <span class="sheet-legend-text"><strong>Gifted (IEP)</strong></span>
                </div>
              </div>
              <div class="sheet-footer-info">
                <span v-if="getClassSubheader(currentPreviewClass)">{{ getClassSubheader(currentPreviewClass) }}</span>
                <span class="sheet-meta-sep" v-if="getClassSubheader(currentPreviewClass)">·</span>
                <span>Print Date: {{ formattedDate }}</span>
              </div>
            </footer>
          </div>
          <div v-else class="preview-empty-state">
            <p>No classes selected for printing. Choose at least one class from the options on the left.</p>
          </div>
        </main>
      </div>

      <template #footer>
        <div class="reports__modal-footer-inner" style="display: flex; justify-content: flex-end; width: 100%; gap: 12px;">
          <button class="reports__btn-ghost" @click="$emit('close')">Cancel</button>
          <button class="reports__btn-primary" @click="handlePrint" :disabled="isPrinting || targetClasses.length === 0">
            <Printer :size="16" /> {{ targetClasses.length > 1 ? `Print All (${targetClasses.length} Classes)` : 'Open Print Dialog' }}
          </button>
        </div>
      </template>
    </BaseModal>

    <!-- Teleported Standalone Print-Only Container (Native Browser Print, Iterates All Target Classes) -->
    <Teleport to="body" v-if="mounted">
      <div 
        class="seating-print-only" 
        :class="{ 
          'print-only-container--active': isPrinting,
          'seating-print-only--landscape': form.orientation === 'landscape',
          'seating-print-only--portrait': form.orientation === 'portrait',
          [`font-scale--${form.fontSize}`]: true,
          [`photo-scale--${form.photoSize}`]: true
        }"
      >
        <div 
          v-for="cls in targetClasses" 
          :key="cls.classId" 
          class="print-page-wrapper"
          :style="getDynamicClassStyles(cls)"
        >
          <!-- Document Header -->
          <header class="sheet-doc-header">
            <div class="sheet-title-group">
              <h1 class="sheet-main-title">{{ getDisplayTitle(cls) }}</h1>
              <div v-if="teacherMetaLine" class="sheet-meta-line">{{ teacherMetaLine }}</div>
            </div>
            <div v-if="form.showPods && getActivePods(cls).length > 0" class="sheet-pods-legend">
              <span 
                v-for="pod in getActivePods(cls)" 
                :key="pod.id" 
                class="sheet-pod-pill"
                :style="{ borderColor: pod.color, color: pod.color }"
              >
                <span class="sheet-pod-dot" :style="{ backgroundColor: pod.color }" />
                {{ pod.name }}
              </span>
            </div>
          </header>

          <!-- Seating Chart Grid Container -->
          <div class="sheet-grid-container" :style="getGridContainerStyle(cls)">
            <template v-for="r in getGridRows(cls)" :key="r">
              <template v-for="c in getGridCols(cls)" :key="`${r}-${c}`">
                <!-- Aisle Cell -->
                <div 
                  v-if="isAisle(cls, r, c)" 
                  class="sheet-cell sheet-cell--aisle"
                  aria-hidden="true"
                />

                <!-- Desk Cell -->
                <div 
                  v-else 
                  class="sheet-cell sheet-cell--desk"
                  :class="{ 
                    'sheet-cell--occupied': getStudent(cls, r, c),
                    'sheet-cell--empty': !getStudent(cls, r, c),
                    'sheet-cell--has-photo': form.showPhotos && hasPhoto(getStudent(cls, r, c)?.studentId),
                    'sheet-cell--photo-overlay': form.showPhotos && hasPhoto(getStudent(cls, r, c)?.studentId) && form.photoLayout !== 'side'
                  }"
                  :style="getDeskPodStyle(cls, r, c)"
                >
                  <!-- Pod Badge -->
                  <span 
                    v-if="form.showPods && getPod(cls, r, c)" 
                    class="sheet-desk__pod-badge" 
                    :style="{ backgroundColor: getPod(cls, r, c).color }"
                  >
                    {{ getPod(cls, r, c).name }}
                  </span>

                  <!-- ONLY the IEP Dot Indicator (Bottom Left) -->
                  <span 
                    v-if="form.showIepDot && getStudent(cls, r, c)?.hasIEP" 
                    class="sheet-desk__iep-dot" 
                    :class="{ 'sheet-desk__iep-dot--gifted': getStudent(cls, r, c)?.iepType === 'gifted' }"
                    :title="getStudent(cls, r, c)?.iepType === 'gifted' ? 'IEP: Gifted / Enrichment' : 'IEP / Accommodations Plan'"
                  />

                  <!-- Desk Content / Name -->
                  <div 
                    class="sheet-desk__content" 
                    :class="{ 
                      'sheet-desk__content--with-photo': form.showPhotos && hasPhoto(getStudent(cls, r, c)?.studentId),
                      'sheet-desk__content--overlay': form.showPhotos && hasPhoto(getStudent(cls, r, c)?.studentId) && form.photoLayout !== 'side'
                    }"
                  >
                    <template v-if="getStudent(cls, r, c)">
                      <StudentAvatar 
                        v-if="form.showPhotos && hasPhoto(getStudent(cls, r, c).studentId)"
                        :student-id="getStudent(cls, r, c).studentId"
                        :first-name="getStudent(cls, r, c).firstName"
                        :last-name="getStudent(cls, r, c).lastName"
                        size="desk"
                        shape="rounded"
                        class="sheet-desk__avatar"
                      />
                      <div class="sheet-desk__name-box">
                        <template v-if="form.showPhotos && hasPhoto(getStudent(cls, r, c).studentId)">
                          <template v-if="form.nameFormat === 'firstOnly'">
                            <span class="sheet-desk__first">{{ getStudent(cls, r, c).firstName }}</span>
                          </template>
                          <template v-else-if="form.nameFormat === 'lastFirst'">
                            <span class="sheet-desk__first">{{ getStudent(cls, r, c).firstName }}</span>
                            <span class="sheet-desk__last">{{ getStudent(cls, r, c).lastName }}</span>
                          </template>
                          <template v-else>
                            <span class="sheet-desk__first">{{ getStudent(cls, r, c).firstName }}</span>
                            <span class="sheet-desk__last">{{ (getStudent(cls, r, c).lastName || '')[0] ? (getStudent(cls, r, c).lastName)[0] + '.' : '' }}</span>
                          </template>
                        </template>
                        <template v-else-if="form.nameFormat === 'initial'">
                          <span class="sheet-desk__last">
                            {{ getStudent(cls, r, c).firstName }} {{ (getStudent(cls, r, c).lastName || '')[0] ? (getStudent(cls, r, c).lastName)[0] + '.' : '' }}
                          </span>
                        </template>
                        <template v-else-if="form.nameFormat === 'firstOnly'">
                          <span class="sheet-desk__last">{{ getStudent(cls, r, c).firstName }}</span>
                        </template>
                        <template v-else-if="form.nameFormat === 'lastFirst'">
                          <span class="sheet-desk__last">{{ getStudent(cls, r, c).lastName }}</span>
                          <span class="sheet-desk__first">{{ getStudent(cls, r, c).firstName }}</span>
                        </template>
                        <template v-else>
                          <span class="sheet-desk__first">{{ getStudent(cls, r, c).firstName }}</span>
                          <span class="sheet-desk__last">{{ getStudent(cls, r, c).lastName }}</span>
                        </template>
                      </div>
                    </template>
                  </div>
                </div>
              </template>
            </template>
          </div>

          <!-- Front of Classroom Indicator (Placed at BOTTOM) -->
          <div v-if="form.showFrontIndicator" class="sheet-front-banner">
            ▼ FRONT OF CLASSROOM / WHITEBOARD ▼
          </div>

          <!-- Footer -->
          <footer class="sheet-doc-footer">
            <div v-if="form.showLegend && form.showIepDot" class="sheet-legend-items">
              <div class="sheet-legend-item">
                <span class="sheet-desk__iep-dot sheet-legend-dot" />
                <span class="sheet-legend-text"><strong>Accommodations (IEP)</strong></span>
              </div>
              <div class="sheet-legend-item">
                <span class="sheet-desk__iep-dot sheet-desk__iep-dot--gifted sheet-legend-dot" />
                <span class="sheet-legend-text"><strong>Gifted (IEP)</strong></span>
              </div>
            </div>
            <div class="sheet-footer-info">
              <span v-if="getClassSubheader(cls)">{{ getClassSubheader(cls) }}</span>
              <span class="sheet-meta-sep" v-if="getClassSubheader(cls)">·</span>
              <span>Print Date: {{ formattedDate }}</span>
            </div>
          </footer>
        </div>
      </div>
    </Teleport>
  </div>
</template>

<script setup>
import { ref, reactive, computed, watch, onMounted, nextTick } from 'vue'
import { Armchair, Printer, X } from 'lucide-vue-next'
import BaseModal from '../BaseModal.vue'
import { 
  activeClass as stateActiveClass, 
  students as stateStudents, 
  classList as stateClassList,
  schoolName
} from '../../composables/useClassroomState.js'
import { useStudentPhotos } from '../../composables/useStudentPhotos.js'
import { executePrint } from '../../composables/usePrintOptions.js'
import StudentAvatar from '../photos/StudentAvatar.vue'

const { hasPhoto, preloadPhotos } = useStudentPhotos()

const props = defineProps({
  show: { type: Boolean, default: false },
  reportClass: { type: Object, default: null },
  classList: { type: Array, default: () => [] },
  teacherName: { type: String, default: '' }
})

defineEmits(['close'])

const mounted = ref(false)
const isPrinting = ref(false)
const showPreview = ref(true)
const scopeMode = ref('active') // 'active' | 'single' | 'semester' | 'custom' | 'all'
const selectedSingleClassId = ref('')
const selectedClassIds = ref([])
const previewIndex = ref(0)

const teacherMetaLine = computed(() => {
  const parts = []
  if (props.teacherName) {
    parts.push(`Teacher: ${props.teacherName}`)
  }
  if (schoolName.value) {
    parts.push(schoolName.value)
  }
  return parts.join(' • ')
})

const form = reactive({
  title: '', // Empty by default -> uses class name dynamically per page
  orientation: 'landscape', // Defaults to landscape
  fontSize: 'auto', // Smart auto-scaling based on grid dimensions
  nameFormat: 'full', // 'full' | 'initial' | 'firstOnly' | 'lastFirst'
  showPhotos: false,
  photoLayout: 'overlay', // 'overlay' (Bottom Name Banner / Overlay) | 'side' (Side-by-side)
  photoSize: 'max', // 'max' (as large as possible) | 'large' | 'compact'
  showPods: true,
  showFrontIndicator: true,
  showIepDot: true,
  showLegend: false
})

// Active class determination
const activeReportClass = computed(() => {
  return stateActiveClass.value?.classId === props.reportClass?.classId
    ? stateActiveClass.value
    : (props.reportClass || stateActiveClass.value)
})

// Use the passed classList (which reflects user year/semester/mode filters)
const availableClasses = computed(() => {
  if (props.classList && props.classList.length > 0) return props.classList
  if (stateClassList.value && stateClassList.value.length > 0) {
    const activeYear = stateActiveClass.value?.year || props.reportClass?.year
    const activeSem = stateActiveClass.value?.semester || props.reportClass?.semester
    if (activeYear) {
      return stateClassList.value.filter(c => {
        const yearMatch = c.year === activeYear
        const semMatch = !activeSem || c.semester === activeSem
        return yearMatch && semMatch
      })
    }
    return stateClassList.value
  }
  if (props.reportClass) return [props.reportClass]
  return []
})

// Classes in the active semester / term of the active class
const semesterClasses = computed(() => {
  const activeSem = activeReportClass.value?.semester
  const activeYear = activeReportClass.value?.year
  if (!activeSem) return availableClasses.value
  return availableClasses.value.filter(c => {
    const semMatch = String(c.semester) === String(activeSem)
    const yearMatch = activeYear ? String(c.year) === String(activeYear) : true
    return semMatch && yearMatch
  })
})

// Label for term batch print (Elementary friendly)
const termLabel = computed(() => {
  if (activeReportClass.value?.semester) {
    return `All Classes this Semester`
  }
  return `All Classes`
})

function selectAllClasses() {
  selectedClassIds.value = availableClasses.value.map(c => c.classId)
}

onMounted(() => {
  mounted.value = true
  if (props.reportClass?.classId && availableClasses.value.some(c => c.classId === props.reportClass.classId)) {
    selectedSingleClassId.value = props.reportClass.classId
  } else if (availableClasses.value.length > 0) {
    selectedSingleClassId.value = availableClasses.value[0].classId
  }
  // Initialize custom selection with available classes
  selectAllClasses()
})

watch(() => props.reportClass, (newVal) => {
  if (newVal?.classId && availableClasses.value.some(c => c.classId === newVal.classId)) {
    selectedSingleClassId.value = newVal.classId
  } else if (availableClasses.value.length > 0 && !availableClasses.value.some(c => c.classId === selectedSingleClassId.value)) {
    selectedSingleClassId.value = availableClasses.value[0].classId
  }
})

watch(availableClasses, (newList) => {
  if (newList.length > 0 && !newList.some(c => c.classId === selectedSingleClassId.value)) {
    selectedSingleClassId.value = newList[0].classId
  }
})

const targetClasses = computed(() => {
  if (scopeMode.value === 'semester') {
    return semesterClasses.value
  }
  if (scopeMode.value === 'custom') {
    return availableClasses.value.filter(c => selectedClassIds.value.includes(c.classId))
  }
  // 'active' default
  return activeReportClass.value ? [activeReportClass.value] : (availableClasses.value[0] ? [availableClasses.value[0]] : [])
})

watch(targetClasses, () => {
  if (previewIndex.value >= targetClasses.value.length) {
    previewIndex.value = Math.max(0, targetClasses.value.length - 1)
  }
})

const currentPreviewClass = computed(() => {
  return targetClasses.value[previewIndex.value] || targetClasses.value[0] || activeReportClass.value || null
})

// Helper methods per class
function getGridRows(cls) {
  if (cls?.classId === stateActiveClass.value?.classId && stateActiveClass.value?.gridSize?.rows) {
    return Number(stateActiveClass.value.gridSize.rows)
  }
  return Number(cls?.gridSize?.rows || 6)
}

function getGridCols(cls) {
  if (cls?.classId === stateActiveClass.value?.classId && stateActiveClass.value?.gridSize?.cols) {
    return Number(stateActiveClass.value.gridSize.cols)
  }
  return Number(cls?.gridSize?.cols || 6)
}

function getLayoutConfig(cls) {
  if (cls?.classId === stateActiveClass.value?.classId && stateActiveClass.value?.layoutConfig) {
    return stateActiveClass.value.layoutConfig
  }
  return cls?.layoutConfig || {}
}

function isAisle(cls, r, c) {
  const layout = getLayoutConfig(cls)
  return layout.cellTypes?.[`${r}-${c}`] === 'aisle'
}

function getPod(cls, r, c) {
  const key = `${r}-${c}`
  const layout = getLayoutConfig(cls)
  return layout.pods?.find(p => p.cells?.includes(key)) || null
}

function getActivePods(cls) {
  const layout = getLayoutConfig(cls)
  if (!layout.pods) return []
  return layout.pods.filter(p => p.cells && p.cells.length > 0)
}

function getDeskPodStyle(cls, r, c) {
  if (!form.showPods) return {}
  const pod = getPod(cls, r, c)
  if (!pod) return {}
  return {
    borderColor: pod.color,
    boxShadow: `0 0 0 1px ${pod.color}`
  }
}

/**
 * Highly reactive student map resolution memoized per class to avoid O(N*cells) object recreation.
 * Checks stateStudents for live activeClass updates, falling back to class record.
 */
const studentsMapByClass = computed(() => {
  const result = new Map()
  const classesToMap = availableClasses.value.length > 0
    ? availableClasses.value
    : (props.reportClass ? [props.reportClass] : [])

  for (const cls of classesToMap) {
    if (!cls?.classId) continue
    const map = {}
    if (cls.classId === stateActiveClass.value?.classId && stateStudents.value) {
      for (const [studentId, s] of Object.entries(stateStudents.value)) {
        if (s.seat && !s.archived && s.seat.row && s.seat.col) {
          map[`${s.seat.row}-${s.seat.col}`] = { studentId, ...s }
        }
      }
    } else if (cls.students) {
      for (const [studentId, s] of Object.entries(cls.students)) {
        if (s.seat && !s.archived && s.seat.row && s.seat.col) {
          map[`${s.seat.row}-${s.seat.col}`] = { studentId, ...s }
        }
      }
    }
    result.set(cls.classId, map)
  }
  return result
})

// Automatically preload photos in a single batch transaction when include photos is active
watch([() => form.showPhotos, targetClasses], ([showPhotos, classes]) => {
  if (showPhotos && classes && classes.length > 0 && preloadPhotos) {
    const studentIds = []
    for (const cls of classes) {
      if (!cls?.classId) continue
      const sMap = studentsMapByClass.value.get(cls.classId)
      if (sMap) {
        for (const s of Object.values(sMap)) {
          if (s?.studentId) studentIds.push(s.studentId)
        }
      }
    }
    if (studentIds.length > 0) {
      preloadPhotos(studentIds)
    }
  }
}, { immediate: true })

function getStudentsMap(cls) {
  if (!cls?.classId) return {}
  return studentsMapByClass.value.get(cls.classId) || {}
}

function getStudent(cls, r, c) {
  if (!cls?.classId) return null
  return studentsMapByClass.value.get(cls.classId)?.[`${r}-${c}`] || null
}

function getIepCount(cls) {
  const map = getStudentsMap(cls)
  return Object.values(map).filter(s => s.hasIEP).length
}

function getAssignedStudentCount(cls) {
  const map = getStudentsMap(cls)
  return Object.keys(map).length
}

function getTotalStudentCount(cls) {
  if (!cls) return 0
  if (cls.classId === stateActiveClass.value?.classId && stateStudents.value) {
    return Object.values(stateStudents.value).filter(s => !s.archived).length
  }
  if (cls.students) {
    return Object.values(cls.students).filter(s => !s.archived).length
  }
  return 0
}

/**
 * Smart Dynamic Font Scaling based on column count and grid density
 */
function getDynamicClassStyles(cls) {
  const cols = getGridCols(cls)
  const rows = getGridRows(cls)
  
  if (form.fontSize === 'tiny') {
    return {
      '--desk-first-size': '0.52rem',
      '--desk-last-size': '0.62rem',
      '--desk-photo-first': '7.5pt',
      '--desk-photo-last': '6.5pt',
      '--desk-photo-preview-first': '0.52rem',
      '--desk-photo-preview-last': '0.48rem',
      '--desk-padding': '2px 3px',
      '--desk-min-height': '38px'
    }
  }
  if (form.fontSize === 'compact') {
    return {
      '--desk-first-size': '0.60rem',
      '--desk-last-size': '0.70rem',
      '--desk-photo-first': '8.5pt',
      '--desk-photo-last': '7.5pt',
      '--desk-photo-preview-first': '0.58rem',
      '--desk-photo-preview-last': '0.52rem',
      '--desk-padding': '2px 4px',
      '--desk-min-height': '44px'
    }
  }
  if (form.fontSize === 'normal') {
    return {
      '--desk-first-size': '0.72rem',
      '--desk-last-size': '0.85rem',
      '--desk-photo-first': '9.5pt',
      '--desk-photo-last': '8pt',
      '--desk-photo-preview-first': '0.66rem',
      '--desk-photo-preview-last': '0.58rem',
      '--desk-padding': '4px 6px',
      '--desk-min-height': '52px'
    }
  }
  if (form.fontSize === 'large') {
    return {
      '--desk-first-size': '0.80rem',
      '--desk-last-size': '0.98rem',
      '--desk-photo-first': '11pt',
      '--desk-photo-last': '9.5pt',
      '--desk-photo-preview-first': '0.72rem',
      '--desk-photo-preview-last': '0.64rem',
      '--desk-padding': '6px 8px',
      '--desk-min-height': '60px'
    }
  }

  // AUTO scaling: compute dynamically based on column count
  if (cols >= 10 || rows >= 8) {
    return {
      '--desk-first-size': '0.50rem',
      '--desk-last-size': '0.60rem',
      '--desk-photo-first': '7.5pt',
      '--desk-photo-last': '6.5pt',
      '--desk-photo-preview-first': '0.50rem',
      '--desk-photo-preview-last': '0.46rem',
      '--desk-padding': '2px 3px',
      '--desk-min-height': '36px'
    }
  } else if (cols >= 8 || rows >= 7) {
    return {
      '--desk-first-size': '0.58rem',
      '--desk-last-size': '0.68rem',
      '--desk-photo-first': '8.5pt',
      '--desk-photo-last': '7.5pt',
      '--desk-photo-preview-first': '0.56rem',
      '--desk-photo-preview-last': '0.50rem',
      '--desk-padding': '2px 4px',
      '--desk-min-height': '42px'
    }
  } else if (cols >= 6) {
    return {
      '--desk-first-size': '0.68rem',
      '--desk-last-size': '0.80rem',
      '--desk-photo-first': '10pt',
      '--desk-photo-last': '8.5pt',
      '--desk-photo-preview-first': '0.62rem',
      '--desk-photo-preview-last': '0.56rem',
      '--desk-padding': '2px 4px',
      '--desk-min-height': '48px'
    }
  } else {
    return {
      '--desk-first-size': '0.78rem',
      '--desk-last-size': '0.92rem',
      '--desk-photo-first': '11pt',
      '--desk-photo-last': '9.5pt',
      '--desk-photo-preview-first': '0.70rem',
      '--desk-photo-preview-last': '0.62rem',
      '--desk-padding': '3px 5px',
      '--desk-min-height': '54px'
    }
  }
}

function getGridContainerStyle(cls) {
  const cols = getGridCols(cls)
  const rows = getGridRows(cls)
  const layout = getLayoutConfig(cls)
  const cellTypes = layout.cellTypes || {}
  const legacyColAisles = layout.aisles?.columns || []

  const colTracks = []
  for (let c = 1; c <= cols; c++) {
    let isAisleCol = legacyColAisles.includes(c)
    if (!isAisleCol) {
      let allAisles = true
      let hasAisle = false
      let hasStudent = false

      for (let r = 1; r <= rows; r++) {
        if (isAisle(cls, r, c)) {
          hasAisle = true
        } else {
          allAisles = false
        }
        if (getStudent(cls, r, c)) {
          hasStudent = true
        }
      }

      if (allAisles) {
        isAisleCol = true
      } else if (hasAisle && !hasStudent) {
        let onlyAislesAndEmpty = true
        for (let r = 1; r <= rows; r++) {
          if (!isAisle(cls, r, c) && cellTypes[`${r}-${c}`] === 'seat') {
            onlyAislesAndEmpty = false
            break
          }
        }
        if (onlyAislesAndEmpty) isAisleCol = true
      }
    }
    // Narrow aisle column to ultra-compact (0.2fr = 20% of regular desk width)
    colTracks.push(isAisleCol ? '0.2fr' : '1fr')
  }

  // Row tracks: narrow aisle rows to 0.2fr as well
  const rowTracks = []
  const legacyRowAisles = layout.aisles?.rows || []
  for (let r = 1; r <= rows; r++) {
    let isAisleRow = legacyRowAisles.includes(r)
    if (!isAisleRow) {
      let allAisles = true
      for (let c = 1; c <= cols; c++) {
        if (!isAisle(cls, r, c)) {
          allAisles = false
          break
        }
      }
      if (allAisles) isAisleRow = true
    }
    rowTracks.push(isAisleRow ? '0.2fr' : '1fr')
  }

  return {
    gridTemplateColumns: colTracks.join(' '),
    gridTemplateRows: rowTracks.join(' ')
  }
}

function getDisplayTitle(cls) {
  if (form.title && form.title.trim()) {
    return form.title.trim()
  }
  return cls?.name || 'Classroom Seating Plan'
}

const formattedDate = computed(() => {
  return new Date().toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric'
  })
})

function getClassSubheader(cls) {
  const parts = []
  if (cls?.year) parts.push(cls.year)
  if (cls?.semester) parts.push(`Sem ${cls.semester}`)
  if (cls?.periodNumber) parts.push(`Period ${cls.periodNumber}`)
  if (cls?.gradeLevel) parts.push(/^grade\b/i.test(cls.gradeLevel) ? cls.gradeLevel : `Grade ${cls.gradeLevel}`)
  return parts.join(' · ')
}

function handlePrint() {
  isPrinting.value = true
  nextTick(() => {
    executePrint({
      orientation: form.orientation,
      margin: '8mm',
      onDone: () => {
        isPrinting.value = false
      }
    })
  })
}
</script>


<style scoped>
.seating-modal__header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  width: 100%;
}

.seating-modal__header-title-group {
  display: flex;
  align-items: center;
  gap: 12px;
}

.seating-modal__header-icon {
  color: var(--primary);
}

.seating-modal__title {
  font-size: 1.15rem;
  font-weight: 700;
  color: var(--text);
  margin: 0;
}

.seating-modal__subtitle {
  font-size: 0.8rem;
  color: var(--text-secondary);
  margin: 2px 0 0 0;
}

.header-close {
  background: none;
  border: none;
  color: var(--text-secondary);
  cursor: pointer;
  padding: 4px;
  border-radius: var(--radius-sm);
  display: flex;
  align-items: center;
  justify-content: center;
  transition: all 0.15s ease;
}

.header-close:hover {
  background: var(--surface-hover);
  color: var(--text);
}

.seating-modal__header-actions {
  display: flex;
  align-items: center;
  gap: 10px;
}

.seating-modal__btn-print {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px 14px;
}

.seating-modal__body {
  display: grid;
  grid-template-columns: 260px 1fr;
  gap: 16px;
  padding: 16px 0 8px 0;
  height: calc(85vh - 100px);
  max-height: 750px;
  min-height: 500px;
  overflow: hidden;
  box-sizing: border-box;
}

.seating-modal__body--single-col {
  grid-template-columns: 1fr;
}

.seating-modal__controls {
  display: flex;
  flex-direction: column;
  gap: 14px;
  background: var(--surface-hover);
  padding: 16px;
  border-radius: var(--radius-md);
  border: 1px solid var(--border);
  height: 100%;
  max-height: 100%;
  box-sizing: border-box;
  overflow-y: auto !important;
  overflow-x: hidden;
  scrollbar-width: thin;
}

.seating-modal__controls::-webkit-scrollbar {
  width: 6px;
}

.seating-modal__controls::-webkit-scrollbar-thumb {
  background: var(--border);
  border-radius: 3px;
}

.seating-modal__controls > * {
  flex-shrink: 0;
}

.config-section-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  width: 100%;
}

.reports__btn-preview {
  padding: 4px 10px;
  background: var(--bg-secondary);
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  font-size: 0.8rem;
  font-weight: 600;
  cursor: pointer;
  color: var(--text);
  transition: all 0.15s ease;
}

.reports__btn-preview:hover {
  background: var(--surface-hover);
  border-color: var(--primary);
  color: var(--primary);
}

.reports__btn-ghost {
  padding: 8px 16px;
  border: 1px solid var(--border);
  background: transparent;
  border-radius: var(--radius-md);
  font-weight: 600;
  cursor: pointer;
  color: var(--text);
  transition: all 0.15s ease;
}

.reports__btn-ghost:hover {
  background: var(--surface-hover);
  color: var(--text);
}

.reports__btn-primary {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 16px;
  background: var(--primary);
  color: white;
  border: none;
  border-radius: var(--radius-md);
  font-weight: 600;
  cursor: pointer;
  transition: all 0.15s ease;
}

.reports__btn-primary:hover:not(:disabled) {
  opacity: 0.9;
}

.reports__btn-primary:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.setup__btn-ghost {
  background: transparent;
  border: 1px solid var(--border);
  color: var(--text);
  border-radius: var(--radius-sm);
  cursor: pointer;
  font-weight: 600;
  transition: all 0.15s ease;
}

.setup__btn-ghost:hover {
  background: var(--surface-hover);
  color: var(--primary);
  border-color: var(--primary);
}

.seating-modal__section-title {
  font-size: 0.85rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--text-secondary);
  margin: 0;
}

.seating-modal__custom-classes {
  display: flex;
  flex-direction: column;
  gap: 8px;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  padding: 10px;
  max-height: 200px;
  min-height: 120px;
  overflow-y: auto;
  flex-shrink: 0;
}

.custom-classes-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  border-bottom: 1px solid var(--border);
  padding-bottom: 6px;
}

.custom-classes-title {
  font-size: 0.78rem;
  font-weight: 700;
  color: var(--text-secondary);
}

.custom-classes-actions {
  display: flex;
  gap: 4px;
}

.setup__btn--micro {
  padding: 2px 6px;
  font-size: 0.7rem;
  line-height: 1;
}

.custom-classes-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.custom-class-item {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 0.8rem;
  cursor: pointer;
  padding: 3px 4px;
  border-radius: 4px;
}

.custom-class-item:hover {
  background: var(--surface-hover);
}

.custom-class-name {
  font-weight: 600;
  color: var(--text);
  flex: 1;
}

.custom-class-tag {
  font-size: 0.7rem;
  color: var(--text-secondary);
  background: var(--surface-hover);
  padding: 1px 4px;
  border-radius: 3px;
  border: 1px solid var(--border);
}

.preview-empty-state {
  display: flex;
  align-items: center;
  justify-content: center;
  height: 300px;
  color: #94a3b8;
  font-size: 0.9rem;
  text-align: center;
  padding: 20px;
}

.seating-modal__checkboxes {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin-top: 4px;
}

.seating-modal__stat-box {
  margin-top: auto;
  padding-top: 12px;
  border-top: 1px solid var(--border);
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.stat-item {
  display: flex;
  justify-content: space-between;
  font-size: 0.8rem;
}

.stat-label {
  color: var(--text-secondary);
}

.stat-val {
  font-weight: 600;
  color: var(--text);
}

.stat-val--iep {
  color: #8b5cf6;
}

/* ── Live Preview Area ──────────────────────────────────────────────────── */
.seating-modal__preview-area {
  display: flex;
  flex-direction: column;
  background: #262626;
  border-radius: var(--radius-md);
  border: 1px solid var(--border);
  padding: 16px;
  overflow-y: auto;
  overflow-x: hidden;
  align-items: center;
  min-width: 0;
}

.preview-header-bar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  width: 100%;
  margin-bottom: 12px;
}

.preview-card-title {
  font-size: 0.75rem;
  font-weight: 700;
  color: #a3a3a3;
  letter-spacing: 0.05em;
}

.preview-pagination {
  display: flex;
  align-items: center;
  gap: 8px;
  background: #1e1e1e;
  padding: 3px 8px;
  border-radius: var(--radius-sm);
  border: 1px solid rgba(255, 255, 255, 0.1);
}

.preview-page-btn {
  background: rgba(255, 255, 255, 0.1);
  color: #ffffff;
  border: none;
  padding: 2px 8px;
  border-radius: 3px;
  font-size: 0.75rem;
  font-weight: 600;
  cursor: pointer;
}

.preview-page-btn:disabled {
  opacity: 0.3;
  cursor: not-allowed;
}

.preview-page-btn:not(:disabled):hover {
  background: var(--primary);
}

.preview-page-label {
  font-size: 0.75rem;
  color: #e2e8f0;
  font-weight: 500;
}

/* The simulated printed page */
.seating-preview__sheet {
  background: #ffffff;
  color: #0f172a;
  border-radius: 4px;
  box-shadow: 0 8px 30px rgba(0, 0, 0, 0.4);
  padding: 12px 14px;
  display: flex;
  flex-direction: column;
  gap: 10px;
  box-sizing: border-box;
  transition: all 0.2s ease;
  width: 100%;
  max-width: 100%;
  min-width: 0;
  overflow: hidden;
}

.seating-preview__sheet--landscape {
  width: 100%;
  min-height: 480px;
}

.seating-preview__sheet--portrait {
  width: 100%;
  max-width: 580px;
  min-height: 680px;
}

/* Document Header in Sheet */
.sheet-doc-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  border-bottom: 2px solid #0f172a;
  padding-bottom: 8px;
}

.sheet-main-title {
  font-size: 1.25rem;
  font-weight: 800;
  color: #0f172a;
  margin: 0;
  letter-spacing: -0.02em;
  text-transform: uppercase;
}

.sheet-meta-line {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 0.8rem;
  color: #475569;
  margin-top: 2px;
  font-weight: 500;
}

.sheet-meta-sep {
  color: #94a3b8;
}

.sheet-pods-legend {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  max-width: 45%;
  justify-content: flex-end;
}

.sheet-pod-pill {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 0.68rem;
  font-weight: 700;
  padding: 2px 6px;
  border-radius: 4px;
  border: 1px solid;
  background: #f8fafc;
}

.sheet-pod-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
}

.sheet-front-banner {
  text-align: center;
  font-size: 0.7rem;
  font-weight: 800;
  letter-spacing: 0.08em;
  color: #475569;
  background: #f1f5f9;
  border: 1px dashed #cbd5e1;
  padding: 4px;
  border-radius: 4px;
}

/* Seating Chart Grid Container */
.sheet-grid-container {
  display: grid;
  gap: 6px;
  width: 100%;
  flex: 1;
  min-height: 280px;
}

.sheet-cell--aisle {
  background: transparent;
  border: none;
  min-width: 0;
}

.sheet-cell--desk {
  position: relative;
  border: 1.5px solid #cbd5e1;
  border-radius: 5px;
  background: #ffffff;
  display: flex;
  align-items: stretch;
  justify-content: center;
  min-height: var(--desk-min-height, 46px);
  padding: var(--desk-padding, 3px 4px);
  min-width: 0;
  box-sizing: border-box;
  overflow: hidden;
  height: 100%;
}

.sheet-cell--has-photo {
  padding: 2px 3px;
}

.sheet-cell--empty {
  background: #ffffff;
  border: 1.5px dashed #cbd5e1;
}

.sheet-desk__pod-badge {
  position: absolute;
  top: 2px;
  left: 2px;
  font-size: 0.50rem;
  font-weight: 800;
  color: #ffffff;
  padding: 0 3px;
  border-radius: 3px;
  line-height: 1.1;
  z-index: 2;
}

/* STRICTLY ONLY THE IEP DOT INDICATOR */
.sheet-desk__iep-dot {
  position: absolute;
  bottom: 3px;
  left: 3px;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #8b5cf6;
  border: 1px solid rgba(255, 255, 255, 0.9);
  z-index: 2;
}

.sheet-desk__iep-dot--gifted {
  background: #0891b2;
}

.sheet-desk__content {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 100%;
  text-align: center;
  line-height: 1.1;
  min-width: 0;
  overflow: hidden;
}

.sheet-desk__content--with-photo {
  flex-direction: row;
  align-items: center;
  justify-content: flex-start;
  gap: 6px;
  padding: 0;
  height: 100%;
  width: 100%;
}

.sheet-desk__avatar {
  height: 100% !important;
  width: auto !important;
  aspect-ratio: 1 / 1 !important;
  max-height: 100% !important;
  max-width: 58% !important;
  border-radius: 4px !important;
  flex-shrink: 0;
  box-shadow: 0 1px 3px rgba(0,0,0,0.12);
  border: 1px solid rgba(0,0,0,0.15);
  box-sizing: border-box;
  overflow: hidden;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.sheet-desk__avatar :deep(.student-avatar__img),
.sheet-desk__avatar :deep(img) {
  width: 100% !important;
  height: 100% !important;
  object-fit: cover !important;
  display: block !important;
}

.photo-scale--compact .sheet-desk__avatar {
  height: 34px !important;
  width: 34px !important;
  max-height: 34px !important;
  max-width: 34px !important;
}

.photo-scale--large .sheet-desk__avatar {
  height: 85% !important;
  max-height: 85% !important;
  width: auto !important;
  aspect-ratio: 1 / 1 !important;
  max-width: 48% !important;
}

.photo-scale--max .sheet-desk__avatar {
  height: 100% !important;
  max-height: 100% !important;
  width: auto !important;
  aspect-ratio: 1 / 1 !important;
  max-width: 58% !important;
}

.sheet-desk__name-box {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  width: 100%;
  min-width: 0;
  overflow: hidden;
  word-break: break-word;
  overflow-wrap: anywhere;
}

.sheet-desk__content--with-photo .sheet-desk__name-box {
  align-items: flex-start;
  justify-content: center;
  text-align: left;
  flex: 1 1 0%;
}

.sheet-desk__first {
  font-size: var(--desk-first-size, 0.78rem);
  font-weight: 700;
  color: #0f172a;
  text-align: center;
  max-width: 100%;
  line-height: 1.15;
  word-break: break-word;
  overflow-wrap: anywhere;
}

.sheet-desk__content--with-photo .sheet-desk__first {
  font-size: var(--desk-photo-preview-first, 0.68rem);
  font-weight: 700;
  text-align: left;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 100%;
}

.sheet-desk__last {
  font-size: var(--desk-last-size, 0.65rem);
  font-weight: 400;
  color: #475569;
  text-align: center;
  max-width: 100%;
  line-height: 1.1;
  word-break: break-word;
  overflow-wrap: anywhere;
}

.sheet-desk__content--with-photo .sheet-desk__last {
  text-align: left;
  font-size: var(--desk-photo-preview-last, 0.60rem);
  font-weight: 500;
  white-space: nowrap;
}

.sheet-desk__empty-text {
  font-size: 0.58rem;
  font-weight: 600;
  color: #94a3b8;
  text-transform: uppercase;
}

/* ── Bottom Name Overlay Style (Full Uncropped Photo + Full-Width Name) ──── */
.sheet-cell--photo-overlay {
  padding: 0 !important;
  position: relative !important;
  overflow: hidden !important;
  background: #ffffff !important;
}

.sheet-cell--photo-overlay .sheet-desk__content--overlay {
  position: relative !important;
  width: 100% !important;
  height: 100% !important;
  display: flex !important;
  flex-direction: column !important;
  align-items: center !important;
  justify-content: space-between !important;
  padding: 0 !important;
  overflow: hidden !important;
  background: #ffffff !important;
}

.sheet-cell--photo-overlay .sheet-desk__content--overlay .sheet-desk__avatar {
  flex: 1 1 0% !important;
  width: 100% !important;
  height: 100% !important;
  min-height: 0 !important;
  max-width: 100% !important;
  max-height: 100% !important;
  position: relative !important;
  inset: auto !important;
  border: none !important;
  border-radius: 0 !important;
  box-shadow: none !important;
  display: flex !important;
  align-items: center !important;
  justify-content: center !important;
  background: #ffffff !important;
  overflow: hidden !important;
  padding: 1px 1px 0 1px !important;
  box-sizing: border-box !important;
  z-index: 1 !important;
}

.sheet-cell--photo-overlay .sheet-desk__content--overlay .sheet-desk__avatar :deep(.student-avatar__img),
.sheet-cell--photo-overlay .sheet-desk__content--overlay .sheet-desk__avatar :deep(img) {
  width: auto !important;
  height: 100% !important;
  max-width: 100% !important;
  max-height: 100% !important;
  object-fit: contain !important;
  display: block !important;
  margin: 0 auto !important;
  border-radius: 2px !important;
}

.sheet-cell--photo-overlay .sheet-desk__content--overlay .sheet-desk__name-box {
  flex: 0 0 auto !important;
  width: 100% !important;
  position: relative !important;
  bottom: auto !important;
  left: auto !important;
  right: auto !important;
  z-index: 5 !important;
  display: flex !important;
  flex-direction: row !important;
  align-items: baseline !important;
  justify-content: center !important;
  gap: 3px !important;
  padding: 1.5px 3px !important;
  box-sizing: border-box !important;
  background: #ffffff !important;
  border-top: 1.5px solid #0f172a !important;
  box-shadow: none !important;
  text-align: center !important;
}

.sheet-cell--photo-overlay .sheet-desk__content--overlay .sheet-desk__first {
  font-size: var(--desk-photo-preview-first, 0.70rem) !important;
  font-weight: 800 !important;
  color: #000000 !important;
  line-height: 1.15 !important;
  white-space: nowrap !important;
  overflow: hidden !important;
  text-overflow: ellipsis !important;
  max-width: 100% !important;
  text-align: center !important;
  letter-spacing: -0.01em;
}

.sheet-cell--photo-overlay .sheet-desk__content--overlay .sheet-desk__last {
  font-size: var(--desk-photo-preview-last, 0.66rem) !important;
  font-weight: 700 !important;
  color: #1e293b !important;
  line-height: 1.15 !important;
  white-space: nowrap !important;
  text-align: center !important;
}

.sheet-cell--photo-overlay .sheet-desk__iep-dot {
  position: absolute !important;
  bottom: 3px !important;
  left: 3px !important;
  z-index: 20 !important;
  box-shadow: 0 0 2px rgba(0, 0, 0, 0.5) !important;
}

/* Document Footer */
.sheet-doc-footer {
  display: flex;
  justify-content: space-between;
  align-items: center;
  border-top: 1px solid #cbd5e1;
  padding-top: 6px;
  font-size: 0.7rem;
  color: #64748b;
  margin-top: auto;
}

.sheet-legend-items {
  display: flex;
  align-items: center;
  gap: 14px;
}

.sheet-legend-item {
  display: flex;
  align-items: center;
  gap: 6px;
}

.sheet-legend-dot {
  position: static;
  display: inline-block;
}

.sheet-footer-info {
  margin-left: auto;
  display: flex;
  align-items: center;
  gap: 6px;
}
</style>

<style>
/* Global Print Styles (Unscoped for Teleport) */
.seating-print-only {
  display: none;
  font-family: Arial, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
  color: #000000;
  background: #ffffff;
  width: 100%;
}

.seating-print-only.print-only-container--active {
  display: block;
}

@media print {
  #app, .bm-overlay, .setup__dialog, .reports__modal-overlay {
    display: none !important;
  }

  .seating-print-only {
    display: block !important;
    position: static !important;
    width: 100% !important;
    height: auto !important;
    min-height: 100% !important;
    overflow: visible !important;
    box-sizing: border-box !important;
    background: #ffffff !important;
    color: #000000 !important;
    padding: 0 !important;
    margin: 0 !important;
  }

  .seating-print-only .print-page-wrapper {
    display: flex !important;
    flex-direction: column !important;
    height: 96vh !important;
    max-height: 96vh !important;
    justify-content: space-between !important;
    box-sizing: border-box !important;
    margin: 0 !important;
    padding: 0 !important;
    overflow: hidden !important;
    page-break-after: always !important;
    break-after: page !important;
    page-break-inside: avoid !important;
    break-inside: avoid !important;
  }

  .seating-print-only .print-page-wrapper:last-child {
    page-break-after: auto !important;
    break-after: auto !important;
  }

  .seating-print-only .sheet-doc-header {
    border-bottom: 2px solid #000000;
    padding-bottom: 6px;
    margin-bottom: 6px;
  }

  .seating-print-only .sheet-main-title {
    font-size: 15pt;
    font-weight: 800;
    color: #000000;
  }

  .seating-print-only .sheet-meta-line {
    font-size: 9.5pt;
    color: #333333;
  }

  .seating-print-only .sheet-front-banner {
    background: #f0f0f0 !important;
    border: 1px dashed #666666 !important;
    color: #000000 !important;
    font-size: 8.5pt;
    font-weight: bold;
    padding: 3px;
    margin-top: 6px;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }

  .seating-print-only .sheet-grid-container {
    display: grid;
    gap: 6px;
    width: 100%;
    flex: 1;
    min-height: 0;
  }

  .seating-print-only .sheet-cell--desk {
    border: 1.5px solid #000000 !important;
    border-radius: 4px;
    background: #ffffff !important;
    min-height: var(--desk-min-height, 40px);
    padding: var(--desk-padding, 2px 4px);
    min-width: 0;
    box-sizing: border-box;
    overflow: hidden;
    height: 100% !important;
    display: flex !important;
    align-items: stretch !important;
    justify-content: center !important;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }

  .seating-print-only .sheet-cell--has-photo {
    padding: 2px 3px !important;
  }

  .seating-print-only .sheet-cell--empty {
    border: 1.5px dashed #999999 !important;
    background: #ffffff !important;
  }

  .seating-print-only .sheet-desk__pod-badge {
    color: #ffffff !important;
    font-size: 6pt;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }

  .seating-print-only .sheet-desk__iep-dot {
    background: #8b5cf6 !important;
    border: 1px solid #000000 !important;
    width: 7px;
    height: 7px;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }

  .seating-print-only .sheet-desk__iep-dot--gifted {
    background: #0891b2 !important;
  }

  .seating-print-only .sheet-desk__content {
    display: flex !important;
    flex-direction: column !important;
    align-items: center !important;
    justify-content: center !important;
    width: 100% !important;
    height: 100% !important;
    min-width: 0 !important;
    overflow: hidden !important;
  }

  .seating-print-only .sheet-desk__content--with-photo {
    display: flex !important;
    flex-direction: row !important;
    align-items: center !important;
    justify-content: flex-start !important;
    height: 100% !important;
    width: 100% !important;
    gap: 6px !important;
    padding: 0 !important;
  }

  /* PHOTO SIZING IN PRINT: Maximized to fill the desk height */
  .seating-print-only .sheet-desk__avatar {
    height: 100% !important;
    width: auto !important;
    aspect-ratio: 1 / 1 !important;
    max-height: 100% !important;
    max-width: 60% !important;
    object-fit: cover !important;
    border-radius: 3px !important;
    flex-shrink: 0 !important;
    border: 1px solid #000000 !important;
    box-shadow: none !important;
    box-sizing: border-box !important;
    overflow: hidden !important;
    display: inline-flex !important;
    align-items: center !important;
    justify-content: center !important;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }

  .seating-print-only .sheet-desk__avatar .student-avatar__img,
  .seating-print-only .sheet-desk__avatar img {
    width: 100% !important;
    height: 100% !important;
    object-fit: cover !important;
    display: block !important;
  }

  /* Photo scale variants in print */
  .seating-print-only.photo-scale--compact .sheet-desk__avatar {
    height: 38px !important;
    width: 38px !important;
    max-height: 38px !important;
    max-width: 38px !important;
  }

  .seating-print-only.photo-scale--large .sheet-desk__avatar {
    height: 85% !important;
    max-height: 85% !important;
    width: auto !important;
    aspect-ratio: 1 / 1 !important;
    max-width: 50% !important;
  }

  .seating-print-only.photo-scale--max .sheet-desk__avatar {
    height: 100% !important;
    max-height: 100% !important;
    width: auto !important;
    aspect-ratio: 1 / 1 !important;
    max-width: 60% !important;
  }

  .seating-print-only .sheet-desk__name-box {
    display: flex !important;
    flex-direction: column !important;
    align-items: center !important;
    justify-content: center !important;
    width: 100% !important;
    min-width: 0 !important;
    overflow: hidden !important;
    word-break: break-word !important;
    overflow-wrap: anywhere !important;
  }

  .seating-print-only .sheet-desk__content--with-photo .sheet-desk__name-box {
    align-items: flex-start !important;
    justify-content: center !important;
    text-align: left !important;
    flex: 1 1 0% !important;
  }

  .seating-print-only .sheet-desk__first {
    font-size: var(--desk-first-size, 8.5pt) !important;
    font-weight: bold !important;
    color: #000000 !important;
  }

  .seating-print-only .sheet-desk__last {
    font-size: var(--desk-last-size, 7pt) !important;
    font-weight: normal !important;
    color: #444444 !important;
  }

  .seating-print-only .sheet-desk__content--with-photo .sheet-desk__first {
    font-size: var(--desk-photo-first, 9.5pt) !important;
    font-weight: 800 !important;
    color: #000000 !important;
    text-align: left !important;
    line-height: 1.15 !important;
    max-width: 100% !important;
    white-space: nowrap !important;
    overflow: hidden !important;
    text-overflow: ellipsis !important;
  }

  .seating-print-only .sheet-desk__content--with-photo .sheet-desk__last {
    font-size: var(--desk-photo-last, 8pt) !important;
    font-weight: 600 !important;
    color: #333333 !important;
    text-align: left !important;
    line-height: 1.1 !important;
    max-width: 100% !important;
    white-space: nowrap !important;
  }

  /* Portrait print layout adaptation: stack photo on top and name below */
  .seating-print-only--portrait .sheet-cell--has-photo {
    padding: 3px 2px !important;
  }

  .seating-print-only--portrait .sheet-desk__content--with-photo {
    flex-direction: column !important;
    align-items: center !important;
    justify-content: center !important;
    gap: 4px !important;
  }

  .seating-print-only--portrait .sheet-desk__content--with-photo .sheet-desk__avatar {
    height: auto !important;
    width: auto !important;
    max-height: 65% !important;
    max-width: 85% !important;
    aspect-ratio: 1 / 1 !important;
  }

  .seating-print-only--portrait .sheet-desk__content--with-photo .sheet-desk__name-box {
    align-items: center !important;
    text-align: center !important;
    flex: 0 1 auto !important;
  }

  .seating-print-only--portrait .sheet-desk__content--with-photo .sheet-desk__first,
  .seating-print-only--portrait .sheet-desk__content--with-photo .sheet-desk__last {
    text-align: center !important;
  }

  .seating-print-only .sheet-doc-footer {
    border-top: 1px solid #888888;
    padding-top: 4px;
    font-size: 7.5pt;
    color: #555555;
    margin-top: 6px;
  }

  /* ── Bottom Name Overlay Style in Print (Full Uncropped Photo + Full-Width Name) ── */
  .seating-print-only .sheet-cell--photo-overlay {
    padding: 0 !important;
    position: relative !important;
    overflow: hidden !important;
    background: #ffffff !important;
  }

  .seating-print-only .sheet-cell--photo-overlay .sheet-desk__content--overlay {
    position: relative !important;
    width: 100% !important;
    height: 100% !important;
    display: flex !important;
    flex-direction: column !important;
    align-items: center !important;
    justify-content: space-between !important;
    padding: 0 !important;
    overflow: hidden !important;
    background: #ffffff !important;
  }

  .seating-print-only .sheet-cell--photo-overlay .sheet-desk__content--overlay .sheet-desk__avatar {
    flex: 1 1 0% !important;
    width: 100% !important;
    height: 100% !important;
    min-height: 0 !important;
    max-width: 100% !important;
    max-height: 100% !important;
    position: relative !important;
    inset: auto !important;
    border: none !important;
    border-radius: 0 !important;
    box-shadow: none !important;
    display: flex !important;
    align-items: center !important;
    justify-content: center !important;
    background: #ffffff !important;
    overflow: hidden !important;
    padding: 1px 1px 0 1px !important;
    box-sizing: border-box !important;
    z-index: 1 !important;
  }

  .seating-print-only .sheet-cell--photo-overlay .sheet-desk__content--overlay .sheet-desk__avatar .student-avatar__img,
  .seating-print-only .sheet-cell--photo-overlay .sheet-desk__content--overlay .sheet-desk__avatar img {
    width: auto !important;
    height: 100% !important;
    max-width: 100% !important;
    max-height: 100% !important;
    object-fit: contain !important;
    display: block !important;
    margin: 0 auto !important;
    border-radius: 2px !important;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }

  .seating-print-only .sheet-cell--photo-overlay .sheet-desk__content--overlay .sheet-desk__name-box {
    flex: 0 0 auto !important;
    width: 100% !important;
    position: relative !important;
    bottom: auto !important;
    left: auto !important;
    right: auto !important;
    z-index: 5 !important;
    display: flex !important;
    flex-direction: row !important;
    align-items: baseline !important;
    justify-content: center !important;
    gap: 3px !important;
    padding: 1.5px 3px !important;
    box-sizing: border-box !important;
    background: #ffffff !important;
    -webkit-print-color-adjust: exact !important;
    print-color-adjust: exact !important;
    border-top: 1.5px solid #000000 !important;
    box-shadow: none !important;
    text-align: center !important;
  }

  .seating-print-only .sheet-cell--photo-overlay .sheet-desk__content--overlay .sheet-desk__first {
    font-size: var(--desk-photo-first, 9.5pt) !important;
    font-weight: 900 !important;
    color: #000000 !important;
    line-height: 1.15 !important;
    white-space: nowrap !important;
    overflow: hidden !important;
    text-overflow: ellipsis !important;
    text-align: center !important;
  }

  .seating-print-only .sheet-cell--photo-overlay .sheet-desk__content--overlay .sheet-desk__last {
    font-size: var(--desk-photo-last, 8.5pt) !important;
    font-weight: 700 !important;
    color: #000000 !important;
    line-height: 1.15 !important;
    white-space: nowrap !important;
    text-align: center !important;
  }

  .seating-print-only .sheet-cell--photo-overlay .sheet-desk__iep-dot {
    position: absolute !important;
    bottom: 3px !important;
    left: 3px !important;
    z-index: 20 !important;
  }
}
</style>
