/**
 * src/utils/studentMindset.js
 *
 * Shared helper for normalizing and interpreting a student's Day 1 / Intake Survey
 * ("Mindset & Goals") data for both teacher-facing views (Student 360) and
 * constructive parent/student-facing printouts.
 */

export const CONFIDENCE_LABELS = {
  5: '5 / 5 (High)',
  4: '4 / 5 (Confident)',
  3: '3 / 5 (Neutral)',
  2: '2 / 5 (Unsure)',
  1: '1 / 5 (Anxious)'
}

export const PROGRESS_QUADRANT_LABELS = {
  achieving: 'Achieving Ambitions',
  surpriseAchievers: 'Surprise High Achievers',
  aspirationGap: 'The Aspiration Gap',
  lowTrap: 'Low-Expectation Trap'
}

export const DAY1_QUADRANT_LABELS = {
  green: 'Primed Thriver',
  amber: 'Anxious Striver',
  purple: 'Coaster',
  red: 'Support Needed'
}

/**
 * Converts a raw targetGrade string into a normalized midpoint (50-100),
 * display label, and high-goal flag.
 */
export function parseTargetGoal(raw) {
  if (!raw) return { value: null, label: '', isHighGoal: false, isQualitativeGoal: false }
  const str = String(raw).toLowerCase()
  if (str.includes('90') || str.includes('top marks')) {
    return { value: 95, label: '90–100%', isHighGoal: true, isQualitativeGoal: false }
  }
  if (str.includes('80') || str.includes('level 4')) {
    return { value: 85, label: '80–89%', isHighGoal: true, isQualitativeGoal: false }
  }
  if (str.includes('70') || str.includes('level 3')) {
    return { value: 75, label: '70–79%', isHighGoal: false, isQualitativeGoal: false }
  }
  if (str.includes('60') || str.includes('level 2')) {
    return { value: 65, label: '60–69%', isHighGoal: false, isQualitativeGoal: false }
  }
  if (str.includes('50') || str.includes('level 1') || str.includes('passing')) {
    return { value: 55, label: '50–59%', isHighGoal: false, isQualitativeGoal: false }
  }
  if (str.includes('confidence') || str.includes('improve')) {
    return { value: 65, label: 'Improve / Build Confidence', isHighGoal: false, isQualitativeGoal: true }
  }
  return { value: 75, label: String(raw), isHighGoal: false, isQualitativeGoal: false }
}

/**
 * Computes a unified Mindset & Goals profile for a single student.
 *
 * @param {Object} student
 * @param {number|null} overallGrade
 * @returns {Object}
 */
export function computeStudentMindsetProfile(student = {}, overallGrade = null) {
  const survey = student?.intakeSurvey || {}
  const rawGoal = survey.targetGrade || ''
  const targetGoal = parseTargetGoal(rawGoal)
  const confidence = survey.courseConfidence || null
  const confidenceLabel = survey.courseConfidenceLabel || (confidence ? (CONFIDENCE_LABELS[confidence] || `${confidence}/5`) : '')
  const helpSeekingLabel = survey.helpSeekingLabel || ''

  const isSilentStruggler = Boolean(
    survey.isSilentStruggler ||
    survey.helpSeeking === 'hesitate_wait' ||
    /wait.*hope|hesitate|explained\s*later/i.test(helpSeekingLabel)
  )

  const parentComms = survey.parentCommunication || ''
  const isClassOnlyComms = /only.*class/i.test(parentComms)

  const hasMindsetData = Boolean(
    rawGoal ||
    confidence ||
    helpSeekingLabel ||
    survey.helpSeeking ||
    survey.isSilentStruggler
  )

  const currentGrade = (overallGrade !== null && overallGrade !== undefined && !isNaN(overallGrade))
    ? Math.round(overallGrade)
    : null

  const goalDelta = (currentGrade !== null && targetGoal.value !== null && !targetGoal.isQualitativeGoal)
    ? (currentGrade - targetGoal.value)
    : null

  // Lens 1: Progress vs Goal quadrant (teacher diagnostic)
  let progressQuadrant = null
  if (targetGoal.value !== null && currentGrade !== null) {
    const isHighGoal = targetGoal.value >= 75
    const isHighActual = currentGrade >= 75
    if (isHighGoal && isHighActual) progressQuadrant = 'achieving'
    else if (isHighGoal && !isHighActual) progressQuadrant = 'aspirationGap'
    else if (!isHighGoal && isHighActual) progressQuadrant = 'surpriseAchievers'
    else progressQuadrant = 'lowTrap'
  }

  // Lens 2: Day 1 Mindset quadrant (teacher diagnostic)
  let day1Quadrant = null
  if (confidence !== null || targetGoal.value !== null) {
    const goalVal = targetGoal.value !== null ? targetGoal.value : 75
    const isHighGoalDay1 = targetGoal.isHighGoal || goalVal >= 80
    const isHighConfDay1 = (confidence || 3) >= 3
    if (isHighGoalDay1 && isHighConfDay1) day1Quadrant = 'green'
    else if (isHighGoalDay1 && !isHighConfDay1) day1Quadrant = 'amber'
    else if (!isHighGoalDay1 && isHighConfDay1) day1Quadrant = 'purple'
    else day1Quadrant = 'red'
  }

  // Constructive, student- and parent-friendly goal status
  let friendlyStatus = null
  if (targetGoal.isQualitativeGoal) {
    friendlyStatus = { label: 'Building Confidence', tone: 'neutral' }
  } else if (goalDelta !== null) {
    if (goalDelta >= 3) {
      friendlyStatus = { label: 'Exceeding Goal', tone: 'positive' }
    } else if (goalDelta >= -4) {
      friendlyStatus = { label: 'On Track for Goal', tone: 'positive' }
    } else if (goalDelta >= -10) {
      friendlyStatus = { label: 'Approaching Goal', tone: 'neutral' }
    } else {
      friendlyStatus = { label: 'Building Toward Goal', tone: 'warning' }
    }
  }

  return {
    hasMindsetData,
    targetGoal,
    confidence,
    confidenceLabel,
    helpSeekingLabel,
    isSilentStruggler,
    isClassOnlyComms,
    currentGrade,
    goalDelta,
    progressQuadrant,
    progressQuadrantLabel: progressQuadrant ? PROGRESS_QUADRANT_LABELS[progressQuadrant] : '',
    day1Quadrant,
    day1QuadrantLabel: day1Quadrant ? DAY1_QUADRANT_LABELS[day1Quadrant] : '',
    friendlyStatus
  }
}
